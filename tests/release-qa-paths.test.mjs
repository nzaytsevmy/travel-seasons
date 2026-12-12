import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPageStructure } from '../scripts/structural-checks.mjs';
import { isReleaseQaPath } from '../scripts/release-qa-paths.mjs';

test('release QA accepts generated Cyrillic tag URLs and existing site paths', () => {
  for (const path of ['/', '/404.html', '/japan_momiji/', '/mexico_old/', '/maps/sigiriya/', '/go/',
    '/blog/tag/Trip.com/', '/blog/tag/'+encodeURIComponent('Слетать.ру')+'/',
    '/yandex_0123456789abcdef.html', '/zen_Abc9192.html', '/blog/kupibilet-2026/', '/novosti/2026-10/',
    '/blog/tag/%D0%94%D0%B5%D0%BD%D1%8C%D0%B3%D0%B8/',
    '/blog/tag/%D0%AE%D0%B6%D0%BD%D0%B0%D1%8F%20%D0%9A%D0%BE%D1%80%D0%B5%D1%8F/',
    '/blog/tag/%D0%9A%D1%83%D0%BF%D0%B8%D0%B1%D0%B8%D0%BB%D0%B5%D1%82/']) {
    assert.equal(isReleaseQaPath(path), true, path);
  }
});

test('release QA rejects alternate origins, traversal, encoded separators and malformed UTF-8', () => {
  for (const path of [null, '', '/\n', '/blog/test/\r\n', 'https://example.com/', '//example.com/',
    '/blog/tag/./', '/blog/tag/a..b/', '/blog/tag/.x/', '/blog/tag/y./', '/blog/tag/../', '/blog/tag/%2e%2e/', '/blog/tag/%2F/', '/blog/tag/%5c/',
    '/blog/tag/%252f/', '/blog/tag/%20test/', '/blog/tag/test%20/', '/blog/tag/%D0/', '/blog/tag/%zz/',
    '/blog/tag/test/?next=https://example.com', '/blog/tag/test/#fragment',
    '/blog/%D0%94/', '/blog/tag/a%00b/', '/blog/tag/a%0ab/']) {
    assert.equal(isReleaseQaPath(path), false, String(path));
  }
});

test('structural checks accept local Playwright paths and keep failing on HTTP errors', async () => {
  for (const [path, status] of [['/peru/', 404], ['/404.html', 503], ['https://traveltribe.ru/go/', 500]]) {
    const page = { setViewportSize() {}, goto() { return { status: () => status }; } };
    assert.deepEqual(await checkPageStructure(page, path, 402), ['HTTP ' + status]);
  }
});

import { readFileSync, readdirSync } from 'node:fs';
import { isStaticResponse, requiresFooter, staticProblems } from '../scripts/release-static.mjs';

test('Только штатные страницы без подвала допускают его отсутствие', () => {
  for (const p of ['/go/', '/izmeneniya/', '/status/', '/maps/sigiriya/']) assert.equal(requiresFooter(p), false);
  for (const p of ['/', '/404.html', '/visa/', '/blog/tag/Trip.com/', '/blog/status/']) assert.equal(requiresFooter(p), true);
});

test('Проверка отклоняет чужую цель редиректа и HTML вместо подтверждения', () => {
  const request = { origin: 'https://traveltribe.ru', status: 200, body: '<html>OK</html>' };
  const root = new URL('../public/', import.meta.url);
  const files = readdirSync(root).filter(name => /^(?:yandex_|zen_).*\.html$/.test(name));
  assert.equal(files.length, 2);
  for (const name of files) {
    const path = '/' + name;
    assert.ok(isStaticResponse(path));
    assert.ok(staticProblems(path, request).length);
    assert.deepEqual(staticProblems(path, {...request, body:readFileSync(new URL(name,root), 'utf8')}), []);
  }
  const body = '<meta http-equiv="refresh" content="0;url=/turkey/"><link rel="canonical" href="https://traveltribe.ru/turkey/">';
  assert.deepEqual(staticProblems('/seasons/turkey/', {...request, body}), []);
  assert.ok(staticProblems('/seasons/turkey/', {...request, body:body.replace('url=/turkey/', 'url=/egypt/')}).length);
  assert.deepEqual(staticProblems('/mexico_old/', {...request, status:301, location:'/blog/'}), []);
  assert.ok(staticProblems('/mexico_old/', {...request, status:301, location:'https://example.com/blog/'}).length);
});
