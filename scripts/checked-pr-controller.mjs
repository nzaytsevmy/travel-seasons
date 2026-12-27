import {
  GATE_NAME, approvableRun, isBotCandidate, isInternalPr,
  trustedChecks, validateBotPr,
} from './bot-update-policy.mjs';
import { evaluateChecks, requiredChecks } from './auto-merge-policy.mjs';
import { retryGitHubRead } from './github-read-retry.mjs';

// A pilot PR runs the usual CI immediately. No automatic event can authorize it.
const pilotPrefix = 'tt-publish/pilot30';
const pilotRef = /^tt-publish\/pilot30-[1-5]-\d{4}-\d{2}-\d{2}(?:-\d+)?$/;
const isSha = value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);

function sameCommit(commit, sha, parents, tree) {
  return isSha(sha) && commit?.sha === sha && isSha(tree) && commit.tree?.sha === tree &&
    commit.parents?.length === parents.length && parents.every((p, i) => p === commit.parents[i].sha);
}

export async function handleCheckedPr({ github, owner, repo, number, eventHead, article,
  waitMs = 0, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = Date.now, log = console.log, retrySleep = sleep }) {
  const params = { owner, repo };
  const deadline = now() + waitMs;
  let head, names;
  const approved = new Set();
  const read = fn => retryGitHubRead(fn,{sleep:retrySleep});
  for (;;) {
    const { data: pr } = await read(()=>github.rest.pulls.get({ ...params, pull_number: number }));
    if (!isInternalPr(pr, owner, repo)) return { status: 'ineligible' };
    if ((eventHead && pr.head.sha !== eventHead) || (head && pr.head.sha !== head)) {
      return { status: 'head_changed' };
    }
    const pilot = pr.head.ref?.startsWith(pilotPrefix);
    if (pilot && !article) return { status: 'awaiting_article_release' };
    if (article && (!pilotRef.test(pr.head.ref) || pr.user.login !== owner ||
        pr.head.sha !== article.head || pr.base.sha !== article.base)) return { status: 'article_mismatch' };
    if (!head) {
      const files = await read(()=>github.paginate(github.rest.pulls.listFiles, { ...params, pull_number: number, per_page: 100 }));
      if (!files.length || files.length >= 3000) throw new Error(`PR #${number}: неполный список файлов`);
      if (pilot) {
        const posts = files.filter(f => f.status === 'added' && /^src\/content\/blog\/[^/]+\.mdx$/.test(f.filename));
        if (pr.changed_files !== files.length || posts.length !== 1) return { status: 'article_scope' };
      }
      const ownerPr = pr.user.login === owner;
      const botPr = !ownerPr && await read(()=>validateBotPr(github, owner, repo, pr, files));
      if (!ownerPr && !botPr) return { status: 'untrusted' };
      head = pr.head.sha;
      names = requiredChecks(files.map((file) => file.filename));
      log(`PR #${number}: HEAD ${head}; обязательных проверок ${names.length}`);
    }
    if (isBotCandidate(pr, owner, repo)) {
      const runs = await read(()=>github.paginate(github.rest.actions.listWorkflowRunsForRepo, {
        ...params, event: 'pull_request', head_sha: head, per_page: 100,
      }));
      for (const run of runs.filter((run) => approvableRun(run, pr) && !approved.has(run.id))) {
        await github.rest.actions.approveWorkflowRun({ ...params, run_id: run.id });
        approved.add(run.id);
        log(`PR #${number}: доверенный CI ${run.id} разрешён`);
      }
    }
    const runs = await read(()=>github.paginate(github.rest.checks.listForRef, { ...params, ref: head, filter: 'latest', per_page: 100 }));
    // The aggregate must be a completed native job, never a status fabricated
    // by the actor that is about to merge. Its workflow checks the same policy.
    const result = evaluateChecks([...names, GATE_NAME], trustedChecks(runs, head));
    if (result.failed.length) {
      return { status: 'failed', ...result };
    }
    if (result.ready) {
      // A background data update must not invalidate an already running owner release.
      // Keep its green CI and open PR; the existing sweep can resume after the editorial PR closes.
      if(isBotCandidate(pr,owner,repo)){
        const open=await read(()=>github.paginate(github.rest.pulls.list,{...params,state:'open',base:'main',per_page:100}));
        const blockers=open.filter(p=>p.number!==number&&isInternalPr(p,owner,repo)&&p.user.login===owner&&/^tt-(?:news|publish)\//.test(p.head.ref)).map(p=>p.number);
        if(blockers.length)return {status:'deferred_for_editorial',blockers};
      }
      const { data: fresh } = await read(()=>github.rest.pulls.get({ ...params, pull_number: number }));
      if (fresh.head.sha !== head || !isInternalPr(fresh, owner, repo)) return { status: 'head_changed' };
      if (fresh.mergeable === false) return { status: 'conflict' };
      if (fresh.mergeable === null || fresh.mergeable === undefined) {
        if (now() >= deadline) return { status: 'mergeability_pending' };
        await sleep(10_000);
        continue;
      }
      const getCommit = async sha => (await read(() => github.rest.git.getCommit({ ...params, commit_sha: sha }))).data;
      let tree;
      if (pilot) {
        const base = article.base;
        if (fresh.base.sha !== base || fresh.user.login !== owner || fresh.head.ref !== pr.head.ref ||
            fresh.mergeable !== true || !isSha(fresh.merge_commit_sha)) return { status: 'article_changed' };
        const source = await getCommit(head);
        tree = source.tree?.sha;
        if (!sameCommit(source, head, [base], tree) ||
            !sameCommit(await getCommit(fresh.merge_commit_sha), fresh.merge_commit_sha, [base, head], tree)) {
          return { status: 'article_tree_changed' };
        }
        const main = await read(() => github.rest.git.getRef({ ...params, ref: 'heads/main' }));
        if (main.data.object.sha !== base) return { status: 'base_changed' };
      }
      if (article?.deadline !== undefined && (!Number.isSafeInteger(article.deadline) || now() >= article.deadline)) return { status: 'expired' };
      let merged;
      try { merged = (await github.rest.pulls.merge({ ...params, pull_number: number, merge_method: 'squash', sha: head })).data; }
      catch (error) {
        if (error.status === 409) return { status: 'head_changed' };
        if (error.status === 405) {
          const latest = (await read(()=>github.rest.pulls.get({ ...params, pull_number: number }))).data;
          return { status: latest.state === 'closed' ? 'already_merged' : 'blocked' };
        }
        throw error;
      }
      if (!merged.merged) throw new Error(`PR #${number}: GitHub не подтвердил слияние`);
      // Слияние от GITHUB_TOKEN не запускает push workflow. Dispatch обязателен.
      const dispatch={ ...params, workflow_id: 'deploy.yml', ref: 'main' };
      // This exact native base lets deploy recognize accounting. Missing/unknown base stays a full rebuild.
      if(/^[a-f0-9]{40}$/.test(fresh.base.sha||''))dispatch.inputs={base_sha:fresh.base.sha};
      if (pilot) {
        if (!isSha(merged.sha) || !sameCommit(await getCommit(merged.sha), merged.sha, [article.base], tree)) {
          return { status: 'merged_tree_mismatch' };
        }
        dispatch.inputs.expected_commit = merged.sha;
      }
      await github.rest.actions.createWorkflowDispatch(dispatch);
      log(`PR #${number}: слит ${merged.sha}; production deploy запущен`);
      return { status: 'merged', head, merge_sha: merged.sha, required: names.length };
    }
    if (now() >= deadline) return { status: 'pending', ...result };
    await sleep(20_000);
  }
}

async function recoverRequiredChecks({ github, core, owner, repo, completion }) {
  // Only a trusted, successful rerun of the full visual workflow can reopen a gate.
  // Do not execute candidate code or create a synthetic required status.
  if (!Number.isSafeInteger(completion.id) || completion.id < 1 ||
      completion.event !== 'pull_request' || completion.conclusion !== 'success' ||
      !Number.isSafeInteger(completion.run_attempt) || completion.run_attempt <= 1 || completion.head_repository?.full_name !== `${owner}/${repo}` ||
      !/^[a-f0-9]{40}$/.test(completion.head_sha ?? '')) return;
  const params = { owner, repo };
  const read = operation => retryGitHubRead(operation);
  const { data: visual } = await read(() => github.rest.actions.getWorkflowRun({ ...params, run_id: completion.id }));
  if (visual.id !== completion.id || visual.name !== 'Visual Regression' ||
      visual.path !== '.github/workflows/visual-tests.yml' || visual.event !== 'pull_request' ||
      visual.status !== 'completed' || visual.conclusion !== 'success' || visual.run_attempt !== completion.run_attempt ||
      visual.head_repository?.full_name !== `${owner}/${repo}` || visual.head_sha !== completion.head_sha) return;

  const prs = await read(() => github.paginate(github.rest.pulls.list, { ...params, state: 'open', base: 'main', per_page: 100 }));
  const pr = prs.find(candidate => isInternalPr(candidate, owner, repo) &&
    (candidate.user.login === owner || isBotCandidate(candidate, owner, repo)) &&
    candidate.head.sha === visual.head_sha && candidate.head.ref === visual.head_branch);
  if (!pr) return;

  const { data } = await read(() => github.rest.actions.listWorkflowRuns({
    ...params, workflow_id: 'required-checks.yml', event: 'pull_request', head_sha: visual.head_sha, per_page: 30,
  }));
  const gate = data.workflow_runs.find(run => run.head_sha === pr.head.sha &&
    run.head_branch === pr.head.ref && run.event === 'pull_request' &&
    run.path === '.github/workflows/required-checks.yml' && run.head_repository?.full_name === `${owner}/${repo}` &&
    (!run.pull_requests?.length || run.pull_requests.some(entry => entry.number === pr.number)));
  if (gate?.status !== 'completed' || !['failure', 'timed_out'].includes(gate.conclusion)) return;
  await github.rest.actions.reRunWorkflow({ ...params, run_id: gate.id });
  core.info(`PR #${pr.number}: required checks run ${gate.id} restarted after visual attempt ${visual.run_attempt}`);
}

export async function runCheckedController({ github, context, core, deadline }) {
  const { owner, repo } = context.repo;
  const eventPr = context.payload.pull_request;
  const input = context.payload.inputs?.pr_number || '';
  let completion=context.eventName==='workflow_run'?context.payload.workflow_run:null;
  if (completion?.name === 'Visual Regression') {
    await recoverRequiredChecks({ github, core, owner, repo, completion });
    return;
  }
  if(context.eventName==='workflow_run'&&(!completion||!Number.isSafeInteger(completion.id)||completion.id<1||completion.name!=='Required PR checks'||completion.event!=='pull_request'||completion.status!=='completed'||completion.conclusion!=='success'||completion.head_repository?.full_name!==`${owner}/${repo}`||!/^[a-f0-9]{40}$/.test(completion.head_sha||''))){
    core.info('Completion is not an eligible same-repository native gate; no merge.');return;
  }
  if(completion){
    // Webhook payloads need not contain path. Read the authoritative run before granting write behavior.
    const native=(await retryGitHubRead(()=>github.rest.actions.getWorkflowRun({owner,repo,run_id:completion.id}))).data;
    if(native.id!==completion.id||native.name!=='Required PR checks'||native.path!=='.github/workflows/required-checks.yml'||native.event!=='pull_request'||native.status!=='completed'||native.conclusion!=='success'||native.head_sha!==completion.head_sha||native.head_repository?.full_name!==`${owner}/${repo}`){
      core.info('Native gate identity differs from completion event; no merge.');return;
    }
    completion={...native,pull_requests:completion.pull_requests||native.pull_requests};
  }
  if (input && !/^[1-9]\d*$/.test(input)) throw new Error('Некорректный номер заявки');
  const articleHead = context.payload.inputs?.article_head;
  if (articleHead && (!input || !isSha(articleHead) || !isSha(context.sha) || context.actor !== owner ||
      context.eventName !== 'workflow_dispatch' || context.ref !== 'refs/heads/main' || completion || eventPr)) {
    core.setFailed('Pilot requires an owner dispatch on main for one PR and exact SHA');
    return;
  }
  const article = articleHead ? { head: articleHead, base: context.sha, deadline } : undefined;
  let numbers;
  if(completion&&completion.pull_requests?.length)numbers=[...new Set(completion.pull_requests.map(p=>p.number))];
  else if (eventPr) numbers = [eventPr.number];
  else if (input) numbers = [Number(input)];
  else {
    const open = await retryGitHubRead(()=>github.paginate(github.rest.pulls.list, { owner, repo, state: 'open', base: 'main', per_page: 100 }));
    numbers = open.filter((pr) => isInternalPr(pr, owner, repo) &&
      (!completion||pr.head.sha===completion.head_sha)&&(pr.user.login === owner || isBotCandidate(pr, owner, repo))).map((pr) => pr.number);
  }
  if(numbers.some(n=>!Number.isSafeInteger(n)||n<1))throw new Error('Invalid completed-gate PR number');
  core.info(`Контроллер: заявок ${numbers.length}`);
  for (const number of numbers) {
    const result = await handleCheckedPr({ github, owner, repo, number, article, eventHead: completion?.head_sha||eventPr?.head.sha,
      waitMs: 0, log: (line) => core.info(line) });
    core.info(`PR #${number}: ${result.status}`);
    if (article && result.status !== 'merged') core.setFailed(`Pilot PR #${number}: ${result.status}`);
    else if (result.status === 'failed') core.setFailed(`PR #${number}: ${result.failed.join(', ')}`);
  }
}
