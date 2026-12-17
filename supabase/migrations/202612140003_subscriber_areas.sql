begin;
create table public.partner_subscriber_areas (
  subscription_id uuid references public.customer_subscriptions(id) on delete cascade,
  provider_id uuid references public.providers(id) on delete cascade,
  area text check(area is null or length(trim(area)) between 2 and 80),
  new_signup boolean not null default false,
  primary key(subscription_id,provider_id)
);
alter table public.partner_subscriber_areas enable row level security;
revoke all on public.partner_subscriber_areas from anon,authenticated;
insert into public.partner_subscriber_areas(subscription_id,provider_id)
 select id,provider_id from public.customer_subscriptions where status <> 'PENDING';

create function public.partner_subscription_arrival() returns trigger
language plpgsql security definer set search_path=public as $$
begin
 if tg_op='UPDATE' and new.delivery_address is distinct from old.delivery_address then
   update partner_subscriber_areas set area=null where subscription_id=new.id and provider_id=new.provider_id;
 end if;
 if new.status='ACTIVE' then
   insert into partner_subscriber_areas(subscription_id,provider_id,new_signup)
   values(new.id,new.provider_id,true) on conflict do nothing;
   if found then
     perform public.notify_provider_members(new.provider_id,'OPERATIONS','Congratulations! New subscriber',
       'Open Home to review the subscriber and set a delivery area.','DASHBOARD','subscription',new.id::text);
   end if;
 end if;
 return new;
end $$;
revoke all on function public.partner_subscription_arrival() from public,anon,authenticated;
create trigger partner_subscription_arrival after insert or update of status,provider_id,delivery_address
on public.customer_subscriptions for each row execute function public.partner_subscription_arrival();


create function public.partner_subscribers(kitchen uuid,details boolean default false,
 target_subscription uuid default null,label text default null,expected_address jsonb default null)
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
   update partner_subscriber_areas set area=trim(label),new_signup=false
     where subscription_id=target_subscription and provider_id=kitchen;
   if not found then raise exception 'Subscription not found'; end if;
   update provider_notifications set read_at=now() where recipient_user_id=auth.uid() and provider_id=kitchen
     and entity_type='subscription' and entity_id=target_subscription::text and read_at is null;
 end if;
 select jsonb_build_object('new_count',count(*) filter(where a.new_signup),
   'missing',count(*) filter(where a.area is null),'total',count(*),
   'items',coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',coalesce(p.full_name,'Customer'),
     'address',s.delivery_address,'area',coalesce(a.area,''),'new',a.new_signup,'plan',k.name,'start',s.start_date)
     order by a.new_signup desc,(a.area is null) desc,s.created_at desc,s.id) filter(where details),'[]'::jsonb))
 into result from customer_subscriptions s join partner_subscriber_areas a on a.subscription_id=s.id and a.provider_id=s.provider_id
 join profiles p on p.id=s.customer_id join packages k on k.id=s.package_id
 where s.provider_id=kitchen and s.status in ('ACTIVE','PAUSED') and s.end_date >= (now() at time zone 'Asia/Kolkata')::date;
 return result;
end $$;
revoke all on function public.partner_subscribers(uuid,boolean,uuid,text,jsonb) from public,anon;
grant execute on function public.partner_subscribers(uuid,boolean,uuid,text,jsonb) to authenticated;

-- Add the kitchen label only to the existing cutoff-protected manifest.
alter function public.provider_daily_dashboard(public.meal_slot,date) rename to provider_dashboard_before_areas;
revoke all on function public.provider_dashboard_before_areas(public.meal_slot,date) from public,anon,authenticated;
create function public.provider_daily_dashboard(target_slot public.meal_slot,target_date date default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare d jsonb := public.provider_dashboard_before_areas(target_slot,target_date);
begin
 if jsonb_typeof(d->'manifest')='array' then
   d:=jsonb_set(d,'{manifest}',coalesce((select jsonb_agg(e||jsonb_build_object('partner_area',coalesce(a.area,'')) order by n)
    from jsonb_array_elements(d->'manifest') with ordinality x(e,n)
    join subscription_meals m on m.id=(e->>'meal_id')::uuid
    left join partner_subscriber_areas a on a.subscription_id=m.subscription_id and a.provider_id=m.provider_id),'[]'::jsonb));
 end if;
 return d;
end $$;
revoke all on function public.provider_daily_dashboard(public.meal_slot,date) from public,anon;
grant execute on function public.provider_daily_dashboard(public.meal_slot,date) to authenticated;
commit;
