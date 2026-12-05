import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, copyFileSync, existsSync, rmSync, symlinkSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { gitEnvironment } from '../scripts/release-scope.mjs';
import { proseHash } from '../scripts/article-review-gate.mjs';
import {parse} from 'yaml';
import { installTopicPreflightFixture } from './test-helpers.mjs';

const project = new URL('../', import.meta.url);
const post = `---\ntitle: Test choice\ndescription: A grounded choice\npubDate: 2026-10-10\ncoverImage: ./fixture.jpg\nreviewed: 2026-10-10\nauthoredBy: writer\nreviewRef: reviews/blog/test-choice.json\nchecks:\n  - date: 2026-10-10\n    what: Fixture source check\n    changed: Fixture conditions checked\n    sources:\n      - name: Fixture operator\n        url: https://example.invalid/source\nqualityScore:\n  topic: 9\n  facts: 9\n  visuals: 8\n  experience: 7\n  internalLinks: 9\n  legal: 9\n  overall: 8.5\n  ceiling: Honest ceiling without personal experience\n---\nA useful answer that explains the decision and its conditions.\n`;
function fixture(branch, options = {}) {
  const root = mkdtempSync(join(tmpdir(), 'tt-routine-push-'));
  const env = gitEnvironment();
  const git = args => execFileSync('git', args, { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const put = (path, text, mode) => { const p = join(root, path); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, text, mode ? { mode } : undefined); };
  try {
    git(['init', '-b', 'main']);
    git(['config', 'user.name', 'Test']);git(['config', 'user.email', 'test@example.invalid']);
    for (const file of ['pre-push.sh', 'release-scope.mjs', 'news-push-scope.mjs', 'article-review-gate.mjs', 'article-lead.mjs', 'edit-kind.mjs', 'auto-merge-policy.mjs', 'routine-preflight.mjs','article-source-rules.mjs','article-quality-ratchet.mjs','revision-queue.mjs']) {
      const src = new URL(`scripts/${file}`, project);
      if (existsSync(src)) { mkdirSync(join(root, 'scripts'), { recursive: true }); copyFileSync(src, join(root, 'scripts', file)); }
    }
    put('package.json', '{"type":"module"}\n');
    mkdirSync(join(root, 'node_modules'), { recursive: true });
    symlinkSync(new URL('node_modules/yaml', project), join(root, 'node_modules/yaml'), 'dir');
    symlinkSync(new URL('node_modules/astro', project), join(root, 'node_modules/astro'), 'dir');
    mkdirSync(join(root,'src/content'),{recursive:true});copyFileSync(new URL('src/content/blog-schema.mjs',project),join(root,'src/content/blog-schema.mjs'));
    put('tests/quality-baseline.json',readFileSync(new URL('tests/quality-baseline.json',project),'utf8'));
    put('tests/test-files-are-executed.test.mjs', `import { test } from 'node:test';\nimport { writeFileSync } from 'node:fs';\ntest('fixture ownership guard', () => { writeFileSync('ownership-called.txt','yes'); if (process.env.TT_FIXTURE_TEST_OWNERSHIP_FAILURE === '1') throw new Error('fixture ownership rejected'); });\n`);
    put('scripts/preview-port.mjs', 'console.log(4432);\n');
    put('scripts/secret-scan.py', 'import sys\nsys.exit(0)\n');
    put('scripts/check-journal-metadata.mjs', 'console.log("metadata fixture PASS");\n');
    put('scripts/news-gate.mjs', 'process.stdin.resume();process.stdin.on("end",()=>console.log("news source fixture PASS"));\n');
    put('scripts/news-lifecycle.mjs', 'console.log("lifecycle fixture PASS");\n');
    installTopicPreflightFixture(put);
    git(['add', 'package.json', 'scripts', 'src', 'tests']);git(['commit', '-m', 'test: base']);
    const base = git(['rev-parse', 'HEAD']);git(['update-ref', 'refs/remotes/origin/main', base]);
    git(['switch', '-c', branch]);
    put('src/content/blog/test-choice.md', post);
    put('src/data/country-guides.js', 'export const countries={peru:{answer:"Choose the route"}};\n');
    put('reviews/blog/test-choice.json', JSON.stringify({ schemaVersion: 1, slug: 'test-choice', reviewer: 'independent', reviewedAt: '2026-10-10', qualityScore: { topic:9, facts:9, visuals:8, experience:7, internalLinks:9, legal:9, overall:8.5, ceiling:'Honest ceiling without personal experience' }, rationale:'Independent review of the useful answer and all its conditions.', proseHash: options.staleReview ? '0000000000000000' : proseHash(post) }));
    if (options.changedTest) { const name = options.changedTestName || 'tests/new-contract.test.mjs'; put(name, '// changed test fixture\n'); git(['add', name]); }
    if (options.missingReview) rmSync(join(root, 'reviews/blog/test-choice.json'));
    git(['add', 'src/content/blog/test-choice.md', 'src/data/country-guides.js']);
    if (!options.missingReview) git(['add', 'reviews/blog/test-choice.json']);
    git(['commit', '-m', 'test: article and country data']);
    const head = git(['rev-parse', 'HEAD']);
    if (options.draft) put('src/content/blog/test-choice.md', post + 'An unreviewed change.\n');
    if (options.dirtyTopic) put('src/data/news-topics.js', '// uncommitted topic change\n');
    put('fake-bin/npm', '#!/bin/sh\ncase "$*" in "run check:delivery") test -z "$GIT_DIR$GIT_WORK_TREE" || exit 41; echo called >delivery-called.txt; exit 0;; "run build") echo LOCAL_BUILD_STARTED >&2; exit 42;; *) exit 0;; esac\n', 0o755);
    put('fake-bin/npx', '#!/bin/sh\necho LOCAL_BROWSER_STARTED >&2\nexit 43\n', 0o755);
    const fixtureEnv = { ...env, PATH: join(root, 'fake-bin') + ':' + env.PATH,
      TT_FIXTURE_FRESHNESS_FAILURE: options.freshnessFailure ? '1' : '0', TT_FIXTURE_TEST_OWNERSHIP_FAILURE: options.ownershipFailure ? '1' : '0' };
    // The hook starts its own node:test process; do not let the parent test
    // runner mark that process as recursive and silently skip its files.
    if (options.parentNodeTestContext) fixtureEnv.NODE_TEST_CONTEXT = 'child-v8';
    else delete fixtureEnv.NODE_TEST_CONTEXT;
    if (options.gitHookEnvironment) {
      fixtureEnv.GIT_DIR = join(root, '.git');
      fixtureEnv.GIT_WORK_TREE = root;
    }
    const result = spawnSync('bash', ['scripts/pre-push.sh'], { cwd: root, env: fixtureEnv, encoding: 'utf8', input: '', timeout: 20000 });
    const freshnessFile = join(root, 'freshness-called.txt');
    const freshness = existsSync(freshnessFile) ? JSON.parse(readFileSync(freshnessFile, 'utf8')) : null;
    return { ...result, output: result.stdout + result.stderr, deliveryInvoked:existsSync(join(root,'delivery-called.txt')), ownershipInvoked:existsSync(join(root,'ownership-called.txt')),
      freshnessInvoked: !!freshness, freshnessMatchesScope: !!freshness && freshness.root === realpathSync(root) && freshness.head === head && freshness.base === base };
  } finally { rmSync(root, { recursive: true, force: true }); }
}

test('normal publication push forwards the complete code scope to required CI without a Mac build', () => {
  const r = fixture('tt-publish/2026-10-10');
  assert.equal(r.status, 0, r.output);
  assert.match(r.output, /26.*CI|CI.*26/);
  assert.doesNotMatch(r.output, /LOCAL_BUILD_STARTED|LOCAL_BROWSER_STARTED/);
  assert.equal(r.deliveryInvoked,false,'Full delivery is already required in Build CI');
  assert.equal(r.freshnessInvoked,true,'Topic freshness must be checked before publication');
  assert.equal(r.freshnessMatchesScope,true,'Topic freshness must receive the exact release scope');
});
test('publication preflight blocks a failed topic freshness check', () => {
  const r = fixture('tt-publish/2026-10-10', { freshnessFailure: true });
  assert.notEqual(r.status, 0);assert.equal(r.freshnessInvoked, true);assert.match(r.output, /fixture freshness rejected/);
});
test('a publication with changed tests runs the ownership guard before CI', () => {
  const r = fixture('tt-publish/2026-10-10', { changedTest: true });
  assert.equal(r.status, 0, r.output); assert.equal(r.ownershipInvoked, true, r.output);
});
test('a failed test ownership guard blocks the publication push', () => {
  const r = fixture('tt-publish/2026-10-10', { changedTest: true, ownershipFailure: true });
  assert.notEqual(r.status, 0); assert.equal(r.ownershipInvoked, true); assert.match(r.output, /fixture ownership rejected/);
});
test('an inherited node test context cannot cause the ownership guard to be skipped', () => {
  const r = fixture('tt-publish/2026-10-10', { changedTest: true, ownershipFailure: true, parentNodeTestContext: true });
  assert.notEqual(r.status, 0, r.output); assert.equal(r.ownershipInvoked, true); assert.match(r.output, /fixture ownership rejected/);
});
test('a changed test with a non-ASCII name still runs the ownership guard', () => {
  const r = fixture('tt-publish/2026-10-10', { changedTest: true, changedTestName: 'tests/проверка.test.mjs', ownershipFailure: true });
  assert.notEqual(r.status, 0, r.output); assert.equal(r.ownershipInvoked, true); assert.match(r.output, /fixture ownership rejected/);
});
test('publication preflight rejects uncommitted topic data', () => {
  const r = fixture('tt-publish/2026-10-10', { dirtyTopic: true });
  assert.notEqual(r.status, 0);assert.equal(r.freshnessInvoked, false);assert.match(r.output, /news-topics\.js.*отличается/);
});
test('full releases retain recursive delivery before Astro in required Build CI',()=>{
 const workflow=parse(readFileSync(new URL('.github/workflows/build.yml',project),'utf8'));
 const steps=workflow.jobs.build.steps;const delivery=steps.findIndex(s=>s.run==='npm run check:delivery');
 assert(delivery>=0);assert.equal(steps[delivery].if, "steps.scope.outputs.mode != 'accounting'");assert(delivery<steps.findIndex(s=>s.run==='npm run build'));
});
test('ordinary development runs its local gate without leaking the push hook repository to fixtures', () => {
  const r = fixture('feature/editorial', { gitHookEnvironment: true });assert.notEqual(r.status, 0);assert.match(r.output, /build/);
  assert.equal(r.deliveryInvoked,true);
});
test('publication preflight rejects a stale independent prose hash before any build', () => {
  const r = fixture('tt-publish/2026-10-10', { staleReview: true });
  assert.notEqual(r.status, 0);assert.match(r.output, /proseHash/);assert.doesNotMatch(r.output, /LOCAL_BUILD_STARTED|LOCAL_BROWSER_STARTED/);
});
test('publication preflight rejects an absent independent review', () => {
  const r = fixture('tt-publish/2026-10-10', { missingReview: true });assert.notEqual(r.status, 0);assert.match(r.output, /review|артефакт/);
});
test('publication preflight checks the committed article, not an unreviewed working draft', () => {
  const r = fixture('tt-publish/2026-10-10', { draft: true });assert.notEqual(r.status, 0);assert.match(r.output, /HEAD|коммит/);
});

test('authorized homepage release forwards all 26 checks to CI without a Mac build', () => {
  const r = fixture('feat/home-photojournal-20261010');
  assert.equal(r.status, 0, r.output);
  assert.match(r.output, /26.*CI|CI.*26/);
  assert.doesNotMatch(r.output, /LOCAL_BUILD_STARTED|LOCAL_BROWSER_STARTED/);
});
test('similarly named homepage branch keeps the ordinary local gate', () => {
  const r = fixture('feat/home-photojournal-other');
  assert.notEqual(r.status, 0);
  assert.match(r.output, /build/);
});

test('authorized hotel release forwards all 26 checks to CI without a Mac build', () => {
  const r = fixture('feat/country-best-hotels-20261016');
  assert.equal(r.status, 0, r.output);
  assert.match(r.output, /26.*CI|CI.*26/);
  assert.doesNotMatch(r.output, /LOCAL_BUILD_STARTED|LOCAL_BROWSER_STARTED/);
});
test('similarly named hotel branch keeps the ordinary local gate', () => {
  const r = fixture('feat/country-best-hotels-other');
  assert.notEqual(r.status, 0);
  assert.match(r.output, /build/);
});

test('accounting runs the three dependency-free contracts inside both required CI jobs', () => {
  for (const [file, jobId] of [['build', 'build'], ['content-gate', 'content-gate']]) {
    const workflow = parse(readFileSync(new URL(`.github/workflows/${file}.yml`, project), 'utf8'));
    assert.equal(workflow.on.pull_request['paths-ignore'], undefined);
    assert.equal(workflow.on.pull_request.paths, undefined);
    const job = workflow.jobs[jobId];
    assert.equal(job.if, undefined);
    const scope = job.steps.findIndex(step => step.id === 'scope');
    const contracts = job.steps.findIndex(step => step.run?.startsWith('node --test tests/daily-article-queue-contract.test.mjs'));
    assert.ok(scope >= 0 && contracts > scope);
    assert.equal(job.steps[contracts].if, "steps.scope.outputs.mode == 'accounting'");
    const checkout = job.steps.find(step => step.uses === 'actions/checkout@v4');
    assert.equal(checkout.with['sparse-checkout-cone-mode'], false);
    assert.ok(checkout.with['sparse-checkout'].includes('/tests/daily-article-queue-contract.test.mjs'));
    const materialize = job.steps.findIndex(step => step.run === 'git sparse-checkout disable');
    assert.ok(materialize > scope && materialize < contracts);
    assert.equal(job.steps[materialize].if, "steps.scope.outputs.mode != 'accounting'");
    assert.equal(job.steps[contracts].run, 'node --test tests/daily-article-queue-contract.test.mjs tests/release-scope.test.mjs tests/auto-merge-policy.test.mjs');
    for (const command of ['npm ci', 'npm run build']) {
      const step = job.steps.find(step => step.run === command);
      assert.equal(step.if, "steps.scope.outputs.mode != 'accounting'");
    }
  }
});
