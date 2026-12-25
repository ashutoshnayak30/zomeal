-- Sales and Telecalling share a pipeline, not unrestricted contact lists.
create table public.crm_leads(
 id uuid primary key default gen_random_uuid(),
 department text not null references work_departments check(department in ('Sales','Telecalling')),
 owner_id uuid references work_members, name text not null check(length(name) between 2 and 100),
 phone text not null unique check(phone ~ '^[6-9][0-9]{9}$'),
 area text not null check(length(area) between 2 and 80),
 source text not null check(length(source) between 1 and 60),
 segment text not null check(segment in ('Kitchen','Customer','Corporate')),
 stage text not null default 'New' check(stage in ('New','Follow-up','Interested','Qualified','Review','Won','Lost','Do not call')),
 next_at timestamptz, version int not null default 1, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), submitted_by uuid references auth.users,
 check(stage not in ('Won','Review','Lost','Do not call') or next_at is null)
);
create index crm_queue on public.crm_leads(department,owner_id,next_at);
create table public.crm_events(
 id bigint generated always as identity primary key, lead_id uuid not null references crm_leads,
 department text not null, member_id uuid references work_members, actor uuid not null,
 kind text not null, result text not null, note text not null check(length(note)<=600),
 next_at timestamptz, occurred_at timestamptz not null default now(), completed_followup boolean not null default false
);
create index crm_timeline on public.crm_events(lead_id,id desc);
create index crm_daily on public.crm_events(department,occurred_at,member_id);
alter table public.crm_leads enable row level security;
alter table public.crm_events enable row level security;
revoke all on public.crm_leads, public.crm_events from public,anon,authenticated;

create function public.sales_workspace(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 ctx jsonb:=public.staff_workspace('session'); boss boolean:=(ctx->>'super')::boolean;
 uid uuid:=auth.uid(); sid uuid:=(args->>'scope')::uuid; dept text:=args->>'department';
 manager boolean:=boss; dest uuid:=(args->>'owner')::uuid; assigned uuid; rec crm_leads%rowtype;
 note_text text:=trim(coalesce(args->>'note','')); outcome text:=args->>'result';
 when_next timestamptz:=(args->>'next')::timestamptz; new_stage text;
 report_day date:=coalesce((args->>'day')::date,(now() at time zone 'Asia/Kolkata')::date);
 start_at timestamptz:=report_day::timestamp at time zone 'Asia/Kolkata';
 q text:=lower(trim(coalesce(args->>'query',''))); pg integer:=coalesce((args->>'page')::int,0);
 resp jsonb; followup boolean:=false; other text; n int:=0; pair jsonb; num text;
begin
 if dept is null or dept not in ('Sales','Telecalling') then raise exception 'Invalid department'; end if;
 if not boss then
  select p.level in ('manager','executive') into manager from work_members m join work_positions p on p.id=m.position_id
   where m.id=sid and m.person=uid and m.revoked_at is null and p.department=dept
    and exists(select from jsonb_array_elements(ctx->'assignments') a where a->>'id'=m.id::text)
    for share of m;
  if not found then raise exception 'Department access denied'; end if;
 else sid:=null;
 end if;
 if op='list' then
  if pg not between 0 and 100000 or length(q)>100 then raise exception 'Invalid filters'; end if;
  with scoped as materialized (
   select l.* from crm_leads l where department=dept and (manager or l.owner_id=sid)
  ), filtered as materialized (
   select * from scoped l where (coalesce(args->>'stage','')='' or l.stage=args->>'stage')
    and (dest is null or l.owner_id=dest) and (q='' or strpos(lower(concat_ws(' ',l.name,l.area,l.phone,l.source)),q)>0)
    and case args->>'queue' when 'due' then next_at<=now()
     when 'today' then next_at>=start_at and next_at<start_at+interval '24 hours'
     when 'unassigned' then owner_id is null or exists(select from work_members m where m.id=l.owner_id and revoked_at is not null)
     else true end
  ), metrics as (
   select member_id,count(*) filter(where kind='call') calls,
    count(distinct lead_id) filter(where kind='call') unique_leads,
    count(*) filter(where kind='call' and result not in ('Busy','No answer','Wrong number')) connected,
    count(*) filter(where completed_followup) followed,
    count(*) filter(where kind='approve') wins
   from crm_events where department=dept and occurred_at>=start_at and occurred_at<start_at+interval '24 hours'
   and (manager or member_id=sid) group by member_id
  ), pending as (
   select owner_id,count(*) filter(where next_at<=now()) due,
    count(*) filter(where stage not in ('Won','Lost','Do not call')) open_count
   from scoped group by owner_id
  )
  select jsonb_build_object('manager',manager,'day',report_day,'total',(select count(*) from filtered),
   'unassigned',(select count(*) from scoped where owner_id is null or exists(select from work_members m where m.id=owner_id and revoked_at is not null)),
   'people',(select jsonb_agg(jsonb_build_object('id',m.id,'email',m.email,'active',m.revoked_at is null,
    'calls',a.calls,'connected',a.connected,'unique_leads',a.unique_leads,'followed',a.followed,'wins',a.wins,
    'due',b.due,'open',b.open_count) order by m.email) from work_members m join work_positions p on p.id=m.position_id
    left join metrics a on a.member_id=m.id left join pending b on b.owner_id=m.id
    where p.department=dept and m.person is not null and (manager or m.id=sid)
     and (m.revoked_at is null or a.member_id is not null or b.owner_id is not null)),
   'rows',(select jsonb_agg(to_jsonb(t) order by next_at nulls last,updated_at desc,id) from
    (select id,name,area,source,segment,stage,owner_id,next_at,version,created_at,updated_at,
     case when stage='Do not call' then '••••••'||right(phone,4) else phone end phone
     from filtered order by next_at nulls last,updated_at desc,id limit 30 offset pg*30)t))
  into resp;
  return resp;
 end if;
 if op in ('create','assign','handoff') then
  if not manager then raise exception 'Manager required'; end if;
  if dest is not null and op<>'handoff' then
   perform 1 from work_members m join work_positions p on p.id=m.position_id join profiles u on u.id=m.person
    where m.id=dest and p.department=dept and m.revoked_at is null and u.is_active for share of m;
   if not found then raise exception 'Choose active staff in your department'; end if;
  end if;
  if op='create' then
   if args->>'permission' is distinct from 'yes' then raise exception 'Confirm permission to contact'; end if;
   note_text:='Contact permission confirmed';
   num:=regexp_replace(args->>'phone','[ ()+-]','','g');
   if length(num)=12 and left(num,2)='91' then num:=right(num,10); end if;
   insert into crm_leads(department,owner_id,name,phone,area,source,segment)
    values(dept,dest,trim(args->>'name'),num,trim(args->>'area'),trim(args->>'source'),args->>'segment')
    on conflict(phone) do nothing returning * into rec;
   if not found then raise exception 'Number already registered. Check for duplicates or an opt-out.'; end if;
   outcome:='Created';
  elsif op='assign' then
   if dest is null or jsonb_typeof(args->'items') is distinct from 'array' or jsonb_array_length(args->'items') not between 1 and 30 then raise exception 'Choose 1–30 leads and an owner'; end if;
   for pair in select value from jsonb_array_elements(args->'items') order by value->>'id' loop
    update crm_leads set owner_id=dest,version=version+1,updated_at=now()
     where id=(pair->>'id')::uuid and department=dept and version=(pair->>'version')::int
     and stage not in ('Review','Won','Lost','Do not call') returning * into rec;
    if not found then raise exception 'Assignment changed or unavailable. Refresh the list.'; end if;
    insert into crm_events(lead_id,department,member_id,actor,kind,result,note,next_at)
     values(rec.id,dept,dest,uid,op,'Assigned',note_text,rec.next_at);
    n:=n+1;
   end loop;
   return jsonb_build_object('assigned',n);
  end if;
 end if;
 if op<>'create' then
  select * into rec from crm_leads where id=(args->>'id')::uuid and department=dept
   and (manager or owner_id=sid) for update;
  if not found then raise exception 'Lead unavailable'; end if;
  if op='history' then
   return jsonb_build_object('items',(select jsonb_agg(t order by id desc) from
    (select id,occurred_at,kind,result,note,next_at,member_id from crm_events
     where lead_id=rec.id and department=dept order by id desc limit 100)t));
  end if;
  if rec.version is distinct from (args->>'version')::int or rec.stage in ('Won','Do not call') then raise exception 'Closed or stale lead. Refresh.'; end if;
  if op='call' and rec.stage not in ('Review','Lost') and rec.owner_id=sid then
   if outcome='Do not call' then new_stage:='Do not call';
   elsif outcome in ('Not interested','Wrong number') then new_stage:='Lost';
   elsif outcome in ('Busy','No answer','Callback','Interested','Qualified') then
    new_stage:=case when outcome in ('Interested','Qualified') then outcome
      when rec.stage in ('Interested','Qualified') then rec.stage else 'Follow-up' end;
    if when_next is null or when_next<=now() then raise exception 'Schedule a future follow-up in IST'; end if;
   else raise exception 'Invalid outcome'; end if;
   followup:=rec.next_at is not null;
  elsif op='submit' and rec.stage in ('Qualified','Interested') and rec.owner_id=sid then
   new_stage:='Review';outcome:='Conversion submitted';
  elsif op in ('approve','return') and manager and rec.stage='Review' and rec.submitted_by<>uid then
   new_stage:=case when op='approve' then 'Won' else 'Qualified' end;
   outcome:=case when op='approve' then 'Verified conversion' else 'Returned for follow-up' end;
   if op='return' and (when_next is null or when_next<=now()) then raise exception 'Schedule a follow-up'; end if;
  elsif op='handoff' and manager and dept='Telecalling' and rec.stage='Qualified' then
   other:='Sales';new_stage:='Qualified';outcome:='Transferred to Sales';when_next:=rec.next_at;
  elsif op='stop' then
   new_stage:='Do not call';outcome:='Contact suppressed';
  else raise exception 'Action not permitted'; end if;
  if op not in ('call','stop') and length(note_text)<3 then raise exception 'Add a reason or conversion evidence ID'; end if;
  update crm_leads set stage=new_stage,version=version+1,updated_at=now(),
   next_at=case when new_stage in ('Follow-up','Interested','Qualified') then when_next end,
   department=coalesce(other,dept),owner_id=case when other is null then owner_id end,
   submitted_by=case when op='submit' then uid when new_stage='Won' then submitted_by end
   where id=rec.id returning * into rec;
  if other is not null then
   insert into crm_events(lead_id,department,actor,kind,result,note,next_at)
    values(rec.id,other,uid,'handoff','From Telecalling',note_text,rec.next_at);
  end if;
 end if;
 insert into crm_events(lead_id,department,member_id,actor,kind,result,note,next_at,completed_followup)
  values(rec.id,dept,rec.owner_id,uid,op,outcome,note_text,rec.next_at,followup);
 return jsonb_build_object('id',rec.id,'stage',rec.stage);
end $$;
revoke all on function public.sales_workspace(text,jsonb) from public,anon;
grant execute on function public.sales_workspace(text,jsonb) to authenticated;
