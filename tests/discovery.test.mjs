import test from 'node:test';
import { newsTopicDescription } from '../src/data/news-topics.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readyHotelCollections, hotelBookingUrl } from '../src/data/hotels.js';
import { getEventsByMonth } from '../src/data/country-holidays.js';
import { bySlug } from '../src/data/directions.js';

const source = name => readFileSync(new URL('../src/pages/'+name+'.astro',import.meta.url),'utf8');
test('events have month-specific destinations without fixed fare promises',()=>{
  for (let month=1; month<=12; month++) {
    for (const event of getEventsByMonth(month)) assert.ok(bySlug(event.slug));
  }
  const page = source('events/[month]');
  assert.match(page,/trips\/\$\{m.slug\}\/\$\{e.slug\}/);
  assert.doesNotMatch(page,/e\.from|от \$\$/);
});
test('hotel shortlist refers to unique records and leaves booking targets intact',()=>{
  for(const [country,collection] of readyHotelCollections()){
    const ids=new Set();
    for(const hotel of collection.hotels){
      assert.ok(!ids.has(hotel.id)); ids.add(hotel.id);
      const url=new URL(hotelBookingUrl(country,hotel));
      assert.equal(url.searchParams.get('u'),hotel.booking.target);
      assert.ok(url.searchParams.get('erid'));
      assert.equal(url.searchParams.get('sub_id'),('hotels_'+country+'_'+hotel.id).replaceAll('-','_'));
    }
  }
  assert.match(source('hotels/[country]'),/data-hotel-pick/);
});
test('news index excludes future and archived stories and uses editorial geography',async()=>{
  const { newsSearchRows } = await import('../src/utils/news-search.js');
  const story = (slug,date,archived=false)=>({slug,data:{title:'Перелёты',countries:['turkey'],topic:'transport',added:new Date(date),archived}});
  const entries = [story('future','2026-12-25'),story('past','2026-12-15'),story('archived','2026-12-11',true)];
  const rows = newsSearchRows(entries,Date.parse('2026-12-20'));
  assert.equal(rows.length,1);
  assert.equal(rows[0].href,'/novosti/past/');
  assert.match(rows[0].places,/Турция/);
});
test('Siem Reap searches use SAI while retaining the Cambodia budget', () => {
  assert.equal(bySlug('cambodia').iata,'SAI');
  assert.match(bySlug('cambodia').price.name,/Камбоджа/);
});
test('recurring seasonal advice does not reuse the dated Dagestan holiday schedule',()=>{
  assert.doesNotMatch(bySlug('dagestan').t.join(' '),/С 18 февраля|до 19 марта/);
});
test('layover service links retain city hotel targets without assuming a connecting airport',async()=>{
  const { tripServices } = await import('../src/data/trip-services.js');
  for(const [slug,destination,target] of [['pekine','china','beijing/map/'],['shankhae','china','shanghai/'],['stambule','turkey','istanbul-istanbul-tr/map/']]){
    const services=tripServices({pathname:'/blog/peresadka-v-'+slug+'/',destination});
    const stay=services.find(x=>x.offer==='stay');
    const url=new URL(stay.href);
    assert.equal(url.searchParams.get('u'),'https://travel.yandex.ru/hotels/'+target);
    assert.equal(url.searchParams.get('sub_id'),stay.ctaId);
    assert.equal(services.find(x=>x.offer==='flight').generic,true);
  }
});
test('news links use publication dates, separate archives and preserve domestic document intent',()=>{
  const page=source('novosti/[slug]');
  assert.match(page,/formatDateRu\(addedAt\(e\)\)/);
  assert.match(page,/dir\.domestic/);
  assert.match(page,/!e\.data\.archived/);
  assert.match(page,/addedAt\(e\) <= now/);
  assert.doesNotMatch(page,/Виза \{dir\.cases\.vP\}/);
});

test('card archive avoids cash declaration shortcut and clarifies historical status',()=>{
  const page = source('cards');
  assert.doesNotMatch(page,/Свыше — обязательно декларация|Работает повсеместно|источники в&nbsp;каждой карточке|На сегодня — лучшая/);
  assert.match(page,/cardsReset/);
  assert.match(page,/Что проверить перед поездкой/);
});

test('entry history has valid supersession and dated Thai transition',async()=>{
  const {CHANGES_SORTED:rows}=await import('../src/data/visa-changes.js');
  const china=rows.find(e=>e.id==='china-visa-free-2027');
  assert.equal(china.status,'архив');
  assert.ok(rows.some(e=>e.id===china.supersededBy&&e.date>china.date&&e.countries.includes('china')));
  assert.doesNotMatch(rows.find(e=>e.id==='thailand-30-days-2026').status,/ещё не вступило/);
});

test('calendar deep links select exactly one event in the month',async()=>{
  const {eventId}=await import('../src/utils/event-link.js');
  for(let month=1;month<=12;month++){
    const events=getEventsByMonth(month);
    assert.equal(new Set(events.map(eventId)).size,events.length);
  }
  assert.match(source('events/index'),/eventId\(e\)/);
  assert.match(source('events/[month]'),/id=\{eventId\(e\)\}/);
});

test('news archive dates match grouping while topic pages show publication spans',()=>{
  const topic=source('novosti/tema/[topic]/[...page]');
  assert.match(topic, /description = newsTopicDescription\(Astro.props\)/);
  const items = [12, 9].map(day => ({data: {
    added: new Date(Date.UTC(2026, 10, day)), date: new Date('2026-01-01'), title: 'Открыта тропа',
  }}));
  const span = newsTopicDescription({topic: {title:'Новости'}, page:2, totalPages:3, items});
  assert.match(span, /с 9 ноября 2026 по 12 ноября 2026/);
  assert.match(topic,/description=\{description\}/);
  assert.ok(source('novosti/[month]').includes('<NewsCompact entry={entry} eventDate'));
});

test('monthly packing links use the destination airport even when fare data is historical',()=>{
  assert.equal(bySlug('cambodia').iata, 'SAI');
  const page = source('packing/[country]/[month]');
  assert.doesNotMatch(page, /d\.price\??\.iata/);
  assert.match(page, /aviasalesRoute\('MOW', d\.iata/);
});
test('the calculator offers an inline expedition budget without preset prices',()=>{
  assert.match(source('calculator'), /<CruiseBudget standalone/);
});

test('visa pages keep passport validity, funds and processing specific to the destination',()=>{
  const visa = source('visa/[slug]');
  assert.doesNotMatch(visa, /6 месяцев|6\+ месяцев|Минимум 1 пустая|\$50–100|5–15 рабочих дней|VISA_(?:FEE|TERM|DOCS|STAY)/);
  assert.match(visa, /a: documentAnswer/);
  assert.match(visa, /<p>\{documentAnswer\}<\/p>/);
  assert.match(visa, /vd\.docs \?\?/);
  assert.match(visa, /www\.mfa\.gov\.tr\/passport-validity/);
  assert.match(visa, /home-affairs\.ec\.europa\.eu/);
});

test('Greece distinguishes an application review from waiting for an appointment',async()=>{
  const { VISA_DETAILS } = await import('../src/data/visa-details.js');
  assert.doesNotMatch(VISA_DETAILS.greece.timing,/самый лояльный/);
  assert.match(VISA_DETAILS.greece.timing,/15 дней.*45 дней/);
});
