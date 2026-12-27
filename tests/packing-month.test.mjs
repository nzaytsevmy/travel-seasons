import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DIRECTIONS, MONTHS } from '../src/data/directions.js';
import { getMonthlyWeather } from '../src/data/country-monthly-weather.js';
import { getWeatherBucket } from '../src/data/country-month-bucket.js';
import { ITEMS } from '../src/data/packing-checklist.js';

const page = path => readFileSync(new URL('../src/pages/packing/' + path + '.astro', import.meta.url), 'utf8');
const monthly = page('[country]/[month]');
test('packing titles and weather questions are evergreen', () => {
  for (const html of [monthly, page('index'), page('[country]')]) {
    assert.equal(html.match(/(?:const title.*|q: .Какая погода.*)20\d\d.*/)?.[0], undefined);
  }
});
test('no invented fare or blanket policy price in the packing funnel', () => {
  for (const html of [monthly, page('[country]')]) {
    assert.equal(html.match(/SEASONAL_MULT|1 500 ₽|Перелёт от|срок действия 6\+ месяцев/)?.[0], undefined);
  }
});
test('each monthly page provides usable metadata, a contextual item and distinct partner tags', async () => {
  const { packingMonth } = await import('../src/data/packing-month.js');
  const titles = new Set(), descriptions = new Set(), tags = new Set();
  for (const d of DIRECTIONS) for (const [idx,m] of MONTHS.entries()) {
    const w = getMonthlyWeather(d.slug,idx);
    const { title, description, item, subId } = packingMonth(d,m,w,getWeatherBucket(d.slug,idx));
    assert.ok(title.includes(d.cases.vP) && title.includes(m.prep) && title.length <= 60, title);
    assert.ok(description.length >= 110 && description.length <= 155 && description.endsWith('.'), description);
    assert.ok(description.includes(w.city) && description.includes(m.prep),description);
    assert.ok(!titles.has(title) && !descriptions.has(description),description);
    titles.add(title); descriptions.add(description);
    assert.ok(item.label && item.note && !ITEMS.some(i => i.id === item.id));
    for (const tag of Object.values(subId)) {
      assert.match(tag,/^packing_[a-z0-9_]+$/);
      assert.ok(tag.includes(m.slug) && !tags.has(tag),tag);
      tags.add(tag);
    }
    assert.equal(Object.keys(subId).length, 5);
  }
  assert.equal(titles.size, DIRECTIONS.length * 12);
});

test('insurance link in the list is visible on mobile and omitted on paper', () => {
  const component = readFileSync(new URL('../src/components/PackingChecklist.astro', import.meta.url), 'utf8');
  const screen = component.split('@media print')[0];
  assert.ok(/\.pck-cta\s*\{[^}]*display:\s*flex/.test(screen.match(/\.pck-cta\s*\{[^}]*\}/)?.[0] || ''));
  assert.match(component, /@media print[\s\S]*\.pck-cta\s*\{\s*display:\s*none/);
});

test('seasonal offers do not renumber the regular flight and insurance links', () => {
  for (const slot of ['flight', 'documents', 'policy', 'tour']) {
    assert.ok(monthly.includes(`data-cta-id={subId.${slot}}`), slot);
  }
  assert.ok(monthly.includes('ctaId: subId.checklist'));
  assert.ok(monthly.includes("new URL(section.action.href).searchParams.get('sub_id')"));
});
