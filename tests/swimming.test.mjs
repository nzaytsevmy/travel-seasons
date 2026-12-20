import test from 'node:test';
import assert from 'node:assert/strict';
import { createDestinationRows, readSelection, catalogHref, selectDestinations, homeCollections } from '../src/utils/destination-selection.js';
import { DIRECTIONS } from '../src/data/directions.js';
import { PRICES } from '../src/data/prices.js';
import { VISA_DETAILS } from '../src/data/visa-details.js';
import { ACTIVITY_TAGS } from '../src/data/country-activity-tags.js';
import { climateChart } from '../src/data/country-climate-chart.js';
import { withHomeSeasonCaptions } from '../src/data/home-season-captions.js';
const rows = createDestinationRows(DIRECTIONS, PRICES, VISA_DETAILS, { USD: 85, EUR: 100 }, ACTIVITY_TAGS, climateChart);
const forMonth = (m, vibe = 'swim', extra = {}) => selectDestinations(rows, { m, vibe, ...extra });
const find = (m, slug, vibe) => forMonth(m, vibe).find(r => r.slug === slug);

test('Поездка к морю в апреле не обещает тёплую воду', () => {
  for (const slug of ['abkhazia', 'turkey', 'greece']) {
    assert.ok(find(4, slug, 'beach'), slug);
    assert.equal(find(4, slug), undefined, slug);
  }
  assert.equal(find(8, 'abkhazia'), undefined);
  assert.match(find(6, 'greece').seasonReason, /Ираклион.*22/);
  assert.match(find(7, 'greece').seasonReason, /Ираклион.*24/);
  assert.match(find(6, 'turkey').seasonReason, /Анталья.*24/);
  assert.doesNotMatch(find(6, 'turkey').seasonReason, /Стамбул/);
  assert.match(find(7, 'turkey').seasonReason, /Стамбул/);
});
test('Нет месяца, нет числа или неизвестен пляж — нет рекомендации о купании', () => {
  assert.equal(forMonth(0).length, 0);
  const a = rows.find(r => r.slug === 'turkey');
  for (const value of [null, undefined, '26', 21.99, NaN, Infinity, -1]) {
    const row = { ...a, coast: [{ name: 'Проба', sea: Array(12).fill(value) }] };
    assert.deepEqual(selectDestinations([row],{ m: 6, vibe:'swim' }), []);
  }
  for (const [vibe, code] of [[[], 'P'], [['beach'], 'B'], [['beach'], 'X']]) {
    assert.equal(selectDestinations([{ ...a, vibe, r:Array(12).fill(code) }], {m:6,vibe:'swim'}).length, 0);
  }
  assert.equal(readSelection('?m=6&vibe=swim').vibe, 'swim');
  assert.equal(readSelection('?m=6&vibe=beach').vibe, 'beach');
  assert.equal(readSelection('?vibe=__proto__').vibe, '');
});
test('12 месяцев, все направления, запреты по бюджету и визе, вход в гид и бюджет', () => {
  const home = withHomeSeasonCaptions(rows);
  for (let m = 1; m <= 12; m++) {
    const matches = forMonth(m);
    for (const r of rows) {
      const expected = r.vibe.includes('beach') && ['P','G','O'].includes(r.r[m-1]) &&
        (r.coast || []).some(x => Number.isFinite(x.sea[m-1]) && x.sea[m-1]>=22);
      assert.equal(matches.some(t => t.slug === r.slug), expected, r.slug + ' ' + m);
    }
    const selected = homeCollections(home, {m, vibe:'swim'}).recommendations;
    assert.deepEqual(selected.map(t=>t.slug),matches.slice(0,6).map(t=>t.slug));
    for (const r of matches) {
      assert.match(r.seasonReason, /°C/);
      assert.equal(new URL(r.calcUrl, 'https://traveltribe.ru').searchParams.get('m'), String(m));
      assert.ok(r.priceIndex >= 0);
    }
    for (const visa of ['any','free','required','free_evisa']) for (const max_budget of [0,100000,200000]) {
      const req={m,vibe:'swim',visa,max_budget};
      assert.deepEqual(readSelection(catalogHref(req).split('?')[1]),{...req,sort:'rel',q:''});
      assert.deepEqual(forMonth(m,'swim',req).map(r=>r.slug), matches.filter(r=>(visa==='any'||(visa==='free_evisa'?['free','evisa'].includes(r.visa):r.visa===visa)) && (!max_budget||(r.budget!==null && r.budget<=max_budget))).map(r=>r.slug));
    }
  }
});
