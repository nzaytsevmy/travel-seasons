import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const hook = readFileSync(new URL('../scripts/pre-push.sh', import.meta.url), 'utf8');

function previewConfig(port, url = '') {
  const output = execFileSync(process.execPath, ['--input-type=module', '-e', `
    import config from './playwright.config.ts';
    console.log(JSON.stringify({ server: config.webServer, baseURL: config.use.baseURL }));
  `], {
    cwd: new URL('../', import.meta.url),
    env: { ...process.env, PREVIEW_PORT: port, PREVIEW_URL: url },
    encoding: 'utf8',
  });
  return JSON.parse(output);
}

test('pre-push не завершает соседний preview по префиксу порта при старте или выходе', () => {
  // Даже точное совпадение порта не доказывает, что процесс принадлежит этому hook.
  assert.doesNotMatch(hook, /\b(?:pkill|killall)\b/, 'Остановку своего сервера выполняет Playwright');
  assert.match(hook, /^unset PREVIEW_URL$/m, 'Адрес из окружения не должен подменять локальную сборку');
  assert.match(hook, /^export PREVIEW_PORT="\$PORT"$/m);
});

test('4322 и 43220 выбирают разные серверы, занятый порт не разрешает повторное использование', () => {
  for (const port of ['4322', '43220']) {
    const { server, baseURL } = previewConfig(port);
    assert.equal(server.url, `http://localhost:${port}/`);
    assert.equal(new URL(baseURL).href, server.url);
    assert.equal(server.command, `npx astro preview --port ${port}`);
    assert.equal(server.env.ASTRO_PREVIEW_BACKGROUND, '0');
    assert.equal(server.reuseExistingServer, false);
  }
});

test('в CI явно заданный PREVIEW_URL по-прежнему отключает локальный запуск', () => {
  const baseURL = 'http://localhost:4322';
  assert.deepEqual(previewConfig('43220', baseURL), { baseURL });
});

test('Playwright отклоняет занятый порт и оставляет работающий сервер в покое', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tt-busy-preview-'));
  const server = createServer((_, res) => res.end('other build'));
  try {
    server.listen(0, 'localhost');
    await once(server, 'listening');
    const port = String(server.address().port);
    symlinkSync(resolve('node_modules'), join(dir, 'node_modules'), 'dir');
    writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
    writeFileSync(join(dir, 'config.ts'), `import base from ${JSON.stringify(resolve('playwright.config.ts'))};
export default { testDir: '.', testMatch: 'probe.spec.ts', outputDir: './results', reporter: 'line',
  webServer: { ...base.webServer, command: 'node -e "process.exit(42)"' } };`);
    writeFileSync(join(dir, 'probe.spec.ts'), "import { test } from '@playwright/test'; test('probe', () => {});");
    const run = promisify(execFile)(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', '-c', join(dir, 'config.ts')], {
      env: { ...process.env, PREVIEW_PORT: port, PREVIEW_URL: '' }, timeout: 30000,
    });
    await assert.rejects(run, (err) => {
      assert.equal(err.code, 1);
      assert.match(err.stdout + err.stderr, /already used/);
      return true;
    });
    assert.equal(await (await fetch(`http://localhost:${port}/`)).text(), 'other build');
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
