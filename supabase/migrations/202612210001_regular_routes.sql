begin;
alter table public.partner_subscriber_areas add column regular_rider uuid
 references public.provider_delivery_personnel(id) on delete set null;

-- Only reuse a previous route for the same subscription and kitchen.
with latest as (
 select distinct on (m.provider_id,m.subscription_id) m.provider_id,m.subscription_id,m.delivery_personnel_id
 from public.subscription_meals m
 join public.provider_delivery_personnel r on r.id=m.delivery_personnel_id and r.provider_id=m.provider_id and r.is_active
 where m.status not in ('PAUSED','CANCELLED') and m.service_date <= (now() at time zone 'Asia/Kolkata')::date
 order by m.provider_id,m.subscription_id,m.service_date desc,m.updated_at desc,m.id
)
update public.partner_subscriber_areas a set regular_rider=l.delivery_personnel_id
from latest l where a.provider_id=l.provider_id and a.subscription_id=l.subscription_id and a.area is not null;

create function public.sync_regular_route() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.area is null then new.regular_rider:=null; end if;
 if new.regular_rider is distinct from old.regular_rider or new.area is null then
   update public.subscription_meals set delivery_personnel_id=new.regular_rider
   where provider_id=new.provider_id and subscription_id=new.subscription_id
     and service_date >= (now() at time zone 'Asia/Kolkata')::date
     and status in ('SCHEDULED','PREPARING','PACKING','READY')
     and delivery_personnel_id is distinct from new.regular_rider;
 end if;
 return new;
end $$;
create trigger sync_regular_route before update of area,regular_rider on public.partner_subscriber_areas
for each row execute function public.sync_regular_route();

update public.subscription_meals m set delivery_personnel_id=a.regular_rider
from public.partner_subscriber_areas a where m.provider_id=a.provider_id and m.subscription_id=a.subscription_id
and a.regular_rider is not null and m.delivery_personnel_id is null
and m.service_date >= (now() at time zone 'Asia/Kolkata')::date
and m.status in ('SCHEDULED','PREPARING','PACKING','READY');

create function public.carry_regular_route() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.status in ('PAUSED','CANCELLED') then
   new.delivery_personnel_id:=null;
 elsif new.status in ('SCHEDULED','PREPARING','PACKING','READY') and
   (tg_op='INSERT' or old.status in ('PAUSED','CANCELLED') or old.provider_id is distinct from new.provider_id
     or old.subscription_id is distinct from new.subscription_id or new.delivery_personnel_id is null) then
   select r.id into new.delivery_personnel_id from public.partner_subscriber_areas a
   join public.provider_delivery_personnel r on r.id=a.regular_rider and r.provider_id=a.provider_id and r.is_active
   where a.provider_id=new.provider_id and a.subscription_id=new.subscription_id and a.area is not null;
 end if;
 return new;
end $$;
create trigger carry_regular_route before insert or update of status,provider_id,subscription_id on public.subscription_meals
for each row execute function public.carry_regular_route();
revoke all on function public.sync_regular_route(),public.carry_regular_route() from public,anon,authenticated;

create or replace function public.partner_save_routes(kitchen uuid,target_date date,target_slot public.meal_slot,assignments jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare dashboard jsonb; changed integer;
begin
  if target_date is distinct from (now() at time zone 'Asia/Kolkata')::date or jsonb_array_length(assignments) < 1
    then raise exception 'Choose today’s deliveries'; end if;
  perform pg_advisory_xact_lock(hashtextextended(kitchen::text||target_date::text||target_slot::text,0));
  dashboard:=public.provider_daily_dashboard(target_slot,target_date);
  if (dashboard->>'provider_id')::uuid is distinct from kitchen or coalesce((dashboard->>'preview_mode')::boolean,true)
     or not coalesce((dashboard->>'is_final')::boolean,false) then raise exception 'Final orders required'; end if;
  update public.subscription_meals m set delivery_personnel_id=a.rider,updated_at=now()
  from jsonb_to_recordset(assignments) as a(meal uuid,rider uuid,previous uuid)
  join public.provider_delivery_personnel r on r.id=a.rider and r.provider_id=kitchen and r.is_active
  where m.id=a.meal and m.provider_id=kitchen and m.service_date=target_date and m.meal_slot=target_slot
    and m.status in ('SCHEDULED','PREPARING','PACKING','READY')
    and exists(select 1 from public.partner_subscriber_areas t where t.subscription_id=m.subscription_id
      and t.provider_id=kitchen and t.area is not null)
    and m.delivery_personnel_id is not distinct from a.previous;
  get diagnostics changed=row_count;
  if changed is distinct from jsonb_array_length(assignments) then
    raise exception 'Orders or riders changed. Refresh and try again.';
  end if;
  update public.partner_subscriber_areas a set regular_rider=x.rider
  from jsonb_to_recordset(assignments) as x(meal uuid,rider uuid)
  join public.subscription_meals m on m.id=x.meal
  where a.provider_id=kitchen and a.subscription_id=m.subscription_id;
  return jsonb_build_object('assigned',changed);
end $$;
create function public.partner_subscriber_routes(kitchen uuid,details boolean default false,
 target_subscription uuid default null,label text default null,expected_address jsonb default null, chosen_rider uuid default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare result jsonb;
begin
 if not exists(select 1 from public.provider_members where user_id=auth.uid() and provider_id=kitchen and is_active)
 then raise exception 'Active kitchen required'; end if;
 if target_subscription is not null then
   if label is null or length(trim(label)) not between 2 and 80 or label !~ '[^[:space:]0-9]' then
     raise exception 'Enter an area or landmark'; end if;
   perform 1 from customer_subscriptions where id=target_subscription and provider_id=kitchen
     and status in ('ACTIVE','PAUSED') and delivery_address=expected_address for update;
   if not found then raise exception 'Subscriber changed. Reopen the list.'; end if;
   if chosen_rider is not null and not exists(select 1 from provider_delivery_personnel
     where id=chosen_rider and provider_id=kitchen and is_active) then raise exception 'Select an active rider'; end if;
   update partner_subscriber_areas set area=trim(label),new_signup=false,regular_rider=coalesce(chosen_rider,regular_rider)
     where subscription_id=target_subscription and provider_id=kitchen;
   if not found then raise exception 'Subscription not found'; end if;
   update provider_notifications set read_at=now() where recipient_user_id=auth.uid() and provider_id=kitchen
     and entity_type='subscription' and entity_id=target_subscription::text and read_at is null;
 end if;
 select jsonb_build_object('new_count',count(*) filter(where a.new_signup),
   'missing',count(*) filter(where a.area is null),'total',count(*),
   'items',coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',coalesce(p.full_name,'Customer'),
     'regular_rider',a.regular_rider,'address',s.delivery_address,'area',coalesce(a.area,''),'new',a.new_signup,'plan',k.name,'start',s.start_date)
     order by a.new_signup desc,(a.area is null) desc,s.created_at desc,s.id) filter(where details),'[]'::jsonb))
 into result from customer_subscriptions s join partner_subscriber_areas a on a.subscription_id=s.id and a.provider_id=s.provider_id
 join profiles p on p.id=s.customer_id join packages k on k.id=s.package_id
 where s.provider_id=kitchen and s.status in ('ACTIVE','PAUSED') and s.end_date >= (now() at time zone 'Asia/Kolkata')::date;
 if details then result:=result || public.partner_riders(kitchen); end if;
 return result;
end $$;
revoke all on function public.partner_subscriber_routes(uuid,boolean,uuid,text,jsonb,uuid) from public,anon;
grant execute on function public.partner_subscriber_routes(uuid,boolean,uuid,text,jsonb,uuid) to authenticated;

commit;
