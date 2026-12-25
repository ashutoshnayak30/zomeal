-- Separate work identities. Position names never grant legacy admin roles.
create table public.work_departments (
 name text primary key, categories text[] not null
);
insert into public.work_departments values
 ('Sales',array['Prospecting','Kitchen acquisition','Partnerships','Conversion']),
 ('Telecalling',array['First call','Follow-up','Renewal','Lead handoff']),
 ('Marketing',array['Campaign draft','Banners','Referrals','Campaign review']),
 ('Operations',array['Service areas','Meal readiness','Menu change','Dispatch incident']),
 ('Partner onboarding',array['Document review','Kitchen activation','Catalogue','Partner training']),
 ('Delivery',array['Route coverage','Rider issue','Delay','Delivery dispute']),
 ('Customer support',array['Subscription','Low wallet','Complaint','Refund request']),
 ('Quality & safety',array['Food incident','Inspection','Corrective action','Reopening review']),
 ('Finance',array['Gateway exception','Payout review','Beneficiary check','Cash verification','Advance review','Refund review']),
 ('Treasury',array['Release review','Transfer exception','Payment evidence']),
 ('Accounts',array['Bank match','Reconciliation','Tax records','Month close']),
 ('HR',array['Recruitment','Joining','Attendance','Training','Offboarding']),
 ('Technology',array['Bug','Release','Security incident','Access request']),
 ('Data & analytics',array['Business report','Retention','Data quality']),
 ('Legal & compliance',array['Agreement','Privacy request','Licence review']),
 ('Internal audit',array['Evidence review','Access review','Control exception']),
 ('Leadership',array['Strategy','Department review','Escalation']);
create table public.work_positions(
 id uuid primary key default gen_random_uuid(), department text not null references public.work_departments,
 title text not null check(length(trim(title)) between 2 and 70),
 level text not null check(level in ('staff','manager','executive')),
 unique(department,title)
);
create table public.work_members(
 id uuid primary key default gen_random_uuid(), position_id uuid not null references public.work_positions,
 email text not null, person uuid references auth.users, overview boolean not null default false,
 invited_by uuid not null, invited_at timestamptz not null default now(), revoked_at timestamptz
);
create unique index work_member_slot on public.work_members(email,position_id) where revoked_at is null;
create table public.work_tasks(
 id uuid primary key default gen_random_uuid(), member_id uuid not null references public.work_members,
 category text not null, title text not null check(length(trim(title)) between 2 and 150),
 due date not null, status text not null default 'Open' check(status in ('Open','Working','Blocked','Review','Done')),
 note text not null default '' check(length(note)<=500), created_by uuid not null,
 updated_at timestamptz not null default clock_timestamp(), version int not null default 1
);
create index work_task_owner on public.work_tasks(member_id,status,due);
alter table public.work_departments enable row level security;
alter table public.work_positions enable row level security;
alter table public.work_members enable row level security;
alter table public.work_tasks enable row level security;
revoke all on public.work_departments,public.work_positions,public.work_members,public.work_tasks from public,anon,authenticated;

create function public.staff_workspace(op text, args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 uid uuid:=auth.uid(); boss boolean:=coalesce(public.is_super_administrator(),false);
 mail text; scope_id uuid:=(args->>'scope')::uuid; scope_dept text; lead_role boolean:=false;
 cross_view boolean:=false; dest uuid; item uuid; prev work_tasks%rowtype; requested text:=args->>'status';
 today_ist date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 select lower(u.email) into mail from auth.users u join profiles p on p.id=u.id
 where u.id=uid and u.email_confirmed_at is not null and p.is_active;
 if mail is null then raise exception 'Active verified staff account required'; end if;
 if not boss and exists(select from user_roles where user_id=uid and role in ('ADMIN','FINANCE','OPERATIONS'))
 then raise exception 'Legacy access needs Super Admin review before department sign-in'; end if;
 if op='activate' then
   update work_members set person=uid where email=mail and person is null and revoked_at is null
    and invited_at>now()-interval '24 hours' and not boss;
   if not found then raise exception 'No active invitation for this account'; end if;
   insert into audit_logs(actor_id,action,entity_type,entity_id) values(uid,'WORK_ACTIVATE','work_member',uid::text);
   return jsonb_build_object('activated',true);
 end if;
 if op='session' then
  return jsonb_build_object('super',boss,'assignments',coalesce((select jsonb_agg(jsonb_build_object(
   'id',m.id,'department',p.department,'title',p.title,'level',p.level,'overview',m.overview) order by p.department,p.title)
   from work_members m join work_positions p on p.id=m.position_id
   where m.person=uid and m.email=mail and m.revoked_at is null),'[]'));
 end if;
 if not boss then
  select p.department,p.level in ('manager','executive'),m.overview and p.level in ('manager','executive')
   into scope_dept,lead_role,cross_view from work_members m join work_positions p on p.id=m.position_id
   where m.id=scope_id and m.person=uid and m.email=mail and m.revoked_at is null for share of m;
  if not found then raise exception 'Position unavailable'; end if;
 end if;
 if op='board' then
  return jsonb_build_object('today',today_ist,'department',scope_dept,'manage',boss or lead_role,'super',boss,
   'legacy',(select jsonb_agg(jsonb_build_object('email',u.email,'role',r.role) order by u.email)
    from user_roles r join auth.users u on u.id=r.user_id where boss and r.user_id<>uid
    and r.role in ('ADMIN','OPERATIONS','FINANCE')),
   'departments',(select jsonb_agg(d order by d.name) from work_departments d where boss or d.name=scope_dept),
   'positions',(select jsonb_agg(p order by p.department,p.title) from work_positions p where boss),
   'members',(select jsonb_agg(jsonb_build_object('id',m.id,'email',m.email,'department',p.department,
    'title',p.title,'overview',m.overview,'active',m.person is not null,'expired',m.person is null and m.invited_at<=now()-interval '24 hours',
    'revoked',m.revoked_at is not null,'mine',m.person=uid) order by m.email)
    from work_members m join work_positions p on p.id=m.position_id
    where boss or (p.department=scope_dept and (lead_role or m.id=scope_id))),
   'tasks',(select jsonb_agg(t order by t.due,t.id) from work_tasks t join work_members m on m.id=t.member_id
    join work_positions p on p.id=m.position_id where boss or (p.department=scope_dept and (lead_role or m.id=scope_id))),
   'overview',(select jsonb_agg(x order by x.department) from (
    select d.name department,count(t.id) total,count(*) filter(where t.status='Done') done,
    count(*) filter(where t.status='Blocked') blocked,count(*) filter(where t.due<today_ist and t.status<>'Done') overdue
    from work_departments d left join work_positions p on p.department=d.name left join work_members m on m.position_id=p.id
    left join work_tasks t on t.member_id=m.id where boss or cross_view group by d.name)x));
 end if;
 if op='position' and boss then
  insert into work_positions(department,title,level) values(args->>'department',trim(args->>'title'),args->>'level') returning id into item;
 elsif op='invite' and boss then
  if lower(trim(args->>'email'))=mail or trim(args->>'email') !~ '^[^ @]+@[^ @]+[.][^ @]+$' then raise exception 'Choose a different valid staff email'; end if;
  if exists(select from auth.users u join user_roles r on r.user_id=u.id where lower(u.email)=lower(trim(args->>'email')) and r.role in ('ADMIN','FINANCE','OPERATIONS'))
   then raise exception 'Review existing broad roles first'; end if;
  insert into work_members(position_id,email,overview,invited_by)
   select id,lower(trim(args->>'email')),coalesce((args->>'overview')::boolean,false),uid from work_positions
   where id=(args->>'position')::uuid and (level<>'staff' or not coalesce((args->>'overview')::boolean,false))
   returning id into item;
  if item is null then raise exception 'All-department reporting requires a manager or executive position'; end if;
 elsif op='revoke' and boss then
  update work_members set revoked_at=now() where id=(args->>'member')::uuid and revoked_at is null returning id into item;
  if not found then raise exception 'Already revoked'; end if;
 elsif op in ('create','assign') and (boss or lead_role) then
  select m.id into dest from work_members m join work_positions p on p.id=m.position_id
   join work_departments d on d.name=p.department where m.id=(args->>'member')::uuid
   and m.person is not null and m.revoked_at is null and (boss or p.department=scope_dept)
   and (op='assign' or args->>'category'=any(d.categories)) for share of m;
  if dest is null then raise exception 'Invalid assignee or category'; end if;
  if op='create' then
   insert into work_tasks(member_id,title,category,due,created_by)
    values(dest,trim(args->>'title'),args->>'category',(args->>'due')::date,uid) returning id into item;
  else
   update work_tasks t set member_id=dest,version=version+1,updated_at=clock_timestamp(),status='Open'
    where t.id=(args->>'id')::uuid and version=(args->>'version')::int and status<>'Done'
    and (select p.department from work_members m join work_positions p on p.id=m.position_id where m.id=t.member_id)
    =(select p.department from work_members m join work_positions p on p.id=m.position_id where m.id=dest)
    returning id into item;
   if not found then raise exception 'Cannot reassign. Refresh and check scope.'; end if;
  end if;
 elsif op='update' then
  select t.* into prev from work_tasks t join work_members m on m.id=t.member_id join work_positions p on p.id=m.position_id
   where t.id=(args->>'id')::uuid and t.version=(args->>'version')::int
   and (boss or (p.department=scope_dept and (lead_role or m.id=scope_id))) for update of t;
  if not found or prev.status='Done' then raise exception 'Refresh to check task access or status'; end if;
  if requested='Done' and (not (boss or lead_role) or prev.status<>'Review' or
   exists(select from work_members where id=prev.member_id and person=uid)) then raise exception 'Independent manager review required'; end if;
  if requested in ('Blocked','Review') and coalesce(trim(args->>'note'),'')='' then raise exception 'Add evidence or blocker'; end if;
  update work_tasks set status=requested,note=coalesce(trim(args->>'note'),''),updated_at=clock_timestamp(),version=version+1
   where id=prev.id returning id into item;
 else raise exception 'Action denied'; end if;
 insert into audit_logs(actor_id,action,entity_type,entity_id,after_data)
 values(uid,'WORK_'||upper(op),'department_work',item::text,jsonb_build_object('status',requested,'assignee',dest,'scope',scope_id,'overview',args->>'overview'));
 return jsonb_build_object('id',item);
end $$;
revoke all on function public.staff_workspace(text,jsonb) from public,anon;
grant execute on function public.staff_workspace(text,jsonb) to authenticated;
