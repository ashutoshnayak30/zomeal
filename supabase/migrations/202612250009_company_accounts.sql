-- Expense subledger. Original bills remain available after a correction.
create table public.company_vendors(
 id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 2 and 100),
 code text not null unique check(code ~ '^[A-Z0-9_-]{2,32}$'), creator uuid not null,
 terms int not null check(terms between 0 and 365)
);
create unique index company_vendor_name on company_vendors(lower(trim(name)));
create table public.company_bills(
 id uuid primary key default gen_random_uuid(), vendor uuid references company_vendors,
 department text not null references work_departments, category text not null check(category in
 ('Rent','Cloud & servers','Software','Travel','Utilities','Supplies','Professional services','Employer costs','Insurance','Maintenance','Other','Campaign')),
 incurred date not null check(isfinite(incurred)),due date not null check(isfinite(due) and due>=incurred),
 reference text not null check(reference ~ '^[A-Z0-9][A-Z0-9./:_-]{1,79}$'),
 description text not null check(length(description) between 3 and 240),
 amount bigint not null check(amount between 1 and 100000000000),
 creator uuid not null references auth.users, created timestamptz default now(),
 decision text not null default 'Pending' check(decision in ('Pending','Approved','Rejected','Voided')),
 reviewer uuid,reviewed timestamptz,reason text check(length(reason)<=240),
 ad uuid references growth_costs,repeat_monthly boolean not null default false,
 parent uuid references company_bills, stopped date,void_reason text, void_actor uuid,
 check((ad is not null)=(category='Campaign')),check(not repeat_monthly or (vendor is not null and parent is null and ad is null))
);
create unique index company_invoice_once on company_bills(coalesce(vendor,creator),reference) where decision in ('Pending','Approved');
create unique index company_ad_once on company_bills(ad) where decision in ('Pending','Approved');
create unique index company_repeat_once on company_bills(parent,date_trunc('month',incurred::timestamp)) where decision in ('Pending','Approved');
create table public.company_transfers(
 id uuid primary key default gen_random_uuid(),bill uuid not null references company_bills,
 amount bigint not null check(amount>0),paid date not null check(isfinite(paid)),
 utr text unique not null check(utr ~ '^[A-Z0-9][A-Z0-9/-]{3,63}$'),
 recorder uuid not null, recorded timestamptz default now(),checker uuid,checked timestamptz,
 statement text check(length(statement) between 3 and 120)
);
create index company_transfer_bill on company_transfers(bill);
alter table company_vendors enable row level security;
alter table company_bills enable row level security;
alter table company_transfers enable row level security;
revoke all on company_vendors,company_bills,company_transfers from public,anon,authenticated;

insert into finance_accounts(code,name,account_type,normal_balance) values
 ('2410','Vendor bills payable','LIABILITY','CREDIT'),('2420','Staff reimbursements payable','LIABILITY','CREDIT'),
 ('5200','Company operating costs','EXPENSE','DEBIT'),('5210','Campaign invoices','EXPENSE','DEBIT');

-- Prevent an independent journal-only reversal from orphaning the bill.
create function public.company_guard() returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 if new.reverses_entry_id is not null and exists(select from finance_journal_entries where id=new.reverses_entry_id and source_type in ('company_bill','company_transfer'))
 then raise exception 'Correct this entry in company expenses'; end if;
 return new;
end $$;
create trigger company_guard before insert on finance_journal_entries for each row execute function company_guard();

create view public.company_open as
 select b.*,coalesce(v.name,u.email) payee,coalesce(t.total,0) paid,coalesce(t.pending,0) unmatched
 from company_bills b left join company_vendors v on v.id=b.vendor join auth.users u on u.id=b.creator
 left join lateral(select sum(amount) total,sum(amount) filter(where checked is null) pending from company_transfers where bill=b.id)t on true;
revoke all on company_open from public,anon,authenticated;

create function public.company_workspace(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 ctx jsonb:=staff_workspace('session'); boss boolean:=(ctx->>'super')::boolean;uid uuid:=auth.uid();
 sid uuid:=(args->>'scope')::uuid; dept text; manager boolean:=false; finance boolean; books boolean;
 today date:=(now() at time zone 'Asia/Kolkata')::date;
 mo date:=date_trunc('month',coalesce((args->>'month')::date,today)::timestamp)::date;
 stopday date:=(mo+interval '1 month')::date;
 item uuid:=(args->>'id')::uuid; vid uuid:=(args->>'vendor')::uuid; adid uuid:=(args->>'ad')::uuid;
 dt date:=(args->>'day')::date; amount_in numeric:=(args->>'amount')::numeric;
 ref text:=upper(trim(args->>'ref')); note text:=trim(args->>'note'); cat text:=args->>'category';
 billrow company_bills%rowtype; parentrow company_bills%rowtype; adrow growth_costs%rowtype;
 debit text;credit text; posting bigint; posted date; result jsonb; journal uuid;
begin
 if not boss then
  select p.department,p.level in ('manager','executive') into dept,manager from work_members m join work_positions p on p.id=m.position_id
   where m.person=uid and m.id=sid and m.revoked_at is null and exists(select from jsonb_array_elements(ctx->'assignments') x where x->>'id'=sid::text) for share of m;
  if not found then raise exception 'Active staff required'; end if;
 end if;
 finance:=boss or (manager and dept='Finance');
 books:=finance or (manager and dept in ('Accounts','Treasury'));
 if op='board' then
  with visible as materialized (
   select b.* from company_open b where (books or (b.vendor is null and b.creator=uid))
   and ((incurred>=mo and incurred<stopday) or decision='Pending' or (decision='Approved' and (paid<amount or unmatched>0 or (repeat_monthly and stopped is null)))
    or exists(select from company_transfers where bill=b.id and paid>=mo and paid<stopday))
  )
  select jsonb_build_object('books',books,'finance',finance,'canPay',finance or dept='Treasury' and manager,'canMatch',finance or dept='Accounts' and manager,
   'today',today,'month',mo,'departments',(select jsonb_agg(name order by name) from work_departments where books or boss),
   'vendors',(select jsonb_agg(v order by name) from company_vendors v where books),
   'bills',(select jsonb_agg(to_jsonb(v)||jsonb_build_object('mine',creator=uid,'overdue',decision='Approved' and paid<amount and due<today,
    'repeatDue',repeat_monthly and stopped is null and decision='Approved' and incurred<mo and not exists(select from company_bills child where child.parent=v.id and child.incurred>=mo and child.incurred<stopday and child.decision in ('Pending','Approved'))) order by due,created) from visible v),
   'transfers',(select jsonb_agg((case when books then to_jsonb(t) else to_jsonb(t)-'statement'-'recorder'-'checker' end)||jsonb_build_object('mine',t.recorder=uid) order by paid desc)
    from company_transfers t where exists(select from visible where id=t.bill)),
   'ads',(select jsonb_agg(jsonb_build_object('id',g.id,'ref',g.reference,'amount',g.amount,'day',g.day)) from growth_costs g where books and decision='Approved'
    and not exists(select from company_bills where ad=g.id and decision in ('Pending','Approved'))))
  into result;
  return result;
 end if;
 if op in ('bill','claim','pay') and (amount_in is null or amount_in not between 0.01 and 1000000000 or amount_in<>round(amount_in,2) or dt is null or dt>today) then raise exception 'Check date and amount (maximum two decimals)'; end if;
 if op='vendor' and books then
  insert into company_vendors(name,code,terms,creator) values(trim(args->>'name'),ref,(args->>'terms')::int,uid) returning id into item;
 elsif op='claim' or (books and op='bill') then
  if op='claim' then
   vid:=null;adid:=null;item:=null;
   if boss then dept:=args->>'department'; end if;
  else
   if vid is null then raise exception 'Vendor required'; end if;
   dept:=args->>'department';
  end if;
  if item is not null then
   select * into parentrow from company_bills where id=item and repeat_monthly and stopped is null and decision='Approved' for update;
   if not found or parentrow.vendor<>vid or parentrow.category<>cat or dt<date_trunc('month',parentrow.incurred::timestamp)+interval '1 month' then raise exception 'Check recurring source'; end if;
  end if;
  if adid is not null then
   select * into adrow from growth_costs where id=adid and decision='Approved';
   if not found or dt<>adrow.day or adrow.amount<>amount_in*100 or ref<>adrow.reference then raise exception 'Match the approved campaign expense'; end if;
   cat:='Campaign';dept:='Marketing';
  elsif exists(select from growth_costs where reference=ref) or exists(select from hr_bank where utr=ref) then
   raise exception 'Use the original campaign or payroll record';
  end if;
  insert into company_bills(vendor,department,category,incurred,due,reference,description,amount,creator,ad,repeat_monthly,parent)
  values(vid,dept,cat,dt,case when op='claim' then dt+7 else coalesce((args->>'due')::date,dt+(select terms from company_vendors where id=vid)) end,
    ref,note,amount_in*100,uid,adid,coalesce(args->>'repeat'='yes',false),item) returning id into item;
 elsif op='match' and (finance or (dept='Accounts' and manager)) then
  update company_transfers set checker=uid,checked=now(),statement=note where id=item and recorder<>uid and checked is null and paid=dt and ref=utr and amount=amount_in*100 and note is not null
   and exists(select from company_bills where id=bill and (vendor is not null or creator<>uid));
  if not found then raise exception 'Independent reviewer must match date, amount and reference'; end if;
 else
  select * into billrow from company_bills where id=item and books for update;
  if not found then raise exception 'Bill unavailable'; end if;
  credit:=case when billrow.vendor is null then '2420' else '2410' end;
  debit:=case when billrow.ad is null then '5200' else '5210' end;
  if op in ('Approved','Rejected') and finance and billrow.creator<>uid and billrow.decision='Pending' and coalesce(length(note),0)>=3 then
   update company_bills set decision=op,reviewer=uid,reviewed=now(),reason=note where id=item;
   if op='Approved' then posting:=billrow.amount;posted:=billrow.incurred; end if;
  elsif op='stop' and finance and billrow.repeat_monthly and billrow.stopped is null then
   update company_bills set stopped=today where id=item;
  elsif op='void' and finance and billrow.creator<>uid and billrow.decision='Approved' and coalesce(length(note),0)>=3
   and not exists(select from company_transfers where bill=item) then
   update company_bills set decision='Voided',void_reason=note,void_actor=uid where id=item;
   posting:=billrow.amount;posted:=billrow.incurred;
   select credit,debit into debit,credit;
  elsif op='pay' and (finance or (dept='Treasury' and manager)) and billrow.decision='Approved'
   and (billrow.vendor is not null or billrow.creator<>uid) then
   if dt<billrow.incurred or amount_in*100+(select coalesce(sum(amount),0) from company_transfers where bill=item)>billrow.amount then raise exception 'Invalid payment date or amount exceeds outstanding'; end if;
   if exists(select from hr_bank where utr=ref) or exists(select from finance_external_transactions where upper(trim(external_reference))=ref)
    or exists(select from provider_payout_requests where upper(trim(payment_reference))=ref) then raise exception 'Payment already referenced elsewhere'; end if;
   insert into company_transfers(bill,amount,paid,utr,recorder) values(item,amount_in*100,dt,ref,uid) returning id into item;
   posting:=amount_in*100;posted:=dt;debit:=credit;credit:='1010';
  else raise exception 'Action unavailable. Check role, status, reviewer and reason'; end if;
  if posting is not null then
   journal:=post_finance_journal(case when op='pay' then 'company_transfer' else 'company_bill' end,item::text,'COMPANY_'||upper(op),
    posted::timestamp at time zone 'Asia/Kolkata',billrow.category||' · '||op,coalesce(ref,billrow.reference),
    jsonb_build_array(jsonb_build_object('account_code',debit,'debit_paise',posting),jsonb_build_object('account_code',credit,'credit_paise',posting)));
  end if;
 end if;
 insert into audit_logs(actor_id,action,entity_type,entity_id,after_data) values(uid,'COMPANY_'||upper(op),'company_expenses',item::text,jsonb_build_object('journal',journal));
 return jsonb_build_object('id',item);
exception when unique_violation then raise exception 'Duplicate vendor, invoice, campaign, recurring month or payment reference';
end $$;
revoke all on function public.company_workspace(text,jsonb) from public,anon;
grant execute on function public.company_workspace(text,jsonb) to authenticated;
-- Monthly management accounts. No re-counting campaign invoices or partner payouts as costs.
create function public.company_results(op text,args jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 ctx jsonb:=staff_workspace('session'); chosen date:=date_trunc('month',(args->>'month')::date::timestamp)::date;
 report jsonb;
begin
 if not coalesce((ctx->>'super')::boolean,false) and not exists(select from jsonb_array_elements(ctx->'assignments') a where a->>'id'=args->>'scope' and a->>'department' in ('Finance','Accounts') and a->>'level' in ('manager','executive')) then raise exception 'Finance access required'; end if;
 if op is distinct from 'month' or chosen is null or not isfinite(chosen) then raise exception 'Month required'; end if;
 with periods as (select x::date m,(x+interval '1 month')::date until from generate_series(chosen-interval '5 months',chosen,interval '1 month') x),
 totals as (
  select m,
   (select sum(g.amount) from growth_costs g where g.decision='Approved' and g.day between m and until-1 and not exists(select from company_bills b where b.ad=g.id and b.decision='Approved')) unlinked_ads,
   (select count(*) from hr_pay where period=m and state='Submitted') salary_reviews,
   (select sum(amount_paise) from finance_external_transactions e where status='SETTLED' and (occurred_at at time zone 'Asia/Kolkata')::date between m and until-1
    and (exists(select from company_transfers t where t.utr=upper(trim(e.external_reference))) or exists(select from hr_bank h where h.utr=upper(trim(e.external_reference))))) duplicate_register,
   (select sum(commission_paise) from provider_financial_ledger where entry_type in ('MEAL_EARNING','REVERSAL') and (metadata->>'is_test') is distinct from 'true'
    and coalesce(service_date,(created_at at time zone 'Asia/Kolkata')::date) between m and until-1) commission,
   (select sum(platform_fee_paise) from payment_orders where not test_mode and status='CAPTURED' and (coalesce(captured_at,verified_at,updated_at) at time zone 'Asia/Kolkata')::date between m and until-1) fees,
   (select round(sum(earned+extra+incentive+coalesce((breakdown->>'arrears')::numeric,0))*100) from hr_pay where period=m and state='Approved') payroll,
   (select sum(amount) from growth_costs where decision='Approved' and day between m and until-1) advertising,
   (select sum(amount) from company_bills where ad is null and decision='Approved' and incurred between m and until-1) overhead,
   (select sum(amount) from company_bills where decision='Pending' and incurred between m and until-1) pending,
   (select round(sum(p.net)*100) from hr_pay p join hr_bank b on b.payroll=p.id where p.state='Approved' and b.paid_on between m and until-1) salary_paid,
   (select sum(amount) from company_transfers where paid between m and until-1) bills_paid,
   (select sum(amount) from company_transfers where paid between m and until-1 and checked is null) unmatched,
   bank.*
  from periods cross join lateral (
   select sum(amount_paise) filter(where transaction_type='GATEWAY_FEE') gateway,
    sum(amount_paise) filter(where transaction_type='COLLECTION') receipts,
    sum(amount_paise) filter(where transaction_type<>'COLLECTION') bank_out
    from finance_external_transactions e where status='SETTLED' and (occurred_at at time zone 'Asia/Kolkata')::date between m and until-1
     and not exists(select from company_transfers t where t.utr=upper(trim(e.external_reference)))
     and not exists(select from hr_bank h where h.utr=upper(trim(e.external_reference)))
  )bank
 ), amounts as (
   select *,coalesce(commission,0)+coalesce(fees,0) revenue,
    coalesce(payroll,0)+coalesce(advertising,0)+coalesce(overhead,0)+coalesce(gateway,0) costs,
    coalesce(bank_out,0)+coalesce(salary_paid,0)+coalesce(bills_paid,0) gross_burn from totals
 )
 select jsonb_agg(to_jsonb(a)||jsonb_build_object('has_activity',coalesce(commission,fees,payroll,advertising,overhead,gateway) is not null,'has_cash',coalesce(bank_out,salary_paid,bills_paid,receipts) is not null,'profit',revenue-costs,'burn',gross_burn-coalesce(receipts,0)) order by m) into report from amounts a;
 return jsonb_build_object('history',report);
end $$;
revoke all on function public.company_results(text,jsonb) from public,anon;
grant execute on function public.company_results(text,jsonb) to authenticated;
