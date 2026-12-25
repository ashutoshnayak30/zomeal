-- Campaigns use rupees at the form boundary; financial facts stay in paise.
create table public.growth_campaigns(
 code text primary key check(code ~ '^[A-Z0-9][A-Z0-9_-]{2,31}$'),
 title text not null check(length(trim(title)) between 2 and 90),
 channel text not null check(channel in ('Instagram','Facebook','Google','WhatsApp','Influencer','Offline','Referral','Other')),
 area text not null check(length(trim(area)) between 2 and 80),
 starts date not null, ends date not null check(ends>=starts and ends-starts<=730),
 budget bigint not null check(budget between 1 and 100000000000),
 goal int not null check(goal between 1 and 10000000),
 owner_id uuid not null references work_members, created_by uuid not null,
 status text not null default 'Draft' check(status in ('Draft','Live','Paused','Closed')),
 version int not null default 1
);
create table public.growth_costs(
 id uuid primary key default gen_random_uuid(), campaign text not null references growth_campaigns,
 day date not null, reference text unique not null check(reference ~ '^[A-Z0-9][A-Z0-9/._:-]{2,79}$'),
 amount bigint not null check(amount between 1 and 100000000000),
 impressions int not null check(impressions>=0), clicks int not null check(clicks between 0 and impressions),
 note text not null check(length(note) between 2 and 200),
 submitted_by uuid not null, submitted_at timestamptz default now(),
 decision text not null default 'Pending' check(decision in ('Pending','Approved','Rejected')),
 reviewer uuid, reviewed_at timestamptz, reason text check(length(reason) between 2 and 200)
);
create index growth_costs_by_code on growth_costs(campaign,day);
create table public.growth_links(
 lead uuid primary key references crm_leads, campaign text not null references growth_campaigns,
 linked_at timestamptz not null default now()
);
create index growth_by_code on growth_links(campaign);
alter table growth_campaigns enable row level security;
alter table growth_costs enable row level security;
alter table growth_links enable row level security;
revoke all on growth_campaigns,growth_costs,growth_links from public,anon,authenticated;

-- One immutable origin per phone-deduplicated CRM lead, preserved across team handoffs.
create function public.growth_capture() returns trigger language plpgsql security definer
set search_path=pg_catalog,public,pg_temp as $$
declare tag text:=upper(trim(substr(new.source,10)));
begin
 if lower(left(new.source,9))='campaign:' then
  perform 1 from growth_campaigns where code=tag and status='Live'
   and (now() at time zone 'Asia/Kolkata')::date between starts and ends for share;
  if not found then raise exception 'Campaign is not currently active'; end if;
  insert into growth_links(lead,campaign) values(new.id,tag);
 end if;
 return new;
end $$;
create trigger growth_source after insert on crm_leads for each row execute function growth_capture();

create function public.marketing_workspace(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 ctx jsonb:=staff_workspace('session'); uid uuid:=auth.uid(); boss boolean:=(ctx->>'super')::boolean;
 sid uuid:=(args->>'scope')::uuid; dept text; manager boolean:=false; finance boolean:=false;
 tag text:=upper(trim(args->>'code')); dest uuid:=(args->>'owner')::uuid; item uuid:=(args->>'id')::uuid;
 today date:=(now() at time zone 'Asia/Kolkata')::date; dt date:=(args->>'day')::date;
 amount_in numeric:=(args->>'amount')::numeric; c growth_campaigns%rowtype; payload jsonb;
begin
 if boss then manager:=true;sid:=null;
 else
  select p.department,p.level in ('manager','executive') into dept,manager
  from work_members m join work_positions p on p.id=m.position_id
  where m.id=sid and m.person=uid and m.revoked_at is null
  and exists(select from jsonb_array_elements(ctx->'assignments') a where a->>'id'=sid::text) for share of m;
  if not found then raise exception 'Active position required'; end if;
  finance:=dept='Finance' and manager;
 end if;
 if op='options' and (boss or (manager and dept in ('Sales','Telecalling'))) then
  return jsonb_build_object('options',(select jsonb_agg(jsonb_build_object('code',code,'title',title) order by title)
   from growth_campaigns where status='Live' and today between starts and ends));
 end if;
 if not boss and not finance and dept<>'Marketing' then raise exception 'Marketing access required'; end if;
 if op='board' then
  with campaigns as materialized (
   select * from growth_campaigns where manager or owner_id=sid
  ), leads as materialized (
   select l.id,l.created_at,l.segment,l.stage,x.campaign,l.phone from growth_links x join crm_leads l on l.id=x.lead join campaigns a on a.code=x.campaign
  ), phones as (
   select right(u.phone,10) mobile,(array_agg(u.id))[1] customer_id from auth.users u
   where u.phone_confirmed_at is not null and u.phone ~ '^(\+?91)?[6-9][0-9]{9}$'
   group by 1 having count(*)=1
  ), payments as (
   select o.customer_id,o.captured_at paid from payment_orders o
   where o.status in ('CAPTURED','PARTIALLY_REFUNDED') and not o.test_mode and o.amount_paise>0 and o.captured_at is not null
   union all
   select r.customer_id,r.reviewed_at from partner_cash_receipts r where r.status in ('OFFSET','DEPOSITED') and r.reviewed_at is not null
  ), buyers as materialized (
   select l.campaign,p.customer_id,min(p.paid) acquired
   from leads l join phones u on u.mobile=l.phone join payments p on p.customer_id=u.customer_id
   where l.segment='Customer' group by l.campaign,p.customer_id,l.created_at
   having min(p.paid)>=l.created_at and min(p.paid)<l.created_at+interval '720 hours'
  ), revenue as (
   select b.campaign,sum(e.commission_paise+coalesce(r.fees,0)) fees,sum(e.gross_paise+coalesce(r.gross,0)) sales
   from buyers b join customer_subscriptions s on s.customer_id=b.customer_id
   join provider_financial_ledger e on e.subscription_id=s.id and e.entry_type='MEAL_EARNING'
    and e.created_at>=b.acquired and e.created_at<b.acquired+interval '720 hours'
    and (e.metadata->>'is_test') is distinct from 'true'
   left join lateral (select sum(commission_paise) fees,sum(gross_paise) gross from provider_financial_ledger v
    where v.entry_type='REVERSAL' and v.reference_entry_id=e.id and (v.metadata->>'is_test') is distinct from 'true') r on true
   group by b.campaign
  ), costs as (
   select campaign,sum(amount) filter(where decision='Approved') spend,sum(amount) filter(where decision='Pending') pending,
    sum(clicks) filter(where decision='Approved') clicks,sum(impressions) filter(where decision='Approved') impressions
   from growth_costs group by campaign
  ), funnel as (
   select campaign,count(*) leads,count(*) filter(where stage='Won') wins,count(*) filter(where segment='Customer') consumers,
    count(*) filter(where segment='Customer' and created_at>now()-interval '720 hours') immature
   from leads group by campaign
  )
  select jsonb_build_object('manage',manager and not finance,'finance',finance,'today',today,
   'owners',(select jsonb_agg(jsonb_build_object('id',m.id,'email',m.email) order by m.email)
    from work_members m join work_positions p on p.id=m.position_id join profiles u on u.id=m.person
    where p.department='Marketing' and m.revoked_at is null and u.is_active and (manager or m.id=sid)),
   'campaigns',(select jsonb_agg(to_jsonb(a)||jsonb_build_object(
    'leads',coalesce(f.leads,0),'wins',coalesce(f.wins,0),'consumers',coalesce(f.consumers,0),
    'buyers',b.n,'developing',coalesce(f.immature,0)>0 or coalesce(b.recent,false),
    'spend',coalesce(k.spend,0),'pending',coalesce(k.pending,0),'clicks',coalesce(k.clicks,0),'impressions',coalesce(k.impressions,0),
    'fees',coalesce(r.fees,0),'sales',coalesce(r.sales,0)) order by a.starts desc,a.code)
    from campaigns a left join costs k on k.campaign=a.code left join funnel f on f.campaign=a.code
    left join revenue r on r.campaign=a.code cross join lateral
     (select count(*) n,bool_or(acquired>now()-interval '720 hours') recent from buyers where campaign=a.code)b),
   'costs',(select jsonb_agg(to_jsonb(k)||jsonb_build_object('reviewable',manager and k.submitted_by<>uid and k.decision='Pending') order by k.submitted_at desc)
    from growth_costs k join campaigns a on k.campaign=a.code where a.code=tag))
  into payload;
  return payload;
 end if;
 if op in ('create','expense') and (amount_in is null or amount_in not between 0.01 and 1000000000 or amount_in<>round(amount_in,2)) then
  raise exception 'Enter a positive amount to two decimal places'; end if;
 if op in ('create','update') then
  if not manager or finance then raise exception 'Marketing manager required'; end if;
  perform 1 from work_members m join work_positions p on p.id=m.position_id join profiles u on u.id=m.person
   where m.id=dest and p.department='Marketing' and m.revoked_at is null and u.is_active for share of m;
  if not found then raise exception 'Choose an active marketing owner'; end if;
 end if;
 if op='create' then
  insert into growth_campaigns(code,title,channel,area,starts,ends,budget,goal,owner_id,created_by)
   values(tag,trim(args->>'title'),args->>'channel',trim(args->>'area'),(args->>'starts')::date,(args->>'ends')::date,
    amount_in*100,(args->>'goal')::int,dest,uid);
 else
  select * into c from growth_campaigns where code=tag and (manager or owner_id=sid) for update;
  if not found then raise exception 'Campaign unavailable'; end if;
  if op='update' then
   if c.version is distinct from (args->>'version')::int or c.status='Closed' or args->>'status'='Draft' then raise exception 'Refresh campaign status'; end if;
   update growth_campaigns set status=args->>'status',owner_id=dest,version=version+1 where code=tag;
  elsif op='expense' and not finance then
   if c.status='Draft' or dt not between c.starts and least(today,c.ends) then raise exception 'Choose a campaign day through today'; end if;
   insert into growth_costs(campaign,day,reference,amount,impressions,clicks,note,submitted_by)
    values(tag,dt,upper(trim(args->>'reference')),amount_in*100,(args->>'impressions')::int,(args->>'clicks')::int,trim(args->>'note'),uid)
    returning id into item;
  elsif op in ('Approved','Rejected') and manager and coalesce(length(trim(args->>'reason')),0)>=2 then
   update growth_costs set decision=op,reason=trim(args->>'reason'),reviewed_at=now(),reviewer=uid
    where id=item and campaign=tag and decision='Pending' and submitted_by<>uid;
   if not found then raise exception 'A different reviewer and pending entry are required'; end if;
  else raise exception 'Action unavailable or review reason missing'; end if;
 end if;
 insert into audit_logs(actor_id,action,entity_type,entity_id,after_data)
 values(uid,'CAMPAIGN_'||upper(op),'growth_campaign',tag,jsonb_build_object('expense',item,'status',args->>'status','owner',dest));
 return jsonb_build_object('code',tag,'id',item);
exception when unique_violation then raise exception 'Campaign code or expense reference already exists';
end $$;
revoke all on function marketing_workspace(text,jsonb) from public,anon;
grant execute on function marketing_workspace(text,jsonb) to authenticated;
