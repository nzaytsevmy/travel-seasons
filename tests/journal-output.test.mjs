import test from 'node:test';
import assert from 'node:assert/strict';
import { journalProblems } from '../tools/journal-contract.mjs';

const doc = (body = '', edition = 'article', head = '') =>
  '<html lang="ru" data-journal="' + edition + '"><head>' + head + '</head><body>' + body + '</body></html>';

test('Обложка допустима только на главной, архив с точкой в адресе остаётся архивом', () => {
  const overlay = '<header class="sw-head over"></header>';
  assert.deepEqual(journalProblems('/', doc(overlay,'home')), []);
  assert.deepEqual(journalProblems('/blog/tag/Trip.com/', doc('','archive')), []);
  assert.ok(journalProblems('/blog/test/', doc(overlay)).includes('header.overlay'));
  assert.ok(journalProblems('/visa/', doc('')).includes('journal.edition'));
  assert.ok(journalProblems('/', doc('','home')).includes('header.overlay'));
  assert.ok(journalProblems('/blog/tag/Trip.com/', '<html><body></body></html>').includes('journal.edition'));
});

test('Отдельные карты, переход, 404 и служебные адреса не теряются', () => {
  for (const [url, page] of [
    ['/go/', doc('','go')], ['/maps/diani-kenya/', doc('','map')], ['/404.html',doc('','service')],
    ['/japan_momiji/', '<meta http-equiv="refresh" content="0;url=/blog/japan-guide-2026/">'],
    ['/yandex_0123456789abcdef.html', 'ok'], ['/zen_test.html', 'ok'],
  ]) assert.deepEqual(journalProblems(url,page), []);
  assert.ok(journalProblems('/go/', '<html></html>').length);
  assert.ok(journalProblems('/maps/diani-kenya/', '<html></html>').length);
  assert.ok(journalProblems('/404.html', doc('','map')).length);
});

test('Идентификатор допустим в адресе, но не в тексте или доступном имени', () => {
  const run = text => journalProblems('/blog/post/',doc(text));
  assert.deepEqual(run('<script>var erid = 1</script><a href="/go/?erid=abc">Цены</a>'), []);
  for (const text of ['<b>erid: X</b>', '<a title="ERID abc">Цены</a>', '<img alt="erid 123" src="x.webp">', '<a aria-label="erid 123"></a>']) {
    assert.ok(run(text).includes('partner.identifier'));
  }
  assert.ok(run('<img src="/a.webp">').includes('photo.alt'));
  assert.ok(run('<img src="/a.webp" alt="">').includes('photo.alt'));
  assert.ok(run('<style>p{text-wrap:pretty}</style>').includes('type.webkit'));
  assert.deepEqual(run('<img src="/a.webp" alt="Храм Гергети в Грузии">'), []);
});

test('Под партнёрской ссылкой нет отдельной подписи с названием сервиса', () => {
  const link = '<a rel="sponsored noopener" href="/go/?erid=abc">Экскурсии на Sputnik8</a>';
  const run = text => journalProblems('/trips/july/turkey/', doc(link + text,'calendar'));
  assert.deepEqual(run(''), []);
  for (const note of ['<p class="adm-row">Sputnik8</p>', '<p class="note adm-row">цены через Aviasales</p>']) {
    assert.ok(run(note).includes('partner.caption'));
  }
});

test('Проверяется разобранная разметка, без выполнения и изменения HTML', () => {
  const run = text => journalProblems('/blog/post/', doc(text));
  assert.deepEqual(run('<!-- <img> --><script>const text = "erid";</script><template><img></template>'), []);
  assert.deepEqual(run('<img title="1 > 0" alt="Храм"><a href="?erid=abc">Цены</a>'), []);
  assert.ok(run('<p>er&#105;d</p>').includes('partner.identifier'));
  assert.ok(run('<a aria-label=ERID>Цена</a>').includes('partner.identifier'));
  assert.ok(run('<img alt="&#32;">').includes('photo.alt'));
  assert.ok(run('<p style="text-wrap: pretty">Текст</p>').includes('type.webkit'));
  assert.ok(run('<style>.a::before{content:"<"}p{text-wrap:pretty}</style>').includes('type.webkit'));
  assert.ok(run('<script>const tag = \'<meta http-equiv="refresh">\'</script><img>').includes('photo.alt'));
  assert.ok(run('<!-- <meta http-equiv="refresh"> --><p class=adm-row>Цена</p>').includes('partner.caption'));
});

test('При отключённом JavaScript проверяются резервные фото и подписи, адрес партнёра разрешён', () => {
  const run = text => journalProblems('/blog/post/', doc('<noscript>' + text + '</noscript>'));
  assert.ok(run('<img src="photo.webp">').includes('photo.alt'));
  assert.deepEqual(run('<a href="/go/?erid=abc">Цены</a>'), []);
  assert.ok(run('<img src="photo.webp" alt="ERID 123">').includes('partner.identifier'));
  assert.ok(run('<style>p{text-wrap:pretty}</style>').includes('type.webkit'));
});
