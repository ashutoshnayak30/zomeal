-- Read-only aggregate reporting. No user-entered text, contact details or payment references.
create function public.biki_brief(op text,args jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 ctx jsonb:=staff_workspace('session'); boss boolean:=(ctx->>'super')::boolean;
 sid uuid:=(args->>'scope')::uuid; dept text; manager boolean:=false; all_teams boolean:=false;
 today date:=(now() at time zone 'Asia/Kolkata')::date;
 chosen date:=coalesce((args->>'day')::date,today-1);
 lo timestamptz:=(chosen-28)::timestamp at time zone 'Asia/Kolkata';
 hi timestamptz:=(chosen+1)::timestamp at time zone 'Asia/Kolkata';
 result jsonb;
begin
 if op is distinct from 'daily' or chosen not between today-365 and today then raise exception 'Choose a day within the last year'; end if;
 if boss then manager:=true;all_teams:=true;sid:=null;
 else
  select p.department,p.level in ('manager','executive'),m.overview and p.level in ('manager','executive')
   into dept,manager,all_teams from work_members m join work_positions p on p.id=m.position_id
   where m.id=sid and m.person=auth.uid() and m.revoked_at is null
    and exists(select from jsonb_array_elements(ctx->'assignments') x where x->>'id'=sid::text);
  if not found then raise exception 'Active position required'; end if;
 end if;
 with tasks as materialized (
  select p.department,t.status,t.due,t.member_id,t.updated_at from work_tasks t
  join work_members m on m.id=t.member_id join work_positions p on p.id=m.position_id
  where all_teams or (p.department=dept and (manager or m.id=sid))
 ), teams as (
  select d.name,count(t.status) filter(where t.status<>'Done') pending,
   count(*) filter(where t.status='Blocked') blocked,
   count(*) filter(where t.status<>'Done' and t.due<today) overdue,
   count(*) filter(where t.status='Review') waiting,
   count(*) filter(where t.status='Done' and (t.updated_at at time zone 'Asia/Kolkata')::date=chosen) completed
  from work_departments d left join tasks t on t.department=d.name
  where all_teams or d.name=dept group by d.name
 ), facts(day,metric,n) as (
  select chosen-i,measure.key,measure.value from generate_series(0,28) i
  left join (select (updated_at at time zone 'Asia/Kolkata')::date dt,count(*) as completed
    from tasks where status='Done' and (boss or department=dept) and updated_at >=lo and updated_at<hi group by 1) a on a.dt=chosen-i
  cross join lateral (values ('completed',coalesce(a.completed,0)::numeric)) measure(key,value)
  where true
  union all
  select chosen-i,measure.key,measure.value from generate_series(0,28) i
  left join (select (occurred_at at time zone 'Asia/Kolkata')::date dt,count(*) filter(where kind='call') as calls, count(*) filter(where completed_followup) as followups, count(*) filter(where kind='approve') as wins, count(*) filter(where kind='create') as new_leads
    from crm_events where (boss or (department=dept and (manager or member_id=sid))) and occurred_at >=lo and occurred_at<hi group by 1) a on a.dt=chosen-i
  cross join lateral (values ('calls',coalesce(a.calls,0)::numeric),('followups',coalesce(a.followups,0)::numeric),('wins',coalesce(a.wins,0)::numeric),('new_leads',coalesce(a.new_leads,0)::numeric)) measure(key,value)
  where boss or dept in ('Sales','Telecalling')
  union all
  select chosen-i,measure.key,measure.value from generate_series(0,28) i
  left join (select (created at time zone 'Asia/Kolkata')::date dt,count(*) as tickets
    from help_cases where (manager or owner_id=sid) and created >=lo and created<hi group by 1) a on a.dt=chosen-i
  cross join lateral (values ('tickets',coalesce(a.tickets,0)::numeric)) measure(key,value)
  where boss or dept='Customer support'
  union all
  select chosen-i,measure.key,measure.value from generate_series(0,28) i
  left join (select (resolved at time zone 'Asia/Kolkata')::date dt,count(*) as resolved, round(avg(extract(epoch from resolved-created)/60)) as resolution_minutes
    from help_cases where (manager or owner_id=sid) and resolved >=lo and resolved<hi group by 1) a on a.dt=chosen-i
  cross join lateral (values ('resolved',coalesce(a.resolved,0)::numeric),('resolution_minutes',a.resolution_minutes::numeric)) measure(key,value)
  where boss or dept='Customer support'
  union all
  select chosen-i,measure.key,measure.value from generate_series(0,28) i
  left join (select service_date dt,count(*) filter(where status='DELIVERED') as delivered, count(*) filter(where status='PAUSED') as paused, count(*) filter(where status='CANCELLED') as cancelled
    from subscription_meals where true and service_date between chosen-28 and chosen group by 1) a on a.dt=chosen-i
  cross join lateral (values ('delivered',coalesce(a.delivered,0)::numeric),('paused',coalesce(a.paused,0)::numeric),('cancelled',coalesce(a.cancelled,0)::numeric)) measure(key,value)
  where boss or (manager and dept in ('Operations','Delivery'))
  union all
  select chosen-i,measure.key,measure.value from generate_series(0,28) i
  left join (select (coalesce(captured_at,verified_at,updated_at) at time zone 'Asia/Kolkata')::date dt,coalesce(sum(amount_paise) filter(where status='CAPTURED'),0) as collections, coalesce(sum(platform_fee_paise) filter(where status='CAPTURED'),0) as fees, count(*) filter(where status='FAILED') as failed
    from payment_orders where test_mode=false and coalesce(captured_at,verified_at,updated_at) >=lo and coalesce(captured_at,verified_at,updated_at)<hi group by 1) a on a.dt=chosen-i
  cross join lateral (values ('collections',coalesce(a.collections,0)::numeric),('fees',coalesce(a.fees,0)::numeric),('failed',coalesce(a.failed,0)::numeric)) measure(key,value)
  where boss or (manager and dept in ('Finance','Accounts'))
  union all
  select chosen-i,measure.key,measure.value from generate_series(0,28) i
  left join (select coalesce(service_date,(created_at at time zone 'Asia/Kolkata')::date) dt,sum(commission_paise) as commission, sum(gross_paise) as meal_value
    from provider_financial_ledger where entry_type in ('MEAL_EARNING','REVERSAL') and coalesce((metadata->>'is_test')::boolean,false)=false and coalesce(service_date,(created_at at time zone 'Asia/Kolkata')::date) between chosen-28 and chosen group by 1) a on a.dt=chosen-i
  cross join lateral (values ('commission',coalesce(a.commission,0)::numeric),('meal_value',coalesce(a.meal_value,0)::numeric)) measure(key,value)
  where boss or (manager and dept in ('Finance','Accounts'))
  union all
  select chosen-i,measure.key,measure.value from generate_series(0,28) i
  left join (select (paid_at at time zone 'Asia/Kolkata')::date dt,sum(amount_paise) as paid
    from provider_payout_requests where status='PAID' and paid_at >=lo and paid_at<hi group by 1) a on a.dt=chosen-i
  cross join lateral (values ('paid',coalesce(a.paid,0)::numeric)) measure(key,value)
  where boss or (manager and dept in ('Finance','Treasury','Accounts'))
  union all
  select chosen-i,measure.key,measure.value from generate_series(0,28) i
  left join (select day dt,sum(amount) as ads, sum(clicks) as clicks
    from growth_costs where decision='Approved' and day between chosen-28 and chosen group by 1) a on a.dt=chosen-i
  cross join lateral (values ('ads',coalesce(a.ads,0)::numeric),('clicks',coalesce(a.clicks,0)::numeric)) measure(key,value)
  where boss or (manager and dept='Marketing')
  union all
  select chosen-i,measure.key,measure.value from generate_series(0,28) i
  left join (select (linked_at at time zone 'Asia/Kolkata')::date dt,count(*) as attributed
    from growth_links where true and linked_at >=lo and linked_at<hi group by 1) a on a.dt=chosen-i
  cross join lateral (values ('attributed',coalesce(a.attributed,0)::numeric)) measure(key,value)
  where boss or (manager and dept='Marketing')
  union all
  select chosen-i,measure.key,measure.value from generate_series(0,28) i
  left join (select day dt,count(*) as attendance
    from hr_time where true and day between chosen-28 and chosen group by 1) a on a.dt=chosen-i
  cross join lateral (values ('attendance',coalesce(a.attendance,0)::numeric)) measure(key,value)
  where boss or (manager and dept='HR')
  union all
  select chosen-i,measure.key,measure.value from generate_series(0,28) i
  left join (select (created at time zone 'Asia/Kolkata')::date dt,count(*) as safety
    from help_cases where (category='Food safety' or (category='Meal' and subject='Food safety')) and created >=lo and created<hi group by 1) a on a.dt=chosen-i
  cross join lateral (values ('safety',coalesce(a.safety,0)::numeric)) measure(key,value)
  where boss or (manager and dept='Quality & safety')
  union all
  select chosen-i,measure.key,measure.value from generate_series(0,28) i
  left join (select (created_at at time zone 'Asia/Kolkata')::date dt,count(*) as kitchens
    from providers where true and created_at >=lo and created_at<hi group by 1) a on a.dt=chosen-i
  cross join lateral (values ('kitchens',coalesce(a.kitchens,0)::numeric)) measure(key,value)
  where boss or (manager and dept='Partner onboarding')
 ), days as (select day,jsonb_object_agg(metric,n) vals from facts group by day)
 select jsonb_build_object('day',chosen,'today',today,'generated',now(),'scope',case when boss then 'Zomeal' when manager then dept else dept||' · My work' end,
 'series',(select jsonb_agg(jsonb_build_object('day',day,'values',vals) order by day) from days),
 'teams',(select jsonb_agg(t order by overdue desc,blocked desc,name) from teams t),
 'live',jsonb_strip_nulls(jsonb_build_object(
 'callbacks',case when boss or dept in ('Sales','Telecalling') then (select count(*) from crm_leads where next_at<now() and (boss or (department=dept and (manager or owner_id=sid)))) end,
 'urgent',case when boss or dept='Customer support' then (select count(*) from help_queue where state<>'Resolved' and priority='Critical' and (manager or owner_id=sid)) end,
 'late_cases',case when boss or dept='Customer support' then (select count(*) from help_queue where state<>'Resolved' and due<now() and (manager or owner_id=sid)) end,
 'food',case when boss or (manager and dept='Quality & safety') then (select count(*) from help_cases where state<>'Resolved' and (category='Food safety' or (category='Meal' and subject='Food safety'))) end,
 'unassigned',case when boss or (manager and dept in ('Delivery','Operations')) then (select count(*) from subscription_meals where service_date=today and status not in ('CANCELLED','PAUSED','DELIVERED') and delivery_personnel_id is null) end,
 'payouts',case when boss or (manager and dept in ('Finance','Treasury')) then (select count(*) from provider_payout_requests where status in ('PENDING','APPROVED','PROCESSING') and requested_at<now()-interval '24 hours') end,
 'cash',case when boss or (manager and dept in ('Finance','Accounts')) then (select count(*) from partner_cash_receipts where status='PENDING' and created_at<now()-interval '24 hours') end,
 'payroll',case when boss or (manager and dept in ('HR','Finance')) then (select count(*) from hr_pay where state='Submitted') end,
 'leave',case when boss or (manager and dept='HR') then (select count(*) from hr_leave where state='Pending') end,
 'budget',case when boss or (manager and dept in ('Marketing','Finance')) then (select count(*) from growth_campaigns c where budget<(select sum(amount) from growth_costs where campaign=c.code and decision='Approved')) end,
 'onboarding',case when boss or (manager and dept='Partner onboarding') then (select count(*) from providers where status='PENDING_APPROVAL') end,
 'subscriptions',case when boss or (manager and dept='Operations') then (select count(distinct customer_id) from customer_subscriptions where status='ACTIVE' and today between start_date and end_date) end,
 'active_kitchens',case when boss or (manager and dept in ('Operations','Partner onboarding')) then (select count(*) from providers where status='ACTIVE') end
 ))) into result;
 return result;
end $$;
revoke all on function public.biki_brief(text,jsonb) from public,anon;
grant execute on function public.biki_brief(text,jsonb) to authenticated;
