import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { journalAssetCheck } from '../scripts/lib/journal-assets.mjs';
import { journalPage } from '../src/utils/journal.js';

test('Оформление архивов не зависит от точек в теге или номера страницы', () => {
  for (const [url, type] of [
    ['/blog/tag/Trip.com/', 'archive'], ['/blog/ala-archa-iz-bishkeka/', 'article'],
    ['/novosti/2026-10/', 'news'], ['/novosti/tema/avia/2/', 'news'],
    ['/novosti/2026-12-01-entry/','dispatch'], ['/packing/japan/july/', 'packing'],
    ['/japan/','guide'], ['/bali/','destination'], ['/404.html','service'],
  ]) assert.equal(journalPage(url),type);
});

test('Превью Дзена, Open Graph и Twitter проверяются по расширению, объявленному типу и сигнатуре', t => {
  const dir=mkdtempSync(join(tmpdir(),'tt-journal-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  writeFileSync(join(dir,'a.png'),Buffer.from('89504e470d0a1a0a','hex'));
  writeFileSync(join(dir,'a.jpg'),Buffer.from('ffd8ffe000104a46','hex'));
  writeFileSync(join(dir,'bad.png'),'RIFF1234WEBP');
  const check=journalAssetCheck(dir,'https://traveltribe.ru');
  assert.equal(check('https://traveltribe.ru/a.png','image/png'),null);
  assert.equal(check('/a.jpg?v=1','image/jpeg'),null);
  assert.ok(check('/a.jpg','image/png'));
  for (const path of ['/b.webp','/c.avif','/bad.png','/absent.jpg','https://example.org/a.png','/..%2fother.jpg',null]) assert.ok(check(path));
});
