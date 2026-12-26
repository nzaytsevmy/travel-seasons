import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { BROWSER_SUITE_BUDGET_MS, browserProjects, caseKeys, pairedParts, run } from './run-balanced-browser-shard.mjs';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const name = (lane, shard) => 'pair-proof-' + lane + '-' + shard;
const lanes = ['pair-a', 'pair-b'];
const shards = [1, 2, 3, 4];

function identity(env) {
  const { GITHUB_SHA: commit, GITHUB_RUN_ID: runId, GITHUB_RUN_ATTEMPT: attempt,
          ARTIFACT_DIGEST: digest, ARTIFACT_PRODUCER_ATTEMPT: producer } = env;
  assert.match(commit ?? '', /^[0-9a-f]{40}$/);
  for (const value of [runId, producer, attempt]) assert.match(value ?? '', /^[1-9][0-9]*$/);
  // A failed worker may be retried against the original successful producer.
  assert(Number(producer) <= Number(attempt));
  assert.match(digest ?? '', /^[0-9a-f]{64}$/);
  return { commit, runId, producer, digest };
}

export function outcomes(report) {
  assert.equal(report.stats.unexpected, 0);
  assert.equal(report.stats.flaky, 0);
  const rows = [];
  const keys = caseKeys(report, (key, test) => {
    assert(['expected', 'skipped'].includes(test.status), 'Unexpected or flaky test');
    assert.equal(test.results.length, 1, 'Missing result or retry in browser proof');
    const status = test.results[0].status;
    assert.equal(status, test.status === 'skipped' ? 'skipped' : test.expectedStatus);
    rows.push([key, test.status, test.expectedStatus, status]);
  });
  rows.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  assert.deepEqual(rows.map(row => row[0]), keys);
  return rows;
}

function measure(lane, shard, version) {
  assert(lanes.includes(lane));
  const proof = run(shard, { lane });
  assert(proof.passed && proof.source === version.commit);
  assert(proof.elapsedMs <= BROWSER_SUITE_BUDGET_MS);
  const parts = proof.parts.map(p => {
    assert(p.passed && p.exitCode === 0);
    const rows = outcomes(read(p.reportFile));
    assert.deepEqual(rows.map(row => row[0]), p.expectedCaseKeys);
    return { project: p.project, shard: p.shard, rows };
  });
  const result = { version, lane, shard, parts, inventory: proof.globalCaseKeys, elapsedMs: proof.elapsedMs };
  fs.writeFileSync('pair-proof.json', JSON.stringify(result));
}

// Each required check owns one project across all four quarters. All four
// require the same eight worker receipts and the same complete native inventory.
export function verify(proofs, version, index) {
  assert(shards.includes(index));
  const project = browserProjects[index - 1];
  assert.deepEqual(Object.keys(proofs).sort(), lanes.flatMap(l => shards.map(i => name(l,i))).sort());
  const inventory = proofs[name('pair-a', 1)].inventory;
  assert(inventory.length > 0 && new Set(inventory).size === inventory.length);
  const projectOf = key => JSON.parse(key)[0];
  assert.deepEqual([...new Set(inventory.map(projectOf))].sort(), [...browserProjects].sort());
  const actual = [], quarters = [];
  let skipped = 0;
  for (const shard of shards) for (const lane of lanes) {
    const item = proofs[name(lane, shard)];
    assert.deepEqual(item.version, version);
    assert.equal(item.shard, shard);
    assert.equal(item.lane, lane);
    assert.deepEqual(item.inventory, inventory);
    assert(Number.isInteger(item.elapsedMs) && item.elapsedMs > 0 && item.elapsedMs <= BROWSER_SUITE_BUDGET_MS);
    assert.deepEqual(item.parts.map(({project, shard}) => ({project, shard})), pairedParts(shard, lane));
    for (const part of item.parts) {
      if (part.project !== project) continue;
      quarters.push(part.shard);
      assert(part.rows.length > 0);
      for (const row of part.rows) {
        const [key, status, expected, result] = row;
        assert.equal(projectOf(key), project);
        assert.equal(row.length, 4);
        assert(['expected', 'skipped'].includes(status));
        assert.equal(result, status === 'skipped' ? 'skipped' : expected);
        if (status === 'skipped') skipped++;
        actual.push(key);
      }
    }
  }
  assert.deepEqual(quarters.sort(), shards.map(i => i + '/4'));
  assert.deepEqual(actual.sort(), inventory.filter(key => projectOf(key) === project));
  const inventoryHash = createHash('sha256').update(JSON.stringify(inventory)).digest('hex');
  return { version, inventoryHash, project, total: actual.length, skipped };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const version = identity(process.env);
  const index = Number(process.argv[3]);
  if (process.argv[2] === 'verify') {
    const proofs = Object.fromEntries(fs.readdirSync('pair-proofs').map(dir =>
      [dir, read('pair-proofs/' + dir + '/pair-proof.json')]));
    console.log(JSON.stringify(verify(proofs, version, index)));
  } else {
    measure(process.argv[2], index, version);
  }
}
