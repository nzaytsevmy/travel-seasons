import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { browserParts, browserProjects, pilotParts } from '../scripts/run-balanced-browser-shard.mjs';
import { verify, outcomes } from '../scripts/browser-pair-pilot.mjs';

const version = {commit: 'a'.repeat(40), runId: '123', attempt: '1', producer: '1', digest: 'c'.repeat(64)};
const ids = [1, 2, 3, 4], lanes = ['control', 'pair-a', 'pair-b'];
const row = ({ project, shard }) => [
  JSON.stringify([project, 'file', 'file', shard, 0]), 'expected', 'passed', 'passed'
];
function fixture() {
  const inventory = ids.flatMap(i => browserParts(i).map(p => row(p)[0])).sort();
  const inventoryHash = createHash('sha256').update(JSON.stringify(inventory)).digest('hex');
  return Object.fromEntries(ids.flatMap(i => lanes.map(lane => [
    'pair-proof-' + lane + '-' + i, {
      version: {...version}, lane, shard: i, inventory, inventoryHash, elapsedMs: 1200,
      parts: pilotParts(i, lane).map(p => ({...p, rows: [row(p)]}))
    }
  ])));
}

test('Both plans retain every original quarter once, without changing control', () => {
  for (const i of ids) {
    const control = browserParts(i);
    assert.deepEqual(pilotParts(i, 'control'), control);
    assert.deepEqual(pilotParts(i, 'pair-a'), [control[0], control[3]]);
    assert.deepEqual(pilotParts(i, 'pair-b'), [control[1], control[2]]);
  }
  assert.throws(() => pilotParts(1, 'other'));
  assert.equal(verify(fixture(), version).total, 16);
});

for (const [label, change] of Object.entries({
  missing: (_,p) => delete p['pair-proof-pair-a-1'],
  extra: (x,p) => { p.other = x; },
  version: x => { x.version.commit = 'b'.repeat(40); },
  attempt: x => { x.version.attempt = '2'; },
  digest: x => { x.version.digest = '0'.repeat(64); },
  inventory: x => { x.inventoryHash = ''; },
  duplicate: x => x.parts.push(x.parts[0]),
  timeout: x => { x.elapsedMs = 3600001; },
  incomplete: x => x.parts.pop(),
  test: x => { x.parts[0].rows[0][0] = JSON.stringify(['chromium-desktop','file','file','other',0]); },
  skipped: x => x.parts[0].rows[0].splice(1,3,'skipped','skipped','skipped'),
  swapped: x => { x.parts[0].shard = '4/4'; },
  flaky: x => { x.parts[0].rows[0][1] = 'flaky'; }
})) test('Reject ' + label, () => {
  const proofs = fixture();
  change(proofs['pair-proof-pair-a-1'], proofs);
  assert.throws(() => verify(proofs, version));
});

test('Read native outcomes and reject missing, unstable or unexpected tests', () => {
  const item = {projectName: browserProjects[0], status:'expected', expectedStatus:'passed', results:[{status:'passed'}]};
  const report = { config:{rootDir:'/fixture'}, stats:{unexpected:0,flaky:0}, suites:[
    {title:'file', specs:[{file:'file',title:'1/4',tests:[item]}]}
  ]};
  assert.deepEqual(outcomes(report), [row(browserParts(1)[0])]);
  item.results.push({status:'passed'});
  assert.throws(() => outcomes(report));
  item.results = [];
  assert.throws(() => outcomes(report));
  item.results = [{status:'skipped'}];
  assert.throws(() => outcomes(report));
  item.status = item.expectedStatus = 'skipped';
  assert.equal(outcomes(report)[0][1], 'skipped');
  report.stats.flaky = 1;
  assert.throws(() => outcomes(report));
});
