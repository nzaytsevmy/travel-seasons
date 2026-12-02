// Дорогое направление: первой денежной ссылкой идёт дорога или тур, а не полис.
// Правило принято 04.09.2026 по замеру 06.08–02.09: такие страницы доводят до партнёра
// 4,7 визита из ста против 1,6 у страниц сборов, а единственная крупная комиссия сайта
// пришла с билета со страницы Галапагосов. Проверка читает собранную разметку, а не
// исходники: ссылки на страницах задаются переменными, и по исходнику порядок не виден.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { auditMonetization } from '../scripts/monetization-site-audit.mjs';
import { EXPENSIVE_DESTINATION_POSTS, expensiveDestinationSlug } from '../src/data/monetization.js';

const FLIGHT = 'https://aviasales.tpk.mx/JCSPlC17?erid=2Vtzqxkn4LF&sub_id=probe&u=https%3A%2F%2Fwww.aviasales.ru%2Fsearch%2FMOW1509UIO1';
const TOUR = 'https://level.tpk.mx/CraFALLJ?erid=2VtzquiMsH9&sub_id=probe';
const INSURANCE = 'https://cherehapa.tpk.mx/fkM7suze?erid=2VtzquZTwb5&sub_id=probe&u=https%3A%2F%2Fcherehapa.ru%2Ftravel%2F%3Fcountry%3Decuador';

const link = (href) => `<a href="${href}" class="aff-cta" rel="sponsored">ссылка</a>`;
const page = (...hrefs) => `<html><body data-destination="">${hrefs.map(link).join('\n')}</body></html>`;

function withDist(pages) {
  const dist = mkdtempSync(join(tmpdir(), 'tt-audit-'));
  for (const [path, html] of Object.entries(pages)) {
    const dir = join(dist, path);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), html);
  }
  try {
    return auditMonetization(dist);
  } finally {
    rmSync(dist, { recursive: true, force: true });
  }
}

const firstMoneyErrors = (result) => result.errors.filter((item) => item.includes('первой должна быть дорога или тур'));

test('подложенная беда: на дорогом направлении первой стоит страховка — проверка краснеет', () => {
  const result = withDist({ 'blog/galapagos-2026': page(INSURANCE, FLIGHT) });
  assert.equal(firstMoneyErrors(result).length, 1);
  assert.match(result.errors[0], /galapagos-2026/);
  assert.match(result.errors[0], /insurance/);
});

test('дорога первой — проверка молчит', () => {
  const result = withDist({ 'blog/galapagos-2026': page(FLIGHT, INSURANCE) });
  assert.deepEqual(firstMoneyErrors(result), []);
});

test('готовый тур первым — тоже норма', () => {
  const result = withDist({ 'blog/antarctica-cruise-2026': page(TOUR, INSURANCE) });
  assert.deepEqual(firstMoneyErrors(result), []);
});

test('аудит блокирует партнёрские и прямые ссылки снятых офферов', () => {
  for (const target of [
    'https://travelme.g2afse.com/click',
    'https://youtravel.me/tours/123/example/',
    'https://kb.platipomiru.com/cards/',
  ]) {
    const result = withDist({'blog/galapagos-2026': page(FLIGHT, target)});
    assert.ok(result.errors.some(item => item.includes('ссылка на снятую программу')), target);
  }
});

test('общая витрина Яндекс Путешествий не проходит за локальное жильё', () => {
  const generic = 'https://yandex.tpk.mx/ubagzDqF?erid=2VtzqvB3eMM&sub_id=probe&u=https%3A%2F%2Ftravel.yandex.ru%2Fhotels%2F';
  const result = withDist({'packing/bolivia': page(generic)});
  assert.ok(result.errors.some(item => item.includes('yandex_travel ведёт в общий каталог')));
});

test('дорогое направление вовсе без дороги и тура — проверка краснеет', () => {
  const result = withDist({ 'blog/kenya-guide-2026': page(INSURANCE) });
  assert.equal(result.errors.filter((item) => item.includes('без ссылки на дорогу или тур')).length, 1);
});

test('на обычной статье порядок не навязывается: страховка первой — это норма', () => {
  const result = withDist({ 'blog/abkhazia-2026': page(INSURANCE, FLIGHT) });
  assert.deepEqual(firstMoneyErrors(result), []);
});

test('список дорогих направлений узнаёт только свои страницы', () => {
  assert.equal(expensiveDestinationSlug('/blog/galapagos-2026/'), 'galapagos-2026');
  assert.equal(expensiveDestinationSlug('/blog/abkhazia-2026/'), '');
  assert.equal(expensiveDestinationSlug('/packing/kenya/september/'), '');
  assert.ok(EXPENSIVE_DESTINATION_POSTS.size >= 14);
});

const redirect = (target='/georgia/', canonical='https://traveltribe.ru/georgia/') => `<html><head><meta http-equiv="refresh" content="0;url=${target}"><meta name="robots" content="noindex"><link rel="canonical" href="${canonical}"></head><body><a href="${target}">Redirecting</a></body></html>`;
test('legacy season redirect needs no purchase block while its destination is fully audited', () => {
  const result=withDist({'seasons/georgia':redirect(),georgia:'<html><body><main>Country hub without planner</main></body></html>'});
  assert.deepEqual(result.errors.filter(e=>e.startsWith('/seasons/georgia/:')),[]);
  assert.ok(result.errors.some(e=>e.startsWith('/georgia/: блок подготовки')));
  assert.equal(result.pages.find(p=>p.path==='/seasons/georgia/').type,'redirect');
});
test('legacy season redirect cannot hide a missing or wrong destination', () => {
  for(const pages of [
    {'seasons/georgia':redirect()},
    {'seasons/georgia':redirect('/turkey/'),georgia:page()},
    {'seasons/georgia':redirect('/georgia/','https://traveltribe.ru/turkey/'),georgia:page()},
    {'seasons/georgia':redirect().replace('noindex','index'),georgia:page()},
  ])assert.ok(withDist(pages).errors.some(e=>e.startsWith('/seasons/georgia/: некорректная переадресация')));
});
test('unregistered noindex pages still require their purchase block', () => {
  const result=withDist({'seasons/not-a-country':redirect()});
  assert.ok(result.errors.some(e=>e.includes('блок подготовки')));
});
