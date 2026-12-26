import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { browserParts, browserProjects, BROWSER_SUITE_BUDGET_MS } from '../scripts/run-balanced-browser-shard.mjs';

const jobs = parse(readFileSync('.github/workflows/visual-tests.yml', 'utf8')).jobs;
const shards = [1, 2, 3, 4];
const lanes = ['pair-a', 'pair-b'];
const version = { commit: 'b'.repeat(40), runId: '123', digest: 'a'.repeat(64), producer: '1' };

test('eight independent workers feed the four required checks even on failure', () => {
  const worker = jobs.visual, gate = jobs['verify-visual'];
  assert.deepEqual(worker.strategy.matrix, { shard: shards, lane: lanes });
  assert.equal(worker.strategy['fail-fast'], false);
  assert.equal(worker['timeout-minutes'], 75);
  assert.equal(worker.name, 'browser ${{ matrix.lane }} (${{ matrix.shard }}/4)');
  assert.deepEqual(gate.needs, ['prepare', 'visual']);
  assert.equal(gate.if, "always() && (github.event_name != 'workflow_dispatch' || (!inputs.gen_linux && !inputs.hotel_materials))");
  assert.match(gate.steps[0].run, /test "\$BUILD" = success && test "\$MATRIX" = success/);
  assert.deepEqual(gate.strategy.matrix, { shard: shards });
  assert.equal(gate.name, 'visual (${{ matrix.shard }}/4)');
  assert.equal(gate.steps.at(-1).run, 'node scripts/browser-pairs.mjs verify ${{ matrix.shard }}');
  const run = worker.steps.find(s => s.name === 'Run visual regression tests');
  assert.equal(run.run, 'node scripts/browser-pairs.mjs ${{ matrix.lane }} ${{ matrix.shard }}');
  for (const step of [run, gate.steps.at(-1)]) {
    assert.equal(step.env.ARTIFACT_DIGEST, '${{ needs.prepare.outputs.digest }}');
    assert.equal(step.env.ARTIFACT_PRODUCER_ATTEMPT, '${{ needs.prepare.outputs.producer_attempt }}');
  }
  const uploads = worker.steps.filter(s => s.uses?.startsWith('actions/upload-artifact@'));
  assert.equal(uploads[0].with.name, 'pair-proof-${{ matrix.lane }}-${{ matrix.shard }}');
  assert.equal(uploads[1].with.name, 'playwright-report-${{ matrix.lane }}-${{ matrix.shard }}-${{ github.run_attempt }}');
  assert.equal(uploads[0].with['if-no-files-found'], 'error');
  assert.equal(uploads[1].if, 'always()');
  assert.equal(uploads[1].with['include-hidden-files'], true);
  assert.equal(uploads[1].with['retention-days'], 14);
  assert.equal(gate.steps.at(-2).with['digest-mismatch'], 'error');
});

test('two pairs preserve all sixteen original project quarters exactly once', async () => {
  const { pairedParts } = await import('../scripts/run-balanced-browser-shard.mjs');
  for (const shard of shards) {
    const full = browserParts(shard);
    assert.deepEqual(pairedParts(shard, 'pair-a'), [full[0], full[3]]);
    assert.deepEqual(pairedParts(shard, 'pair-b'), [full[1], full[2]]);
    assert.deepEqual(pairedParts(shard, 'full'), full);
    assert.throws(() => pairedParts(shard, 'unknown'));
  }
});

test('a missing, duplicated, flaky, stale or incomplete result cannot clear the required checks', async () => {
  const { verify } = await import('../scripts/browser-pairs.mjs');
  const { pairedParts } = await import('../scripts/run-balanced-browser-shard.mjs');
  const key = p => JSON.stringify([p.project, p.shard]);
  const inventory = shards.flatMap(i => browserParts(i).map(key)).sort();
  const proofs = {};
  for (const i of shards) for (const lane of lanes) {
    const parts = pairedParts(i, lane).map(p => ({ ...p, rows: [[key(p), 'expected', 'passed', 'passed']] }));
    proofs['pair-proof-' + lane + '-' + i] = { version, lane, shard: i, inventory, parts, elapsedMs: 500 };
  }
  const check = data => shards.map(i => verify(data, version, i));
  assert.deepEqual(check(proofs).map(r => r.project), browserProjects);
  for (const corrupt of [
    (_, all) => delete all['pair-proof-pair-b-1'],
    p => p.version = { ...version, digest: 'd'.repeat(64) },
    p => p.version = { ...version, runId: '456' },
    p => p.version = { ...version, producer: '2' },
    p => p.version = { ...version, commit: '0'.repeat(40) },
    p => p.elapsedMs = BROWSER_SUITE_BUDGET_MS + 1,
    p => p.inventory = p.inventory.slice(1),
    p => p.parts.pop(),
    p => p.parts[0].rows[0][1] = 'flaky',
    p => p.parts[0].rows[0][3] = 'failed',
    p => p.parts[0].rows[0][0] = key(browserParts(2)[0]),
    p => p.parts[0].rows.pop(),
    p => p.parts[0].rows.push(p.parts[0].rows[0]),
  ]) {
    const bad = structuredClone(proofs);
    corrupt(bad['pair-proof-pair-a-1'], bad);
    assert.throws(() => check(bad));
  }
});

test('real reporter results must be complete and free of failures and retries', async () => {
  const { outcomes } = await import('../scripts/browser-pairs.mjs');
  const t = { projectName: 'webkit-mobile', expectedStatus: 'passed', status: 'expected', results: [{ status: 'passed' }] };
  const report = { stats: { unexpected: 0, flaky: 0 }, suites: [{ title: 'test.spec.ts',
    specs: [{ file: 'test.spec.ts', title: 'test', tests: [t] }] }] };
  assert.equal(outcomes(report).length, 1);
  t.results.push({ status: 'passed' });
  assert.throws(() => outcomes(report));
  t.results = [];
  assert.throws(() => outcomes(report));
  t.results = [{ status: 'failed' }];
  assert.throws(() => outcomes(report));
  t.results = [{ status: 'skipped' }];
  t.status = 'skipped';
  assert.equal(outcomes(report)[0][3], 'skipped');
  report.stats.flaky = 1;
  assert.throws(() => outcomes(report));
});
