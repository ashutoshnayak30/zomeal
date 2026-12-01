begin;
-- Recognise only explicit alternatives, not commas (which mean included sides).
create or replace function public.meal_base_alternatives(label text) returns text[]
language sql immutable set search_path=public as $$
 with parts as (select trim(x) name from unnest(string_to_array(split_part(coalesce(label,''),' · Portions:',1),'/')) x)
 select case when count(*)>1 and bool_and(lower(name)=any(array['rice','roti','paratha','chapati','chapatti','puri','poori']))
 then array_agg(name) else array[]::text[] end from parts;
$$;

create or replace function public.meal_base_options(dishes jsonb) returns table(name text)
language sql immutable set search_path=public as $$
 select distinct trim(b) from jsonb_array_elements(coalesce(dishes,'[]')) s
 cross join lateral unnest(case when s->>'category'='CARB' then
   case when cardinality(meal_base_alternatives(s->>'name'))>0 then meal_base_alternatives(s->>'name') else array[s->>'name'] end
 else array(select unnest(meal_base_alternatives(part)) from unnest(string_to_array(split_part(s->>'name',' · Portions:',1),',')) part) end) b
 where trim(b)<>'';
$$;

create or replace function public.meal_sides_with_base(dishes jsonb, chosen text) returns jsonb
language plpgsql immutable set search_path=public as $$
declare s jsonb; part text; result jsonb:='[]'; added boolean:=false; options text[]; canonical text;
begin
 select name into canonical from meal_base_options(dishes) where lower(name)=lower(trim(chosen)) limit 1;
 if canonical is null then raise exception 'Choose a base offered by this kitchen'; end if;
 for s in select value from jsonb_array_elements(coalesce(dishes,'[]')) loop
  if s->>'category'='CARB' then
   if not added then result:=result||jsonb_build_array(s||jsonb_build_object('name',canonical,'category','CARB')); added:=true; end if;
  else
   foreach part in array string_to_array(split_part(s->>'name',' · Portions:',1),',') loop
    options:=meal_base_alternatives(part);
    if cardinality(options)>0 then
     if not added then result:=result||jsonb_build_array(s||jsonb_build_object('name',canonical,'category','CARB')); added:=true; end if;
    elsif trim(part)<>'' then result:=result||jsonb_build_array(s||jsonb_build_object('name',trim(part))); end if;
   end loop;
  end if;
 end loop;
 return result;
end $$;

alter table public.subscription_meals add column if not exists selected_base text;

create or replace function public.customer_select_daily_meal_with_base(target_meal_id uuid,target_item_id uuid,target_base text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare m subscription_meals; menu uuid; sides jsonb; cutoff timestamptz; base text;
begin
 select * into m from subscription_meals where id=target_meal_id and customer_id=auth.uid() for update;
 if m.id is null then raise exception 'Meal was not found'; end if;
 cutoff:=(m.service_date+case m.meal_slot when 'LUNCH' then time '08:00' else time '18:00' end) at time zone 'Asia/Kolkata';
 if now()>=cutoff or m.status not in ('SCHEDULED','PAUSED') or m.wallet_charged_at is not null then
  raise exception 'This meal is locked. Choose an upcoming meal before its cutoff.';
 end if;
 menu:=current_side_menu(m.provider_id,m.service_date);
 if not exists(select 1 from menu_days d join menu_day_choices c on c.menu_day_id=d.id
  join menu_items i on i.id=c.menu_item_id where d.menu_id=menu and d.day_of_week=extract(isodow from m.service_date)
  and d.meal_slot=m.meal_slot and d.is_available and c.choice_group='MAIN_COURSE'
  and i.id=target_item_id and i.provider_id=m.provider_id and i.status='APPROVED') then
  raise exception 'This main course is not offered for this meal';
 end if;
 sides:=menu_side_dishes(menu,extract(isodow from m.service_date)::integer,m.meal_slot);
 if exists(select 1 from meal_base_options(sides)) then
  select name into base from meal_base_options(sides) where lower(name)=lower(trim(target_base)) limit 1;
  if base is null then raise exception 'Choose a base offered by this kitchen'; end if;
  sides:=meal_sides_with_base(sides,base);
 elsif nullif(trim(target_base),'') is not null then raise exception 'This kitchen has not offered a base choice'; end if;
 update subscription_meals set selected_menu_item_id=target_item_id,selected_base=base,side_dishes=sides,updated_at=now() where id=m.id;
 return jsonb_build_object('meal_id',m.id,'selected_menu_item_id',target_item_id,'selected_base',base,'side_dishes',sides);
end $$;

-- An approval sync must not silently restore every alternative after a choice.
create or replace function public.keep_selected_meal_base() returns trigger
language plpgsql security definer set search_path=public as $$
begin
 if new.provider_id is distinct from old.provider_id then new.selected_base:=null;
 elsif new.selected_base is not null and new.side_dishes is distinct from old.side_dishes
  and exists(select 1 from meal_base_options(new.side_dishes)) then
  new.side_dishes:=meal_sides_with_base(new.side_dishes,new.selected_base);
 end if;
 return new;
end $$;
create trigger zz_keep_selected_meal_base before update of side_dishes,provider_id on public.subscription_meals
for each row execute function public.keep_selected_meal_base();

revoke all on function public.meal_base_alternatives(text),public.meal_base_options(jsonb),public.meal_sides_with_base(jsonb,text),public.keep_selected_meal_base(),public.customer_select_daily_meal_with_base(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.customer_select_daily_meal_with_base(uuid,uuid,text) to authenticated;
notify pgrst,'reload schema';
commit;
