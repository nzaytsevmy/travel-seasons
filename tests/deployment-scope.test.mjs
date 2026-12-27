import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parse} from 'yaml';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {deploymentScope,publishedDeploymentScope} from '../scripts/deployment-scope.mjs';
import {gitEnvironment} from '../scripts/release-scope.mjs';

test('a native accounting-only merge has an explicit deploy scope before the multi-gigabyte producer',()=>{
 const w=parse(fs.readFileSync('.github/workflows/deploy.yml','utf8'));
 assert.equal(w.on.workflow_dispatch.inputs.base_sha.type,'string');
 assert.equal(w.jobs.prepare.needs,'scope');
 assert.match(w.jobs.prepare.if,/needs\.scope\.outputs\.mode.*accounting/);
 assert(w.jobs.deploy.needs.includes('scope'));assert(w.jobs.deploy.needs.includes('prepare'));
 assert.match(w.jobs.deploy.if,/needs\.scope\.outputs\.mode.*accounting/);
});

async function fixture(change, verify){
 const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'tt-deploy-scope-'));
 const git=(...a)=>execFileSync('git',a,{cwd,env:gitEnvironment(),encoding:'utf8',stdio:'pipe'}).trim();
 try{
  git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');
  fs.writeFileSync(path.join(cwd,'DAILY-ARTICLE-QUEUE.md'),'before\n');fs.writeFileSync(path.join(cwd,'article.md'),'same\n');
  fs.mkdirSync(path.join(cwd,'research'));
  fs.writeFileSync(path.join(cwd,'research/place-review-coverage.md'),'before\n');
  git('add','.');git('commit','-qm','baseline');const baseSha=git('rev-parse','HEAD');
  change({cwd,git});git('add','-A');git('commit','-qm','candidate');const headSha=git('rev-parse','HEAD');
  assert.throws(()=>deploymentScope({eventName:'push',baseSha,headSha:baseSha,cwd}),/identity mismatch/);
  if(verify) return await verify({eventName: 'push',baseSha,headSha,cwd});
  return {push:deploymentScope({eventName:'push',baseSha,headSha,cwd}),dispatch:deploymentScope({eventName:'workflow_dispatch',baseSha,headSha,cwd}),
    scheduled:deploymentScope({eventName:'schedule',baseSha,headSha,cwd}),manual:deploymentScope({eventName:'workflow_dispatch',headSha,cwd}),
    unknown:deploymentScope({eventName:'push',baseSha:'f'.repeat(40),headSha,cwd})};
 }finally{fs.rmSync(cwd,{recursive:true,force:true});}
}
test('ordinary queue and coverage edits are accounting; schedule/manual/unknown history remain full',async()=>{
 const r=await fixture(({cwd})=>{
  fs.appendFileSync(path.join(cwd,'DAILY-ARTICLE-QUEUE.md'),'accepted live\n');
  fs.appendFileSync(path.join(cwd,'research/place-review-coverage.md'),'accepted live\n');
 });
 assert.equal(r.push,'accounting');assert.equal(r.dispatch,'accounting');
 for(const key of ['scheduled','manual','unknown'])assert.equal(r[key],'full',key);
});
test('article changes, mixed edits, executable mode, removal, rename and symlink can never use the no-deploy path',async()=>{
 for(const change of [
  ({cwd})=>fs.appendFileSync(path.join(cwd,'article.md'),'new content\n'),
  ({cwd})=>{fs.appendFileSync(path.join(cwd,'DAILY-ARTICLE-QUEUE.md'),'done\n');fs.appendFileSync(path.join(cwd,'article.md'),'new content\n');},
  ({cwd,git})=>{fs.appendFileSync(path.join(cwd,'DAILY-ARTICLE-QUEUE.md'),'done\n');git('update-index','--chmod=+x','DAILY-ARTICLE-QUEUE.md');fs.chmodSync(path.join(cwd,'DAILY-ARTICLE-QUEUE.md'),0o755);},
  ({cwd})=>fs.rmSync(path.join(cwd,'DAILY-ARTICLE-QUEUE.md')),
  ({cwd})=>fs.renameSync(path.join(cwd,'DAILY-ARTICLE-QUEUE.md'),path.join(cwd,'renamed.md')),
  ({cwd})=>{fs.rmSync(path.join(cwd,'DAILY-ARTICLE-QUEUE.md'));fs.symlinkSync('article.md',path.join(cwd,'DAILY-ARTICLE-QUEUE.md'));},
 ]){const r=await fixture(change);assert.equal(r.push,'full');assert.equal(r.dispatch,'full');}
});

test('accounting skips the artifact only when the whole diff from live is accounting', async () => {
  await fixture(({ cwd }) => fs.appendFileSync(path.join(cwd, 'DAILY-ARTICLE-QUEUE.md'), 'accepted live\n'), async input => {
    assert.equal(await publishedDeploymentScope(input, async () => ({ commit: input.baseSha })), 'accounting');
    assert.equal(await publishedDeploymentScope(input, async () => ({ commit: 'f'.repeat(40) })), 'full');
    assert.equal(await publishedDeploymentScope(input, async () => { throw new Error('unavailable'); }), 'full');
  });
  let beforeArticle;
  await fixture(({ cwd, git }) => {
    beforeArticle = git('rev-parse', 'HEAD');
    fs.appendFileSync(path.join(cwd, 'article.md'), 'article awaiting deployment\n');
    git('commit', '-qam', 'article');
    fs.appendFileSync(path.join(cwd, 'DAILY-ARTICLE-QUEUE.md'), 'accounting\n');
  }, async input => {
    const lastParent = execFileSync('git', ['rev-parse', 'HEAD^'], { cwd: input.cwd, env: gitEnvironment(), encoding: 'utf8' }).trim();
    const latest = { ...input, baseSha: lastParent };
    assert.equal(deploymentScope(latest), 'accounting');
    assert.equal(await publishedDeploymentScope(latest, async () => ({ commit: beforeArticle })), 'full');
    assert.equal(await publishedDeploymentScope(latest, async () => ({ commit: lastParent })), 'accounting');
  });
});

test('trusted merge and deployment workflows retain exact pilot inputs and triggers', () => {
  const workflow = name => parse(fs.readFileSync('.github/workflows/'+name+'.yml','utf8'));
  const controller = workflow('auto-merge');
  assert.deepEqual(controller.on.workflow_run.workflows, ['Required PR checks', 'Visual Regression']);
  assert.deepEqual(controller.on.workflow_run.types, ['completed']);
  assert.equal(controller.concurrency['cancel-in-progress'], false);
  assert.equal(controller.concurrency.group, 'auto-merge-main');
  assert.equal(controller.concurrency.queue, 'max');
  assert.equal(workflow('auto-merge').on.workflow_dispatch.inputs.article_head.type,'string');
  const deploy = workflow('deploy');
  assert.equal(deploy.on.workflow_dispatch.inputs.expected_commit.type,'string');
  const guard = deploy.jobs.scope.steps[0];
  assert.match(guard.env.EXPECTED,/inputs\.expected_commit/);
  assert.match(guard.run,/test "\$EXPECTED" = "\$GITHUB_SHA"/);
});
