// Source-level layout guardrails; real-device screenshot testing is still required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '../provider-app/src/main/java/com/zomeal/provider');
const chooser = fs.readFileSync(path.join(root, 'BikiTaskChooser.kt'), 'utf8');
const summary = fs.readFileSync(path.join(root, 'BikiKitchenSummary.kt'), 'utf8');
for (const source of [chooser, summary]) {
  assert.match(source, /WindowInsets\.safeDrawing\.union\(WindowInsets\.ime\)/);
  assert.match(source, /verticalScroll\(rememberScrollState\(\)\)/);
  assert.match(source, /padding\(bottom=56\.dp\)/);
  assert.doesNotMatch(source, /fontSize=40\.sp/);
}
assert.equal((chooser.match(/Row\(Modifier\.height\(IntrinsicSize\.Min\)/g) || []).length, 2);
for (const action of ['OPEN', 'CLOSE', 'PURCHASE', 'RECIPE', 'SUMMARY']) {
  assert.ok(chooser.includes(`onTask("${action}")`));
}
assert.match(summary, /size\(132\.dp\)/);
assert.match(summary, /Whole day · lunch \+ dinner/);
assert.match(summary, /Last counted, not live availability/);
assert.equal((summary.match(/enabled=!demo/g) || []).length, 5);
assert.match(summary, /return@LaunchedEffect/);
assert.match(summary, /gate\.invalidate\(\)/);
console.log('BIKI layout guardrails passed: grid, safe insets, scrolling, compact chart and demo isolation.');
