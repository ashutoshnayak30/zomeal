-- Private planning data, never a source of cash postings or issued shares.
create table public.raise_rounds(
 id uuid primary key default gen_random_uuid(),
 title text not null check(length(title) between 2 and 80),
 plan uuid not null references company_plans, target numeric(15,2) not null check(target>0 and target<1000000000000),
 low numeric(15,2) not null, base numeric(15,2) not null, high numeric(15,2) not null,
 check(low>0 and low<=base and base<=high and high<1000000000000),
 founder_pct numeric(5,2) not null check(founder_pct between 0 and 100),
 pool_pct numeric(5,2) not null check(pool_pct between 0 and 100 and pool_pct+founder_pct<=100),
 allocation jsonb not null, creator uuid not null references auth.users, created timestamptz default now()
);
create table public.raise_items(
 id uuid primary key default gen_random_uuid(),round_id uuid not null references raise_rounds,
 kind text not null check(kind in ('Milestone','Investor')),
 label text not null check(length(label) between 2 and 110),
 owner_name text not null check(length(owner_name) between 2 and 70),
 due date not null check(isfinite(due)),stage text not null,
 goal numeric(15,2) not null check(goal>0 and goal<1000000000000),
 actual numeric(15,2) not null check(actual>=0 and actual<1000000000000),
 unit text not null check(length(unit) between 1 and 30),
 version int not null default 1, updated timestamptz not null default now(),
 check((kind='Milestone' and stage in ('Active','Blocked','Achieved') and (stage<>'Achieved' or actual>=goal))
  or (kind='Investor' and stage in ('Prospect','Meeting','Diligence','Committed','Received','Passed')
    and actual<=goal and (actual=0 or stage in ('Received','Committed')) and (stage<>'Received' or actual=goal))),
 unique(round_id,kind,label)
);
alter table raise_rounds enable row level security;
alter table raise_items enable row level security;
revoke all on raise_rounds,raise_items from public,anon,authenticated;
create function public.investor_workspace(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 ctx jsonb:=staff_workspace('session');rid uuid:=(args->>'round')::uuid;
 item uuid:=(args->>'id')::uuid;pid uuid:=(args->>'plan')::uuid;
 today date:=(now() at time zone 'Asia/Kolkata')::date;
 mo date:=date_trunc('month',coalesce((args->>'month')::date,today)::timestamp)::date;
 total numeric:=0;k text;amount numeric;alloc jsonb:='{}';prior jsonb;
begin
 if (ctx->>'super')::boolean is not true then raise exception 'Super Admin required';end if;
 if op='board' then
  if mo not between today-interval '3 years' and today then raise exception 'Choose a reporting month within the past three years';end if;
  if rid is null then select id into rid from raise_rounds order by created desc limit 1;end if;
  return jsonb_build_object('today',today,'month',mo,
    'plans',(select jsonb_agg(jsonb_build_object('id',id,'title',title,'starts',starts,'assumptions',assumptions) order by starts desc)
      from company_plans where state='Approved'),
    'rounds',(select jsonb_agg(jsonb_build_object('id',id,'title',title) order by created desc) from raise_rounds),
    'round',(select to_jsonb(r)||jsonb_build_object('model',p.assumptions,'starts',p.starts,'plan_title',p.title,'plan_state',p.state)
       from raise_rounds r join company_plans p on p.id=r.plan where r.id=rid),
    'items',(select jsonb_agg(t order by due) from raise_items t where round_id=rid),
    'history',company_results('month',jsonb_build_object('month',mo))->'history',
    'activity',ceo_command('month',jsonb_build_object('month',mo))->'history');
 elsif op='create' then
  perform 1 from company_plans where id=pid and state='Approved' for share;
  if not found then raise exception 'Select an approved budget';end if;
  foreach k in array array['Product','Growth','People','Operations','Reserve','Other'] loop
   amount:=(args->'allocation'->>k)::numeric;
   if amount is null or amount not between 0 and 1000000000000 or amount<>round(amount,2) then raise exception 'Invalid allocation';end if;
   total:=total+amount;alloc:=alloc||jsonb_build_object(k,amount);
  end loop;
  if total<>(args->>'target')::numeric then raise exception 'Allocations must equal the proposed raise';end if;
  insert into raise_rounds(title,plan,target,low,base,high,founder_pct,pool_pct,allocation,creator)
  values(trim(args->>'title'),pid,total,(args->>'low')::numeric,(args->>'base')::numeric,(args->>'high')::numeric,
   (args->>'founder_pct')::numeric,(args->>'pool_pct')::numeric,alloc,auth.uid()) returning id into rid;
 elsif op='add' then
  insert into raise_items(round_id,kind,label,owner_name,due,stage,goal,actual,unit)
  values(rid,args->>'kind',trim(args->>'label'),trim(args->>'owner'),(args->>'due')::date,
   case when args->>'kind'='Investor' then 'Prospect' else 'Active' end,(args->>'goal')::numeric,0,trim(args->>'unit')) returning id into item;
 elsif op='update' then
  select jsonb_build_object('stage',stage,'actual',actual,'due',due) into prior from raise_items
   where id=item and round_id=rid and version=(args->>'version')::int for update;
  if not found then raise exception 'Record changed. Refresh first';end if;
  update raise_items set stage=args->>'stage',actual=(args->>'actual')::numeric,due=(args->>'due')::date,
   updated=now(),version=version+1 where id=item;
 else raise exception 'Unknown action';end if;
 insert into audit_logs(actor_id,action,entity_type,entity_id,after_data)
 values(auth.uid(),'FUNDRAISE_'||upper(op),'fundraising',coalesce(item,rid)::text,jsonb_build_object('round',rid,'version',args->>'version'));
 return jsonb_build_object('round',rid);
end $$;
revoke all on function public.investor_workspace(text,jsonb) from public,anon;
grant execute on function public.investor_workspace(text,jsonb) to authenticated;
