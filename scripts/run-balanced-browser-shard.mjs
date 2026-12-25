import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// One deadline covers inventory and all four browser parts in each job.
export const BROWSER_SUITE_BUDGET_MS = 60 * 60 * 1000;
export const browserProjects = ['chromium-desktop', 'webkit-desktop', 'chromium-tablet', 'webkit-mobile'];
const hotelFiles = new Set(['hotel-guides.spec.ts', 'hotel-retina.spec.ts', 'hotel-referral-browser.spec.ts']);
export const isHotelCase = key => hotelFiles.has(JSON.parse(key)[1]);
export function testListEntry(key) {
  const [project, file, fileSuite, ...titles] = JSON.parse(key);
  assert.equal(titles.pop(), 0, 'Test-list selection requires repeatEach=1');
  assert.equal(fileSuite, file, 'Unexpected native file suite');
  assert([project, file, ...titles].every(value => !/[\r\n›]/.test(value)), 'Ambiguous test-list entry');
  return `[${project}] › ${file} › ${titles.join(' › ')}`;
}
export function selectedPartKeys(globalKeys, stockKeys, part) {
  const quarter = Number(part.shard.split('/')[0]);
  const hotels = globalKeys.filter(key => JSON.parse(key)[0] === part.project && isHotelCase(key));
  const buckets = Array.from({ length: 4 }, () => []);
  hotels.forEach((key, index) => buckets[index % 4].push(key));
  if (part.project.startsWith('webkit-')) balanceWebKitHotels(buckets, part.project);
  return [...stockKeys.filter(key => !isHotelCase(key)), ...buckets[quarter - 1]].sort();
}

// In run 50512039326 group 4 twice exhausted the shared hour. Keep the
// original non-hotel quarters and Retina positions. Exchange equal numbers
// of multi-hotel checks and cheaper hub navigations with groups 1 and 3.
// Group 2 needed 59 minutes in run 50494977953 and has no spare capacity.
function balanceWebKitHotels(buckets, project) {
  const byJob = job => buckets[quartersByJob[job - 1][browserProjects.indexOf(project)] - 1];
  const heavy = byJob(4);
  const receivers = [byJob(1), byJob(3)];
  const slots = (keys, accepts) => keys.flatMap((key, i) => {
    const [, file, , title] = JSON.parse(key);
    return accepts(file, title) ? [i] : [];
  });
  const hubs = receivers.map(keys => slots(keys, (file, title) =>
    file === 'hotel-guides.spec.ts' && title.startsWith('из страны к подборке: ')));
  const galleries = slots(heavy, (file, title) =>
    file === 'hotel-guides.spec.ts' && title.startsWith('галереи и бронирование десяти отелей: '));
  const referrals = slots(heavy, file => file === 'hotel-referral-browser.spec.ts');
  // Up to 16 swaps per receiver and project. Alternate the two expensive
  // families so both receivers get the same mix. Unpaired slots stay put.
  for (let i = 0; i < 16; i++) {
    const family = i % 2 === 0 ? referrals : galleries;
    if (family.length < 2 || hubs.some(list => !list.length)) break;
    for (const [j, receiver] of receivers.entries()) {
      const from = family.pop(), to = hubs[j].pop();
      [heavy[from], receiver[to]] = [receiver[to], heavy[from]];
    }
  }
}
// Rows are jobs, columns follow browserProjects. Each column uses quarters 1–4
// exactly once. Pair whole quarters by duration (tests/browser-budget.test.mjs).
// The old rotation put Chromium desktop 1/4 and mobile WebKit 4/4 in job 1,
// which ran out of time twice in Visual Regression run 50467815001.
const quartersByJob = [
  [1, 1, 2, 1],
  [2, 3, 4, 3],
  [3, 4, 1, 2],
  [4, 2, 3, 4],
];
export function browserParts(index) {
  assert(Number.isInteger(index) && index >= 1 && index <= 4);
  const quarters = quartersByJob[index - 1];
  return browserProjects.map((project, i) => ({ project, shard: `${quarters[i]}/4` }));
}
export function caseKeys(report, onTest) {
  const keys = [];
  function visit(suites, parents = []) {
    for (const suite of suites || []) {
      const titles = [...parents, suite.title];
      for (const spec of suite.specs || []) for (const test of spec.tests || []) {
        const file = path.isAbsolute(spec.file) ? path.relative(report.config.rootDir, spec.file) : spec.file;
        const key = JSON.stringify([test.projectName, file, ...titles, spec.title, test.repeatEachIndex || 0]);
        keys.push(key);
        onTest?.(key, test);
      }
      visit(suite.suites, titles);
    }
  }
  visit(report.suites);
  assert.equal(keys.length, new Set(keys).size, 'Duplicate test identities');
  return keys.sort();
}
export function pilotParts(index, lane) {
  const full = browserParts(index);
  if (lane === 'control') return full;
  assert(['pair-a', 'pair-b'].includes(lane), 'Unknown browser pilot lane');
  return lane === 'pair-a' ? [full[0], full[3]] : [full[1], full[2]];
}
export function run(index, { lane = 'control', command = spawnSync, now = Date.now, outputRoot = process.cwd() } = {}) {
  const plannedParts = pilotParts(index, lane);
  const startedAt = now(), deadline = startedAt + BROWSER_SUITE_BUDGET_MS;
  const reportRoot = path.resolve(outputRoot, 'tests/.html-report');
  const cli = 'node_modules/@playwright/test/cli.js';
  fs.mkdirSync(reportRoot, { recursive: true });
  function inventory(args = [], filename = 'full-inventory.json') {
    const result = command(process.execPath, [cli, 'test', ...args, '--list', '--reporter=json'],
      { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, env: process.env });
    assert.equal(result.status, 0, result.stderr || 'Playwright inventory failed');
    fs.writeFileSync(path.join(reportRoot, filename), result.stdout);
    return JSON.parse(result.stdout);
  }
  const full = inventory();
  assert.deepEqual(full.config.projects.map(p => p.name).sort(), [...browserProjects].sort());
  const globalCaseKeys = caseKeys(full), parts = [];
  let passed = true;
  function save() {
    const proof = { shard: index, source: process.env.GITHUB_SHA || null, globalCaseKeys,
      globalCaseKeysSha256: createHash('sha256').update(JSON.stringify(globalCaseKeys)).digest('hex'),
      plannedParts, lane, budgetMs: BROWSER_SUITE_BUDGET_MS,
      startedAt: new Date(startedAt).toISOString(), elapsedMs: now() - startedAt, parts,
      passed: parts.length === plannedParts.length && parts.every(part => part.passed) };
    fs.writeFileSync(path.join(reportRoot, 'balanced-shard.json'), JSON.stringify(proof, null, 2));
    return proof;
  }
  save();
  for (const part of plannedParts) {
    const stockArgs = [`--project=${part.project}`, `--shard=${part.shard}`];
    const stockKeys = caseKeys(inventory(stockArgs, `${part.project}-stock-inventory.json`));
    const expected = selectedPartKeys(globalCaseKeys, stockKeys, part);
    assert(expected.length > 0 && expected.every(key => globalCaseKeys.includes(key)));
    const listFile = path.join(reportRoot, `${part.project}-test-list.txt`);
    fs.writeFileSync(listFile, expected.map(testListEntry).join('\n') + '\n');
    const args = [`--project=${part.project}`, `--test-list=${listFile}`];
    assert.deepEqual(caseKeys(inventory(args, `${part.project}-inventory.json`)), expected,
      'Native test-list selection must exactly preserve the planned identities');
    const directory = path.resolve(reportRoot, part.project);
    fs.mkdirSync(directory, { recursive: true });
    const jsonFile = path.resolve(outputRoot, 'test-results', part.project, 'tests.json');
    const remainingMs = Math.max(0, deadline - now());
    console.log(JSON.stringify({ fullBrowserMatrixPart: part, expectedCases: expected.length, remainingMs }));
    const result = remainingMs > 0 ? command(process.execPath, [cli, 'test', ...args,
      `--global-timeout=${remainingMs}`, `--output=${path.resolve(outputRoot, 'test-results', part.project)}`, '--reporter=list,html,json'],
    { stdio: 'inherit', env: { ...process.env, PLAYWRIGHT_HTML_OUTPUT_DIR: directory,
      PLAYWRIGHT_JSON_OUTPUT_FILE: jsonFile, PLAYWRIGHT_HTML_OPEN: 'never' } }) : { status: null, signal: null };
    const receipt = { ...part, selectionMethod: 'native-nonhotel-quarter-and-interleaved-hotels',
      stockCaseKeys: stockKeys, expectedCaseKeys: expected, testListFile: `${part.project}-test-list.txt`,
      reportFile: `test-results/${part.project}/tests.json`,
      exitCode: result.status, signal: result.signal || null, remainingMs, passed: false };
    try {
      assert(remainingMs > 0, 'Browser suite budget exhausted before this part; coverage incomplete');
      const actual = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
      assert.deepEqual(caseKeys(actual), expected, 'Executed cases differ from the native inventory');
      assert.equal(actual.stats.unexpected, 0); assert.equal(actual.stats.flaky, 0);
      assert.equal(result.status, 0, 'The complete project part must pass');
      receipt.passed = true;
    } catch (error) { receipt.error = error.message; passed = false; }
    parts.push(receipt);
    save();
    // Attempt every remaining part; exhausted budget or partial coverage always fails.
  }
  const proof = save();
  fs.writeFileSync(path.join(reportRoot, 'index.html'), `<!doctype html><meta charset="utf-8">
    <title>Browser matrix: ${lane} shard ${index}/4</title>
    <h1>Browser matrix: ${lane} shard ${index}/4</h1><p>${passed ? 'Passed' : 'Failed'}</p>
    <ul>${parts.map(p => `<li><a href="${p.project}/index.html">${p.project}, part ${p.shard}</a></li>`).join('')}</ul>
    <a href="balanced-shard.json">Exact coverage and exit codes</a>`);
  return proof;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = run(Number(process.argv[2])).passed ? 0 : 1;
