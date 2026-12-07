// Resource wiring checks, not a substitute for launcher/device visual testing.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const read = p => fs.readFileSync(`app/src/main/${p}`, 'utf8');
const manifest = read('AndroidManifest.xml');
assert.equal((manifest.match(/@mipmap\/ic_zomeal_customer/g) || []).length, 3);
for (const folder of ['mipmap-anydpi-v26', 'mipmap-anydpi-v33']) {
  const icon = read(`res/${folder}/ic_zomeal_customer.xml`);
  assert.match(icon, /zomeal_brand_foreground/);
  assert.match(icon, /zomeal_brand_background/);
}
assert.match(read('res/mipmap-anydpi-v33/ic_zomeal_customer.xml'), /zomeal_brand_monochrome/);
assert.match(read('res/mipmap-anydpi/ic_zomeal_customer.xml'), /zomeal_brand_latest/);
assert.match(read('res/drawable/zomeal_brand_foreground.xml'), /zomeal_brand_latest/);
assert.equal((read('java/com/zomeal/app/MainActivity.kt').match(/R.drawable.zomeal_brand_latest/g) || []).length, 3);
assert.match(read('java/com/zomeal/app/MainActivity.kt'), /R.drawable.zomeal_brand_transparent/);
assert.ok(fs.statSync('app/src/main/res/drawable-nodpi/zomeal_brand_transparent.png').size > 0);
assert.match(manifest, /@drawable\/zomeal_brand_monochrome/);
assert.match(read('java/com/zomeal/app/ZomealMessagingService.kt'), /setSmallIcon\(R.drawable.zomeal_brand_monochrome\)/);
assert.ok(fs.statSync('app/src/main/res/drawable-nodpi/zomeal_brand_latest.png').size > 0);
console.log('Customer brand resource checks passed.');
