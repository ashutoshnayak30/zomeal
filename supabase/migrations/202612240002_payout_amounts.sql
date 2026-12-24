-- Only infer coverage between fully reconciled reservation cutoffs.
create or replace function public.receipt_coverage(r public.provider_payout_requests)
returns jsonb language sql stable set search_path=public,pg_temp as $$
with prior as (
 select max(requested_at) cutoff,coalesce(sum(amount_paise),0) paid
 from provider_payout_requests where provider_id=r.provider_id and status='PAID'
 and paid_at<=r.requested_at and id<>r.id
), credits as (
 select l.*,coalesce(greatest(l.available_at,l.created_at)<=prior.cutoff,false) previous
 from provider_financial_ledger l cross join prior
 where l.provider_id=r.provider_id and l.entry_type not in ('TEST_EARNING','PAYOUT')
 and l.available_at<=r.requested_at and l.created_at<=r.requested_at
), batch as (select * from credits where not previous)
select jsonb_build_object('start',min(service_date) filter(where entry_type='MEAL_EARNING'),
 'lunch_paise',coalesce(sum(gross_paise) filter(where entry_type='MEAL_EARNING' and meal_slot='LUNCH'),0),
 'dinner_paise',coalesce(sum(gross_paise) filter(where entry_type='MEAL_EARNING' and meal_slot='DINNER'),0),
 'fees_paise',sum(commission_paise) filter(where entry_type='MEAL_EARNING'),
 'standard_fee',bool_and(commission_basis_points=1400) filter(where entry_type='MEAL_EARNING'),
 'cash_paise',coalesce(sum(provider_net_paise) filter(where entry_type='CASH_OFFSET'),0),
 'cash_dates',string_agg(distinct to_char(created_at at time zone 'Asia/Kolkata','DD Mon YYYY'),', ') filter(where entry_type='CASH_OFFSET'),
 'other_paise',coalesce(sum(provider_net_paise) filter(where entry_type not in ('MEAL_EARNING','CASH_OFFSET')),0),
 'end',max(service_date) filter(where entry_type='MEAL_EARNING'),
 'lunch',count(*) filter(where entry_type='MEAL_EARNING' and meal_slot='LUNCH'),
 'dinner',count(*) filter(where entry_type='MEAL_EARNING' and meal_slot='DINNER'))
from batch
having r.status='PAID' and sum(provider_net_paise)=r.amount_paise
 and coalesce((select sum(provider_net_paise) from credits where previous),0)=(select paid from prior)
 and count(*) filter(where entry_type='MEAL_EARNING')>0
 and not bool_or(entry_type='MEAL_EARNING' and provider_net_paise<>gross_paise-commission_paise)
 and not bool_or(entry_type='REVERSAL' or (entry_type='MEAL_EARNING' and
 (service_date is null or meal_slot is null or meal_slot not in ('LUNCH','DINNER'))))
$$;
revoke all on function public.receipt_coverage(public.provider_payout_requests) from public,anon,authenticated;
