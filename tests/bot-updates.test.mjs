import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOTS, GATE_NAME, allowedBotPath, approvableRun, isBotCandidate, validateBotPr } from '../scripts/bot-update-policy.mjs';
import { requiredChecks } from '../scripts/auto-merge-policy.mjs';
import { handleCheckedPr, runCheckedController } from '../scripts/checked-pr-controller.mjs';
import { publishBot } from '../scripts/bot-publish.mjs';

const BASE = 'a'.repeat(40), HEAD = 'b'.repeat(40), NEW = 'c'.repeat(40);
const OWNER = 'owner', REPO = 'repo';
function fixture(bot = 'prices') {
  const config = BOTS[bot];
  const proof = { bot, source_sha: BASE, head_sha: HEAD, run_id: '123' };
  const pr = { number: 7, state: 'open', draft: false, user: { login: 'github-actions[bot]', type: 'Bot' },
    base: { ref: 'main', sha: BASE }, head: { sha: HEAD, ref: config.branch, repo: { full_name: `${OWNER}/${REPO}` } },
    body: `<!-- traveltribe-bot:${JSON.stringify(proof)} -->`, mergeable: true };
  const files = config.paths.map((filename) => ({ filename, status: 'modified' }));
  const calls = [];
  const state = {
    pr, files, checks: requiredChecks(files.map((f) => f.filename)).map((name, id) => ({
      id: id + 10, name, head_sha: HEAD, app: { id: 15368 }, status: 'completed', conclusion: 'success',
    })).concat([{ id: 1000, name: GATE_NAME, head_sha: HEAD, app: { id: 15368 }, status: 'completed', conclusion: 'success' }]),
    source: { path: config.workflow, head_branch: 'main', head_sha: BASE, event: 'schedule', status: 'completed', conclusion: 'success' },
    commit: { parents: [{ sha: BASE }], tree: { sha: 'tree' } }, comparison: { status: 'ahead' },
    tree: { truncated: false, tree: files.map((file) => ({ path: file.filename, type: 'blob', mode: '100644' })) },
    runs: [], gets: 0,
  };
  const fn = (kind, body) => async (params) => { calls.push({ kind, ...params }); return { data: typeof body === 'function' ? body(params) : body }; };
  const rest = {
    pulls: {
      get: fn('getPr', () => { state.gets++; return state.gets >= 2 && state.newHead ? { ...state.pr, head: { ...state.pr.head, sha: NEW } } : state.pr; }),
      listFiles: fn('files', () => state.files), list: fn('listPr', () => [state.pr]),
      merge: fn('merge', () => ({ merged: true, sha: NEW })),
    },
    actions: {
      getWorkflowRun: fn('source', () => state.source),
      listWorkflowRunsForRepo: fn('runs', () => state.runs),
      approveWorkflowRun: fn('approve', {}), createWorkflowDispatch: fn('dispatch', {}),
    },
    git: { getCommit: fn('commit', () => state.commit), getTree: fn('tree', () => state.tree) },
    repos: { compareCommitsWithBasehead: fn('comparison', () => state.comparison) },
    checks: { listForRef: fn('checks', () => state.checks),
      create: fn('gateCreate', { id: 1000, name: GATE_NAME }), update: fn('gateUpdate', {}) },
  };
  const github = { rest, paginate: async (method, params) => (await method(params)).data };
  return { github, state, calls, pr, files };
}

test('each bot commits only its generated files; configs, source code and removals are excluded', async () => {
  assert.equal(allowedBotPath('seo-pulse', 'seo-pulse/2026-10-10.md'), true);
  assert.equal(allowedBotPath('seo-pulse', 'seo-pulse/config.json'), false);
  assert.equal(allowedBotPath('source-watch', 'seo-pulse/_state.json'), false);
  assert.equal(allowedBotPath('prices', 'src/pages/index.astro'), false);
  for (const change of [{ filename: 'src/pages/index.astro', status: 'modified' },
    { filename: 'src/data/prices-cache.json', status: 'removed' },
    { filename: 'src/data/prices-cache.json', status: 'renamed', previous_filename: 'src/data/countries.json' }]) {
    const f = fixture();
    assert.equal(await validateBotPr(f.github, OWNER, REPO, f.pr, [change]), false);
    assert.equal(f.calls.length, 0);
  }
});

test('a forged actor, fork, branch, head or draft cannot receive bot privileges', () => {
  for (const mutate of [
    (pr) => { pr.user.login = 'attacker'; }, (pr) => { pr.user.type = 'User'; },
    (pr) => { pr.head.repo.full_name = 'attacker/repo'; },
    (pr) => { pr.head.ref = 'arbitrary'; }, (pr) => { pr.head.sha = NEW; },
    (pr) => { pr.draft = true; }, (pr) => { pr.base.ref = 'other'; },
  ]) {
    const { pr } = fixture(); mutate(pr); assert.equal(isBotCandidate(pr, OWNER, REPO), false);
  }
});

test('proof requires the real trusted main run, one source parent and ordinary files', async () => {
  for (const mutate of [
    (s) => { s.source.head_branch = 'untrusted'; }, (s) => { s.source.path = '.github/workflows/other.yml'; },
    (s) => { s.source.head_sha = NEW; }, (s) => { s.source.conclusion = 'failure'; },
    (s) => { s.commit.parents = [{ sha: NEW }]; }, (s) => { s.commit.parents.push({ sha: NEW }); },
    (s) => { s.comparison.status = 'diverged'; }, (s) => { s.tree.truncated = true; },
    (s) => { s.tree.tree[0].mode = '120000'; },
  ]) {
    const f = fixture(); mutate(f.state);
    assert.equal(await validateBotPr(f.github, OWNER, REPO, f.pr, f.files), false);
  }
});

test('only the expected CI workflows on the exact PR head can be approved', () => {
  const { pr } = fixture();
  const run = { id: 10, event: 'pull_request', head_sha: HEAD, path: '.github/workflows/build.yml',
    status: 'waiting', conclusion: 'action_required', pull_requests: [{ number: 7 }] };
  assert.equal(approvableRun(run, pr), true);
  assert.equal(approvableRun({ ...run, path: '.github/workflows/required-checks.yml' }, pr), true);
  for (const patch of [{ head_sha: NEW }, { path: '.github/workflows/deploy.yml' },
    { event: 'workflow_dispatch' }, { pull_requests: [{ number: 8 }] }, { status: 'completed', conclusion: 'success' }]) {
    assert.equal(approvableRun({ ...run, ...patch }, pr), false);
  }
});

test('all three bots pass the full 26-check gate before squash and explicit deploy', async () => {
  for (const bot of Object.keys(BOTS)) {
    const f = fixture(bot);
    f.state.runs = [{ id: 99, event: 'pull_request', head_sha: HEAD, path: '.github/workflows/build.yml', conclusion: 'action_required' }];
    const result = await handleCheckedPr({ ...f, owner: OWNER, repo: REPO, number: 7, log: () => {} });
    assert.equal(result.status, 'merged'); assert.equal(result.required, 26);
    const merged = f.calls.find((call) => call.kind === 'merge');
    assert.equal(merged.sha, HEAD); assert.equal(merged.merge_method, 'squash');
    assert.equal(f.calls.some((call) => ['gateCreate', 'gateUpdate'].includes(call.kind)), false);
    assert.ok(f.calls.findIndex((call) => call.kind === 'checks') < f.calls.findIndex((call) => call.kind === 'merge'));
    assert.equal(f.calls.filter((call) => call.kind === 'approve').length, 1);
    assert.equal(f.calls.filter((call) => call.kind === 'dispatch' && call.workflow_id === 'deploy.yml').length, 1);
  }
});

test('missing, red, skipped, foreign-app or wrong-head CI always blocks both merge and deploy', async () => {
  for (const mutate of [
    (s) => { s.checks.pop(); }, (s) => { s.checks[0].conclusion = 'failure'; },
    (s) => { s.checks[0].conclusion = 'skipped'; }, (s) => { s.checks[0].app.id = 999; },
    (s) => { s.checks[0].head_sha = NEW; }, (s) => { s.checks[0].status = 'in_progress'; },
  ]) {
    const f = fixture(); mutate(f.state);
    const result = await handleCheckedPr({ ...f, owner: OWNER, repo: REPO, number: 7, log: () => {} });
    assert.notEqual(result.status, 'merged');
    assert.equal(f.calls.some((call) => ['merge', 'dispatch'].includes(call.kind)), false);
    assert.equal(f.calls.some((call) => call.kind === 'gateUpdate' && call.conclusion === 'success'), false);
  }
});

test('a moved head after green CI cannot inherit the previous attestation or be merged', async () => {
  const f = fixture(); f.state.newHead = true;
  const result = await handleCheckedPr({ ...f, owner: OWNER, repo: REPO, number: 7, log: () => {} });
  assert.equal(result.status, 'head_changed');
  assert.equal(f.calls.some((call) => call.kind === 'merge' || call.conclusion === 'success'), false);
});

test('green underlying CI without the real required Actions job cannot be attested or merged', async () => {
  const f = fixture();
  f.state.checks = f.state.checks.filter((run) => run.name !== GATE_NAME);
  const result = await handleCheckedPr({ ...f, owner: OWNER, repo: REPO, number: 7, log: () => {} });
  assert.notEqual(result.status, 'merged');
  assert.equal(f.calls.some((call) => ['gateCreate', 'gateUpdate', 'merge', 'dispatch'].includes(call.kind)), false);
});

test('a transient read error retries that request without restarting a controller or any CI', async()=>{
 const f=fixture();const original=f.github.rest.checks.listForRef;let reads=0;
 f.github.rest.checks.listForRef=async p=>{if(++reads===1)throw Object.assign(new Error('temporary'),{status:503});return original(p);};
 const result=await handleCheckedPr({...f,owner:OWNER,repo:REPO,number:7,log:()=>{},retrySleep:async()=>{}});
 assert.equal(result.status,'merged');assert.equal(reads,2);
 assert.equal(f.calls.filter(c=>c.kind==='merge').length,1);assert.equal(f.calls.filter(c=>c.kind==='dispatch').length,1);
});

test('an already-open background bot cannot move main during an owner editorial release',async()=>{
 const f=fixture();const editorial={...f.pr,number:8,user:{login:OWNER},head:{...f.pr.head,ref:'tt-publish/active-release'}};
 f.github.rest.pulls.list=async()=>({data:[f.pr,editorial]});
 const result=await handleCheckedPr({...f,owner:OWNER,repo:REPO,number:7,log:()=>{}});
 assert.equal(result.status,'deferred_for_editorial');assert.deepEqual(result.blockers,[8]);
 assert.equal(f.calls.some(c=>c.kind==='merge'||c.kind==='dispatch'),false);
});

test('a draft or foreign editorial-looking PR cannot block an eligible background update',async()=>{
 for(const patch of [{draft:true},{user:{login:'attacker'}},{head:{...fixture().pr.head,ref:'tt-publish/foreign',repo:{full_name:'attacker/repo'}}}]){
  const f=fixture();const other={...f.pr,number:8,user:{login:OWNER},head:{...f.pr.head,ref:'tt-publish/other'},...patch};
  f.github.rest.pulls.list=async()=>({data:[f.pr,other]});
  assert.equal((await handleCheckedPr({...f,owner:OWNER,repo:REPO,number:7,log:()=>{}})).status,'merged');
 }
});

test('workflow completion from a failed, foreign or different-head run cannot trigger a merge',async()=>{
 for(const patch of [{conclusion:'failure'},{head_sha:NEW},{head_repository:{full_name:'attacker/repo'}},{path:'.github/workflows/other.yml'}]){
  const f=fixture();const run={id:99,name:'Required PR checks',path:'.github/workflows/required-checks.yml',event:'pull_request',status:'completed',conclusion:'success',head_sha:HEAD,head_repository:{full_name:`${OWNER}/${REPO}`},pull_requests:[{number:7}],...patch};
  const get=f.github.rest.actions.getWorkflowRun;f.github.rest.actions.getWorkflowRun=async p=>p.run_id===99?{data:run}:get(p);
  await runCheckedController({github:f.github,context:{eventName:'workflow_run',repo:{owner:OWNER,repo:REPO},payload:{workflow_run:run}},core:{info(){},setFailed(){}}});
  assert.equal(f.calls.some(c=>c.kind==='merge'||c.kind==='dispatch'),false,JSON.stringify(patch));
 }
});

test('the native aggregate completion wakes the exact PR immediately and retains all26 checks',async()=>{
 const f=fixture();const run={id:99,name:'Required PR checks',path:'.github/workflows/required-checks.yml',event:'pull_request',status:'completed',conclusion:'success',head_sha:HEAD,head_repository:{full_name:`${OWNER}/${REPO}`},pull_requests:[{number:7}]};
 const get=f.github.rest.actions.getWorkflowRun;f.github.rest.actions.getWorkflowRun=async p=>p.run_id===99?{data:run}:get(p);
 const payload={...run};delete payload.path;
 await runCheckedController({github:f.github,context:{eventName:'workflow_run',repo:{owner:OWNER,repo:REPO},payload:{workflow_run:payload}},core:{info(){},setFailed(){}}});
 assert.equal(f.calls.filter(c=>c.kind==='merge').length,1);assert.equal(f.calls.filter(c=>c.kind==='dispatch').length,1);
 assert.equal(f.calls.find(c=>c.kind==='dispatch').inputs.base_sha,BASE);
 const {parse}=await import('yaml');const workflow=parse(readFileSync('.github/workflows/auto-merge.yml','utf8'));
 assert.deepEqual(workflow.on.workflow_run.workflows,['Required PR checks', 'Visual Regression']);assert.deepEqual(workflow.on.workflow_run.types,['completed']);
 assert.equal(workflow.concurrency['cancel-in-progress'],false,'A merge must reach its deploy dispatch without controller cancellation');
});

test('a successful Visual rerun restarts the matching failed aggregate and leaves merge to the normal gate', async () => {
  for (const scenario of ['retry', 'first-attempt', 'wrong-path', 'old-head', 'wrong-pr', 'green-gate', 'running-gate']) {
    const f = fixture();
    f.pr.user = { login: OWNER };
    const identity = { event: 'pull_request', status: 'completed', head_sha: HEAD,
      head_branch: f.pr.head.ref, head_repository: { full_name: `${OWNER}/${REPO}` } };
    const visual = { ...identity, id: 100, name: 'Visual Regression', path: '.github/workflows/visual-tests.yml',
      run_attempt: 2, conclusion: 'success' };
    const gate = { ...identity, id: 99, path: '.github/workflows/required-checks.yml',
      conclusion: 'failure', pull_requests: [{ number: f.pr.number }] };
    const payload = { ...visual, path: undefined };
    if (scenario === 'first-attempt') payload.run_attempt = 1;
    if (scenario === 'wrong-path') visual.path = '.github/workflows/other.yml';
    if (scenario === 'old-head') f.pr.head.sha = NEW;
    if (scenario === 'wrong-pr') gate.pull_requests = [{ number: 42 }];
    if (scenario === 'green-gate') gate.conclusion = 'success';
    if (scenario === 'running-gate') gate.status = 'in_progress';
    f.state.source = visual;
    f.github.rest.actions.listWorkflowRuns = async params => {
      assert.equal(params.head_sha, HEAD);
      assert.equal(params.workflow_id, 'required-checks.yml');
      return { data: { workflow_runs: [gate] } };
    };
    f.github.rest.actions.reRunWorkflow = async params => f.calls.push({ kind: 'rerun', ...params });
    await runCheckedController({
      github: f.github,
      context: { eventName: 'workflow_run', repo: { owner: OWNER, repo: REPO }, payload: { workflow_run: payload } },
      core: { info() {}, setFailed: assert.fail },
    });
    assert.deepEqual(f.calls.filter(call => call.kind === 'rerun').map(call => call.run_id),
      scenario === 'retry' ? [99] : [], scenario);
    assert.equal(f.calls.some(call => ['merge', 'dispatch', 'gateCreate', 'gateUpdate'].includes(call.kind)), false, scenario);
  }
});

test('the native aggregate itself cannot be missing, skipped, red, foreign or pending', async () => {
  for (const mutate of [
    (r) => { r.conclusion = 'skipped'; }, (r) => { r.conclusion = 'failure'; },
    (r) => { r.app.id = 999; }, (r) => { r.head_sha = NEW; },
    (r) => { r.status = 'in_progress'; },
  ]) {
    const f = fixture(); mutate(f.state.checks.find((run) => run.name === GATE_NAME));
    const result = await handleCheckedPr({ ...f, owner: OWNER, repo: REPO, number: 7, log: () => {} });
    assert.notEqual(result.status, 'merged');
    assert.equal(f.calls.some((call) => ['gateCreate', 'gateUpdate', 'merge', 'dispatch'].includes(call.kind)), false);
  }
});

function publisherFixture({ changes = ['src/data/prices-cache.json'], open = [], remote = '', identical = false } = {}) {
  const calls = []; let staged = false, committed = false;
  const env = { GITHUB_REF: 'refs/heads/main', GITHUB_REPOSITORY: `${OWNER}/${REPO}`, GITHUB_SHA: BASE,
    GITHUB_RUN_ID: '123', GH_TOKEN: 'not-a-real-secret' };
  const exec = (program, args, options) => {
    calls.push({ program, args, input: options.input });
    if (program === 'python3') return 'safe';
    if (program === 'gh') {
      const endpoint = args[1];
      if (endpoint.includes('pulls?')) return JSON.stringify(open);
      if (endpoint.includes('git/commits/')) return JSON.stringify({ tree: { sha: identical ? 'tree' : 'different' }, parents: [{ sha: BASE }] });
      if (endpoint.includes('/pulls')) return JSON.stringify({ number: 7 });
      return '';
    }
    if (args[0] === 'rev-parse') return args[1] === 'HEAD^{tree}' ? 'tree' : committed ? HEAD : BASE;
    if (args[0] === 'diff' && args.includes('--cached')) return staged ? changes.join('\n') : '';
    if (args[0] === 'diff') return changes.join('\0');
    if (args[0] === 'ls-files') return '';
    if (args[0] === 'add') staged = true;
    if (args[0] === 'commit') committed = true;
    if (args[0] === 'ls-remote') return remote ? `${remote}\trefs/heads/automation/prices` : '';
    return '';
  };
  return { env, exec, calls };
}

test('no-change publishing creates no commit, PR, push or CI dispatch', () => {
  const f = publisherFixture({ changes: [] });
  assert.deepEqual(publishBot({ bot: 'prices', ...f }), { changed: 'false' });
  assert.equal(f.calls.some((call) => call.program === 'gh' || call.args.includes('push') || call.args.includes('commit')), false);
});

test('publishing writes only the reserved branch and dispatches the main controller', () => {
  const f = publisherFixture(); const result = publishBot({ bot: 'prices', ...f });
  assert.equal(result.pr_number, '7');
  const push = f.calls.find((call) => call.args.includes('push'));
  assert.equal(push.args.at(-1), 'HEAD:refs/heads/automation/prices');
  assert.ok(push.args.includes('--force-with-lease=refs/heads/automation/prices:'));
  const dispatch = f.calls.find((call) => call.args[1]?.endsWith('auto-merge.yml/dispatches'));
  assert.deepEqual(JSON.parse(dispatch.input), { ref: 'main', inputs: { pr_number: '7' } });
});

test('an unrelated output, untrusted ref, foreign PR or draft fails before any push', () => {
  for (const options of [{ changes: ['CLAUDE.md'] },
    { open: [{ number: 7, user: { login: 'attacker' } }] },
    { open: [{ number: 7, draft: true, user: { login: 'github-actions[bot]' } }] }]) {
    const f = publisherFixture(options);
    assert.throws(() => publishBot({ bot: 'prices', ...f }));
    assert.equal(f.calls.some((call) => call.args.includes('push')), false);
  }
  const f = publisherFixture(); f.env.GITHUB_REF = 'refs/heads/untrusted';
  assert.throws(() => publishBot({ bot: 'prices', ...f })); assert.equal(f.calls.length, 0);
});

test('rerunning identical data reuses the bot PR/head and avoids another push or full CI', () => {
  const f = publisherFixture({ remote: HEAD, identical: true,
    open: [{ number: 7, user: { login: 'github-actions[bot]' } }] });
  const result = publishBot({ bot: 'prices', ...f });
  assert.equal(result.head_sha, HEAD);
  assert.equal(f.calls.some((call) => call.args.includes('push')), false);
  assert.equal(f.calls.filter((call) => call.program === 'gh' && call.args[1].endsWith('/pulls') && call.args.includes('POST')).length, 0);
});

test('bot schedules stay intact and every active writer uses the guarded publisher', () => {
  const cron = { prices: '0 6 * * *', 'seo-pulse': '0 6 * * 1', 'source-watch': '0 5 * * 3' };
  for (const [bot, config] of Object.entries(BOTS)) {
    const text = readFileSync(config.workflow, 'utf8');
    assert.ok(text.includes(cron[bot]));
    assert.ok(text.includes(`node scripts/bot-publish.mjs ${bot}`));
    assert.ok(text.includes("if: github.ref == 'refs/heads/main'"));
    assert.ok(text.includes('persist-credentials: false'));
    assert.ok(text.includes('runs-on: ubuntu-latest'));
    assert.doesNotMatch(text, /git push|git pull|--autostash/);
  }
  const controller = readFileSync('.github/workflows/auto-merge.yml', 'utf8');
  assert.match(controller, /ref: main/); assert.match(controller, /checks: read/);
  assert.doesNotMatch(controller, /ref:.*head|secrets\.(?:PAT|GH_PAT)/);
  const report = readFileSync(BOTS['seo-pulse'].workflow, 'utf8');
  assert.match(report, /fetch-depth: 0/);
  assert.match(report, /filter: blob:none/);
});

function pilot() {
  const f = fixture();
  const synthetic = 'd'.repeat(40), tree = 'e'.repeat(40);
  f.pr.user = { login: OWNER, type: 'User' };
  f.pr.head.ref = 'tt-publish/pilot30-1-2026-12-27';
  f.pr.merge_commit_sha = synthetic;
  f.files.push({ filename: 'src/content/blog/new-guide.mdx', status: 'added' });
  f.pr.changed_files = f.files.length;
  f.commits = Object.fromEntries([HEAD, NEW, synthetic].map(sha => [sha, {
    sha, tree: { sha: tree }, parents: (sha === synthetic ? [BASE, HEAD] : [BASE]).map(sha => ({ sha })),
  }]));
  f.github.rest.git.getCommit = async ({commit_sha}) => ({data:f.commits[commit_sha]});
  f.github.rest.git.getRef = async () => ({data:{object:{sha: f.main || BASE}}});
  f.context = {repo:{owner:OWNER, repo:REPO}, ref:'refs/heads/main', sha:BASE,
    actor:OWNER, eventName:'workflow_dispatch', payload:{inputs:{pr_number:'7', article_head:HEAD}}};
  f.errors = [];
  f.run = () => runCheckedController({github:f.github, context:f.context,
    core:{info:()=>{},setFailed:msg=>f.errors.push(msg)}});
  return f;
}

test('pilot PR stays open on green sweep, ready, ordinary dispatch or unapproved HEAD', async () => {
  for (const mutate of [
    f => { f.context.eventName='schedule'; f.context.payload={}; },
    f => { f.context.eventName='pull_request_target'; f.context.payload={pull_request:f.pr,action:'ready_for_review'}; },
    f => { delete f.context.payload.inputs.article_head; },
    f => { f.context.actor='other'; }, f => { f.context.ref='refs/heads/other'; },
    f => { f.context.payload.inputs.article_head=NEW; }, f => { f.context.sha=NEW; },
    f => { f.pr.head.ref='tt-publish/pilot30-6-2026-12-27'; },
    f => { f.pr.head.ref='tt-publish/normal'; }, f => { f.pr.draft=true; },
    f => { f.pr.changed_files++; }, f => { f.files.at(-1).status='modified'; },
    f => { f.state.checks.pop(); }, f => { f.state.checks[0].app.id=0; },
    f => { f.state.checks[0].conclusion='skipped'; }, f => { f.state.checks[0].conclusion='failure'; },
    f => { f.state.newHead=true; }, f => { f.main=NEW; },
    f => { f.commits[HEAD].parents=[]; }, f => { f.pr.merge_commit_sha=null; },
    f => { f.commits[f.pr.merge_commit_sha].parents.reverse(); },
    f => { f.commits[f.pr.merge_commit_sha].tree.sha=NEW; },
  ]) {
    const f = pilot();
    mutate(f);
    await f.run();
    assert.ok(!f.calls.some(c=>['merge','dispatch'].includes(c.kind)), String(mutate));
  }
});

test('pilot dispatch qualifies one exact source, and verifies the squash before deployment', async () => {
  for (const mismatch of ['none','base','tree']) {
    const f = pilot();
    if (mismatch==='base') f.commits[NEW].parents[0].sha=HEAD;
    if (mismatch==='tree') f.commits[NEW].tree.sha=HEAD;
    await f.run();
    assert.deepEqual(f.calls.filter(c=>c.kind==='merge').map(c=>c.sha),[HEAD]);
    assert.deepEqual(f.calls.filter(c=>c.kind==='dispatch').map(c=>c.inputs),
      mismatch==='none' ? [{base_sha:BASE,expected_commit:NEW}] : []);
    assert.equal(f.errors.length,mismatch==='none'?0:1);
  }
});

test('pilot uses the same exact content and full check sets, including the aggregate', async () => {
  const {parse} = await import('yaml');
  const workflow = name => parse(readFileSync('.github/workflows/'+name+'.yml','utf8'));
  assert.equal(workflow('auto-merge').on.workflow_dispatch.inputs.article_head.type,'string');
  const deploy = workflow('deploy');
  assert.equal(deploy.on.workflow_dispatch.inputs.expected_commit.type,'string');
  const guard = deploy.jobs.scope.steps[0];
  assert.match(guard.env.EXPECTED,/inputs\.expected_commit/);
  assert.match(guard.run,/test "\$EXPECTED" = "\$GITHUB_SHA"/);
  for (const full of [false,true]) {
    for (const scenario of ['green','no-gate','stale','completion']) {
      const f = pilot();
      if (!full) f.files.splice(0,f.files.length-1);
      f.pr.changed_files = f.files.length;
      const names = [...requiredChecks(f.files.map(file=>file.filename)),GATE_NAME];
      assert.equal(names.length,full?27:7);
      f.state.checks = f.state.checks.filter(c=>names.includes(c.name));
      if (scenario==='no-gate') f.state.checks.pop();
      if (scenario==='stale') f.state.checks.push({...f.state.checks[0],id:2000,conclusion:'failure'});
      if (scenario==='completion') {
        f.context.eventName='workflow_run';
        f.state.source = {id:142,name:'Required PR checks',event:'pull_request',status:'completed',
          conclusion:'success',head_sha:HEAD,head_repository:{full_name:OWNER+'/'+REPO},
          path:'.github/workflows/required-checks.yml',pull_requests:[{number:7}]};
        f.context.payload={workflow_run:f.state.source};
      }
      await f.run();
      assert.equal(f.calls.some(c=>c.kind==='merge'),scenario==='green',scenario);
    }
  }
});
