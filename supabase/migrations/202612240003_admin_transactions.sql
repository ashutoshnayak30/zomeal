-- Read-only activity register. Only primary sources contribute to cash totals.
create function public.admin_transactions(target_from date,target_to date,
 category text default '', state_filter text default '', search_text text default '', page_number integer default 0)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public,pg_temp as $$
declare result jsonb;
begin
 if not coalesce(public.has_role('ADMIN') or public.has_role('FINANCE'),false)
 then raise exception 'Finance access required' using errcode='42501'; end if;
 if target_from is null or target_to is null or target_to-target_from not between 0 and 365
 or page_number is null or page_number not between 0 and 1000000 or length(search_text)>100
 then raise exception 'Choose up to 366 days and a valid page'; end if;
 with activity(kind,id,posted,party,detail,reference,status,amount,flow) as (
 select 'customer',o.id,coalesce(o.captured_at,o.created_at),p.full_name,k.display_name,
 concat_ws(' / ',o.gateway_payment_id,o.gateway_order_id),o.status,o.amount_paise,
 case when o.status in ('CAPTURED','REFUNDED','PARTIALLY_REFUNDED') then 'in' else 'none' end
 from payment_orders o left join profiles p on p.id=o.customer_id left join providers k on k.id=o.provider_id
 where o.test_mode=false
 union all
 select 'payout',r.id,coalesce(r.paid_at,r.requested_at),k.display_name,r.preferred_method,
 r.payment_reference,r.status,r.amount_paise,case when r.status='PAID' then 'out' else 'none' end
 from provider_payout_requests r join providers k on k.id=r.provider_id
 where coalesce(r.provider_note,'') <> 'ADMIN TEST — do not pay'
 union all
 select 'cash',c.id,coalesce(c.reviewed_at,c.created_at),k.display_name,p.full_name,
 concat_ws(' / ',c.receipt,c.deposit_ref),c.status,c.amount_paise,
 case c.status when 'DEPOSITED' then 'in' when 'OFFSET' then 'offset' else 'none' end
 from partner_cash_receipts c join providers k on k.id=c.provider_id left join profiles p on p.id=c.customer_id
 union all
 select 'advance',a.id,coalesce(a.disbursed_at,a.requested_at),k.display_name,'Partner advance',
 a.payment_reference,a.status,a.amount_paise,case when a.status in ('DISBURSED','RECOVERED') then 'out' else 'none' end
 from provider_advance_requests a join providers k on k.id=a.provider_id
 union all
 select 'wallet',w.id,w.created_at,p.full_name,w.entry_type,w.reference_id,'POSTED',w.amount_paise,'internal'
 from customer_wallet_entries w join profiles p on p.id=w.customer_id
 union all
 select 'earnings',l.id,l.created_at,k.display_name,concat_ws(' ',l.entry_type,l.meal_slot,l.service_date),
 l.external_reference,'POSTED',l.provider_net_paise,'internal'
 from provider_financial_ledger l join providers k on k.id=l.provider_id
 where l.entry_type in ('MEAL_EARNING','REVERSAL','ADVANCE_ADJUSTMENT') and (l.metadata->>'is_test') is distinct from 'true'
 union all
 select 'bank',x.id,x.occurred_at,'Bank / gateway',x.transaction_type,x.external_reference,x.status,x.amount_paise,'reconciliation'
 from finance_external_transactions x
 ), filtered as materialized (
 select * from activity where posted>=target_from::timestamp at time zone 'Asia/Kolkata'
 and posted<(target_to+1)::timestamp at time zone 'Asia/Kolkata'
 and (category='' or kind=category)
 and (state_filter='' or status=state_filter)
 and (trim(search_text)='' or strpos(lower(concat_ws(' ',id,party,detail,reference)),lower(trim(search_text)))>0)
 )
 select jsonb_build_object('total',count(*),
 'incoming',coalesce(sum(amount) filter(where flow='in'),0),
 'outgoing',coalesce(sum(amount) filter(where flow='out'),0),
 'offsets',coalesce(sum(amount) filter(where flow='offset'),0),
 'rows',coalesce((select jsonb_agg(to_jsonb(t) order by posted desc,kind,id) from
 (select * from filtered order by posted desc,kind,id limit 50 offset page_number*50)t),'[]'::jsonb))
 into result from filtered;
 return result;
end $$;
revoke all on function public.admin_transactions(date,date,text,text,text,integer) from public,anon;
grant execute on function public.admin_transactions(date,date,text,text,text,integer) to authenticated;
