import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDraft } from './domain.mjs';
const rice = {item:'ଚାଉଳ',category:'Grains',quantity:1,unit:'kg',unit_price_rupees:35,total_rupees:null,serves_people:7,quantity_state:'raw'};
test('Odia rice rule preserves serving count and price without saving',()=>{
 const d=validateDraft({items:[rice]},'RECIPE');
 assert.equal(d.items[0].serves_people,7);assert.equal(d.items[0].amount_paise,3500);
 assert.equal(d.items[0].amount_paise/d.items[0].serves_people,500);
 assert.equal(d.items[0].quantity_state,'raw');assert.equal(d.saved,false);
});
test('missing count and state remain unknown for old backends',()=>{
 const d=validateDraft({items:[{...rice,serves_people:undefined,quantity_state:undefined}]},'RECIPE');
 assert.equal(d.items[0].serves_people,null);assert.equal(d.items[0].quantity_state,null);
});
test('invalid serving counts and states fail closed',()=>{
 for(const n of [0,-1,8.5,10001,'7','8–9'])assert.throws(()=>validateDraft({items:[{...rice,serves_people:n}]},'RECIPE'));
 assert.throws(()=>validateDraft({items:[{...rice,quantity_state:'probably raw'}]},'RECIPE'));
});
test('different ingredient serving counts are not silently unified',()=>{
 const d=validateDraft({items:[rice,{...rice,item:'Dal',serves_people:10}]},'RECIPE');
 assert.deepEqual(d.items.map(i=>i.serves_people),[7,10]);
});
test('price conflict remains flagged and purchase mode ignores recipe metadata',()=>{
 const d=validateDraft({items:[{...rice,total_rupees:50}]},'RECIPE');
 assert.ok(d.items[0].issues.includes('total differs from quantity × unit price'));
 assert.equal(validateDraft({items:[rice]},'PURCHASE').items[0].serves_people,undefined);
});
