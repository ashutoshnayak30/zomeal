-- Executive-only aggregates. Monetary results in paise; HR salary columns are rupees.
create function public.ceo_command(op text,args jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 today date:=(now() at time zone 'Asia/Kolkata')::date;
 chosen date:=date_trunc('month',coalesce((args->>'month')::date,today)::timestamp)::date;
 first_day date:=(chosen-interval '6 months')::date;
 last_day date:=least(today,(chosen+interval '1 month')::date-1);
 payload jsonb;
begin
 if (staff_workspace('session')->>'super')::boolean is not true then raise exception 'Super Admin required'; end if;
 if op is distinct from 'month' or chosen not between today-interval '3 years' and today then raise exception 'Select a month within the last three years'; end if;
 with months as (
  select x::date m from generate_series(first_day::timestamp,chosen::timestamp,interval '1 month') x
 ), payments as (
  select date_trunc('month',coalesce(captured_at,verified_at,updated_at) at time zone 'Asia/Kolkata')::date m,
   sum(amount_paise) collected,sum(platform_fee_paise) fees
  from payment_orders where not test_mode and status='CAPTURED'
   and (coalesce(captured_at,verified_at,updated_at) at time zone 'Asia/Kolkata')::date between first_day and last_day group by 1
 ), earnings as (
  select date_trunc('month',dt::timestamp)::date m,sum(gross_paise) sales,sum(commission_paise) commission from (
   select coalesce(service_date,(created_at at time zone 'Asia/Kolkata')::date) dt,gross_paise,commission_paise
   from provider_financial_ledger where entry_type in ('MEAL_EARNING','REVERSAL') and (metadata->>'is_test') is distinct from 'true'
  ) x where dt between first_day and last_day group by 1
 ), meals as materialized (
  select date_trunc('month',service_date::timestamp)::date m,customer_id,delivery_address->>'pincode' pin
  from subscription_meals where status='DELIVERED' and service_date between first_day and last_day
 ), cohort as (
  select m,customer_id,count(*) meals from meals group by m,customer_id
 ), retention as (
  select a.m,count(*) customers,sum(a.meals) deliveries,count(b.customer_id) returning_count
  from cohort a left join cohort b on b.customer_id=a.customer_id and b.m=a.m-interval '1 month' group by a.m
 ), staff as (
  select period m,breakdown->>'department' department,count(*) headcount,
   round(sum(earned+extra+incentive+coalesce((breakdown->>'arrears')::numeric,0))*100) gross,
   round(sum(incentive)*100) bonus,round(sum(net)*100) net
  from hr_pay where state='Approved' and period between first_day and chosen group by 1,2
 ), wages as (
  select m,sum(gross) payroll,sum(headcount) staff_count from staff group by m
 ), ads as (
  select date_trunc('month',day::timestamp)::date m,sum(amount) spend from growth_costs
   where decision='Approved' and day between first_day and last_day group by 1
 ), bank as (
  select date_trunc('month',occurred_at at time zone 'Asia/Kolkata')::date m,count(*) entries,
   sum(amount_paise) filter(where transaction_type='COLLECTION') deposits,
   sum(amount_paise) filter(where transaction_type='PAYOUT') payouts,
   sum(amount_paise) filter(where transaction_type='REFUND') refunds,
   sum(amount_paise) filter(where transaction_type='ADVANCE') advances,
   sum(amount_paise) filter(where transaction_type='GATEWAY_FEE') gateway
  from finance_external_transactions where status='SETTLED' and (occurred_at at time zone 'Asia/Kolkata')::date between first_day and last_day group by 1
 ), history as (
  select m,coalesce(collected,0) collected,coalesce(fees,0) fees,coalesce(sales,0) sales,coalesce(commission,0) commission,
   coalesce(customers,0) customers,coalesce(deliveries,0) deliveries,coalesce(returning_count,0) retained,
   lag(coalesce(customers,0)) over(order by m) prior_customers,
   payroll,staff_count,spend,entries,deposits,payouts,refunds,advances,gateway
   from months left join payments using(m) left join earnings using(m) left join retention using(m)
    left join wages using(m) left join ads using(m) left join bank using(m)
 ), cities as (
  select coalesce(nullif(trim(p.city),''),'Unmapped') city,p.state,
   count(*) filter(where m=chosen) meals,count(distinct customer_id) filter(where m=chosen) customers,
   count(distinct customer_id) filter(where m=chosen-interval '1 month') previous,
   count(distinct pin) filter(where m=chosen) pins
  from meals left join pincodes p on p.code=pin where m>=chosen-interval '1 month' group by 1,2
 ), coverage as (
  select trim(p.city) city,p.state,count(distinct a.provider_id) kitchens,count(distinct p.code) served
  from provider_service_areas a join pincodes p on p.code=a.pincode join providers k on k.id=a.provider_id
  where p.is_enabled and a.status='APPROVED' and k.status='ACTIVE' and coalesce(a.effective_from,today)<=today and coalesce(a.effective_until,today)>=today group by 1,2
 ), expansion as (
  select * from cities full join coverage using(city,state)
 )
 select jsonb_build_object('today',today,'through',last_day,'month',chosen,
  'history',(select jsonb_agg(h order by m) from history h where m>first_day),
  'staff',(select jsonb_agg(s order by gross desc) from staff s where m=chosen),
  'cities',(select jsonb_agg(e order by customers desc nulls last,city) from expansion e),
  'campaigns',marketing_workspace('board','{}'::jsonb)->'campaigns'
 ) into payload;
 return payload;
end $$;
revoke all on function public.ceo_command(text,jsonb) from public,anon;
grant execute on function public.ceo_command(text,jsonb) to authenticated;
