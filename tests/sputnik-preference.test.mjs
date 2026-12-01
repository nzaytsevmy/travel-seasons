import test from 'node:test';
import assert from 'node:assert/strict';
import { preferredTourCountry } from '../src/data/affiliate.js';

test('Sputnik gets the verified destination catalogue and its own tracking',()=>{
  const offer=preferredTourCountry('bali','sputnik_preference_probe');
  assert.equal(offer.partner,'sputnik8');
  assert.equal(offer.kind,'excursion');
  const link=new URL(offer.href);
  assert.equal(link.host,'sputnik8.tpk.mx');
  assert.equal(link.searchParams.get('u'),'https://www.sputnik8.com/ru/bali');
  assert.equal(link.searchParams.get('sub_id'),'sputnik_preference_probe');
  assert.equal(link.searchParams.get('erid'),'2Vtzqugsszo');
});

test('uncovered destinations omit the general paid tour CTA',()=>{
  for (const slug of ['antarctica', 'raja-ampat', 'japan-hokkaido', 'chile-patagonia', 'chile-fjords']) {
    assert.equal(preferredTourCountry(slug, 'fallback_probe'), null, slug);
  }
});
