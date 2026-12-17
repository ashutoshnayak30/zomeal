begin;
create function public.partner_riders(kitchen uuid, rider_name text default null, mobile text default null)
returns jsonb language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from public.provider_members where provider_id=kitchen and user_id=auth.uid() and is_active)
    then raise exception 'Active kitchen membership required'; end if;
  if mobile is not null or rider_name is not null then
    if coalesce(length(trim(rider_name)),0) not between 1 and 80 or coalesce(mobile,'') !~ '^[6-9][0-9]{9}$'
      then raise exception 'Enter a name and valid mobile number'; end if;
    insert into public.provider_delivery_personnel(provider_id,full_name,phone,created_by)
      values(kitchen,trim(rider_name),mobile,auth.uid());
  end if;
  return jsonb_build_object('riders',(select coalesce(jsonb_agg(jsonb_build_object(
    'id',id,'name',coalesce(nullif(trim(full_name),''),phone),'phone',phone) order by is_primary desc,created_at,id),'[]')
    from public.provider_delivery_personnel where provider_id=kitchen and is_active));
end $$;

create function public.partner_save_routes(kitchen uuid,target_date date,target_slot public.meal_slot,assignments jsonb)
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
  return jsonb_build_object('assigned',changed);
end $$;
revoke all on function public.partner_riders(uuid,text,text),public.partner_save_routes(uuid,date,public.meal_slot,jsonb) from public,anon;
grant execute on function public.partner_riders(uuid,text,text),public.partner_save_routes(uuid,date,public.meal_slot,jsonb) to authenticated;
commit;
