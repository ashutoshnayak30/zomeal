-- Manual money movement only. Cron creates review requests, never bank instructions.
begin;
update public.finance_configuration set payout_hold_hours=0 where singleton and payout_hold_hours=48;
alter table public.provider_financial_ledger drop constraint provider_financial_ledger_entry_type_check;
alter table public.provider_financial_ledger add constraint provider_financial_ledger_entry_type_check
 check(entry_type in ('MEAL_EARNING','REVERSAL','PAYOUT','ADVANCE_DISBURSEMENT','ADVANCE_ADJUSTMENT','TEST_EARNING','CASH_OFFSET'));

create table public.partner_cash_receipts(
 id uuid primary key default gen_random_uuid(), provider_id uuid not null references public.providers,
 subscription_id uuid not null references public.customer_subscriptions,
 customer_id uuid not null references public.profiles, amount_paise bigint not null check(amount_paise between 1 and 10000000),
 receipt text not null check(receipt ~ '^[A-Z0-9-]{4,48}$'),
 deposit_ref text check(deposit_ref ~ '^[A-Z0-9-]{6,64}$'),
 status text not null default 'PENDING' check(status in ('PENDING','OFFSET','DEPOSITED','REJECTED')),
 requested_by uuid not null references public.profiles, created_at timestamptz not null default now(),
 reviewed_by uuid references public.profiles, reviewed_at timestamptz, note text,
 unique(provider_id,receipt)
);
create unique index cash_deposit_once on public.partner_cash_receipts(deposit_ref) where status='DEPOSITED';
create index partner_cash_recent on public.partner_cash_receipts(provider_id,created_at desc);
alter table public.partner_cash_receipts enable row level security;
revoke all on public.partner_cash_receipts from public,anon,authenticated;
revoke insert,update,delete on public.provider_payout_requests, public.provider_financial_ledger,public.provider_payout_destinations from anon,authenticated;
alter table public.provider_payout_requests add column due_at timestamptz,
 add column destination_version timestamptz, add column automatic boolean not null default false;

create function public.partner_cash_report(subscription uuid, amount bigint, receipt_no text, deposit text default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare p uuid:=public.kitchen_book_provider(); c uuid; result uuid;
begin
 perform 1 from providers where id=p and status='ACTIVE' for update;
 if not found then raise exception 'Active kitchen required'; end if;
 select customer_id into c from customer_subscriptions where id=subscription and provider_id=p and status in ('ACTIVE','PAUSED');
 if not found then raise exception 'Choose a current subscriber'; end if;
 insert into partner_cash_receipts(provider_id,customer_id,subscription_id,amount_paise,receipt,deposit_ref,requested_by)
 values(p,c,subscription,amount,upper(trim(receipt_no)),nullif(upper(trim(deposit)),''),auth.uid()) returning id into result;
 return jsonb_build_object('receipt_id',result);
end $$;

create function public.partner_cash_book(finance boolean default false)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare p uuid;
begin
 if finance is true then
  if not coalesce(has_role('ADMIN') or has_role('FINANCE'),false) then raise exception 'Finance only'; end if;
 else
  p:=kitchen_book_provider();
  if p is null then raise exception 'Kitchen required'; end if;
 end if;
 return jsonb_build_object(
 'customers',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',f.full_name,'last4',right(f.phone,4)) order by f.full_name)
 from customer_subscriptions s join profiles f on f.id=s.customer_id where s.provider_id=p and s.status in ('ACTIVE','PAUSED')),'[]'),
 'receipts',coalesce((select jsonb_agg(to_jsonb(x)) from (
 select r.id,k.display_name kitchen,f.full_name customer,right(f.phone,4) last4,r.amount_paise,r.receipt,r.deposit_ref,r.status,r.created_at,r.note
 from partner_cash_receipts r join providers k on k.id=r.provider_id join profiles f on f.id=r.customer_id
 where (r.provider_id=p or finance is true) and (r.status='PENDING' or r.created_at>=now()-interval '90 days')
 order by (r.status='PENDING') desc,r.created_at desc)x),'[]'));
end $$;

create function public.admin_cash_review(receipt_id uuid, decision text, bank_reference text default null, reason text default null)
returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare r partner_cash_receipts; ref text:=nullif(upper(trim(bank_reference)),''); p uuid;
begin
 if not coalesce(has_role('ADMIN') or has_role('FINANCE'),false) then raise exception 'Finance only'; end if;
 select provider_id into p from partner_cash_receipts where id=receipt_id;
 perform 1 from providers where id=p for update;
 select * into strict r from partner_cash_receipts where id=receipt_id for update;
 if r.status<>'PENDING' or auth.uid()=r.requested_by or auth.uid()=r.customer_id or is_provider_member(p) then raise exception 'Independent review of pending receipt required'; end if;
 if decision='REJECTED' then
  if nullif(trim(reason),'') is null then raise exception 'Reason required'; end if;
 elsif decision in ('DEPOSITED','OFFSET') then
  if decision='DEPOSITED' and (ref is null or ref is distinct from r.deposit_ref) then raise exception 'Match the bank deposit and amount first'; end if;
  if decision='OFFSET' and (r.deposit_ref is not null or ref is not null) then raise exception 'Deposit pending: do not deduct twice'; end if;
  if not exists(select from customer_subscriptions where id=r.subscription_id and provider_id=p and customer_id=r.customer_id) then raise exception 'Subscription mismatch'; end if;
  insert into customer_wallets(customer_id) values(r.customer_id) on conflict do nothing;
  insert into customer_wallet_entries(customer_id,entry_type,amount_paise,description,reference_type,reference_id,metadata)
    values(r.customer_id,'RECHARGE',r.amount_paise,'Cash received by kitchen','partner_cash',r.id::text,jsonb_build_object('receipt',r.receipt,'provider_id',p));
  update customer_wallets set balance_paise=balance_paise+r.amount_paise,lifetime_credit_paise=lifetime_credit_paise+r.amount_paise,updated_at=now() where customer_id=r.customer_id;
  perform extend_wallet_funded_plan(r.customer_id);
  if decision='OFFSET' then
   insert into provider_financial_ledger(provider_id,subscription_id,entry_type,gross_paise,commission_basis_points,commission_paise,provider_net_paise,available_at,created_by,metadata)
    values(p,r.subscription_id,'CASH_OFFSET',-r.amount_paise,0,0,-r.amount_paise,now(),auth.uid(),jsonb_build_object('receipt_id',r.id));
  end if;
  perform post_finance_journal('partner_cash',r.id::text,'PARTNER_CASH_'||decision,now(),'Verified customer cash',ref,
   jsonb_build_array(jsonb_build_object('account_code',case when decision='OFFSET' then '2100' else '1010' end,'provider_id',p,'debit_paise',r.amount_paise),
    jsonb_build_object('account_code','2000','subscription_id',r.subscription_id,'credit_paise',r.amount_paise)),jsonb_build_object('receipt',r.receipt));
 else raise exception 'Invalid cash review'; end if;
 update partner_cash_receipts set status=decision,reviewed_by=auth.uid(),reviewed_at=now(),note=nullif(trim(reason),'') where id=r.id;
 insert into audit_logs(actor_id,action,entity_type,entity_id,after_data) values(auth.uid(),'CASH_'||decision,'partner_cash',r.id::text,jsonb_build_object('amount',r.amount_paise,'provider',p));
 return decision;
end $$;

-- Serialize reservations and recheck the current, non-demo ledger under the kitchen lock.
create function public.settlement_balance(p uuid) returns bigint language sql stable security definer set search_path=public,pg_temp as $$
 select coalesce((select sum(provider_net_paise) from provider_financial_ledger where provider_id=p and available_at<=now() and entry_type<>'TEST_EARNING'),0)
 -coalesce((select sum(amount_paise) from provider_payout_requests where provider_id=p and status in ('PENDING','APPROVED','PROCESSING')),0)
$$;
alter function public.provider_earnings_summary() rename to earnings_before_cash;
revoke execute on function public.earnings_before_cash() from public,anon,authenticated;
create function public.provider_earnings_summary() returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare s jsonb:=earnings_before_cash(); p uuid:=kitchen_book_provider(); b bigint:=settlement_balance(p);
begin
 if (s->>'provider_id')::uuid is distinct from p then raise exception 'Kitchen mismatch'; end if;
 return s||jsonb_build_object('available_paise',greatest(b,0),'shortfall_paise',greatest(-b,0),'minimum_paise',100000,'commission_gst_inclusive',true,
 'open_payout',(select jsonb_build_object('id',id,'due_at',due_at,'amount_paise',amount_paise,'status',status,'preferred_method',preferred_method)
 from provider_payout_requests where provider_id=p and status in ('PENDING','APPROVED','PROCESSING') order by requested_at limit 1));
end $$;

create function public.reserve_settlement(p uuid, actor uuid, amount bigint, method text, note text, auto_request boolean)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare d provider_payout_destinations; result uuid; b bigint;
begin
 perform 1 from providers where id=p and status='ACTIVE' for update;
 if not found then raise exception 'Inactive kitchen'; end if;
 if exists(select from provider_payout_requests where provider_id=p and status in ('PENDING','APPROVED','PROCESSING'))
 or exists(select from partner_cash_receipts where provider_id=p and status='PENDING') then
  if auto_request then return null; end if;
  raise exception 'Finish the open payout or cash review first';
 end if;
 b:=settlement_balance(p);
 if auto_request then
  if b<100000 then return null; end if;
  amount:=b;
 end if;
 if amount is null or amount<100000 or amount>b then raise exception 'Minimum ₹1,000; check available earnings'; end if;
 if method in ('BANK_TRANSFER','UPI') then
  select * into d from provider_payout_destinations where provider_id=p and status='VERIFIED' and provider_payout_destinations.method=reserve_settlement.method for update;
  if d.id is null or d.submitted_at is null or d.submitted_at>now()-interval '24 hours' then
   if auto_request then return null; end if;
   raise exception 'Verify destination and wait 24 hours after changes';
  end if;
 elsif method is distinct from 'CASH' or nullif(trim(note),'') is null then raise exception 'Choose verified bank, UPI or describe manual payment'; end if;
 insert into provider_payout_requests(provider_id,amount_paise,preferred_method,provider_note,requested_by,due_at,destination_version,automatic)
 values(p,amount,method,left(trim(note),300),actor,now()+interval '24 hours',d.submitted_at,auto_request) returning id into result;
 return result;
end $$;

create or replace function public.provider_request_payout(target_amount_paise bigint,target_method text,target_note text default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 return jsonb_build_object('request_id',reserve_settlement(kitchen_book_provider(),auth.uid(),target_amount_paise,upper(trim(target_method)),target_note,false),'status','PENDING');
end $$;

create function public.queue_manual_bank_settlements() returns int language plpgsql security definer set search_path=public,pg_temp as $$
declare k record; n int:=0;
begin
 for k in select p.id,m.user_id from providers p join provider_payout_destinations d on d.provider_id=p.id
 cross join lateral(select user_id from provider_members where provider_id=p.id and is_active and upper(member_role)='OWNER' order by created_at limit 1)m
 where p.status='ACTIVE' and d.status='VERIFIED' and d.method='BANK_TRANSFER' and d.submitted_at<=now()-interval '24 hours'
 and settlement_balance(p.id)>=100000 and not exists(select from provider_payout_requests where provider_id=p.id and status in ('REJECTED','CANCELLED') and reviewed_at>now()-interval '24 hours')
 order by p.id for update of p skip locked loop
  if reserve_settlement(k.id,k.user_id,null,'BANK_TRANSFER','Automatic queue · manual IMPS',true) is not null then n:=n+1; end if;
 end loop;
 return n;
end $$;

-- Never change destination while a transfer is in progress. Re-review changed details.
create function public.guard_destination_change() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform 1 from providers where id=old.provider_id for update;
 if exists(select from provider_payout_requests where provider_id=old.provider_id and status='PROCESSING') then raise exception 'Transfer in progress'; end if;
 return new;
end $$;
create trigger settlement_destination_guard before update on public.provider_payout_destinations for each row execute function public.guard_destination_change();

alter function public.admin_review_provider_payout(uuid,text,text,text) rename to record_reviewed_settlement;
revoke execute on function public.record_reviewed_settlement(uuid,text,text,text) from public,authenticated,anon;
create function public.admin_review_provider_payout(target_request uuid,target_status text,target_payment_reference text default null,target_note text default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare p uuid; r provider_payout_requests; next_status text:=upper(trim(target_status)); ref text:=upper(trim(target_payment_reference));
begin
 if not coalesce(has_role('ADMIN') or has_role('FINANCE'),false) then raise exception 'Finance only'; end if;
 select provider_id into p from provider_payout_requests where id=target_request;
 perform 1 from providers where id=p for update;
 select * into strict r from provider_payout_requests where id=target_request for update;
 if auth.uid()=r.requested_by or is_provider_member(p) then raise exception 'Independent finance reviewer required'; end if;
 if next_status in ('REJECTED','CANCELLED') and r.status in ('PENDING','APPROVED','PROCESSING') then
  if nullif(trim(target_note),'') is null then raise exception 'Document reason and confirm no funds sent'; end if;
 elsif (r.status='PENDING' and next_status='APPROVED') or (r.status='APPROVED' and next_status='PROCESSING') then
  if r.amount_paise<100000 or settlement_balance(p)<0 or exists(select from partner_cash_receipts where provider_id=p and status='PENDING')
    or not exists(select from providers where id=p and status='ACTIVE') then raise exception 'Check balance, cash reviews and minimum; cancel stale requests'; end if;
  if r.preferred_method='CASH' then
   if nullif(trim(target_note),'') is null then raise exception 'Document verified manual arrangement'; end if;
  elsif not exists(select from provider_payout_destinations where provider_id=p and method=r.preferred_method and status='VERIFIED'
     and submitted_at=r.destination_version and submitted_at<=now()-interval '24 hours') then raise exception 'Reissue payout for verified destination'; end if;
 elsif next_status='PAID' and r.status='PROCESSING' then
  if ref is null or ref !~ '^[A-Z0-9-]{6,64}$' then raise exception 'Enter bank UTR or signed cash receipt reference'; end if;
  perform pg_advisory_xact_lock(hashtextextended(ref,0));
  if exists(select from provider_payout_requests where upper(trim(payment_reference))=ref and status='PAID') then raise exception 'Already paid with that reference'; end if;
 else raise exception 'Invalid payout transition'; end if;
 return record_reviewed_settlement(target_request,next_status,ref,target_note);
end $$;

revoke execute on function public.reserve_settlement(uuid,uuid,bigint,text,text,boolean),public.settlement_balance(uuid),public.queue_manual_bank_settlements(),public.guard_destination_change() from public,anon,authenticated;
revoke execute on function public.partner_cash_report(uuid,bigint,text,text),public.partner_cash_book(boolean),public.admin_cash_review(uuid,text,text,text),public.provider_earnings_summary(),public.admin_review_provider_payout(uuid,text,text,text) from public,anon;
grant execute on function public.partner_cash_report(uuid,bigint,text,text),public.partner_cash_book(boolean),public.admin_cash_review(uuid,text,text,text),public.provider_earnings_summary(),public.admin_review_provider_payout(uuid,text,text,text) to authenticated;
do $$ begin
 if exists(select from pg_extension where extname='pg_cron') then
  perform cron.schedule('zomeal-manual-bank-queue','*/10 * * * *','select public.queue_manual_bank_settlements();');
 end if;
end $$;
-- Only finance may reveal an approved destination, with an audit trail.
create function public.admin_settlement_target(request_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare r provider_payout_requests; d provider_payout_destinations;
begin
 if not coalesce(has_role('ADMIN') or has_role('FINANCE'),false) then raise exception 'Finance only'; end if;
 select * into strict r from provider_payout_requests where id=request_id and status='PROCESSING';
 if is_provider_member(r.provider_id) or auth.uid()=r.requested_by then raise exception 'Independent finance reviewer required'; end if;
 select * into strict d from provider_payout_destinations where provider_id=r.provider_id and status='VERIFIED'
 and method=r.preferred_method and submitted_at=r.destination_version;
 insert into audit_logs(actor_id,action,entity_type,entity_id,after_data)
 values(auth.uid(),'VIEW_TRANSFER_DETAILS','provider_payout_request',r.id::text,jsonb_build_object('method',d.method));
 return jsonb_build_object('holder',d.account_holder_name,'destination',case when d.method='UPI' then d.upi_id else d.bank_account_number end,'ifsc',d.bank_ifsc);
end $$;
revoke execute on function public.admin_settlement_target(uuid) from public,anon;
grant execute on function public.admin_settlement_target(uuid) to authenticated;
commit;
