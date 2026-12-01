-- Recipe identities only. Never rewrite delivered meal snapshots or financial records.
create function public.recipe_dish_key(value text) returns text
language sql immutable set search_path=public as $$
 select lower(trim(regexp_replace(coalesce(value,''),'[[:space:]]+',' ','g')));
$$;
create function public.recipe_side_names(value text) returns table(name text)
language sql immutable set search_path=public as $$
 select min(trim(part)) from regexp_split_to_table(coalesce(value,''),'[,;，；\n\r]+') part
 where recipe_dish_key(part)<>'' group by recipe_dish_key(part);
$$;
create table public.recipe_dish_identity (
 provider_id uuid not null references public.providers(id),
 name_key text not null,
 menu_item_id uuid not null references public.menu_items(id),
 primary key(provider_id,name_key)
);
alter table public.recipe_dish_identity enable row level security;
revoke all on public.recipe_dish_identity from public,anon,authenticated;

-- Original eligibility checks remain authoritative: only current approved package dishes.
alter function public.provider_recipe_menu_options() rename to provider_recipe_menu_options_before_sides;
revoke all on function public.provider_recipe_menu_options_before_sides() from public,anon,authenticated;
create function public.provider_recipe_menu_options() returns jsonb
language plpgsql volatile security definer set search_path=public as $$
declare p uuid:=kitchen_book_provider(); source jsonb; src public.menu_items;
 part record; target uuid; candidates integer; result jsonb:='[]'; mapped uuid;
begin
 source:=provider_recipe_menu_options_before_sides();
 perform 1 from providers where id=p for update;
 for src in select i.* from menu_items i join jsonb_array_elements(source) x on i.id::text=x->>'id' where i.provider_id=p loop
  for part in select src.name name where src.category='MAIN_COURSE'
              union all select name from recipe_side_names(src.name) where src.category<>'MAIN_COURSE' loop
   select menu_item_id into mapped from recipe_dish_identity where provider_id=p and name_key=recipe_dish_key(part.name);
   if mapped is null then
    -- Preserve an existing saved recipe if there is exactly one for this name.
    select count(*),min(i.id::text)::uuid into candidates,target from menu_items i join provider_recipes r on r.menu_item_id=i.id and r.provider_id=p
    where i.provider_id=p and i.status='APPROVED' and recipe_dish_key(i.name)=recipe_dish_key(part.name);
    if candidates>1 then raise exception 'Multiple saved recipes for %. Review duplicates before linking.',part.name; end if;
    if target is null then
     select i.id into target from menu_items i where i.provider_id=p and i.status='APPROVED' and recipe_dish_key(i.name)=recipe_dish_key(part.name)
     order by i.created_at,i.id limit 1;
    end if;
    if target is null then
     -- Child inherits source review provenance; no new main course or dietary claim.
     insert into menu_items(provider_id,name,category,dietary_type,status,created_by,reviewed_by,reviewed_at,provider_notes)
     values(p,part.name,src.category,src.dietary_type,'APPROVED',src.created_by,src.reviewed_by,src.reviewed_at,
       'Recipe component of approved side bundle '||src.id::text) returning id into target;
    end if;
    insert into recipe_dish_identity values(p,recipe_dish_key(part.name),target);
    mapped:=target;
   end if;
   result:=result||jsonb_build_array(jsonb_build_object('id',mapped,'name',part.name));
  end loop;
 end loop;
 return coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name) from
   (select x->>'id' id,min(x->>'name') name from jsonb_array_elements(result) x group by x->>'id') d),'[]'::jsonb);
end $$;

create function public.recipe_unique_meal_dishes(p uuid,main_id uuid,sides jsonb)
returns table(dish_id text,dish_name text,dish_kind text)
language sql stable security definer set search_path=public as $$
 with parts as (
  select coalesce(main_id::text,'missing-main') old_id,coalesce(i.name,'Main course not selected') name,'MAIN' kind
  from (select 1) dummy left join menu_items i on i.id=main_id and i.provider_id=p
  union all
  select null,n.name,'SIDE' from jsonb_array_elements(case when jsonb_typeof(sides)='array' then sides else '[]'::jsonb end) x
  cross join lateral recipe_side_names(x->>'name') n
  union all select 'missing-side-snapshot','Included sides not recorded','UNKNOWN'
  where sides is null or jsonb_typeof(sides)<>'array'
 ), resolved as (
  select coalesce(k.menu_item_id::text,a.old_id,'missing-side:'||recipe_dish_key(a.name)) id,a.name,a.kind
  from parts a left join recipe_dish_identity k on k.provider_id=p and k.name_key=recipe_dish_key(a.name)
 ) select id,min(name),min(kind) from resolved group by id;
$$;

create or replace function public.provider_recipe_book() returns jsonb
language plpgsql volatile security definer set search_path=public as $$
declare p uuid:=kitchen_book_provider(); result jsonb; dishes jsonb; coverage jsonb; options jsonb;
begin
 options:=provider_recipe_menu_options();
 result:=provider_recipe_book_v1();
 with meals as (
  select * from subscription_meals where provider_id=p
  and service_date between (now() at time zone 'Asia/Kolkata')::date and (now() at time zone 'Asia/Kolkata')::date+7
  and status in('SCHEDULED','PREPARING','PACKING','READY','OUT_FOR_DELIVERY')
 ), expanded as (
  select m.id,m.service_date,m.meal_slot,d.* from meals m cross join lateral recipe_unique_meal_dishes(p,m.selected_menu_item_id,m.side_dishes) d
 ) select coalesce(jsonb_agg(to_jsonb(g)),'[]') into dishes from (
  select d.service_date,d.meal_slot,d.dish_id,min(d.dish_kind) dish_kind,r.id recipe_id,min(d.dish_name) name,count(distinct d.id) portions
  from expanded d left join provider_recipes r on r.provider_id=p and r.menu_item_id::text=d.dish_id
  group by d.service_date,d.meal_slot,d.dish_id,r.id
 ) g;
 select coalesce(jsonb_agg(to_jsonb(g)),'[]') into coverage from (
  select service_date,meal_slot,count(*) meals from subscription_meals where provider_id=p
  and service_date between (now() at time zone 'Asia/Kolkata')::date and (now() at time zone 'Asia/Kolkata')::date+7
  and status in('SCHEDULED','PREPARING','PACKING','READY','OUT_FOR_DELIVERY') group by service_date,meal_slot
 ) g;
 return result||jsonb_build_object('menus',options,'all_dishes',true,'unique_dishes',true,'coverage',coverage,
  'plans',coalesce((select jsonb_agg(x) from jsonb_array_elements(dishes) x where x->>'recipe_id' is not null),'[]'),
  'missing_recipes',coalesce((select jsonb_agg(x) from jsonb_array_elements(dishes) x where x->>'recipe_id' is null),'[]'));
end $$;
revoke all on function public.recipe_dish_key(text),public.recipe_side_names(text),public.recipe_unique_meal_dishes(uuid,uuid,jsonb),public.provider_recipe_menu_options() from public,anon,authenticated;
grant execute on function public.provider_recipe_menu_options() to authenticated;
notify pgrst,'reload schema';
