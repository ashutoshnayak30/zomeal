begin;
-- Expand the recipe picker only. Unresolved historical meal snapshots must NOT
-- expand into consumption of both alternatives.
create or replace function public.recipe_menu_side_names(value text) returns table(name text)
language sql immutable set search_path=public as $$
 select distinct b from recipe_side_names(value) s
 cross join lateral unnest(case when cardinality(meal_base_alternatives(s.name))>0
 then meal_base_alternatives(s.name) else array[s.name] end) b;
$$;
do $$
declare definition text;
begin
 definition:=pg_get_functiondef('public.provider_recipe_menu_options()'::regprocedure);
 if position('recipe_side_names(src.name)' in definition)=0 then
  if position('recipe_menu_side_names(src.name)' in definition)=0 then
   raise exception 'Recipe picker version is incompatible; no changes applied';
  end if;
 else
  execute replace(definition,'recipe_side_names(src.name)','recipe_menu_side_names(src.name)');
 end if;
end $$;
revoke all on function public.recipe_menu_side_names(text) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
