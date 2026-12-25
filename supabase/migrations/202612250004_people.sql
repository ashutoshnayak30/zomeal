-- One employment and one monthly salary per auth identity, independent of positions.
create table public.hr_people(
 person uuid primary key references auth.users, code text unique not null check(code ~ '^[A-Z0-9-]{1,24}$'),
 employee text not null check(length(employee) between 2 and 90), joined date not null,
 last_day date check(last_day>=joined), salary numeric(12,2) not null check(salary>0 and salary<1000000000),
 paid_days int not null check(paid_days between 0 and 366), changed_by uuid not null
);
create table public.hr_time(
 person uuid references hr_people, day date, arrival timestamptz not null, departure timestamptz,
 correction text check(length(correction)<=300), corrected_by uuid, primary key(person,day), check(departure>arrival)
);
create table public.hr_leave(
 id uuid primary key default gen_random_uuid(), person uuid not null references hr_people,
 starts date not null, ends date not null check(ends>=starts and ends-starts<366 and extract(year from starts)=extract(year from ends)),
 kind text not null check(kind in ('Paid','Unpaid')), reason text not null check(length(reason) between 2 and 300),
 state text not null default 'Pending' check(state in ('Pending','Approved','Declined','Cancelled')),
 reviewer uuid, response text check(length(response)<=300), reviewed_at timestamptz
);
create index hr_leave_dates on hr_leave(person,starts,ends);
create table public.hr_pay(
 id uuid primary key default gen_random_uuid(), person uuid not null references hr_people,
 period date not null, employee text not null, code text not null, salary numeric(12,2) not null,
 payable_days int not null, unpaid int not null, earned numeric(12,2) not null,
 extra numeric(12,2) not null, deductions numeric(12,2) not null,
 incentive numeric(12,2) not null, net numeric(12,2) not null check(net>=0 and net<10000000000),
 basis text not null check(length(basis) between 3 and 300),
 state text not null default 'Submitted' check(state in ('Submitted','Returned','Approved')),
 preparer uuid not null, submitted timestamptz default now(), reviewer uuid,
 reviewed_at timestamptz, response text check(length(response)<=300), breakdown jsonb not null,
 check(person<>preparer and reviewer<>person and reviewer<>preparer)
);
create unique index hr_once on hr_pay(person,period) where state<>'Returned';
create table public.hr_rewards(goal uuid primary key references team_goals, payroll uuid not null references hr_pay);
alter table hr_people enable row level security;
alter table hr_time enable row level security;
alter table hr_leave enable row level security;
alter table hr_pay enable row level security;
alter table hr_rewards enable row level security;
revoke all on hr_people,hr_time,hr_leave,hr_pay,hr_rewards from public,anon,authenticated;

create table hr_rates(person uuid references hr_people, effective date, amount numeric(12,2) not null check(amount>0 and amount<1000000000), reason text not null check(length(reason) between 3 and 300), actor uuid not null, recorded timestamptz default now(), primary key(person,effective));
create table hr_roster(person uuid references hr_people, effective date, department text not null references work_departments,
 opens time not null, closes time not null check(closes>opens), off_days int[] not null check(off_days <@ array[0,1,2,3,4,5,6]),primary key(person,effective));
create table hr_holidays(day date primary key,title text not null check(length(title) between 2 and 90));
create table hr_docs(id uuid primary key default gen_random_uuid(), person uuid not null references hr_people, kind text not null check(kind in ('Offer letter','Experience letter','Employment certificate','HR record')),
 title text not null check(length(title) between 2 and 100), body text not null check(length(body) between 10 and 6000), actor uuid not null, issued timestamptz default now());
create table hr_bank(payroll uuid primary key references hr_pay, utr text unique not null check(utr ~ '^[A-Z0-9-]{4,60}$'), paid_on date not null, actor uuid not null, recorded timestamptz default now(), matched_by uuid, matched_at timestamptz, statement_ref text check(length(statement_ref) between 3 and 120));
alter table hr_rates enable row level security;
alter table hr_roster enable row level security;
alter table hr_holidays enable row level security;
alter table hr_docs enable row level security;
alter table hr_bank enable row level security;
revoke all on hr_rates,hr_roster,hr_holidays,hr_docs,hr_bank from public,anon,authenticated;

create function public.people_workspace(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 ctx jsonb:=staff_workspace('session'); boss boolean:=(ctx->>'super')::boolean;
 uid uuid:=auth.uid(); sid uuid:=(args->>'scope')::uuid; dept text; manager boolean;
 hr boolean; fin boolean; target uuid:=coalesce((args->>'person')::uuid,uid);
 item uuid:=(args->>'id')::uuid; emp hr_people%rowtype; req hr_leave%rowtype;
 today date:=(now() at time zone 'Asia/Kolkata')::date;
 mo date:=date_trunc('month',coalesce((args->>'month')::date,today)::timestamp)::date;
 lastdate date:=(mo+interval '1 month')::date-1;
 a date:=(args->>'start')::date; b date:=(args->>'end')::date;
 note text:=trim(args->>'note'); used int; lost int; days int; base numeric;
 additions numeric:=coalesce((args->>'extra')::numeric(12,2),0);
 cuts numeric:=coalesce((args->>'deductions')::numeric(12,2),0);
 rewards jsonb; total numeric; snapshot jsonb; monthly numeric; unit text; arrears numeric; changes jsonb; manual jsonb:='{}'; keyname text; val numeric;
begin
 if not boss then
  select p.department,p.level in ('manager','executive') into dept,manager
  from work_members m join work_positions p on p.id=m.position_id
  where m.id=sid and m.person=uid and m.revoked_at is null
  and exists(select from jsonb_array_elements(ctx->'assignments') x where x->>'id'=sid::text) for share of m;
  if not found then raise exception 'Position unavailable'; end if;
 end if;
 hr:=boss or coalesce(manager and dept='HR',false);
 fin:=coalesce(manager and dept='Finance',false);
 if not hr and not fin and target<>uid then raise exception 'Private employee record'; end if;
 if op='board' then
  return jsonb_build_object('hr',hr,'finance',fin,'me',uid,'today',today,
   'directory',(select jsonb_agg(d order by email) from (
    select distinct m.person,m.email,h.employee,h.code from work_members m left join hr_people h using(person)
     where m.person is not null and (hr or m.person=uid) and (m.revoked_at is null or h.person is not null))d),
   'profile',(select to_jsonb(h)-'changed_by' from hr_people h where person=target and (hr or target=uid)),
   'attendance',(select jsonb_agg(t order by day desc) from hr_time t where person=target and (hr or target=uid) and day between mo and lastdate),
   'leave',(select jsonb_agg(l order by starts desc) from hr_leave l where person=target and (hr or target=uid) and extract(year from starts)=extract(year from mo)),
   'pending',(select jsonb_agg(z order by starts) from (select l.*,h.employee,h.code from hr_leave l join hr_people h using(person) where hr and state='Pending')z),
   'units',(select jsonb_agg(distinct p.department) from work_members m join work_positions p on p.id=m.position_id where hr and m.person=target and m.revoked_at is null),
   'rates',(select jsonb_agg(r order by effective desc) from hr_rates r where person=target and (hr or target=uid)),
   'docs',(select jsonb_agg(r order by issued desc) from hr_docs r where person=target and (hr or (target=uid and kind<>'HR record'))),
   'calendar',(select jsonb_agg(jsonb_build_object('day',dt::date,'holiday',h.title,'off',extract(dow from dt)::int=any(r.off_days),'opens',r.opens,'closes',r.closes,'department',r.department) order by dt)
    from generate_series(mo::timestamp,lastdate::timestamp,interval '1 day') dt left join hr_holidays h on h.day=dt::date
    left join lateral(select * from hr_roster where person=target and effective<=dt::date order by effective desc limit 1)r on true where hr or target=uid),
   'expenses',(select jsonb_agg(z order by department) from (select p.breakdown->>'department' department,count(*) employees,sum(earned+extra+incentive+(breakdown->>'arrears')::numeric) gross,sum(deductions) withheld,sum(net) net,sum(case when k.matched_at is not null then net else 0 end) matched
    from hr_pay p left join hr_bank k on k.payroll=p.id where (hr or fin) and period=mo and state='Approved' group by 1)z),
   'pay',(select jsonb_agg(to_jsonb(p)||jsonb_build_object('bank',(select case when fin then to_jsonb(k) else to_jsonb(k)-'statement_ref'-'actor'-'matched_by' end from hr_bank k where payroll=p.id)) order by submitted desc) from hr_pay p where period=mo and
      (fin or (hr and person=target) or (person=uid and state='Approved'))));
 end if;
 if op='holiday' and hr then
  if a<today then raise exception 'Choose today or later'; end if;
  insert into hr_holidays values(a,trim(args->>'title')) on conflict(day) do update set title=excluded.title;
 elsif op='profile' and hr and target<>uid then
  perform 1 from work_members where person=target and revoked_at is null for share;
  if not found then raise exception 'Active employee required'; end if;
  select * into emp from hr_people where person=target for update;
  if found and (emp.salary<>(args->>'salary')::numeric or emp.joined<>a or emp.code<>upper(trim(args->>'code'))) then raise exception 'Initial rate, code and joining date are fixed'; end if;
  if b is not null and (exists(select from hr_time where person=target and day>b)
   or exists(select from hr_leave where person=target and ends>b and state in ('Approved','Pending'))
   or exists(select from hr_pay where person=target and state<>'Returned' and (period+interval '1 month')::date-1>b))
   then raise exception 'Check existing records before setting last day'; end if;
  insert into hr_people values(target,upper(trim(args->>'code')),trim(args->>'employee'),a,b,
    (args->>'salary')::numeric,(args->>'allowance')::int,uid)
  on conflict(person) do update set employee=excluded.employee,last_day=excluded.last_day,salary=excluded.salary,
    paid_days=excluded.paid_days,changed_by=uid;
 else
  select * into emp from hr_people where person=target for update;
  if not found then raise exception 'HR must register this employee first'; end if;

  if op='rate' and hr and target<>uid then
   if a is null or not isfinite(a) or a<>date_trunc('month',a::timestamp)::date or a<date_trunc('month',emp.joined::timestamp)::date or a>emp.last_day
    or exists(select from hr_pay where person=target and state='Submitted') then raise exception 'Use a month start and resolve submitted salaries first'; end if;
   if exists(select from hr_pay p where p.person=target and p.state='Approved' and p.period>=a
    and not exists(select from hr_rates where person=target and effective>a and effective<=p.period)
    and (args->>'amount')::numeric < coalesce((select amount from hr_rates where person=target and effective<=p.period order by effective desc limit 1),emp.salary))
    then raise exception 'Cannot reduce an already approved salary retroactively'; end if;
   insert into hr_rates values(target,a,(args->>'amount')::numeric,note,uid,now());
  elsif op='schedule' and hr and target<>uid then
   if a<today or not exists(select from work_members m join work_positions p on m.position_id=p.id where m.person=target and m.revoked_at is null and p.department=args->>'department') then raise exception 'Select an active department and current or future shift'; end if;
   insert into hr_roster values(target,a,args->>'department',(args->>'opens')::time,(args->>'closes')::time,
    string_to_array(args->>'off',',')::int[]) on conflict(person,effective) do update set department=excluded.department,opens=excluded.opens,closes=excluded.closes,off_days=excluded.off_days;
  elsif op='doc' and hr and target<>uid then
   if args->>'body' ~ '\[(role|last date|Add location[^]]*)\]' then raise exception 'Complete all letter placeholders first'; end if;
   insert into hr_docs(person,kind,title,body,actor) values(target,args->>'kind',trim(args->>'title'),trim(args->>'body'),uid) returning id into item;
  elsif op in ('record','match') and fin and target<>uid then
   perform 1 from hr_pay where id=item and person=target and period=mo and state='Approved' and net>0 and net=(args->>'amount')::numeric and preparer<>uid and a between (reviewed_at at time zone 'Asia/Kolkata')::date and today for update;
   if not found then raise exception 'Check approved salary, payment date and exact amount'; end if;
   if op='record' then
    insert into hr_bank(payroll,utr,paid_on,actor) values(item,upper(trim(args->>'utr')),a,uid);
   else
    update hr_bank set matched_by=uid,matched_at=now(),statement_ref=note where payroll=item and paid_on=a and utr=upper(trim(args->>'utr')) and matched_at is null and actor<>uid and note is not null;
    if not found then raise exception 'A different Finance reviewer must match date, amount and UTR'; end if;
   end if;
  elsif op in ('in','out','correct') and ((target=uid and op<>'correct') or (hr and target<>uid and op='correct')) then
   if op<>'correct' then a:=today; end if;
   if a<emp.joined or a>today or a>emp.last_day or exists(select from hr_leave where person=target and a between starts and ends and state in ('Pending','Approved'))
    or exists(select from hr_pay where person=target and state<>'Returned' and a>=period and a<period+interval '1 month')
    then raise exception 'Outside employment, leave or locked payroll'; end if;
   if op='in' then
    insert into hr_time values(target,a,clock_timestamp(),null);
   elsif op='out' then
    update hr_time set departure=clock_timestamp() where person=target and day=a and departure is null;
    if not found then raise exception 'No open attendance today'; end if;
   else
    if coalesce(length(note),0)<3 or (a+(args->>'out')::time) at time zone 'Asia/Kolkata'>now()
     or args->>'out' is null then raise exception 'Provide a reason and completed shift'; end if;
    insert into hr_time(person,day,arrival,departure,correction,corrected_by) values(target,a,(a+(args->>'in')::time) at time zone 'Asia/Kolkata',
      (a+(args->>'out')::time) at time zone 'Asia/Kolkata',note,uid)
    on conflict(person,day) do update set arrival=excluded.arrival,departure=excluded.departure,correction=note,corrected_by=uid;
   end if;
  elsif op='leave' and target=uid then
   if a<today or a<emp.joined or b>emp.last_day or exists(select from hr_leave where person=target and starts<=b and ends>=a and state in ('Pending','Approved'))
    or exists(select from hr_time where person=target and day between a and b)
    then raise exception 'Check employment dates or overlapping attendance and leave'; end if;
   insert into hr_leave(person,starts,ends,kind,reason) values(uid,a,b,args->>'kind',note) returning id into item;
  elsif (op='cancel' and target=uid) or (op in ('accept','decline') and hr and target<>uid) then
   select * into req from hr_leave where id=item and person=target and state='Pending' for update;
   if not found then raise exception 'Request no longer pending'; end if;
   if op='accept' and req.kind='Paid' then
    select coalesce(sum(ends-starts+1),0) into used from hr_leave where person=target and state='Approved' and kind='Paid'
     and extract(year from starts)=extract(year from req.starts);
    if used+(req.ends-req.starts)+1>emp.paid_days then raise exception 'Paid leave allowance exceeded'; end if;
   end if;
   if op='decline' and coalesce(length(note),0)<3 then raise exception 'Reason required'; end if;
   update hr_leave set state=case op when 'cancel' then 'Cancelled' when 'accept' then 'Approved' else 'Declined' end,
    reviewer=uid,response=note,reviewed_at=now() where id=item;
  elsif op in ('preview','submit') and hr and target<>uid then
   if lastdate>=today or lastdate<emp.joined or mo>emp.last_day or additions<0 or cuts<0 or additions>=1000000000 or cuts>=1000000000
    then raise exception 'Choose a completed employment month and valid amounts'; end if;
   if exists(select from hr_leave where person=target and starts<=lastdate and ends>=mo and state='Pending')
    or exists(select from hr_time where person=target and day between mo and lastdate and departure is null)
    then raise exception 'Resolve pending leave and incomplete shifts first'; end if;
   select coalesce(sum(least(ends,lastdate)-greatest(starts,mo)+1),0) into lost from hr_leave
    where person=target and kind='Unpaid' and state='Approved' and starts<=lastdate and ends>=mo;
   days:=least(emp.last_day,lastdate)-greatest(emp.joined,mo)+1-lost;
   select coalesce((select amount from hr_rates where person=target and effective<=mo order by effective desc limit 1),emp.salary) into monthly;
   select coalesce((select department from hr_roster where person=target and effective<=lastdate order by effective desc limit 1),
    (select min(p.department) from work_members m join work_positions p on p.id=m.position_id where m.person=target and m.revoked_at is null having count(distinct p.department)=1),'Unallocated') into unit;
   if exists(select from hr_pay where person=target and state='Submitted') then raise exception 'Resolve existing submission first'; end if;
   if exists(select from hr_pay where person=target and state='Approved' and period>=mo) then raise exception 'Prepare payroll in chronological order'; end if;
   with differences as (
    select p.period,round(coalesce((select amount from hr_rates where person=target and effective<=p.period order by effective desc limit 1),emp.salary)
      *p.payable_days/((p.period+interval '1 month')::date-p.period),2)-p.earned-
      coalesce((select sum((entry->>'delta')::numeric) from hr_pay z cross join lateral jsonb_array_elements(z.breakdown->'changes') entry
       where z.person=target and z.state='Approved' and (entry->>'period')::date=p.period),0) delta
    from hr_pay p where p.person=target and p.state='Approved' and p.period<mo)
   select coalesce(sum(delta),0),coalesce(jsonb_agg(d order by period),'[]') into arrears,changes from differences d where delta<>0;
   if arrears<0 then raise exception 'Negative salary corrections require a separate policy review'; end if;
   foreach keyname in array array['pf','esi','pt','tds'] loop
    val:=coalesce((args->>keyname)::numeric(12,2),0);
    if val<0 or val>=1000000000 then raise exception 'Invalid manual deduction'; end if;
    manual:=manual||jsonb_build_object(keyname,val);cuts:=cuts+val;
   end loop;
   base:=round(monthly*days/(lastdate-mo+1),2);
   select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'metric',metric,'ends',ends,'amount',bonus) order by g.id),'[]'),
    coalesce(sum(bonus),0) into rewards,total from team_goals g join work_members m on m.id=g.member_id
    where m.person=target and g.decision='Approved' and g.ends<=lastdate and not exists(select from hr_rewards where goal=g.id);
   snapshot:=jsonb_build_object('salary',monthly,'arrears',arrears,'changes',changes,'department',unit,'manual',manual,'other',coalesce((args->>'deductions')::numeric(12,2),0),'days',days,'unpaid',lost,'earned',base,'incentives',rewards,
    'bonus',total,'net',base+arrears+total+additions-cuts,'extra',additions,'deductions',cuts,
    'attendance',(select count(*) from hr_time where person=target and day between mo and lastdate));
   if op='preview' then return snapshot; end if;
   if snapshot is distinct from args->'preview' or base+arrears+total+additions<cuts then raise exception 'Review updated amounts before submitting'; end if;
   insert into hr_pay(person,period,employee,code,salary,payable_days,unpaid,earned,extra,deductions,incentive,net,basis,preparer,breakdown)
   values(target,mo,emp.employee,emp.code,monthly,days,lost,base,additions,cuts,total,base+arrears+total+additions-cuts,note,uid,snapshot)
   returning id into item;
   insert into hr_rewards select (v->>'id')::uuid,item from jsonb_array_elements(rewards)v;
  elsif op in ('approve','return') and fin and target<>uid and coalesce(length(note),0)>=3 then
   update hr_pay set state=case op when 'approve' then 'Approved' else 'Returned' end,reviewer=uid,response=note,reviewed_at=now()
    where id=item and person=target and preparer<>uid and state='Submitted' and period=mo and net=(args->>'net')::numeric;
   if not found then raise exception 'Independent Finance review of a pending salary required'; end if;
   if op='return' then delete from hr_rewards where payroll=item; end if;
  else raise exception 'Not permitted or missing reason'; end if;
 end if;
 insert into audit_logs(actor_id,action,entity_type,entity_id,after_data)
 values(uid,'HR_'||upper(op),'hr',coalesce(item,target)::text,jsonb_build_object('person',target,'date',coalesce(a,today),'month',mo));
 return jsonb_build_object('id',item);
end $$;
revoke all on function public.people_workspace(text,jsonb) from public,anon;
grant execute on function public.people_workspace(text,jsonb) to authenticated;
