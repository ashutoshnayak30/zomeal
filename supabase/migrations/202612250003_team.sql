-- Department-scoped messages and calendar targets. No payroll writes.
create table public.team_goals(
 id uuid primary key default gen_random_uuid(), member_id uuid not null references work_members,
 metric text not null check(metric in ('Tasks','Calls','Connected','Follow-ups','Conversions')),
 cadence text not null check(cadence in ('Daily','Weekly','Monthly')),
 starts date not null, ends date not null, quota int not null check(quota between 1 and 1000000),
 bonus int not null check(bonus between 0 and 1000000), creator uuid not null,
 decision text check(decision in ('Approved','Declined')), reviewer uuid, reviewed_at timestamptz,
 reason text check(length(reason)<=300), final_count int,
 unique(member_id,metric,cadence,starts)
);
create table public.team_posts(
 id uuid primary key default gen_random_uuid(), department text references work_departments,
 task uuid references work_tasks, recipient uuid references work_members,
 author uuid not null, sender text not null, body text not null check(length(trim(body)) between 1 and 800),
 posted timestamptz not null default clock_timestamp()
);
create index team_feed on team_posts(department,posted desc);
create table public.team_reads(
 post uuid references team_posts, reader uuid, seen timestamptz default now(), primary key(post,reader)
);
alter table team_goals enable row level security;
alter table team_posts enable row level security;
alter table team_reads enable row level security;
revoke all on team_posts,team_goals,team_reads from public,anon,authenticated;

create function public.team_task_notice() returns trigger language plpgsql security definer
set search_path=pg_catalog,public,pg_temp as $$
begin
 insert into team_posts(department,task,author,sender,body)
 select p.department,new.id,auth.uid(),'Work desk',case when tg_op='INSERT' then 'Task assigned'
 when old.member_id<>new.member_id then 'Task reassigned' else 'Status: '||new.status end
 from work_members m join work_positions p on p.id=m.position_id where m.id=new.member_id;
 return new;
end $$;
create trigger team_task_notice after insert or update on work_tasks for each row execute function team_task_notice();

create view public.team_scores as
select g.*,coalesce(final_count,case when metric='Tasks' then
 (select count(*) from work_tasks t where t.member_id=g.member_id and t.status='Done'
 and (t.updated_at at time zone 'Asia/Kolkata')::date between starts and ends)
 else (select count(*) from crm_events e where e.member_id=g.member_id
 and e.occurred_at>=starts::timestamp at time zone 'Asia/Kolkata'
 and e.occurred_at<(ends+1)::timestamp at time zone 'Asia/Kolkata'
 and case metric when 'Calls' then kind='call'
 when 'Connected' then kind='call' and result not in ('Busy','No answer','Wrong number')
 when 'Follow-ups' then completed_followup when 'Conversions' then kind='approve' end) end) as actual
from team_goals g;
revoke all on team_scores from public,anon,authenticated;

create function public.team_workspace(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 ctx jsonb:=staff_workspace('session'); boss boolean:=(ctx->>'super')::boolean;
 manager boolean:=boss; uid uuid:=auth.uid(); sid uuid:=(args->>'scope')::uuid;
 dept text:=args->>'department'; dest uuid:=(args->>'member')::uuid; item uuid:=(args->>'id')::uuid;
 today date:=(now() at time zone 'Asia/Kolkata')::date;
 dt date:=coalesce((args->>'day')::date,today); firstday date; lastday date;
 label text:=args->>'cadence'; msg text:=trim(args->>'body'); person_id uuid; who text:='Super Admin';
 score team_scores%rowtype; data jsonb;
begin
 if not exists(select from work_departments where name=dept) then raise exception 'Unknown department'; end if;
 if not boss then
  select p.level in ('manager','executive'),m.email into manager,who from work_members m join work_positions p on p.id=m.position_id
  where m.id=sid and m.person=uid and p.department=dept and m.revoked_at is null
  and exists(select from jsonb_array_elements(ctx->'assignments') a where a->>'id'=sid::text) for share of m;
  if not found then raise exception 'Access denied'; end if;
 else sid:=null; end if;

 if op in ('board','ack') then
  with visible as materialized (
   select x.*,t.title from team_posts x left join work_tasks t on t.id=x.task
   where (x.department=dept or x.department is null)
   and (x.task is null or manager or t.member_id=sid)
   and (x.recipient is null or x.recipient=sid or manager)
   and (op='board' or x.id=item)
  ), marked as (
   insert into team_reads(post,reader) select id,uid from visible where op='ack' on conflict do nothing
  )
  select jsonb_build_object('posts',(select jsonb_agg(v) from (
   select x.id,x.title,x.task,x.sender,x.posted,x.body,x.department,x.recipient,
    exists(select from team_reads where post=x.id and reader=uid) as seen,
    case when manager and (x.department is not null or boss) then
     (select count(*) from team_reads where post=x.id) end as acknowledgements
   from visible x order by x.posted desc limit 50 offset greatest(0,coalesce((args->>'page')::int,0))*50)v),
   'unread',(select count(*) from visible x where not exists(select from team_reads where post=x.id and reader=uid)),
   'total',(select count(*) from visible),
   'goals',(select jsonb_agg(g order by g.ends,g.metric) from team_scores g join work_members m on m.id=g.member_id
    join work_positions p on p.id=m.position_id where p.department=dept and (manager or m.id=sid)
    and (dt between g.starts and g.ends or (args->>'pending'='yes' and g.ends<today and g.bonus>0 and g.decision is null and g.actual>=g.quota)))
  ) into data;
  return data;
 elsif op='comment' then
  perform 1 from work_tasks t join work_members m on t.member_id=m.id join work_positions p on p.id=m.position_id
    where t.id=item and p.department=dept and (manager or m.id=sid) for share of t;
  if not found then raise exception 'Task unavailable'; end if;
  insert into team_posts(department,task,author,sender,body) values(dept,item,uid,who,msg);
 elsif op='announce' and manager then
  insert into team_posts(department,author,sender,body) values(case when boss and args->>'all'='yes' then null else dept end,uid,who,msg);
 elsif op='set' and manager then
  select m.person into person_id from work_members m join work_positions p on p.id=m.position_id
   where m.id=dest and p.department=dept and m.revoked_at is null and m.person<>uid for share of m;
  if not found then raise exception 'Select another active employee'; end if;
  if dept not in ('Sales','Telecalling') and args->>'metric'<>'Tasks' then raise exception 'CRM metric unavailable'; end if;
  firstday:=case label when 'Daily' then dt when 'Weekly' then date_trunc('week',dt::timestamp)::date
    when 'Monthly' then date_trunc('month',dt::timestamp)::date end;
  lastday:=case label when 'Daily' then dt when 'Weekly' then firstday+6 when 'Monthly' then (firstday+interval '1 month')::date-1 end;
  if lastday<today then raise exception 'Period already ended'; end if;
  insert into team_goals(member_id,metric,cadence,starts,ends,quota,bonus,creator)
   values(dest,args->>'metric',label,firstday,lastday,(args->>'quota')::int,(args->>'bonus')::int,uid) returning id into item;
  msg:=format('%s target: %s %s • %s to %s • ₹%s potential incentive',label,args->>'quota',args->>'metric',firstday,lastday,args->>'bonus');
 elsif op in ('Approved','Declined') and manager then
  select g.* into score from team_scores g join work_members m on m.id=g.member_id join work_positions p on p.id=m.position_id
   where g.id=item and p.department=dept and m.person<>uid and g.creator<>uid and g.ends<today
    and g.actual>=g.quota and g.bonus>0 and g.decision is null;
  if not found or coalesce(length(msg),0)<3 then raise exception 'Requires a completed, achieved period, independent reviewer and reason'; end if;
  update team_goals set decision=op,reviewer=uid,reviewed_at=now(),reason=msg,final_count=score.actual where id=item and decision is null;
  if not found then raise exception 'Already reviewed'; end if;
  dest:=score.member_id;
  msg:=format('%s %s incentive • %s • ₹%s • %s: %s',score.cadence,score.metric,score.starts,score.bonus,op,msg);
 else raise exception 'Not permitted'; end if;
 if op in ('set','Approved','Declined') then
  insert into team_posts(department,recipient,author,sender,body) values(dept,dest,uid,who,msg);
  insert into audit_logs(actor_id,action,entity_type,entity_id) values(uid,'TEAM_'||upper(op),'team_goal',item::text);
 end if;
 return jsonb_build_object('id',item);
exception when unique_violation then raise exception 'This target already exists';
end $$;
revoke all on function public.team_workspace(text,jsonb) from public,anon;
grant execute on function public.team_workspace(text,jsonb) to authenticated;
