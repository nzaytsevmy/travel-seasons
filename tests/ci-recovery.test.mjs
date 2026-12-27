import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parse} from 'yaml';
import {recover, transportFailure, waitForArticle, verifyHistory} from '../scripts/ci-recovery.mjs';

const h='a'.repeat(40), b='b'.repeat(40), repo='owner/site', branch='tt-publish/pilot30-1-2026-12-27';
const eof='##[error]error: 2905 bytes of body are still expected\n##[error]fatal: early EOF';
const failed={name:'Run actions/checkout@v4',conclusion:'failure'};
function fixture(){
  const source={id:85,name:'Lighthouse CI',path:'.github/workflows/lighthouse.yml',head_branch:branch,
    head_sha:h,event:'pull_request',status:'completed',conclusion:'failure',run_attempt:1,
    head_repository:{full_name:repo},actor:{login:'owner'}};
  const pr={number:17,head:{sha:h,ref:branch,repo:{full_name:repo}},base:{ref:'main',sha:b},
    state:'open',draft:false,user:{login:'owner'}};
  const job={id:41,run_id:85,head_sha:h,run_attempt:1,name:'desktop (7/8)',conclusion:'failure',status:'completed',
    steps:[{name:'Set up job',conclusion:'success'},{...failed},{name:'Run Lighthouse',conclusion:'skipped'},
      {name:'Preserve original three-sample Lighthouse reports',conclusion:'failure'}]};
  const writes=[];
  const db={
    'actions/runs/85':source,'actions/runs/85/attempts/1/jobs?per_page=100':{total_count:1,jobs:[job]},
    'actions/jobs/41/logs':eof,'pulls?state=open&base=main&per_page=100':[pr],
    'pulls/17':pr,'git/ref/heads/main':{object:{sha:b}},
    ['compare/'+b+'...'+h]:{merge_base_commit:{sha:b},status:'ahead'},
  };
  const read=async p=>{assert.ok(p in db,'unexpected read '+p);return structuredClone(db[p]);};
  const run=()=>recover({repo,event:structuredClone(source),read,write:async p=>writes.push(p)});
  return {source,pr,job,db,run,writes,read};
}
test('PR 1002 transport regression: retry only the one job with a broken checkout',async()=>{
  const f=fixture();await f.run();assert.deepEqual(f.writes,['actions/jobs/41/rerun']);
  for(const change of [
    f=>f.source.run_attempt++,f=>f.source.head_repository.full_name='fork/x',
    f=>f.source.path='other',f=>f.source.event='push',f=>f.source.actor.login='outsider',
    f=>f.pr.head.sha=b,f=>f.pr.base.sha=h,f=>f.pr.user.login='other',f=>f.pr.draft=true,
    f=>f.pr.state='closed',f=>f.db['git/ref/heads/main'].object.sha=h,
    f=>f.job.steps[1].name='Run Lighthouse',f=>f.job.steps[2].conclusion='failure',
    f=>f.job.head_sha=b,f=>f.job.run_attempt=2,f=>f.job.conclusion='cancelled',
    f=>f.db['actions/jobs/41/logs']='##[error]permission denied',
    f=>f.db['actions/jobs/41/logs']='assertion: early EOF',
    f=>f.db['actions/runs/85/attempts/1/jobs?per_page=100'].total_count=2,
  ]){const g=fixture();change(g);await g.run();assert.deepEqual(g.writes,[],String(change));}
});
test('no retry of ambiguous writes',async()=>{
  const f=fixture();let n=0;
  await assert.rejects(recover({repo,event:f.source,read:f.read,write:async()=>{n++;throw Error('timeout');}}));
  assert.equal(n,1);
});

const gatePath='actions/workflows/required-checks.yml/runs?event=pull_request&head_sha='+h+'&per_page=30';
function recovered(){
  const f=fixture();
  const gate={...f.source,id:90,name:'Required PR checks',path:'.github/workflows/required-checks.yml'};
  f.db[gatePath]={workflow_runs:[gate]};
  f.db['actions/runs/90']=gate;
  f.db['actions/runs/90/attempts/1/jobs?per_page=100']={total_count:1,jobs:[{...f.job,
    run_id:90,id:42,name:'Обязательные проверки'}]};
  f.db['actions/jobs/42/logs']='##[error]Unhandled error: Error: Required checks failed: desktop (7/8)';
  f.db['actions/runs/85/attempts/2/jobs?per_page=100']={total_count:1,jobs:[{...f.job,run_attempt:2,conclusion:'success'}]};
  f.db['commits/'+h+'/check-runs?filter=latest&per_page=100']={total_count:1,check_runs:[
    {name:f.job.name,app:{id:15368},status:'completed',head_sha:h,conclusion:'success'}]};
  Object.assign(f.source,{run_attempt:2,conclusion:'success'});
  return {...f,gate};
}
test('only reopen a failed aggregate that named the freshly successful native check',async()=>{
  const f=recovered();await f.run();assert.deepEqual(f.writes,['actions/jobs/42/rerun']);
  for(const change of [
    f=>f.db['actions/jobs/41/logs']='Assertion failed',f=>f.gate.run_attempt++,f=>f.gate.conclusion='success',f=>f.gate.head_sha=b,
    f=>f.db['actions/jobs/42/logs']='##[error]Other failure',
    f=>f.db['actions/jobs/42/logs']+=', build',
    f=>f.db['commits/'+h+'/check-runs?filter=latest&per_page=100'].check_runs[0].app.id=1,
    f=>f.source.conclusion='failure',f=>f.pr.head.sha=b,
  ]){const g=recovered();change(g);await g.run();assert.deepEqual(g.writes,[],String(change));}
});
test('deploy recovery is limited to the newest current main before any upload',async()=>{
  for(const variant of ['eligible','newer','moved','deploy','ssh','smoke','timeout']){
    const f=fixture();
    Object.assign(f.source,{name:'Deploy to REG.RU',event:'workflow_dispatch',head_branch:'main',path:'.github/workflows/deploy.yml'});
    f.job.name='deploy';f.db['git/ref/heads/main'].object.sha=variant==='moved'?b:h;
    f.db['actions/workflows/deploy.yml/runs?branch=main&per_page=1']={workflow_runs:[{id:variant==='newer'?88:85}]};
    if(variant==='deploy')f.job.steps[1].name='Deploy';
    if(variant==='ssh')f.job.steps[0].name='Setup SSH';
    if(variant==='smoke')f.job.steps[0].name='Smoke-check live prod';
    if(variant==='timeout')f.source.conclusion='timed_out';
    await f.run();assert.equal(f.writes.length,variant==='eligible'?1:0,variant);
  }
});
test('pre-authorized article survives a transient failure, stale and missing approvals fail closed',async()=>{
  const f=recovered();
  f.db['actions/runs/92']={...f.source,id:92,run_attempt:1,path:'.github/workflows/article-release.yml',head_sha:b,
    event:'workflow_dispatch',head_branch:'main',created_at:'1970-01-01T00:00:00Z'};
  const params={repo,read:f.read,number:17,head:h,base:b,actor:'owner',runId:92,now:()=>1};
  let count=0;
  await waitForArticle({...params,sleep:async()=>{assert.equal(++count,1);f.gate.run_attempt=2;f.gate.conclusion='success';}});
  for(const wrong of [{actor:'writer'},{head:b},{base:h},{number:0}]){
    await assert.rejects(waitForArticle({...params,...wrong}));
  }
  f.gate.conclusion='failure';
  await assert.rejects(waitForArticle(params),/not recoverable/);
  f.gate.status='in_progress';
  await assert.rejects(waitForArticle({...params,now:()=>7200002}),/expired/);
  let now=0;
  await assert.rejects(waitForArticle({...params,now:()=>now,sleep:async()=>{now+=7200001;}}),/expired/);
  assert.deepEqual(f.writes,[]);
});
test('recovery has no merge rights, and publication is behind the real controller and shared queue',()=>{
  const workflow=key=>parse(readFileSync('.github/workflows/'+key+'.yml','utf8'));
  const r=workflow('ci-recovery'),a=workflow('article-release');
  assert.deepEqual(Object.keys(r.on),['workflow_run']);
  for(const name of ['lighthouse','build','content-gate','required-checks','visual-tests','deploy','secret-scan'])
    assert.ok(r.on.workflow_run.workflows.includes(workflow(name).name));
  assert.equal(r.permissions.contents,'read');assert.equal(r.permissions.actions,'write');
  assert.equal(r.permissions['pull-requests'],'read');
  assert.deepEqual(Object.keys(a.on),['workflow_dispatch']);
  for(const j of [r.jobs.recover,...Object.values(a.jobs)]){
    assert.equal(j.steps[0].with.ref,'main');
    assert.equal(j.steps[0].with['persist-credentials'],false);
  }
  assert.equal(a.jobs.publish.needs,'wait-for-ci');
  assert.equal(a.jobs['wait-for-ci'].permissions.actions,'read');
  assert.deepEqual(a.jobs.publish.concurrency,workflow('auto-merge').concurrency);
  assert.match(a.jobs.publish.steps.at(-1).with.script,/runCheckedController\(\{github, context, core, deadline\}\)/);
});

test('the transport guard is confined to checkout, not Lighthouse measurements',()=>{
  const w=parse(readFileSync('.github/workflows/lighthouse.yml','utf8'));
  const steps=Object.values(w.jobs).flatMap(j=>j.steps||[]).filter(s=>s.env?.GIT_HTTP_LOW_SPEED_LIMIT);
  assert.equal(steps.length,1);assert.equal(steps[0].uses,'actions/checkout@v4');
  assert.equal(steps[0].env.GIT_HTTP_LOW_SPEED_TIME,'180');
  assert.ok(transportFailure(fixture().job,'##[error]error: RPC failed; curl 28 Operation too slow'));
  assert.ok(!transportFailure(fixture().job,'##[error]HTTP 403 connection reset'));
});

test('a green manual retry after a quality failure cannot consume earlier permission',async()=>{
  const f=recovered();
  const approved={repo,read:f.read,head:h,branch};
  f.db['actions/runs?event=pull_request&head_sha='+h+'&per_page=100']={total_count:2,
    workflow_runs:[f.source,{...f.gate,conclusion:'success',run_attempt:2}]};
  await verifyHistory(approved);
  f.db['actions/jobs/41/logs']='##[error]Lighthouse assertion failed';
  await assert.rejects(verifyHistory(approved),/transport/);
});
