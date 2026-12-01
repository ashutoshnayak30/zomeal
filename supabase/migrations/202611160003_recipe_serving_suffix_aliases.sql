begin;
-- Only trailing numeric serving annotations are aliases. Never strip descriptors
-- such as (Jain), (without onion), or alternatives such as Roti/Paratha.
create or replace function public.recipe_side_label(value text) returns text
language sql immutable set search_path=public as $$
 select trim(regexp_replace(coalesce(value,''),
 '[[:space:]]*\([[:space:]]*[0-9]+([.][0-9]+)?[[:space:]]*(pcs?|pieces?|scoops?|bowls?|servings?)?[[:space:]]*\)[[:space:]]*$','','i'));
$$;
create or replace function public.recipe_side_names(value text) returns table(name text)
language sql immutable set search_path=public as $$
 select min(recipe_side_label(part))
 from regexp_split_to_table(
 regexp_replace(coalesce(value,''),'[[:space:]]*·[[:space:]]*Portions[[:space:]]*:.*$','','is'),
 '[,;，；\n\r]+') part
 where recipe_dish_key(recipe_side_label(part))<>''
 group by recipe_dish_key(recipe_side_label(part));
$$;
revoke all on function public.recipe_side_label(text) from public,anon,authenticated;
do $$
declare r record; cleaned text; clean_key text; target uuid; source_recipe uuid; target_recipe uuid; names integer;
begin
 for r in select k.*,i.name from recipe_dish_identity k join menu_items i on i.id=k.menu_item_id and i.provider_id=k.provider_id
 where i.category<>'MAIN_COURSE' and (i.name ~* '·[[:space:]]*Portions[[:space:]]*:' or recipe_side_label(i.name)<>trim(i.name))
 order by k.provider_id,k.name_key loop
  perform 1 from providers where id=r.provider_id for update;
  select count(*),min(name) into names,cleaned from recipe_side_names(r.name);
  if names<>1 then continue; end if; -- A whole bundle recipe cannot be divided safely.
  clean_key:=recipe_dish_key(cleaned);
  select menu_item_id into target from recipe_dish_identity where provider_id=r.provider_id and name_key=clean_key;
  if target is null then
   select i.id into target from menu_items i where i.provider_id=r.provider_id and i.status='APPROVED' and recipe_dish_key(i.name)=clean_key
   order by exists(select 1 from provider_recipes pr where pr.provider_id=r.provider_id and pr.menu_item_id=i.id) desc,i.created_at,i.id limit 1;
  end if;
  target:=coalesce(target,r.menu_item_id);
  select id into source_recipe from provider_recipes where provider_id=r.provider_id and menu_item_id=r.menu_item_id;
  select id into target_recipe from provider_recipes where provider_id=r.provider_id and menu_item_id=target;
  if source_recipe is not null and target_recipe is not null and source_recipe<>target_recipe then
   raise exception 'Two saved recipes exist for %. No recipes were overwritten. Review recipe IDs % and % before retrying.',cleaned,source_recipe,target_recipe;
  end if;
  if source_recipe is not null then
   update provider_recipes set menu_item_id=target,name=cleaned,revision=revision+1,updated_at=now()
   where id=source_recipe and (menu_item_id<>target or name<>cleaned);
  end if;
  insert into recipe_dish_identity(provider_id,name_key,menu_item_id) values(r.provider_id,clean_key,target)
  on conflict(provider_id,name_key) do nothing;
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
