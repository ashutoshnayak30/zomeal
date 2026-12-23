begin;
alter table partner_cash_receipts drop constraint partner_cash_receipts_receipt_check,
 add check(receipt ~ '^[A-Z0-9-]{1,48}$');
alter table provider_payout_destinations drop constraint provider_payout_destinations_provider_id_key,
 add column slot smallint not null default 1 check(slot=1 or (slot=2 and method='UPI')),
 add unique(provider_id,method,slot), add unique(provider_id,method,submitted_at);
create unique index distinct_partner_upi on provider_payout_destinations(provider_id,lower(upi_id)) where method='UPI';
revoke select on provider_payout_destinations from public,authenticated,anon;

create or replace function public.provider_payout_destination()
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare p uuid:=kitchen_book_provider(); choices jsonb;
begin
 if p is null then raise exception 'Kitchen required'; end if;
 select jsonb_agg(jsonb_build_object('id',id,'method',method,'slot',slot,'status',status,'provider_id',p,
 'account_holder_name',account_holder_name,'submitted_at',submitted_at,'verified_at',verified_at,'admin_note',admin_note,
 'masked_destination',case when method='UPI' then mask_payout_value(upi_id,5) else mask_payout_value(bank_account_number,4)||' · '||bank_ifsc end)
 order by submitted_at desc) into choices from provider_payout_destinations where provider_id=p;
 return coalesce(choices->0,jsonb_build_object('status','NOT_ADDED','provider_id',p))||jsonb_build_object('choices',coalesce(choices,'[]'));
end $$;

create or replace function public.provider_save_payout_destination(target_method text,target_holder text,target_upi text default null,target_account text default null,target_ifsc text default null,target_bank text default null,target_note text default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare target_provider uuid; normalized text:=upper(trim(target_method)); destination_id uuid;
begin
  target_provider:=kitchen_book_provider();
  perform 1 from providers where id=target_provider and status='ACTIVE' for update;
  if not found then raise exception 'Active kitchen required'; end if;
  if normalized='UPI2' then normalized:='UPI'; end if;
  if normalized='UPI' and trim(target_upi) !~ '^[^@[:space:]]+@[^@[:space:]]+$' then raise exception 'Check UPI ID'; end if;
  if target_provider is null then raise exception 'Payout details can be added after provider activation'; end if;
  if normalized not in ('UPI','BANK_TRANSFER') then raise exception 'Choose UPI or bank transfer'; end if;
  if nullif(trim(target_holder),'') is null then raise exception 'Account holder name is required'; end if;
  if normalized='UPI' and (nullif(trim(target_upi),'') is null or position('@' in target_upi)=0) then raise exception 'Enter a valid UPI ID'; end if;
  if normalized='BANK_TRANSFER' and (length(regexp_replace(coalesce(target_account,''),'[^0-9]','','g'))<6 or upper(trim(coalesce(target_ifsc,''))) !~ '^[A-Z]{4}0[A-Z0-9]{6}$') then raise exception 'Enter a valid account number and IFSC'; end if;
  insert into public.provider_payout_destinations(slot,provider_id,method,account_holder_name,upi_id,bank_account_number,bank_ifsc,bank_name,status,provider_note,submitted_at)
  values(case when upper(trim(target_method))='UPI2' then 2 else 1 end,target_provider,normalized,trim(target_holder),case when normalized='UPI' then lower(trim(target_upi)) end,
    case when normalized='BANK_TRANSFER' then regexp_replace(target_account,'[^0-9]','','g') end,
    case when normalized='BANK_TRANSFER' then upper(trim(target_ifsc)) end,case when normalized='BANK_TRANSFER' then nullif(trim(target_bank),'') end,
    'PENDING',nullif(trim(target_note),''),clock_timestamp())
  on conflict(provider_id,method,slot) do update set id=excluded.id, method=excluded.method,account_holder_name=excluded.account_holder_name,upi_id=excluded.upi_id,
    bank_account_number=excluded.bank_account_number,bank_ifsc=excluded.bank_ifsc,bank_name=excluded.bank_name,status='PENDING',
    provider_note=excluded.provider_note,admin_note=null,submitted_at=clock_timestamp(),verified_at=null,verified_by=null
  returning id into destination_id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,after_data) values(auth.uid(),'PAYOUT_DESTINATION_SUBMITTED','payout_destination',destination_id::text,jsonb_build_object('provider_id',target_provider,'method',normalized));
  return public.provider_payout_destination();
end; $$;

create or replace function public.admin_payout_destination_queue(target_status text default null)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare result jsonb;
begin
  if not coalesce(public.has_role('ADMIN') or public.has_role('FINANCE'),false) then raise exception 'Finance access is required'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'slot',d.slot,'bound_requests',coalesce((select jsonb_agg(r.id) from provider_payout_requests r
      where r.provider_id=d.provider_id and r.preferred_method=d.method and r.destination_version=d.submitted_at
      and r.status in ('PENDING','APPROVED','PROCESSING')),'[]'),
    'id',d.id,'provider_id',d.provider_id,'provider_name',p.display_name,'provider_phone',p.support_phone,'method',d.method,
    'account_holder_name',d.account_holder_name,'masked_destination',case when d.method='UPI' then public.mask_payout_value(d.upi_id,5) else coalesce(d.bank_name||' · ','')||public.mask_payout_value(d.bank_account_number,4)||' · '||upper(d.bank_ifsc) end,
    'status',d.status,'provider_note',d.provider_note,'admin_note',d.admin_note,'submitted_at',d.submitted_at,'verified_at',d.verified_at) order by d.submitted_at desc),'[]'::jsonb) into result
  from public.provider_payout_destinations d join public.providers p on p.id=d.provider_id
  where target_status is null or target_status='' or d.status=upper(target_status);
  return result;
end;
$$;

create or replace function public.admin_review_payout_destination(target_destination uuid,target_status text,target_note text default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare normalized text:=upper(trim(target_status)); d public.provider_payout_destinations;
begin
  if not coalesce(public.has_role('ADMIN') or public.has_role('FINANCE'),false) then raise exception 'Finance access is required'; end if;
  if normalized not in ('VERIFIED','REJECTED') then raise exception 'Choose VERIFIED or REJECTED'; end if;
  if normalized='REJECTED' and nullif(trim(target_note),'') is null then raise exception 'A rejection reason is required'; end if;
  if not exists(select from provider_payout_destinations where id=target_destination and not is_provider_member(provider_id)) then raise exception 'Independent reviewer required'; end if;
  update public.provider_payout_destinations set status=normalized,admin_note=nullif(trim(target_note),''),verified_by=case when normalized='VERIFIED' then auth.uid() end,verified_at=case when normalized='VERIFIED' then now() end
  where id=target_destination returning * into d;
  if d.id is null then raise exception 'Payout destination not found'; end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,after_data) values(auth.uid(),'PAYOUT_DESTINATION_'||normalized,'payout_destination',d.id::text,jsonb_build_object('provider_id',d.provider_id,'note',target_note));
  return jsonb_build_object('id',d.id,'status',d.status,'provider_id',d.provider_id);
end; $$;

create or replace function public.reserve_settlement(p uuid, actor uuid, amount bigint, method text, note text, auto_request boolean)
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
 if method in ('BANK_TRANSFER','UPI','UPI2') then
  select * into d from provider_payout_destinations where provider_id=p and status='VERIFIED' and slot=case when reserve_settlement.method='UPI2' then 2 else 1 end
   and provider_payout_destinations.method=case when reserve_settlement.method='UPI2' then 'UPI' else reserve_settlement.method end for update;
  if d.id is null or d.submitted_at is null or d.submitted_at>now()-interval '24 hours' then
   if auto_request then return null; end if;
   raise exception 'Verify destination and wait 24 hours after changes';
  end if;
 elsif method is distinct from 'CASH' or nullif(trim(note),'') is null then raise exception 'Choose verified bank, UPI or describe manual payment'; end if;
 insert into provider_payout_requests(provider_id,amount_paise,preferred_method,provider_note,requested_by,due_at,destination_version,automatic)
 values(p,amount,coalesce(d.method,method),left(trim(note),300),actor,now()+interval '24 hours',d.submitted_at,auto_request) returning id into result;
 return result;
end $$;


create function public.admin_review_target(target uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare d provider_payout_destinations;
begin
 if not coalesce(has_role('ADMIN') or has_role('FINANCE'),false) then raise exception 'Finance only'; end if;
 select * into strict d from provider_payout_destinations where id=target;
 if is_provider_member(d.provider_id) then raise exception 'Independent reviewer required'; end if;
 insert into audit_logs(actor_id,action,entity_type,entity_id,after_data)
 values(auth.uid(),'VIEW_VERIFICATION_DETAILS','payout_destination',d.id::text,jsonb_build_object('method',d.method));
 return jsonb_build_object('holder',d.account_holder_name,'destination',case when d.method='UPI' then d.upi_id else d.bank_account_number end,'ifsc',d.bank_ifsc);
end $$;
revoke execute on function public.admin_review_target(uuid) from public,anon;
grant execute on function public.admin_review_target(uuid) to authenticated;
commit;
