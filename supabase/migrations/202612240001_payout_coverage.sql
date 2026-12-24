-- Only infer coverage between fully reconciled reservation cutoffs.
create function public.receipt_coverage(r public.provider_payout_requests)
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
 'end',max(service_date) filter(where entry_type='MEAL_EARNING'),
 'lunch',count(*) filter(where entry_type='MEAL_EARNING' and meal_slot='LUNCH'),
 'dinner',count(*) filter(where entry_type='MEAL_EARNING' and meal_slot='DINNER'))
from batch
having r.status='PAID' and sum(provider_net_paise)=r.amount_paise
 and coalesce((select sum(provider_net_paise) from credits where previous),0)=(select paid from prior)
 and count(*) filter(where entry_type='MEAL_EARNING')>0
 and not bool_or(entry_type='REVERSAL' or (entry_type='MEAL_EARNING' and
 (service_date is null or meal_slot is null or meal_slot not in ('LUNCH','DINNER'))))
$$;
revoke all on function public.receipt_coverage(public.provider_payout_requests) from public,anon,authenticated;

alter function public.admin_payout_detail(uuid) rename to payout_detail_base;
revoke all on function public.payout_detail_base(uuid) from public,anon,authenticated;
create function public.admin_payout_detail(target_request uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not coalesce(has_role('ADMIN') or has_role('FINANCE'),false) then raise exception 'Finance only'; end if;
 return payout_detail_base(target_request)||jsonb_build_object('coverage',
 (select receipt_coverage(r) from provider_payout_requests r where id=target_request));
end $$;

alter function public.provider_transaction_page(date,timestamptz,uuid) rename to transaction_page_base;
revoke all on function public.transaction_page_base(date,timestamptz,uuid) from public,anon,authenticated;
create function public.provider_transaction_page(target_month date,before_time timestamptz default null,before_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare p uuid:=kitchen_book_provider(); result jsonb:=transaction_page_base(target_month,before_time,before_id);
begin
 return result||jsonb_build_object('kitchen',(select display_name from providers where id=p),
 'entries',coalesce((select jsonb_agg(case when r.id is null then e else
 e||jsonb_build_object('coverage',receipt_coverage(r),'method',r.preferred_method,
 'reference',r.payment_reference,'request_id',r.id) end order by n)
 from jsonb_array_elements(result->'entries') with ordinality a(e,n)
 left join provider_financial_ledger l on l.id=(e->>'id')::uuid and l.provider_id=p and l.entry_type='PAYOUT'
 left join provider_payout_requests r on r.provider_id=p and r.id::text=l.metadata->>'payout_request_id'
 and r.status='PAID' and r.amount_paise=-l.provider_net_paise),'[]'::jsonb));
end $$;
revoke all on function public.admin_payout_detail(uuid),public.provider_transaction_page(date,timestamptz,uuid) from public,anon;
grant execute on function public.admin_payout_detail(uuid),public.provider_transaction_page(date,timestamptz,uuid) to authenticated;
alter function public.provider_earnings_summary() rename to summary_before_coverage;
revoke all on function public.summary_before_coverage() from public,anon,authenticated;
create function public.provider_earnings_summary() returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare p uuid:=kitchen_book_provider(); result jsonb:=summary_before_coverage();
begin
 return result||jsonb_build_object('payout_requests',coalesce((select jsonb_agg(
 case when r.id is null then e else e||jsonb_build_object('coverage',receipt_coverage(r),
 'kitchen',(select display_name from providers where id=p)) end order by n)
 from jsonb_array_elements(result->'payout_requests') with ordinality a(e,n)
 left join provider_payout_requests r on r.provider_id=p and r.status='PAID' and r.id::text=e->>'id'),'[]'::jsonb));
end $$;
revoke all on function public.provider_earnings_summary() from public,anon;
grant execute on function public.provider_earnings_summary() to authenticated;
