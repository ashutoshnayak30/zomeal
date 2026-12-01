const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs');const assert=require('node:assert/strict');const {randomUUID:id}=require('node:crypto');
(async()=>{const db=new PGlite();try{
 await db.exec(`create role anon; create role authenticated;
 create table providers(id uuid primary key);
 create table menu_items(id uuid primary key default gen_random_uuid(),provider_id uuid references providers,name text,category text,dietary_type text,status text,created_by uuid,reviewed_by uuid,reviewed_at timestamptz,provider_notes text,created_at timestamptz default now(),unique(provider_id,name));
 create table provider_recipes(id uuid primary key,provider_id uuid,menu_item_id uuid,name text,revision integer default 1,updated_at timestamptz default now(),unique(provider_id,menu_item_id));
 create table subscription_meals(id uuid,provider_id uuid,service_date date,meal_slot text,selected_menu_item_id uuid,side_dishes jsonb,status text);
 create table eligible(id uuid);
 create function kitchen_book_provider() returns uuid language sql as $$select current_setting('test.provider')::uuid$$;
 create function provider_recipe_menu_options() returns jsonb language sql stable as $$select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'name',name)),'[]') from menu_items i join eligible e on e.id=i.id where provider_id=kitchen_book_provider() and status='APPROVED'$$;
 create function provider_recipe_book_v1() returns jsonb language sql stable as $$select jsonb_build_object('recipes',coalesce((select jsonb_agg(to_jsonb(r)) from provider_recipes r where provider_id=kitchen_book_provider()),'[]'))$$;`);
 await db.exec(fs.readFileSync('supabase/migrations/202611160001_unique_recipe_sides.sql','utf8'));
 const p=id(),other=id(),bundle=id(),rice=id(),recipe=id();
 await db.query('insert into providers values($1),($2)',[p,other]);
 await db.query("select set_config('test.provider',$1,false)",[p]);
 for(const [k,n]of [[bundle,'Rice, bhaja; dahi'],[rice,'rice']]){
  await db.query("insert into menu_items(id,provider_id,name,category,dietary_type,status,created_by,reviewed_by,reviewed_at) values($1,$2,$3,'SIDE','VEG','APPROVED',$4,$4,now())",[k,p,n,id()]);await db.query('insert into eligible values($1)',[k]);
 }
 await db.query('insert into provider_recipes(id,provider_id,menu_item_id,name) values($1,$2,$3,$4)',[recipe,p,rice,'rice']);
 const book=async()=>(await db.query('select provider_recipe_book() result')).rows[0].result;
 const a=await book();assert.equal(a.menus.length,3);assert.equal(a.menus.find(x=>x.name.toLowerCase()==='rice').id,rice);
 assert.deepEqual((await book()).menus,a.menus);
 for(let day=0;day<3;day++)await db.query("insert into subscription_meals values($1,$2,(now() at time zone 'Asia/Kolkata')::date+$3::int,'LUNCH',null,$4,'SCHEDULED')",[id(),p,day,JSON.stringify([{id:bundle,name:'Rice, bhaja, dahi'},{id:rice,name:' rice '}])]);
 const b=await book();assert.equal(b.plans.length,3);assert.ok(b.plans.every(x=>x.recipe_id===recipe&&x.portions===1));assert.equal(b.missing_recipes.filter(x=>x.name==='bhaja').length,3);
 assert.equal((await db.query('select count(*)::int n from provider_recipes')).rows[0].n,1);
 // Reproduce the reported suffix pollution before applying the repair.
 const suffix=id(),dahiRecipe=id();
 await db.query("insert into menu_items(id,provider_id,name,category,dietary_type,status,created_by,reviewed_by,reviewed_at) values($1,$2,'Dahi · Portions: Rice: 3; Roti: 2','SIDE','VEG','APPROVED',$3,$3,now())",[suffix,p,id()]);
 await db.query('insert into eligible values($1)',[suffix]);
 await book();
 const polluted=(await db.query("select menu_item_id from recipe_dish_identity where provider_id=$1 and name_key='dahi · portions: rice: 3'",[p])).rows[0].menu_item_id;
 await db.query('insert into provider_recipes(id,provider_id,menu_item_id,name) values($1,$2,$3,$4)',[dahiRecipe,p,polluted,'Dahi · Portions: Rice: 3']);
 const repair=fs.readFileSync('supabase/migrations/202611160002_strip_recipe_portion_notes.sql','utf8');
 await db.exec(repair);
 const corrected=await book();
 assert.deepEqual(corrected.menus.filter(x=>x.name.toLowerCase().includes('rice')).map(x=>x.id),[rice]);
 assert.equal(corrected.menus.length,3);
 assert.equal(corrected.recipes.find(x=>x.id===dahiRecipe).menu_item_id,corrected.menus.find(x=>x.name.toLowerCase()==='dahi').id);
 const names=(await db.query("select name from recipe_side_names('Rice, bhaja, Dahi · Portions: Rice: 3; Dahi: 1') order by name")).rows.map(x=>x.name);
 assert.deepEqual(names,['Dahi','Rice','bhaja']);
 await db.exec(repair);assert.deepEqual((await book()).menus,corrected.menus);
 // Legacy numeric suffixes must share an identity, not create a second recipe.
 for(const label of ['Rice(3)','Dal','Dal(2)','Roti','Roti(4 pcs)','Roti/Paratha','Dal (Jain)']){
  const k=id();await db.query("insert into menu_items(id,provider_id,name,category,dietary_type,status,created_by,reviewed_by,reviewed_at) values($1,$2,$3,'SIDE','VEG','APPROVED',$4,$4,now())",[k,p,label,id()]);
  await db.query('insert into eligible values($1)',[k]);
 }
 await book();
 const suffixFix=fs.readFileSync('supabase/migrations/202611160003_recipe_serving_suffix_aliases.sql','utf8');
 await db.exec(suffixFix);
 const unique=await book();
 assert.equal(unique.menus.filter(x=>x.name.toLowerCase().includes('rice')).length,1);
 assert.equal(unique.menus.filter(x=>x.name==='Dal').length,1);
 assert.equal(unique.menus.filter(x=>x.name==='Roti').length,1);
 assert.ok(unique.menus.some(x=>x.name==='Roti/Paratha'));
 assert.ok(unique.menus.some(x=>x.name==='Dal (Jain)'));
 assert.ok(!unique.menus.some(x=>/\((3|2|4 pcs)\)/.test(x.name)));
 assert.equal(unique.plans.filter(x=>x.recipe_id===recipe).length,3);
 await db.exec(suffixFix);assert.deepEqual((await book()).menus,unique.menus);
 const baseMigration=fs.readFileSync('supabase/migrations/202611170001_daily_meal_base_choices.sql','utf8');
 await db.exec(baseMigration.slice(baseMigration.indexOf('create or replace function public.meal_base_alternatives'),baseMigration.indexOf('create or replace function public.meal_base_options')));
 await db.exec(fs.readFileSync('supabase/migrations/202611170002_base_recipe_options.sql','utf8'));
 const baseBook=await book();
 assert.ok(baseBook.menus.some(x=>x.name==='Roti'));
 assert.ok(baseBook.menus.some(x=>x.name==='Paratha'));
 assert.ok(!baseBook.menus.some(x=>x.name==='Roti/Paratha'));
 assert.deepEqual((await db.query("select name from recipe_side_names('Roti/Paratha')")).rows.map(x=>x.name),['Roti/Paratha']);
 assert.deepEqual((await book()).menus,baseBook.menus);
 // A conflicting second saved recipe must abort, not silently choose a winner.
 const clash=id(),clashRecipe=id();
 await db.query("insert into menu_items(id,provider_id,name,category,dietary_type,status,created_by,reviewed_by,reviewed_at) values($1,$2,'Rice · Portions: Rice: 4','SIDE','VEG','APPROVED',$3,$3,now())",[clash,p,id()]);
 await db.query("insert into recipe_dish_identity values($1,'rice · portions: rice: 4',$2)",[p,clash]);
 await db.query('insert into provider_recipes(id,provider_id,menu_item_id,name) values($1,$2,$3,$4)',[clashRecipe,p,clash,'Rice · Portions: Rice: 4']);
 await assert.rejects(()=>db.exec(repair),/Two saved recipes/);await db.exec('rollback');
 assert.equal((await db.query('select menu_item_id from provider_recipes where id=$1',[clashRecipe])).rows[0].menu_item_id,clash);
 await db.query("select set_config('test.provider',$1,false)",[other]);assert.equal((await book()).menus.length,0);
 assert.equal((await db.query("select has_table_privilege('authenticated','recipe_dish_identity','SELECT') allowed")).rows[0].allowed,false);
 console.log('PASS: splitting, same-name IDs, existing recipe reuse, weekly plans, deduplication, idempotence and kitchen isolation');
}finally{await db.close()}})().catch(e=>{console.error(e);process.exitCode=1});
