import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,statSync,mkdirSync,utimesSync,rmSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {packArtifact,unpackArtifact} from '../scripts/build-artifact.mjs';

test('артефакт сохраняет mtime; чужой коммит, запуск и изменённые байты не проходят',()=>{
 const root=mkdtempSync(join(tmpdir(),'artifact-')); const source=join(root,'source'); const archive=join(root,'artifact');
 const version={sha:'a'.repeat(40),run:'123',attempt:'1'};
 try {
  mkdirSync(source); writeFileSync(join(source,'index.html'),'hello');
  utimesSync(join(source,'index.html'),1700000000,1700000000);
  const digest=packArtifact(source,archive,version);
  assert.throws(()=>unpackArtifact(archive,join(root,'wrong'),{...version,sha:'b'.repeat(40)},digest),/version/);
  assert.throws(()=>unpackArtifact(archive,join(root,'wrong'),{...version,run:'122'},digest),/version/);
  unpackArtifact(archive,join(root,'unpacked'),version,digest);
  assert.equal(statSync(join(root,'unpacked','index.html')).mtimeMs,1700000000000);
  const data=readFileSync(join(archive,'site.tar')); data[600]^=1; writeFileSync(join(archive,'site.tar'),data);
  assert.throws(()=>unpackArtifact(archive,join(root,'bad'),version,digest),/checksum/);
 } finally {rmSync(root,{recursive:true,force:true});}
});

test('чистый получатель получает данные Astro preview из того же проверенного архива',()=>{
 const root=mkdtempSync(join(tmpdir(),'artifact-preview-')), source=join(root,'dist'), archive=join(root,'artifact');
 const producer=join(root,'producer'), consumer=join(root,'consumer');
 const version={sha:'a'.repeat(40),run:'124',attempt:'1'};
 try {
  mkdirSync(source); writeFileSync(join(source,'index.html'),'hello');
  mkdirSync(join(producer,'src/data'),{recursive:true});
  const files=['freshness.generated.json','page-lastmod.generated.json'];
  for(const name of files) writeFileSync(join(producer,'src/data',name),JSON.stringify({fixture:name}));
  const digest=packArtifact(source,archive,version,producer);
  unpackArtifact(archive,join(consumer,'dist'),version,digest,consumer);
  for(const name of files) assert.equal(readFileSync(join(consumer,'src/data',name),'utf8'),readFileSync(join(producer,'src/data',name),'utf8'));
  assert.equal(existsSync(join(consumer,'dist','preview-runtime.json')),false);
 } finally {rmSync(root,{recursive:true,force:true});}
});

test('consumer retry reuses only the exact successful producer identity', async () => {
 const api = await import('../scripts/build-artifact.mjs');
 const root=mkdtempSync(join(tmpdir(),'artifact-retry-')), source=join(root,'source'), archive=join(root,'artifact');
 const version={sha:'a'.repeat(40),run:'125',attempt:'1'};
 const env={GITHUB_SHA:version.sha,GITHUB_RUN_ID:version.run,GITHUB_RUN_ATTEMPT:'2',ARTIFACT_PRODUCER_ATTEMPT:'1'};
 try {
  mkdirSync(source);writeFileSync(join(source,'index.html'),'same qualified source');
  const digest=packArtifact(source,archive,version);
  // The fallback reproduces the old CLI: consumer attempt2 incorrectly expects a newly produced archive.
  const expected=api.unpackVersion ? api.unpackVersion(env) : {...version,attempt:env.GITHUB_RUN_ATTEMPT};
  unpackArtifact(archive,join(root,'unpacked'),expected,digest);
  assert.deepEqual(JSON.parse(readFileSync(join(root,'unpacked/build-version.json'),'utf8')),{commit:version.sha,run:version.run,attempt:'1'});
  assert.throws(()=>unpackArtifact(archive,join(root,'wrong-attempt'),{...expected,attempt:'2'},digest),/version mismatch: attempt/);
  assert.throws(()=>api.unpackVersion({...env,ARTIFACT_PRODUCER_ATTEMPT:'3'}),/producer artifact attempt/);
  assert.throws(()=>api.unpackVersion({...env,ARTIFACT_PRODUCER_ATTEMPT:''}),/producer artifact attempt/);
 } finally {rmSync(root,{recursive:true,force:true});}
});

test('every build consumer uses producer name/attempt while retaining the digest gate', async () => {
 const {parse}=await import('yaml');
 const producer=parse(readFileSync('.github/workflows/site-artifact.yml','utf8'));
 for(const key of ['artifact_name','producer_attempt']) {
  assert.equal(producer.on.workflow_call.outputs[key].value,`\u0024{{ jobs.artifact.outputs.${key} }}`);
  assert.equal(producer.jobs.artifact.outputs[key],`\u0024{{ steps.pack.outputs.${key} }}`);
 }
 let consumers=0;
 for(const filename of ['visual-tests.yml','lighthouse.yml','deploy.yml']) {
  const workflow=parse(readFileSync(`.github/workflows/${filename}`,'utf8'));
  for(const job of Object.values(workflow.jobs))for(const step of job.steps||[]) {
   if(step.uses?.startsWith('actions/download-artifact@') && step.with?.path==='.build-artifact/') {
    consumers++;assert.equal(step.with.name,'${{ needs.prepare.outputs.artifact_name }}');
   }
   if(step.run==='node scripts/build-artifact.mjs unpack') {
    assert.equal(step.env.ARTIFACT_DIGEST,'${{ needs.prepare.outputs.digest }}');
    assert.equal(step.env.ARTIFACT_PRODUCER_ATTEMPT,'${{ needs.prepare.outputs.producer_attempt }}');
   }
  }
 }
 assert.equal(consumers,5);
});

test('native Safari reads the exact visual build only for internal design runs', async () => {
 const {parse}=await import('yaml');
 const visual=parse(readFileSync('.github/workflows/visual-tests.yml','utf8'));
 const safari=visual.jobs['safari-journal'];
 assert.equal(safari['runs-on'],'macos-15');
 assert.equal(safari.needs,'prepare');
 assert.deepEqual(safari.permissions,{contents:'read'});
 assert.equal(safari.if,"(github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository && startsWith(github.head_ref, 'tt-design/')) || (github.event_name == 'workflow_dispatch' && inputs.gen_linux && startsWith(github.ref, 'refs/heads/tt-design/'))");
 const check=safari.steps.find(s=>s.run?.includes('node scripts/build-artifact.mjs unpack'));
 assert.equal(check.env.ARTIFACT_DIGEST,'${{ needs.prepare.outputs.digest }}');
 assert.equal(check.env.ARTIFACT_PRODUCER_ATTEMPT,'${{ needs.prepare.outputs.producer_attempt }}');
 const launch=safari.steps.find(s=>s.run?.includes('node scripts/safari-journal.mjs'));
 assert.match(launch.run,/^test "\$RUNNER_ENVIRONMENT" = github-hosted\s+sudo -n \/usr\/bin\/safaridriver --enable/);
 assert.equal(launch.env.PR_HEAD,'${{ github.event.pull_request.head.sha || github.sha }}');
});

test('production identity accepts the retained producer on a deploy-only retry and rejects another source', async () => {
 const {parse}=await import('yaml');
 const workflow=parse(readFileSync('.github/workflows/deploy.yml','utf8'));
 const step=workflow.jobs.deploy.steps.find(s=>s.name==='Verify published build identity');
 const code=step.run.match(/node -e '([\s\S]*)'\s*$/)[1];
 const value={commit:'a'.repeat(40),run:'125',attempt:'1'};
 const env={...process.env,GITHUB_SHA:value.commit,GITHUB_RUN_ID:value.run,GITHUB_RUN_ATTEMPT:'2',ARTIFACT_PRODUCER_ATTEMPT:'1'};
 const good=spawnSync(process.execPath,['-e',code],{input:JSON.stringify(value),env,encoding:'utf8'});
 assert.equal(good.status,0,good.stderr);
 const bad=spawnSync(process.execPath,['-e',code],{input:JSON.stringify({...value,commit:'b'.repeat(40)}),env,encoding:'utf8'});
 assert.notEqual(bad.status,0);
 assert.equal(step.env.ARTIFACT_PRODUCER_ATTEMPT,'${{ needs.prepare.outputs.producer_attempt }}');
});

const verifyZip = fileURLToPath(new URL('../scripts/verify-build-zip.py', import.meta.url));

test('a short download cannot publish partial bytes, even if the transfer step exited zero', t => {
  const root = mkdtempSync(join(tmpdir(), 'site-zip-'));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  const version = {sha:'a'.repeat(40), run:'123', attempt:'1'};
  const source = join(root, 'source'), packed = join(root, 'packed');
  mkdirSync(source);
  writeFileSync(join(source, 'index.html'), 'same site');
  const digest = packArtifact(source, packed, version);
  const bytes = file => readFileSync(join(packed, file));
  const hash = data => createHash('sha256').update(data).digest('hex');
  function fixture(extra = '') {
    const build = spawnSync('python3', ['-I','-c', [
      'import sys, zipfile, pathlib',
      'with zipfile.ZipFile("fixture.zip", "w", zipfile.ZIP_DEFLATED) as z:',
      ' for name in ["manifest.json", "site.tar"]:',
      '  with z.open(name, "w", force_zip64=True) as f:',
      '   f.write(pathlib.Path("packed", name).read_bytes())',
      ' if sys.argv[1]: z.writestr(sys.argv[1], "extra")',
    ].join('\n'), extra], {cwd:root,encoding:'utf8'});
    assert.equal(build.status,0,build.stderr);
    return readFileSync(join(root,'fixture.zip'));
  }
  const good = fixture(), expected = hash(good);
  const short = good.subarray(0, Math.floor(good.length / 2));
  const bad = Buffer.from(good);
  bad[12] ^= 1;
  // A complete ZIP with a damaged second member must not expose even the first one.
  const crc = Buffer.from(good);
  const lastEntry = crc.lastIndexOf(Buffer.from([0x50,0x4b,0x01,0x02]));
  assert.ok(lastEntry>0);
  crc[lastEntry+16] ^= 1;
  const unexpected = fixture('../unexpected');
  const duplicate = fixture('manifest.json');
  function check(data, sha) {
    const cwd = mkdtempSync(join(root,'receiver-'));
    const dir = join(cwd,'.build-artifact');
    mkdirSync(dir);
    writeFileSync(join(dir,'artifact'),data);
    const result = spawnSync('python3', ['-I',verifyZip], {
      cwd,encoding:'utf8',env:{...process.env,BUILD_ZIP_SHA256:sha}
    });
    return {dir, ...result};
  }
  for (const [data,sha,reason] of [
    [short,expected,/ZIP checksum/], [bad,expected,/ZIP checksum/],
    [good,'',/ZIP checksum/], [short,hash(short),/zip file/i],
    [crc,hash(crc),/CRC/], [duplicate,hash(duplicate),/ZIP entries/],
    [unexpected,hash(unexpected),/ZIP entries/]
  ]) {
    const r = check(data,sha);
    assert.notEqual(r.status,0);
    assert.match(r.stderr,reason);
    for (const file of ['manifest.json','site.tar','../unexpected']) {
      assert.equal(existsSync(join(r.dir,file)),false);
    }
  }
  const r = check(good,expected);
  assert.equal(r.status,0,r.stderr);
  for(const name of ['manifest.json','site.tar']) assert.deepEqual(readFileSync(join(r.dir,name)),bytes(name));
  assert.equal(existsSync(join(r.dir,'artifact')),false);
  unpackArtifact(r.dir,join(root,'decoded'),version,digest);
  assert.equal(readFileSync(join(root,'decoded','index.html'),'utf8'),'same site');
});

test('all five consumers verify the saved ZIP against the producer before accessing the TAR',async()=>{
  const {parse} = await import('yaml');
  const producer = parse(readFileSync('.github/workflows/site-artifact.yml','utf8'));
  const upload = producer.jobs.artifact.steps.find(s=>s.uses?.startsWith('actions/upload-artifact@'));
  assert.equal(upload.id,'upload');
  assert.equal(producer.jobs.artifact.outputs.zip_digest,'${{ steps.upload.outputs.artifact-digest }}');
  assert.equal(producer.on.workflow_call.outputs.zip_digest.value,'${{ jobs.artifact.outputs.zip_digest }}');
  let count = 0;
  for (const name of ['visual-tests','lighthouse','deploy']) {
    const jobs = parse(readFileSync('.github/workflows/'+name+'.yml','utf8')).jobs;
    for (const job of Object.values(jobs)) {
      const steps = job.steps ?? [];
      const i = steps.findIndex(s=>s.uses?.startsWith('actions/download-artifact@') && s.with?.path==='.build-artifact/');
      if (i<0) continue;
      const download = steps[i], verify = steps[i+1];
      assert.equal(download.with['skip-decompress'],true);
      assert.equal(download.with['digest-mismatch'],'error');
      assert.equal(verify.run,'python3 -I scripts/verify-build-zip.py');
      assert.equal(verify.env.BUILD_ZIP_SHA256,'${{ needs.prepare.outputs.zip_digest }}');
      for (const step of [download,verify]) {
        assert.ok(!step.if && !step['continue-on-error']);
      }
      assert.ok(steps.findIndex(s=>s.run?.includes('node scripts/build-artifact.mjs unpack')) > i+1);
      const sparse = steps.find(s=>s.with?.['sparse-checkout'])?.with?.['sparse-checkout'];
      if (sparse) assert.match(sparse,/\/scripts\/verify-build-zip\.py/);
      count++;
    }
  }
  assert.equal(count,5);
});
