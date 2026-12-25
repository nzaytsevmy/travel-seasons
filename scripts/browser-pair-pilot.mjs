import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { BROWSER_SUITE_BUDGET_MS, browserParts, caseKeys, pilotParts, run } from './run-balanced-browser-shard.mjs';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const sha = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const name = (lane, shard) => 'pair-proof-' + lane + '-' + shard;
const lanes = ['control', 'pair-a', 'pair-b'];
const shards = [1, 2, 3, 4];

function identity(env) {
  const { GITHUB_SHA: commit, GITHUB_RUN_ID: runId, GITHUB_RUN_ATTEMPT: attempt,
          ARTIFACT_DIGEST: digest, ARTIFACT_PRODUCER_ATTEMPT: producer } = env;
  assert.match(commit ?? '', /^[0-9a-f]{40}$/);
  assert.match(runId ?? '', /^[1-9][0-9]*$/);
  assert.equal(attempt, '1', 'A benchmark requires a fresh run, never mix retries');
  assert.equal(producer, attempt);
  assert.match(digest ?? '', /^[0-9a-f]{64}$/);
  return { commit, runId, attempt, producer, digest };
}

export function outcomes(report) {
  assert.equal(report.stats.unexpected, 0);
  assert.equal(report.stats.flaky, 0);
  const rows = [];
  const keys = caseKeys(report, (key, test) => {
    assert(['expected', 'skipped'].includes(test.status), 'Unexpected or flaky test');
    assert.equal(test.results.length, 1, 'No retries or missing results in paired measurement');
    const status = test.results[0].status;
    assert.equal(status, test.status === 'skipped' ? 'skipped' : test.expectedStatus);
    rows.push([key, test.status, test.expectedStatus, status]);
  });
  rows.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  assert.deepEqual(rows.map(row => row[0]), keys);
  return rows;
}

function measure(lane, shard, version) {
  const proof = run(shard, { lane });
  assert(proof.passed && proof.source === version.commit);
  assert(proof.elapsedMs <= BROWSER_SUITE_BUDGET_MS);
  const parts = proof.parts.map(p => {
    assert(p.passed && p.exitCode === 0);
    const rows = outcomes(read(p.reportFile));
    assert.deepEqual(rows.map(row => row[0]), p.expectedCaseKeys);
    return { project: p.project, shard: p.shard, rows };
  });
  const result = { version, lane, shard, parts, inventory: proof.globalCaseKeys,
    inventoryHash: proof.globalCaseKeysSha256, elapsedMs: proof.elapsedMs };
  fs.writeFileSync('pair-proof.json', JSON.stringify(result));
}

export function verify(proofs, version) {
  assert.deepEqual(Object.keys(proofs).sort(), lanes.flatMap(l => shards.map(i => name(l,i))).sort());
  const inventory = proofs[name('control', 1)].inventory;
  assert(inventory.length > 0 && new Set(inventory).size === inventory.length);
  const hash = sha(inventory);
  const control = [], candidate = [], times = {};
  for (const shard of shards) {
    const expected = browserParts(shard);
    const matched = new Map();
    for (const lane of lanes) {
      const key = name(lane, shard), item = proofs[key];
      assert.deepEqual(item.version, version);
      assert.equal(item.shard, shard);
      assert.equal(item.lane, lane);
      assert.equal(item.inventoryHash, hash);
      assert.deepEqual(item.inventory, inventory);
      assert(Number.isInteger(item.elapsedMs) && item.elapsedMs > 0 && item.elapsedMs <= BROWSER_SUITE_BUDGET_MS);
      times[key] = item.elapsedMs;
      const plan = lane === 'control' ? expected : pilotParts(shard, lane);
      assert.deepEqual(item.parts.map(({project, shard}) => ({project, shard})), plan);
      for (const {project, shard: quarter, rows} of item.parts) {
        assert(rows.length > 0);
        const id = project + ':' + quarter;
        for (const row of rows) {
          assert.equal(JSON.parse(row[0])[0], project);
          assert.equal(row.length, 4);
          assert(['expected', 'skipped'].includes(row[1]));
          assert.equal(row[3], row[1] === 'skipped' ? 'skipped' : row[2]);
        }
        if (lane === 'control') {
          assert(!matched.has(id));
          matched.set(id, rows);
          control.push(...rows.map(row => row[0]));
        } else {
          assert.deepEqual(rows, matched.get(id), 'Different identities or results: ' + id);
          matched.delete(id);
          candidate.push(...rows.map(row => row[0]));
        }
      }
    }
    assert.equal(matched.size, 0);
  }
  assert.deepEqual(control.sort(), inventory);
  assert.deepEqual(candidate.sort(), inventory);
  return { version, inventoryHash: hash, total: inventory.length, times };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const version = identity(process.env);
  if (process.argv[2] === 'compare') {
    const proofs = Object.fromEntries(fs.readdirSync('pair-proofs').map(dir =>
      [dir, read('pair-proofs/' + dir + '/pair-proof.json')]));
    console.log(JSON.stringify(verify(proofs, version)));
  } else {
    measure(process.argv[2], Number(process.argv[3]), version);
  }
}
