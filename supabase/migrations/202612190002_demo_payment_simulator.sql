begin;
create table public.demo_payment_accounts(
 provider_id uuid primary key references public.providers(id) on delete cascade,
 owner_id uuid not null references auth.users(id) on delete cascade
);
create table public.demo_payment_runs(
 id uuid primary key,provider_id uuid not null references public.demo_payment_accounts(provider_id) on delete cascade,
 owner_id uuid not null, amount_paise bigint not null check(amount_paise between 100000 and 10000000),
 preferred_method text not null check(preferred_method in ('UPI','BANK_TRANSFER','CASH')),
 status text not null check(status in ('PENDING','APPROVED','PROCESSING','PAID','CANCELLED')),
 requested_at timestamptz not null default now(),paid_at timestamptz,
 payment_reference text generated always as (case when status='PAID' then 'DEMO-'||id::text end) stored
);
create unique index demo_payment_open on public.demo_payment_runs(provider_id) where status not in ('PAID','CANCELLED');
alter table public.demo_payment_accounts enable row level security;
alter table public.demo_payment_runs enable row level security;
revoke all on public.demo_payment_accounts, public.demo_payment_runs from public,anon,authenticated;

create function public.demo_payment_owner(k uuid) returns uuid language sql stable security definer set search_path=public,pg_temp as $$
 select a.owner_id from demo_payment_accounts a join provider_demo_sessions s using(provider_id)
 join provider_members m on m.provider_id=a.provider_id and m.user_id=a.owner_id
 join profiles f on f.id=a.owner_id
 where a.provider_id=k and s.enabled and s.expires_at>now() and f.is_active and m.is_active and upper(m.member_role)='OWNER'
$$;
revoke all on function public.demo_payment_owner(uuid) from public,anon,authenticated;

create function public.admin_payment_simulator(payload jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare act text:=payload->>'action'; k uuid:=(payload->>'provider_id')::uuid; owner_uid uuid; rec demo_payment_runs; run_id uuid:=(payload->>'id')::uuid;
begin
 if auth.uid() is null or not coalesce(is_super_administrator(),false) then raise exception 'Super admin only'; end if;
 if act='list' then
 return jsonb_build_object('accounts',coalesce((select jsonb_agg(jsonb_build_object('id',a.provider_id,'name',p.display_name,'active',demo_payment_owner(a.provider_id) is not null,
 'runs',(select jsonb_agg(to_jsonb(t)) from (select id,status,preferred_method,amount_paise,payment_reference,requested_at,paid_at from demo_payment_runs where provider_id=a.provider_id and owner_id=a.owner_id order by requested_at desc limit 10)t)))
 from demo_payment_accounts a join providers p on p.id=a.provider_id),'[]'));
 end if;
 perform 1 from provider_demo_sessions where provider_id=k for update;
 owner_uid:=demo_payment_owner(k);
 if owner_uid is null then raise exception 'An active allowlisted demo kitchen is required'; end if;
 if act='PENDING' then
 insert into demo_payment_runs(id,provider_id,owner_id,amount_paise,preferred_method,status)
 values(run_id,k,owner_uid,(payload->>'amount')::bigint,payload->>'method',act) returning * into rec;
 else
 update demo_payment_runs set status=act,paid_at=case when act='PAID' then now() end
 where id=run_id and provider_id=k and owner_id=owner_uid and
 ((status='PENDING' and act='APPROVED') or (status='APPROVED' and act='PROCESSING') or (status='PROCESSING' and act='PAID')
 or (status not in ('PAID','CANCELLED') and act='CANCELLED')) returning * into rec;
 if not found then raise exception 'Invalid or already completed demo step'; end if;
 end if;
 insert into provider_notifications(provider_id,recipient_user_id,category,title,message,destination,entity_type,entity_id)
 values(k,owner_uid,'PAYOUT','DEMO · Payout '||lower(act),'Simulation only · ₹'||(rec.amount_paise/100.0)::numeric(12,2)||' · '||rec.preferred_method||'. No money transferred.','EARNINGS','demo_payment',rec.id::text);
 insert into audit_logs(actor_id,action,entity_type,entity_id,after_data) values(auth.uid(),'DEMO_PAYMENT_'||act,'demo_payment',rec.id::text,jsonb_build_object('provider_id',k,'amount',rec.amount_paise));
 return jsonb_build_object('id',rec.id,'status',act);
end $$;
revoke all on function public.admin_payment_simulator(jsonb) from public,anon;
grant execute on function public.admin_payment_simulator(jsonb) to authenticated;
create function public.partner_demo_payments() returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare k uuid:=kitchen_book_provider();
begin
 if auth.uid() is null or auth.uid() is distinct from demo_payment_owner(k) then return '{"runs":[]}'::jsonb; end if;
 return jsonb_build_object('runs',coalesce((select jsonb_agg(to_jsonb(t)) from (select id,status,preferred_method,amount_paise,requested_at,paid_at,payment_reference,true as demo from demo_payment_runs where provider_id=k and owner_id=auth.uid() order by requested_at desc limit 10)t),'[]'));
end $$;
revoke all on function public.partner_demo_payments() from public,anon;
grant execute on function public.partner_demo_payments() to authenticated;
commit;
