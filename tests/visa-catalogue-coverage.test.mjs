import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DIRECTIONS } from '../src/data/directions.js';
import { getEntryRequirements, entryAnswerFaqs } from '../src/data/entry-requirements.js';

const DEFAULT_CATALOGUE_DATE = '2026-11-07';
const THAILAND_CATALOGUE_DATE = '2026-12-06';

test('every existing country record reaches the catalogue instead of an unknown placeholder', () => {
  const missing = DIRECTIONS.filter((direction) => {
    const date = direction.slug === 'thailand' ? THAILAND_CATALOGUE_DATE : DEFAULT_CATALOGUE_DATE;
    return getEntryRequirements(direction, date).mode === 'unknown';
  });
  assert.deepEqual(missing.map((d) => d.slug), []);
});

test('restoring legacy classifications cannot leak old summaries into structured catalogue data', () => {
  const legacy = DIRECTIONS.map((d) => getEntryRequirements(d, '2026-11-07')).filter((e) => e.legacy);
  assert.ok(legacy.length > 0);
  assert.equal(legacy.filter((e) => e.summary !== null).length, 0);
});

test('entry FAQs contain current answers and disappear when their facts expire', () => {
  const windows = [
    { slug: 'egypt', checked: DEFAULT_CATALOGUE_DATE, expires: '2026-12-06' },
    { slug: 'japan', checked: DEFAULT_CATALOGUE_DATE, expires: '2026-12-06' },
    { slug: 'thailand', checked: THAILAND_CATALOGUE_DATE, expires: '2027-01-05' },
  ];
  for (const { slug, checked, expires } of windows) {
    const direction = DIRECTIONS.find((d) => d.slug === slug);
    const fresh = entryAnswerFaqs(direction, getEntryRequirements(direction, checked));
    assert.equal(fresh.length, 3);
    assert.ok(fresh.every(({ q, a }) => q.trim() && a.trim()));
    assert.deepEqual(entryAnswerFaqs(direction, getEntryRequirements(direction, expires)), []);
  }
});

test('Thailand arrival guidance is available through the last verified day', () => {
  const thailand = DIRECTIONS.find((direction) => direction.slug === 'thailand');
  const lastVerifiedDay = getEntryRequirements(thailand, '2027-01-04');
  assert.equal(lastVerifiedDay.stayDays, 30);
  assert.equal(lastVerifiedDay.arrivalCard, 'https://tdac.immigration.go.th/');
  assert.equal(getEntryRequirements(thailand, '2026-12-05').arrivalCard, null);
  assert.equal(getEntryRequirements(thailand, '2027-01-05').arrivalCard, null);
});

test('restored guides do not invent generic facts or bypass expired verified records', () => {
  const mexico = getEntryRequirements({ slug: 'mexico', visa: 'free' }, '2026-11-07');
  assert.equal(mexico.mode, 'evisa');
  assert.equal(mexico.legacy, true);
  assert.equal(mexico.feeUsd, null);
  assert.equal(getEntryRequirements({ slug: 'mexico', visa: 'free' }, '2026-12-06').mode, 'unknown');
  assert.equal(getEntryRequirements({ slug: 'egypt', visa: 'evisa' }, '2026-12-06').stay, null);
  assert.equal(getEntryRequirements({ slug: 'invented-country', visa: 'free' }, '2026-11-07').fee, null);
  for (const slug of ['uzbekistan', 'tajikistan', 'kazakhstan', 'kyrgyzstan']) {
    assert.equal(getEntryRequirements({ slug, visa: 'free' }, '2026-11-07').stay, null);
  }
});

test('Egypt answers the stay and Sinai exception; Japan gives the actual application checklist', () => {
  const egypt = getEntryRequirements({ slug: 'egypt', visa: 'evisa' }, '2026-11-07');
  assert.match(egypt.stay ?? '', /30/);
  assert.match(egypt.exception, /15/);
  assert.doesNotMatch(egypt.exception, /уточни/iu);
  const japan = getEntryRequirements({ slug: 'japan', visa: 'required' }, '2026-11-07');
  for (const item of [/два экземпляра/iu, /35\s*[×x]\s*45/, /внутреннего паспорта/iu, /выписк/iu, /программ/iu]) {
    assert.match(japan.documents, item);
  }
});

test('the catalogue has no decorative figures and no placeholder category', () => {
  const source = readFileSync(new URL('../src/pages/visa/index.astro', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /<[^>]+class="(?:va-section-count|va-card-num|va-related-num|va-chip-n)"/);
  assert.doesNotMatch(source, /Уточнить правила|Билеты по 77 направлениям реестра/);
});
