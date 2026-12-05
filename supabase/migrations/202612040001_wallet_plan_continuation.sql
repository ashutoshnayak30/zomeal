-- Wallet-funded continuation: no new payment, bulk debit, or backdated meals.
create or replace function public.extend_wallet_funded_plan(target_customer uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
 s public.customer_subscriptions; p public.packages; available bigint; cost bigint;
 service_day date; slot public.meal_slot; item uuid; horizon date; added integer:=0;
 local_today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 -- Serialize against wallet credits/debits and repeat calls for this customer.
 select balance_paise into available from customer_wallets where customer_id=target_customer for update;
 if available is null or available<=0 then return jsonb_build_object('extended',false,'reason','NO_BALANCE'); end if;
 select * into s from customer_subscriptions where customer_id=target_customer
 order by created_at desc,id desc limit 1 for update;
 -- Never resurrect a cancellation, deliberate pause, or an unconfirmed purchase.
 if s.id is null or not (s.status='ACTIVE' or (s.status='PAUSED' and s.pause_reason='INSUFFICIENT_WALLET' and s.end_date<local_today)) then return jsonb_build_object('extended',false,'reason','NOT_ACTIVE'); end if;
 select * into p from packages where id=s.package_id and is_active;
 if p.id is null or p.duration_days<=0 or not exists(select 1 from providers where id=s.provider_id and status='ACTIVE') then
   return jsonb_build_object('extended',false,'reason','KITCHEN_UNAVAILABLE'); end if;
 if exists(select 1 from customer_package_changes where customer_id=target_customer and status='SCHEDULED') then
   return jsonb_build_object('extended',false,'reason','PACKAGE_CHANGE_PENDING'); end if;
 -- Reserve all already scheduled, unpaid portions, including guests and other plans.
 select available-coalesce(sum(meal_value_paise),0) into available from subscription_meals
 where customer_id=target_customer and wallet_charged_at is null and status not in ('PAUSED','CANCELLED');
 horizon:=s.end_date;
 <<days>>
 for service_day in select generate_series(greatest(local_today,s.end_date+1),local_today+365,interval '1 day')::date loop
   foreach slot in array array['LUNCH'::public.meal_slot,'DINNER'::public.meal_slot] loop
     if (slot='LUNCH' and p.kind='DINNER_ONLY') or (slot='DINNER' and p.kind='LUNCH_ONLY') then continue; end if;
     if now()>=((service_day+case slot when 'LUNCH' then time '08:00' else time '18:00' end) at time zone 'Asia/Kolkata') then continue; end if;
     if exists(select 1 from subscription_meals where subscription_id=s.id and service_date=service_day and meal_slot=slot and guest_number=0) then continue; end if;
     cost:=case slot when 'LUNCH' then s.lunch_component_paise else s.dinner_component_paise end / p.duration_days;
     if ((service_day-s.start_date)%p.duration_days+p.duration_days)%p.duration_days <
       (case slot when 'LUNCH' then s.lunch_component_paise else s.dinner_component_paise end % p.duration_days) then cost:=cost+1; end if;
     if cost<=0 or available<cost then exit days; end if;
     item:=public.subscription_menu_item_for_day(target_customer,s.package_id,s.provider_id,service_day,slot);
     -- No fabricated dish or delivery for an unavailable menu.
     if item is null then exit days; end if;
     insert into subscription_meals(subscription_id,provider_id,customer_id,service_date,meal_slot,selected_menu_item_id,meal_value_paise,delivery_address)
     values(s.id,s.provider_id,target_customer,service_day,slot,item,cost,s.delivery_address)
     on conflict(subscription_id,service_date,meal_slot,guest_number) do nothing;
     if found then available:=available-cost; added:=added+1; horizon:=service_day; end if;
   end loop;
 end loop days;
 if added>0 then
   update customer_subscriptions set end_date=horizon,status='ACTIVE',pause_reason=null,updated_at=now() where id=s.id;
   insert into audit_logs(actor_id,action,entity_type,entity_id,before_data,after_data,metadata)
   values(target_customer,'WALLET_PLAN_EXTENDED','customer_subscription',s.id::text,
     jsonb_build_object('end_date',s.end_date),jsonb_build_object('end_date',horizon,'meals_added',added),
     jsonb_build_object('activated_at',now(),'wallet_debited',false));
 end if;
 return jsonb_build_object('extended',added>0,'subscription_id',s.id,'meals_added',added,'coverage_until',horizon);
end $$;
revoke all on function public.extend_wallet_funded_plan(uuid) from public,anon,authenticated;
grant execute on function public.extend_wallet_funded_plan(uuid) to service_role;

-- Run after the existing captured-payment logic, not before it or on an unverified payment.
alter function public.credit_captured_payment_to_wallet(uuid,uuid,text) rename to credit_captured_payment_to_wallet_before_continuation;
revoke all on function public.credit_captured_payment_to_wallet_before_continuation(uuid,uuid,text) from public,anon,authenticated;
create function public.credit_captured_payment_to_wallet(target_payment_order uuid,target_customer uuid,target_description text)
returns bigint language plpgsql security definer set search_path=public as $$
declare balance bigint; begin
 balance:=public.credit_captured_payment_to_wallet_before_continuation(target_payment_order,target_customer,target_description);
 perform public.extend_wallet_funded_plan(target_customer);
 return balance;
end $$;
revoke all on function public.credit_captured_payment_to_wallet(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.credit_captured_payment_to_wallet(uuid,uuid,text) to service_role;
