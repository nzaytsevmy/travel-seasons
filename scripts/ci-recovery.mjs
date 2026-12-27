import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {isInternalPr} from './bot-update-policy.mjs';
import {retryGitHubRead} from './github-read-retry.mjs';

const sources=new Map([
  ['Build','build'],['Content Gate','content-gate'],['Lighthouse CI','lighthouse'],
  ['Visual Regression','visual-tests'],['secret-scan','secret-scan'],
  ['Required PR checks','required-checks'],['Deploy to REG.RU','deploy'],
]);
const sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const id=n=>Number.isSafeInteger(n)&&n>0;
const pathFor=name=>'.github/workflows/'+sources.get(name)+'.yml';
const success=s=>s.conclusion==='success';

export function transportFailure(job,log){
  const steps=job.steps||[];
  const first=steps.findIndex(s=>s.conclusion==='failure');
  if(first<0||steps.slice(0,first).some(s=>!['success','skipped'].includes(s.conclusion)))return false;
  const step=steps[first].name;
  const checkout=/^Run actions\/checkout@v\d+$/.test(step);
  if(!checkout&&!/^Run actions\/(download-artifact|setup-node)@[a-z0-9.]+$/.test(step))return false;
  // A failed upload in always() when there are no measurements is secondary.
  if(steps.slice(first+1).some(s=>s.conclusion==='failure'&&
    s.name!=='Preserve original three-sample Lighthouse reports'))return false;
  if(steps.some(s=>s.conclusion==='cancelled'||(s.conclusion!=='skipped'&&
    /^(Setup SSH|Deploy|Smoke-check|Ping IndexNow|Post news|Run Lighthouse|Run visual regression|Verify the full build|Verify and unpack|SEO-аудит|Денежный аудит)/.test(s.name))))return false;
  const errors=log.split(/\r?\n/).filter(l=>l.includes('##[error]')).join('\n');
  if(/\b(?:401|403)\b|permission denied|authentication failed|not authorized|rate limit|no space left|checksum|digest mismatch/i.test(errors))return false;
  return (checkout&&/operation too slow/i.test(errors))||
    (checkout&&/fatal: early EOF/i.test(errors)&&/bytes of body are still expected|RPC failed|fetch-pack: invalid index-pack/i.test(errors))||
    /ECONNRESET|ETIMEDOUT|EAI_AGAIN|connection (?:was )?reset|temporary failure in name resolution|could not resolve host|requested URL returned error: 50[0234]|HTTP (?:50[0234]|[12](?:\.1)? 50[0234])\b|socket hang up/i.test(errors);
}

async function currentPr(read,repo,run){
  const [owner,name]=repo.split('/');
  const open=await read('pulls?state=open&base=main&per_page=100');
  const matching=open.filter(p=>p.head.sha===run.head_sha&&p.head.ref===run.head_branch);
  if(matching.length!==1||!id(matching[0].number))return;
  const pr=await read('pulls/'+matching[0].number);
  if(!isInternalPr(pr,owner,name)||pr.user.login!==owner||pr.head.sha!==run.head_sha||
    pr.head.ref!==run.head_branch||!sha(pr.base.sha))return;
  const base=pr.base.sha;
  if(base===run.head_sha)return;
  const comparison=await read('compare/'+base+'...'+run.head_sha);
  if(comparison.status!=='ahead'||comparison.merge_base_commit?.sha!==base)return;
  if((await read('git/ref/heads/main')).object.sha===base)return pr;
}
async function jobs(read,run){
  const data=await read('actions/runs/'+run.id+'/attempts/'+run.run_attempt+'/jobs?per_page=100');
  if(!data.jobs.length||data.total_count!==data.jobs.length||!data.jobs.every(j=>id(j.id)&&j.run_id===run.id&&
    j.run_attempt===run.run_attempt&&j.head_sha===run.head_sha&&j.status==='completed'&&
    ['success','failure','skipped'].includes(j.conclusion)))return [];
  return data.jobs;
}
function matches(r,repo){
  return id(r.id)&&sha(r.head_sha)&&r.head_repository?.full_name===repo&&sources.has(r.name)&&
    r.path===pathFor(r.name)&&r.status==='completed'&&r.head_branch;
}

async function originalFailure(read,run){
  const all=await jobs(read,{...run,run_attempt:1});
  const failed=all.filter(j=>j.conclusion==='failure');
  if(failed.length!==1)return;
  const job=failed[0];
  const log=await read('actions/jobs/'+job.id+'/logs',true);
  if(transportFailure(job,log))return {job,transport:true};
  if(run.name==='Required PR checks'&&job.name==='Обязательные проверки'){
    const dependencies=log.match(/##\[error\](?:Unhandled error: Error: )?Required checks failed: ([^\r\n]+)/)?.[1].trim().split(', ');
    if(dependencies?.length)return {job,dependencies};
  }
}

// Reopen only the native aggregate which actually reported this dependency.
// It re-reads ALL checks. The recovery token cannot approve, merge or publish.
async function resumeGate({read,write,repo},run){
  const original=await originalFailure(read,run);
  if(!original?.transport)return;
  const p='actions/workflows/required-checks.yml/runs?event=pull_request&head_sha='+run.head_sha+'&per_page=30';
  const gates=(await read(p)).workflow_runs.filter(g=>g.head_branch===run.head_branch);
  if(gates.length!==1)return;
  const gate=gates[0];
  if(!matches(gate,repo)||gate.name!=='Required PR checks'||gate.event!=='pull_request'||
    gate.head_sha!==run.head_sha||gate.run_attempt!==1||gate.conclusion!=='failure')return;
  const checks=await jobs(read,gate);
  if(checks.length!==1||checks[0].conclusion!=='failure'||checks[0].name!=='Обязательные проверки')return;
  const log=await read('actions/jobs/'+checks[0].id+'/logs',true);
  const failed=log.match(/##\[error\](?:Unhandled error: Error: )?Required checks failed: ([^\r\n]+)/)?.[1].trim().split(', ');
  if(!failed?.length)return;
  const recovered=await jobs(read,run);
  if(!recovered.some(j=>success(j)&&failed.includes(j.name)))return;
  const native=await read('commits/'+run.head_sha+'/check-runs?filter=latest&per_page=100');
  if(native.total_count!==native.check_runs.length||!failed.every(name=>{
    const hits=native.check_runs.filter(c=>c.name===name&&c.app?.id===15368&&c.head_sha===run.head_sha);
    return hits.length===1&&hits[0].status==='completed'&&success(hits[0]);
  }))return;
  if(!(await currentPr(read,repo,run)))return;
  const latest=await read('actions/runs/'+gate.id);
  if(latest.run_attempt===1&&latest.conclusion==='failure'&&latest.head_sha===run.head_sha)
    await write('actions/jobs/'+checks[0].id+'/rerun');
}

export async function recover({repo,event,read,write}){
  if(!id(event.id)||event.head_repository?.full_name!==repo||!sources.has(event.name))return;
  const run=await read('actions/runs/'+event.id);
  if(!matches(run,repo)||['id','event','name','run_attempt','head_sha','conclusion','head_branch'].some(k=>run[k]!==event[k]))return;
  const deploy=run.name==='Deploy to REG.RU';
  if(deploy){
    if(run.head_branch!=='main'||!['workflow_dispatch','push'].includes(run.event))return;
  }else if(run.event!=='pull_request'||run.actor?.login!==repo.split('/')[0])return;
  if(success(run)&&run.run_attempt===2&&!deploy&&!['Visual Regression','Required PR checks'].includes(run.name)){
    return resumeGate({repo,read,write},run);
  }
  if(run.run_attempt!==1||run.conclusion!=='failure')return;
  const all=await jobs(read,run);
  const failed=all.filter(j=>j.conclusion==='failure');
  if(failed.length!==1)return;
  // Preserve the original evidence in Actions. A successful re-run will
  // re-evaluate the native gate, never inject a passing check ourselves.
  const bad=failed[0];
  const log=await read('actions/jobs/'+bad.id+'/logs',true);
  if(!transportFailure(bad,log))return;
  if(deploy){
    if(!['scope','prepare / artifact','deploy'].includes(bad.name))return;
    if(all.some(j=>j.name==='deploy'&&j!==bad&&j.conclusion!=='skipped'))return;
    if((await read('git/ref/heads/main')).object.sha!==run.head_sha)return;
    const latest=await read('actions/workflows/deploy.yml/runs?branch=main&per_page=1');
    if(latest.workflow_runs[0]?.id!==run.id)return;
  }else if(!(await currentPr(read,repo,run)))return;
  const fresh=await read('actions/runs/'+run.id);
  if(fresh.run_attempt!==1||fresh.conclusion!=='failure'||fresh.head_sha!==run.head_sha)return;
  console.log('Retry transport failure only',run.id,bad.id,run.head_sha);
  await write('actions/jobs/'+bad.id+'/rerun');
}

export async function authorizationDeadline({repo,read,base,actor,runId}){
  if(!id(runId))throw Error('Missing authorization');
  const run=await read('actions/runs/'+runId);
  const start=Date.parse(run.created_at);
  if(!Number.isFinite(start)||run.path!=='.github/workflows/article-release.yml'||run.id!==runId||
     run.head_repository?.full_name!==repo||run.head_sha!==base||run.head_branch!=='main'||
     run.event!=='workflow_dispatch'||run.run_attempt!==1||run.actor?.login!==actor||actor!==repo.split('/')[0])
    throw Error('Invalid authorization');
  return start+120*60000;
}

// A later manual retry cannot turn an assertion failure into unattended consent.
export async function verifyHistory({repo,read,head,branch}){
  const runs=await read('actions/runs?event=pull_request&head_sha='+head+'&per_page=100');
  if(!runs.total_count||runs.total_count!==runs.workflow_runs.length)throw Error('Incomplete history');
  const recovered=new Set(),required=[];
  let foundGate=false;
  for(const run of runs.workflow_runs){
    if(run.head_branch!==branch)continue;
    if(run.name==='Required PR checks'&&matches(run,repo)&&success(run))foundGate=true;
    if(run.run_attempt===1&&success(run))continue;
    if(run.run_attempt!==2||!matches(run,repo)||!success(run)||run.head_sha!==head)
      throw Error('Unverified check history');
    const first=await originalFailure(read,run);
    if(!first)throw Error('First attempt did not fail in transport');
    if(first.transport){
      for(const j of await jobs(read,run))if(success(j))recovered.add(j.name);
    }else required.push(...first.dependencies);
  }
  if(!foundGate||required.some(name=>!recovered.has(name)))throw Error('Unverified gate recovery');
}

export async function waitForArticle({repo,read,base,head,number,actor,runId,now=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms))}){
  const [owner,name]=repo.split('/');
  if(actor!==owner||!sha(base)||!sha(head)||!id(number))throw Error('Invalid release request');
  const until=await authorizationDeadline({repo,read,base,actor,runId});
  while(now()<until){
    const pr=await read('pulls/'+number);
    if(!isInternalPr(pr,owner,name)||pr.user.login!==owner||pr.base.sha!==base||
      pr.head.sha!==head||!/^tt-publish\/pilot30-[1-5]-/.test(pr.head.ref))throw Error('PR changed or ineligible');
    const result=await read('actions/workflows/required-checks.yml/runs?event=pull_request&head_sha='+head+'&per_page=30');
    const gates=result.workflow_runs.filter(g=>g.head_branch===pr.head.ref);
    if(gates.length===1){
      const gate=gates[0];
      if(matches(gate,repo)&&gate.name==='Required PR checks'&&gate.event==='pull_request'&&gate.head_sha===head&&success(gate))return;
      if(gate.status==='completed'&&(gate.run_attempt>1||gate.conclusion!=='failure'))throw Error('Gate not recoverable');
    }
    await sleep(30000);
  }
  throw Error('Release authorization expired');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {GITHUB_REPOSITORY:repo,GITHUB_EVENT_PATH,GITHUB_SHA:base,GITHUB_ACTOR:actor,GITHUB_EVENT_NAME:type}=process.env;
  const payload=JSON.parse(readFileSync(GITHUB_EVENT_PATH,'utf8'));
  const request=(args,p)=>execFileSync('gh',['api',...args,'repos/'+repo+'/'+p],
    {encoding:'utf8',timeout:30000,maxBuffer:10*1024*1024,stdio:['ignore','pipe','pipe']});
  const read=(p,raw=false)=>retryGitHubRead(async()=>{
    try{const out=request([],p);return raw?out:JSON.parse(out);}
    catch(e){
      const status=Number(e.stderr?.match(/HTTP (\d{3})/)?.[1]);
      if(status)e.status=status;
      else if(/TLS handshake timeout|connection reset|unexpected EOF|i\/o timeout/i.test(e.stderr||''))e.code='ECONNRESET';
      throw e;
    }
  },{attempts:2});
  const runId=Number(process.env.GITHUB_RUN_ID);
  if(type==='workflow_dispatch'&&process.argv[2]==='confirm'){
    const head=payload.inputs.article_head;
    const number=Number(payload.inputs.pr_number);
    if(!id(number)||!sha(head))throw Error('Invalid PR or source');
    const until=await authorizationDeadline({repo,read,base,actor,runId});
    const pr=await read('pulls/'+number);
    if(pr.head.sha!==head||pr.base.sha!==base||Date.now()>=until)throw Error('Release changed or expired');
    await verifyHistory({repo,read,head,branch:pr.head.ref});
    console.log(until);
  }
  else if(type==='workflow_run')await recover({repo,event:payload.workflow_run,read,write:p=>request(['-X','POST'],p)});
  else if(type==='workflow_dispatch')await waitForArticle({repo,read,actor,base,runId,
    number:Number(payload.inputs.pr_number),head:payload.inputs.article_head});
  else throw Error('Unsupported event');
}
