create table public.help_cases(
 id bigint generated always as identity primary key,
 requester uuid not null references profiles, kitchen uuid references providers,
 complaint uuid unique references meal_complaints,
 token uuid, unique(requester,token),
 category text not null, subject text not null check(length(subject) between 3 and 120),
 description text not null check(length(description) between 1 and 2000),
 owner_id uuid references work_members, priority text not null default 'Normal' check(priority in ('Critical','High','Normal')),
 state text not null default 'Open' check(state in ('Open','Working','Waiting','Resolved')),
 created timestamptz not null default now(), touched timestamptz not null default now(),
 first_reply timestamptz, resolved timestamptz, reopened int not null default 0,
 version int not null default 1, rating int check(rating between 1 and 5)
);
create index help_owner on help_cases(owner_id,state);
create index help_mine on help_cases(requester,touched desc);
create table public.help_log(
 seq bigint generated always as identity primary key, ticket bigint not null references help_cases,
 actor uuid not null, event text not null, message text not null check(length(message) between 1 and 2000),
 private boolean not null, sent timestamptz not null default now()
);
create index help_thread on help_log(ticket,seq);
alter table help_cases enable row level security;
alter table help_log enable row level security;
revoke all on help_cases,help_log from public,anon,authenticated;

-- Mirror meal intake only. Evidence and financial decisions stay in meal review.
create function public.help_meal() returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare num bigint;
begin
 if tg_op='INSERT' then
  insert into help_cases(requester,complaint,category,subject,description,priority,created,touched)
   values(new.customer_id,new.id,'Meal',new.issue,new.details,case when new.issue='Food safety' then 'Critical' else 'High' end,new.created_at,new.created_at)
   on conflict(complaint) do nothing;
 elsif new.status<>old.status and new.status in ('REFUNDED','RESOLVED') then
  update help_cases set state='Resolved',resolved=coalesce(resolved,now()),touched=now(),version=version+1
    where complaint=new.id returning id into num;
  if found then insert into help_log(ticket,actor,event,message,private)
   values(num,coalesce(auth.uid(),new.customer_id),'Meal review',new.status,false); end if;
 end if;
 return new;
end $$;
create trigger help_meal_sync after insert or update of status on meal_complaints for each row execute function help_meal();
insert into help_cases(requester,complaint,category,subject,description,priority,created,touched)
 select customer_id,id,'Meal',issue,details,case when issue='Food safety' then 'Critical' else 'High' end,created_at,updated_at
 from meal_complaints where status in ('CALLBACK_REQUESTED','IN_REVIEW') on conflict(complaint) do nothing;

create view public.help_queue as
 select c.*,case when kitchen is null then 'Customer' else 'Partner' end source,
 created+case priority when 'Critical' then interval '2 hours' when 'High' then interval '8 hours' else interval '24 hours' end due,
 round(extract(epoch from (first_reply-created))/60,1) response_min,
 round(extract(epoch from (resolved-created))/60,1) resolution_min
 from help_cases c;
revoke all on help_queue from public,anon,authenticated;

create function public.support_workspace(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 uid uuid:=auth.uid(); mode_name text:=args->>'mode'; desk boolean:=mode_name='Desk';
 sid uuid:=(args->>'scope')::uuid; dest uuid:=(args->>'owner')::uuid;
 kitchen_id uuid:=(args->>'kitchen')::uuid; manager boolean:=false; ctx jsonb;
 num bigint:=(args->>'id')::bigint; msg text:=trim(args->>'message'); cat text:=args->>'category';
 pr text:=args->>'priority'; rec help_cases%rowtype; hidden boolean:=false;
 page_no int:=coalesce((args->>'page')::int,0); resp jsonb; kind text:=op;
begin
 if mode_name is null or mode_name not in ('Customer','Partner','Desk') or not exists(select from profiles where id=uid and is_active) then raise exception 'Active account required'; end if;
 if desk then
  ctx:=staff_workspace('session');
  if (ctx->>'super')::boolean then manager:=true;sid:=null;
  else
   select p.level in ('manager','executive') into manager from work_members m join work_positions p on p.id=m.position_id
    where m.person=uid and m.id=sid and p.department='Customer support' and m.revoked_at is null
     and exists(select from jsonb_array_elements(ctx->'assignments') a where a->>'id'=sid::text) for share of m;
   if not found then raise exception 'Support position required'; end if;
  end if;
 elsif mode_name='Partner' then
  if kitchen_id is null or not coalesce(is_provider_member(kitchen_id),false) then raise exception 'Kitchen unavailable'; end if;
 else kitchen_id:=null; end if;
 if op='create' and not desk then
  if cat is null or cat not in ('Delivery','Food safety','Meal','Subscription','Wallet','Payout','Account','Technical','Other')
   or args->>'token' is null or coalesce(length(msg),0)<10 then raise exception 'Check ticket details'; end if;
  insert into help_cases(requester,kitchen,category,subject,description,token,priority)
   values(uid,kitchen_id,cat,trim(args->>'subject'),msg,(args->>'token')::uuid,
   case when cat='Food safety' then 'Critical' when cat in ('Delivery','Payout','Wallet') then 'High' else 'Normal' end)
   on conflict(requester,token) do nothing returning id into num;
  if not found then select id into num from help_cases where requester=uid and token=(args->>'token')::uuid and kitchen is not distinct from kitchen_id; end if;
  return jsonb_build_object('id',num);
 end if;
 if op='list' then
  if page_no not between 0 and 100000 then raise exception 'Invalid page'; end if;
  with visible as materialized(
    select q.*,m.email assigned,m.revoked_at is not null inactive from help_queue q left join work_members m on m.id=q.owner_id
    where case when desk then manager or q.owner_id=sid else q.requester=uid and q.kitchen is not distinct from kitchen_id end
  ), filtered as (
    select * from visible v where (coalesce(args->>'source','')='' or v.source=args->>'source')
     and (dest is null or v.owner_id=dest) and (coalesce(pr,'')='' or v.priority=pr)
     and strpos(lower(concat_ws(' ',v.id,v.subject,v.category)),lower(coalesce(args->>'query','')))>0
     and case coalesce(args->>'state','') when '' then true when 'Unassigned' then (owner_id is null or inactive) and state<>'Resolved'
      when 'Overdue' then due<now() and state<>'Resolved' else state=args->>'state' end
  )
  select jsonb_build_object('manager',manager,'total',(select count(*) from filtered),
   'people',(select jsonb_agg(jsonb_build_object('id',m.id,'email',m.email,'active',m.revoked_at is null,
    'open',s.pending,'late',s.late,'done',s.done,'first',s.first_min,'resolution',s.avg_min,'rating',s.stars) order by m.email)
    from work_members m join work_positions p on p.id=m.position_id cross join lateral (
    select count(*) filter(where state<>'Resolved') pending,count(*) filter(where state<>'Resolved' and due<now()) late,
     count(resolved) done,round(avg(response_min),1) first_min,round(avg(resolution_min),1) avg_min,round(avg(rating),1) stars from visible where owner_id=m.id)s
    where desk and p.department='Customer support' and m.person is not null and (manager or m.id=sid)),
   'rows',(select jsonb_agg(jsonb_build_object('id',id,'subject',subject,'source',source,'category',category,'state',state,'priority',priority,'due',due,
    'assigned',case when desk then assigned end,'inactive',inactive,'created',created,'resolved',resolved,'resolution',resolution_min,'first',response_min,'late',due<now() and state<>'Resolved'))
    from (select * from filtered order by state='Resolved',case when desk then due end,touched desc,id desc limit 25 offset page_no*25)f))
   into resp;
  return resp;
 end if;
 select * into rec from help_cases c where c.id=num and
  case when desk then manager or c.owner_id=sid else c.requester=uid and c.kitchen is not distinct from kitchen_id end for update;
 if not found then raise exception 'Ticket unavailable'; end if;
 if op='read' then
  return jsonb_build_object('case',(select (to_jsonb(q)-'token'-'requester'-'owner_id'-'kitchen'-'complaint')||
   case when desk then jsonb_build_object('owner',q.owner_id,'account',q.requester,'kitchen',q.kitchen,'complaint',q.complaint) else '{}'::jsonb end from help_queue q where id=num),
   'messages',(select jsonb_agg(jsonb_build_object('event',event,'message',message,'sent',sent,'internal',private,
   'by',case when desk then (select email from auth.users where id=actor) end) order by seq)
   from help_log where ticket=num and (desk or not private)));
 end if;
 if rec.version is distinct from (args->>'version')::int then raise exception 'Ticket changed. Refresh before continuing'; end if;
 if rec.state='Resolved' then
  if not desk and op='rate' and rec.rating is null and (args->>'rating')::int between 1 and 5 then
   rec.rating:=(args->>'rating')::int;msg:=rec.rating||' / 5';
  elsif not desk and op='reopen' then
   rec.state:='Open';rec.resolved:=null;rec.rating:=null;rec.reopened:=rec.reopened+1;
  else raise exception 'Resolved ticket'; end if;
 elsif desk and manager and op='assign' then
  select email into msg from work_members m join work_positions p on p.id=m.position_id
   where m.id=dest and p.department='Customer support' and m.person is not null and m.revoked_at is null for share of m;
  if not found then raise exception 'Select active support staff'; end if;
  rec.owner_id:=dest;hidden:=true;
 elsif desk and manager and op='priority' then
  rec.priority:=pr;msg:=pr||': '||msg;hidden:=true;
 elsif desk and op='note' then hidden:=true;
 elsif desk and op='escalate' then rec.priority:='Critical';hidden:=true;
 elsif desk and op in ('reply','wait','resolve') and rec.owner_id is not null then
  rec.first_reply:=coalesce(rec.first_reply,now());
  rec.state:=case op when 'wait' then 'Waiting' when 'resolve' then 'Resolved' else 'Working' end;
  if op='resolve' then rec.resolved:=now(); end if;
 elsif not desk and op='followup' then rec.state:='Open';
 else raise exception 'Action not permitted. Check assignment'; end if;
 if coalesce(length(msg),0)<3 then raise exception 'Message required'; end if;
 update help_cases set owner_id=rec.owner_id,priority=rec.priority,state=rec.state,first_reply=rec.first_reply,resolved=rec.resolved,
  rating=rec.rating,reopened=rec.reopened,touched=now(),version=version+1 where id=num;
 insert into help_log(ticket,actor,event,message,private) values(num,uid,kind,msg,hidden);
 if desk and not hidden then
  if rec.kitchen is null then
   insert into customer_notifications(customer_id,category,title,message,destination,dedupe_key)
    values(rec.requester,'support','Support ticket #'||num||' · '||rec.state,'Open Profile → Help & support to read the update.','profile','support:'||num||':'||rec.version);
  else
   insert into provider_notifications(provider_id,recipient_user_id,category,title,message,destination,entity_type,entity_id)
    values(rec.kitchen,rec.requester,'ACCOUNT','Support ticket #'||num||' · '||rec.state,'Open Profile → Help & support to read the update.','PROFILE','support_ticket',num::text);
  end if;
 end if;
 return jsonb_build_object('id',num);
end $$;
revoke all on function support_workspace(text,jsonb) from public,anon;
grant execute on function support_workspace(text,jsonb) to authenticated;
