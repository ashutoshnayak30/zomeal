begin;
-- Preserve the existing cutoff for customer details. Only send grouped food data.
alter function public.provider_daily_dashboard(public.meal_slot,date) rename to provider_dashboard_before_sides;
revoke all on function public.provider_dashboard_before_sides(public.meal_slot,date) from public,anon,authenticated;
create function public.provider_daily_dashboard(target_slot public.meal_slot,target_date date default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  result jsonb := public.provider_dashboard_before_sides(target_slot,target_date);
  kitchen uuid := (result->>'provider_id')::uuid;
  day_key date := (result->>'date')::date;
  batches jsonb;
begin
  if coalesce((result->>'preview_mode')::boolean,true) then return result; end if;
  if not exists(select 1 from public.provider_members where provider_id=kitchen and user_id=auth.uid() and is_active)
    then raise exception 'Active provider membership required'; end if;
  select coalesce(jsonb_agg(to_jsonb(b)),'[]'::jsonb) into batches from (
    select side_dishes,to_jsonb(m)->>'selected_base' as selected_base,count(*) as meals
    from public.subscription_meals m
    where provider_id=kitchen and service_date=day_key and meal_slot=target_slot
      and status not in ('PAUSED','CANCELLED')
    group by 1,2
  ) b;
  return result || jsonb_build_object('cooking_batches',batches);
end $$;
revoke all on function public.provider_daily_dashboard(public.meal_slot,date) from public,anon;
grant execute on function public.provider_daily_dashboard(public.meal_slot,date) to authenticated;
commit;
