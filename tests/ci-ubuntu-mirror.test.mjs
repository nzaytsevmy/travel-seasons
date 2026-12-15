import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import YAML from 'yaml';

test('WebKit setup resolves the runner mirror list without changing Ubuntu trust or suites', () => {
  const workflow = YAML.parse(readFileSync(new URL('../.github/workflows/visual-tests.yml', import.meta.url), 'utf8'));
  const step = workflow.jobs.visual.steps.find(item => item.name === 'Системные библиотеки для WebKit');
  const expression = step.run.match(/sudo sed -i '([^']+)'/u)?.[1];
  assert.ok(expression, 'Test the actual workflow replacement');
  const sources = uri => `Types: deb\nURIs: ${uri}\nSuites: noble noble-updates noble-backports\nComponents: main restricted universe multiverse\nSigned-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg\n\nTypes: deb\nURIs: https://security.ubuntu.com/ubuntu/\nSuites: noble-security\nComponents: main restricted universe multiverse\nSigned-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg\n`;
  for (const uri of [
    'mirror+file:/etc/apt/apt-mirrors.txt',
    'http://azure.archive.ubuntu.com/ubuntu/',
    'https://azure.archive.ubuntu.com/ubuntu/',
  ]) {
    const output = execFileSync('sed', [expression], { input: sources(uri), encoding: 'utf8', timeout: 5000 });
    assert.equal(output, sources('https://archive.ubuntu.com/ubuntu/'), `Canonical source for ${uri}; preserve all other fields`);
  }
  const unrelated = sources('https://azureXarchiveXubuntuXcom/ubuntu/');
  assert.equal(execFileSync('sed', [expression], { input: unrelated, encoding: 'utf8', timeout: 5000 }), unrelated);
  assert.equal(step['timeout-minutes'], 10);
  assert.match(step.run, /npx playwright install-deps webkit/u);
});

for (const [file, jobName, stepName, installer] of [
  ['release-live-qa.yml', 'live', 'Install Chromium', 'npx playwright install --with-deps chromium'],
  ['release-live-qa.yml', 'hotel-guides-live', 'Install WebKit system libraries', 'npx playwright install-deps webkit'],
  ['content-gate.yml', null, 'Install Playwright browser', 'npx playwright install --with-deps chromium'],
]) {
  test(`${file}: ${stepName} normalizes the effective Ubuntu source before installing dependencies`, () => {
    const workflow = YAML.parse(readFileSync(new URL(`../.github/workflows/${file}`, import.meta.url), 'utf8'));
    const jobs = jobName ? [workflow.jobs[jobName]] : Object.values(workflow.jobs);
    const step = jobs.flatMap(job => job.steps ?? []).find(item => item.name === stepName);
    assert.ok(step, 'Actual dependency installation step exists');
    const expression = step.run.match(/sudo sed -i '([^']+)'/u)?.[1];
    assert.ok(expression, 'Effective Ubuntu mirror normalization is required');
    for (const uri of ['mirror+file:/etc/apt/apt-mirrors.txt', 'http://azure.archive.ubuntu.com/ubuntu/', 'https://azure.archive.ubuntu.com/ubuntu/']) {
      const input = `Types: deb\nURIs: ${uri}\nSuites: noble noble-updates noble-backports\nComponents: main restricted universe multiverse\nSigned-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg\n`;
      const expected = input.replace(uri, 'https://archive.ubuntu.com/ubuntu/');
      assert.equal(execFileSync('sed', [expression], { input, encoding: 'utf8', timeout: 5000 }), expected);
    }
    assert.ok(step.run.indexOf('sudo sed -i') < step.run.indexOf(installer));
    assert.match(step.run, /Ubuntu mirror replacement did not take effect/u);
    if (jobName) assert.equal(step['timeout-minutes'], 10);
  });
}

test('Release jobs use the signed Ubuntu sources for every Playwright package installation', () => {
  const commands = [];
  for (const name of ['visual-tests', 'release-live-qa', 'content-gate']) {
    const workflow = YAML.parse(readFileSync(new URL('../.github/workflows/' + name + '.yml', import.meta.url), 'utf8'));
    for (const job of Object.values(workflow.jobs)) {
      for (const step of job.steps ?? []) {
        for (const line of (step.run ?? '').split('\n')) {
          if (!/npx playwright (install-deps|install --with-deps)\b/u.test(line)) continue;
          assert.equal(job['runs-on'], 'ubuntu-24.04');
          assert.match(line.trim(), /^bash scripts\/ci-ubuntu-sources\.sh npx playwright (install-deps webkit|install --with-deps chromium)$/u);
          commands.push(line.trim());
        }
      }
    }
  }
  assert.equal(commands.length, 5);
});

test('APT isolation is scoped to the installer and fails closed if the effective configuration differs', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'tt-ci-apt-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of ['etc/apt/sources.list.d', 'etc/apt/apt.conf.d', 'run']) mkdirSync(join(dir, path), { recursive: true });
  const ubuntu = 'URIs: https://archive.ubuntu.com/ubuntu/\nSuites: noble noble-security\nSigned-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg\n';
  const extra = 'deb https://packages.microsoft.com/ubuntu/24.04/prod noble main\n';
  const list = join(dir, 'etc/apt/sources.list.d');
  writeFileSync(join(list, 'ubuntu.sources'), ubuntu);
  writeFileSync(join(list, 'microsoft-prod.list'), extra);
  const script = readFileSync(new URL('../scripts/ci-ubuntu-sources.sh', import.meta.url), 'utf8')
    .replaceAll('/etc/apt/', './etc/apt/').replaceAll('/run/', './run/');
  // The fixture uses a private directory and never runs a privileged command.
  const sandbox = `
    sudo() { "$@"; }
    apt-config() {
      if [[ "$MODE" == ineffective ]]; then echo 'Dir::Etc::sourceparts "sources.list.d";'
      else cat ./etc/apt/apt.conf.d/99traveltribe*
      fi
    }
    install_fixture() {
      grep -Fxq 'Dir::Etc::sourcelist "./etc/apt/sources.list.d/ubuntu.sources";' ./etc/apt/apt.conf.d/99traveltribe*
      test -d ./run/traveltribe-apt.*
      echo "installer $*"
      if [[ "$MODE" == broken ]]; then return 42; fi
    }
  `;
  for (const [mode, code] of [['success', 0], ['broken', 42], ['ineffective', 1]]) {
    const run = spawnSync('bash', ['-c', sandbox + script, 'test', 'install_fixture', 'install-deps', 'webkit'], {
      cwd: dir, timeout: 5000, encoding: 'utf8',
      env: { PATH: '/usr/bin:/bin', MODE: mode, GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted' },
    });
    assert.equal(run.status, code, run.stderr);
    assert.equal(run.stdout.trim(), mode === 'ineffective' ? '' : 'installer install-deps webkit');
    assert.deepEqual(readdirSync(join(dir, 'etc/apt/apt.conf.d')), []);
    assert.deepEqual(readdirSync(join(dir, 'run')), []);
    assert.equal(readFileSync(join(list, 'ubuntu.sources'), 'utf8'), ubuntu);
    assert.equal(readFileSync(join(list, 'microsoft-prod.list'), 'utf8'), extra);
  }
});
