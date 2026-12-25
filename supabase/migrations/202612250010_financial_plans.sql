-- Management planning only. No postings to financial journals.
create table public.company_plans(
 id uuid primary key default gen_random_uuid(),
 title text not null check(length(title) between 2 and 80), starts date not null,
 assumptions jsonb not null, creator uuid not null references auth.users,
 created timestamptz not null default now(), parent uuid references company_plans,
 state text not null default 'Proposed' check(state in ('Proposed','Approved','Returned','Superseded')),
 reviewer uuid references auth.users, reviewed timestamptz, reason text check(length(reason) between 3 and 300),
 check(reviewer<>creator)
);
create unique index approved_company_plan on company_plans(starts) where state='Approved';
alter table company_plans enable row level security;
revoke all on company_plans from public,anon,authenticated;
create function public.planning_workspace(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 ctx jsonb:=staff_workspace('session');uid uuid:=auth.uid();
 today date:=(now() at time zone 'Asia/Kolkata')::date;
 period date:=date_trunc('month',coalesce((args->>'month')::date,today)::timestamp)::date;
 plan_id uuid:=(args->>'id')::uuid; parent_id uuid:=(args->>'parent')::uuid;
 cfg jsonb:=args->'model';k text;v numeric;line jsonb;r company_plans%rowtype;
begin
 if not coalesce((ctx->>'super')::boolean,false) and not exists(
  select from jsonb_array_elements(ctx->'assignments') a where a->>'id'=args->>'scope'
    and a->>'department'='Finance' and a->>'level' in ('manager','executive'))
 then raise exception 'Finance management access required'; end if;
 if period not between today-interval '5 years' and today+interval '3 years' then raise exception 'Choose a valid planning month'; end if;
 if op='board' then
  return jsonb_build_object('today',today,'month',period,
   'history',company_results('month',jsonb_build_object('month',period,'scope',args->>'scope'))->'history',
   'plans',(select jsonb_agg(to_jsonb(p)||jsonb_build_object('mine',creator=uid) order by created desc)
    from company_plans p where starts=period));
 elsif op='propose' then
  if jsonb_typeof(cfg) is distinct from 'object' or length(cfg::text)>12000 or
    jsonb_typeof(cfg->'months') is distinct from 'array' or jsonb_array_length(cfg->'months')<>12 then raise exception 'Provide 12 budget months';end if;
  foreach k in array array['lunch','dinner','fee','both','lunchOnly','variable','subscribers','adds','churn','cash','reserve','days','retain'] loop
   if jsonb_typeof(cfg->k) is distinct from 'number' then raise exception 'Missing input: %',k;end if;
   v:=(cfg->>k)::numeric;
   if v<0 or v>1000000000 or v<>round(v,2)
    or (k in ('fee','both','lunchOnly','churn','retain') and v>100)
    or (k in ('subscribers','adds','days') and v<>trunc(v))
    or (k='days' and v not between 1 and 31)
    or (k in ('subscribers','adds') and v>10000000)
    or (k in ('lunch','dinner','variable') and v>100000)
   then raise exception 'Invalid input: %',k;end if;
  end loop;
  if (cfg->>'both')::numeric+(cfg->>'lunchOnly')::numeric>100 then raise exception 'Invalid plan mix';end if;
  for line in select value from jsonb_array_elements(cfg->'months') loop
   foreach k in array array['payroll','ads','overhead','inflow','outflow'] loop
    if jsonb_typeof(line->k) is distinct from 'number' or (line->>k)::numeric not between 0 and 1000000000
     or round((line->>k)::numeric,2)<>(line->>k)::numeric then raise exception 'Invalid budget amount';end if;
   end loop;
  end loop;
  if parent_id is not null and not exists(select from company_plans where id=parent_id and starts=period) then raise exception 'Invalid source plan'; end if;
  insert into company_plans(title,starts,assumptions,creator,parent) values(trim(args->>'title'),period,cfg,uid,parent_id) returning id into plan_id;
 elsif op in ('Approved','Returned') then
  perform pg_advisory_xact_lock(42041,period-date '2000-01-01');
  select * into r from company_plans where id=plan_id and starts=period and creator<>uid and state='Proposed' for update;
  if not found or coalesce(length(trim(args->>'reason')),0)<3 then raise exception 'Independent reviewer and decision note required'; end if;
  if op='Approved' then
   if (select id from company_plans where starts=period and state='Approved') is distinct from (args->>'previous')::uuid then raise exception 'Approved plan changed. Refresh first'; end if;
   update company_plans set state='Superseded' where starts=period and state='Approved';
  end if;
  update company_plans set state=op,reviewer=uid,reviewed=now(),reason=trim(args->>'reason') where id=plan_id;
 else raise exception 'Unknown plan action';end if;
 insert into audit_logs(actor_id,action,entity_type,entity_id) values(uid,'PLAN_'||upper(op),'company_plan',plan_id::text);
 return jsonb_build_object('id',plan_id);
end $$;
revoke all on function public.planning_workspace(text,jsonb) from public,anon;
grant execute on function public.planning_workspace(text,jsonb) to authenticated;
