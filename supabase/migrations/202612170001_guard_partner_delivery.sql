begin;

-- The new client submits exactly the outstanding meal IDs shown at confirmation.
-- Older clients can only complete a whole, already-dispatched batch.
create or replace function public.partner_finish_deliveries(
  target_slot public.meal_slot, target_date date, expected_meals uuid[]
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  kitchen uuid;
  outstanding uuid[];
  dispatched boolean;
  changed integer;
  dashboard jsonb;
begin
  select provider_id into kitchen from public.provider_members
    where user_id=auth.uid() and is_active order by created_at desc limit 1;
  if kitchen is null or target_slot is null or
     target_date is distinct from (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Active kitchen and today’s meal slot required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(kitchen::text||target_date::text||target_slot::text,0));
  perform 1 from public.subscription_meals
    where provider_id=kitchen and service_date=target_date and meal_slot=target_slot
    order by id for update;
  dashboard:=public.provider_daily_dashboard(target_slot,target_date);
  if (dashboard->>'provider_id')::uuid is distinct from kitchen or
     (dashboard->>'is_final')::boolean is not true or
     (dashboard->>'preview_mode')::boolean is not false then
    raise exception 'Final orders required';
  end if;
  select array_agg(id order by id),bool_and(status='OUT_FOR_DELIVERY')
    into outstanding,dispatched from public.subscription_meals
    where provider_id=kitchen and service_date=target_date and meal_slot=target_slot
      and status not in ('PAUSED','CANCELLED','DELIVERED');
  if dispatched is not true or (expected_meals is not null and
     outstanding is distinct from array(select x from unnest(expected_meals) x order by x)) then
    raise exception 'Delivery list changed or not dispatched. Refresh and review.';
  end if;
  update public.subscription_meals set status='DELIVERED',delivered_at=now(),updated_at=now()
    where provider_id=kitchen and service_date=target_date and meal_slot=target_slot
      and status='OUT_FOR_DELIVERY' and id=any(outstanding);
  get diagnostics changed=row_count;
  if changed<>cardinality(outstanding) then raise exception 'Delivery list changed'; end if;
  return jsonb_build_object('updated',changed);
end $$;

create or replace function public.provider_update_daily_meal_status(
  target_slot public.meal_slot,target_date date,new_status text
) returns jsonb language plpgsql security definer set search_path=public as $$
begin
  if upper(trim(new_status))='DELIVERED' then
    return public.partner_finish_deliveries(target_slot,target_date,null::uuid[]);
  end if;
  return public.provider_advance_kitchen_stage(target_slot,target_date,new_status);
end $$;
revoke all on function public.partner_finish_deliveries(public.meal_slot,date,uuid[]) from public,anon;
grant execute on function public.partner_finish_deliveries(public.meal_slot,date,uuid[]) to authenticated;
revoke all on function public.provider_update_daily_meal_status(public.meal_slot,date,text) from public,anon;
grant execute on function public.provider_update_daily_meal_status(public.meal_slot,date,text) to authenticated;
commit;
