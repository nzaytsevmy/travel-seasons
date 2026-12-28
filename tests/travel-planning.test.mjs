import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DIRECTIONS, MONTHS } from '../src/data/directions.js';
import { PRICES } from '../src/data/prices.js';
import { VISA_DETAILS } from '../src/data/visa-details.js';
import { calculateTripBudget } from '../src/utils/trip-budget.js';
import { personalBudget } from '../src/utils/personal-budget.js';
import rates from '../src/data/budget-rates.json' with { type: 'json' };

const page = path => readFileSync(new URL('../src/pages/' + path + '.astro', import.meta.url), 'utf8');
test('a month page preserves the selected trip through to packing and budgeting', () => {
  const source = page('trips/[month]/[country]');
  assert.ok(source.includes('/packing/${d.slug}/${m.slug}/'));
  assert.ok(!source.includes('href="/calculator/"'));
  assert.ok(!source.includes('flightFrom} в одну сторону'));
});

test('trip links carry the same cost assumptions as the calculator, including incomplete costs', async () => {
  const { planFor } = await import('../src/utils/route-plan.js');
  for (const d of DIRECTIONS) for (let m = 0; m <= MONTHS.length; m++) {
    for (const days of [7, 14, 21]) for (const level of [0, 1, 2]) {
      const plan = planFor(d, rates, m, days, level);
      const url = new URL(plan.href, 'https://traveltribe.ru');
      const q = url.searchParams;
      assert.equal(url.pathname, '/calculator/');
      assert.equal(+q.get('m'), m);
      assert.equal(+q.get('d'), days);
      assert.equal(+q.get('l'), level);
      assert.equal(q.get('c'), 'rub');
      assert.equal(+q.get('t'), 1);
      assert.equal(PRICES[+q.get('r')].name, d.price.name);
      const expected = calculateTripBudget(PRICES[+q.get('r')], {rates, days, level, month:m, seasons:d.r, visa:VISA_DETAILS[d.slug]});
      const personal = personalBudget(expected);
      assert.equal(plan.known, personal.knownMinor / 100);
      assert.deepEqual(plan.missing, personal.unknown);
    }
  }
});

test('month lists and hubs distinguish estimates from airfare searches', () => {
  for (const path of ['trips/[month]', '[slug]']) {
    const source = page(path);
    assert.match(source, /planFor\(d, rates/);
    assert.doesNotMatch(source, /от \$\{(?:d.flight|flightFrom)\}|findPrice\(d\)/);
  }
});

test('both destinations and month survive the comparison handoff', async () => {
  const { compareHref } = await import('../src/utils/route-plan.js');
  for (const [i, a] of DIRECTIONS.entries()) {
    const b = DIRECTIONS[(i+1) % DIRECTIONS.length];
    const url = new URL(compareHref(a,b,12), 'https://traveltribe.ru');
    assert.equal(PRICES[Number(url.searchParams.get('r'))].name,a.price.name);
    assert.equal(PRICES[Number(url.searchParams.get('cmp'))].name,b.price.name);
    assert.equal(url.searchParams.get('m'),'12');
  }
});
test('season calendar opens a packing list and a budget in the same month', () => {
  const s = page('seasons');
  assert.match(s,/panelPacking/);
  assert.match(s,/panelBudget/);
  assert.doesNotMatch(s,/Найти билет от/);
});

test('the entry catalogue is also used when filtering and counting visa-free destinations', async () => {
  const { getVisaCatalogueEntry } = await import('../src/data/entry-requirements.js');
  const { planningDirections } = await import('../src/utils/planning-directions.js');
  const { selectDestinations, createDestinationRows } = await import('../src/utils/destination-selection.js');
  const rows = createDestinationRows(planningDirections(), PRICES, VISA_DETAILS, rates, {});
  const expected = DIRECTIONS.filter(d => !d.domestic && getVisaCatalogueEntry(d).mode === 'free');
  assert.deepEqual(selectDestinations(rows,{visa:'free'}).map(r=>r.slug).sort(), expected.map(d=>d.slug).sort());
  assert.doesNotMatch(page('trips/index'),/countries\/\?(v|b)=/);
});

test('saved itinerary preserves middle tier, month, nights and group size without silently capping groups', async () => {
  const { savedEstimate } = await import('../src/utils/saved-estimate.js');
  const d = DIRECTIONS.find(d=>d.slug==='turkey');
  const index = PRICES.findIndex(p=>p.name===d.price.name);
  const data = {rates,price:d.price,visa:VISA_DETAILS[d.slug],r:d.r};
  for(const travelers of [1,2,3,4]){
    const trip = { days:12, travelers, month:2 };
    const result = savedEstimate(data,index,trip);
    assert.equal(result.href,'/calculator/?r='+index+'&d=12&l=1&c=rub&t='+travelers+'&m=2');
    const expected=personalBudget(calculateTripBudget(d.price,{...trip,level:1,seasons:d.r,rates,visa:data.visa}));
    assert.equal(result.known,expected.knownMinor/100);
  }
  for (const travelers of [5,10,0,1.5]) assert.equal(savedEstimate(data,index,{days:5,travelers,month:1}), null);
});

test('season aliases use canonical trip budgets and linked packing months', async () => {
  const source=page('seasons/[country]/[month]');
  const {getCountryMonthPaths}=await import('../src/data/programmatic-seasons.js');
  for(const {props:{country,monthMeta,monthKey}} of getCountryMonthPaths()){
    assert.ok(DIRECTIONS.some(d=>d.slug===country.slug));
    assert.equal(MONTHS[monthMeta.num-1].slug,monthKey);
  }
  assert.ok(source.includes('planFor(direction, rates, monthMeta.num'));
  assert.doesNotMatch(source,/data\.flight|data\.budget|href="\/calculator\/"/);
});

test('custom hubs separate itinerary estimates from booking and from cruise plans', () => {
  assert.doesNotMatch(page('oman'), /calculator\/\?c=|flightFrom|в одну сторону/);
  assert.match(page('oman'), /href=\{week.href\}/);
  assert.match(page('japan'), /href=\{plan.href\}/);
  assert.doesNotMatch(page('japan'), /отказов &lt;5%|от \$500/);
  assert.doesNotMatch(page('antarctica'), /href="\/calculator\/"/);
});

test('large parties use two-person rooms, with no truncated calculator links', async () => {
  const { groupEstimate, savedEstimate } = await import('../src/utils/saved-estimate.js');
  const d = DIRECTIONS.find(d=>d.slug==='turkey');
  const index = PRICES.findIndex(p=>p.name===d.price.name);
  const data = {rates,price:d.price,visa:VISA_DETAILS[d.slug],r:d.r};
  const cost = travelers => savedEstimate(data,index,{days:7,month:1,travelers}).known;
  for (let travelers=5;travelers<=10;travelers++){
    const result=groupEstimate(data,index,{days:7,month:1,travelers});
    assert.equal(result.rooms,Math.ceil(travelers/2));
    assert.equal(result.known,cost(2)*Math.floor(travelers/2)+cost(1)*(travelers%2));
    assert.equal(result.href,undefined);
  }
  for (const travelers of [0,4,5.5,11]) assert.equal(groupEstimate(data,index,{days:7,month:1,travelers}),null);
});

test('a guide opened from home labels its recalculation for the chosen month', async()=>{
  const { initTripJourney }=await import('../src/scripts/trip-journey.js');
  const origin='https://traveltribe.ru';
  const a={href:'/calculator/?r=1', dataset:{journeyCosts:JSON.stringify(Array.from({length:12},(_,i)=>'Расчёт '+(i+1)))}};
  const fixed={href:'/calculator/?r=1&m=4',dataset:{}};
  const doc={referrer:origin+'/',body:{dataset:{}},querySelectorAll:()=>[a,fixed]};
  const win={location:{origin,pathname:'/turkey/'},sessionStorage:{getItem:key=>key==='tt_home_journey'?String(Date.now()):'{"m":3}'}};
  initTripJourney(doc,win);
  assert.equal(a.textContent,'Расчёт 3');
  assert.equal(new URL(a.href).searchParams.get('m'),'3');
  assert.equal(new URL(fixed.href,origin).searchParams.get('m'),'4');
});

test('trip price links use the calculator tier names in display order',()=>{
  const calculator = page('calculator');
  const labels = [...calculator.matchAll(/data-lvl="[0-2]"[^>]*>([^<]+)/g)].map(m=>m[1]);
  assert.deepEqual(labels,['Эконом','Комфорт','Люкс']);
  for(const route of ['trips/[month]/[country]','japan','seasons/[country]/[month]']) {
    const src = page(route);
    assert.ok(src.includes('PLAN_LEVELS'),route);
  }
});

test('expedition fare is not a plane ticket, seasonal limits are not border closures',()=>{
  const monthly=page('trips/[month]/[country]');
  assert.doesNotMatch(monthly,/Направление закрыто/);
  assert.match(monthly,/!expedition/);
  assert.match(page('seasons'),/budget-moscow/);
  const script=readFileSync(new URL('../src/scripts/calculator.js',import.meta.url),'utf8');
  assert.doesNotMatch(script,/visa.cost === 'бесплатно'/);
  assert.match(script,/budget-moscow/);
});

test('calendar gives one consistent FAQ to readers and crawlers and exposes the month estimate',()=>{
  const source=page('seasons');
  assert.doesNotMatch(source,/Куба, Доминикана, Мексика|1 500–3 000|Бали \(апрель–октябрь/);
  for(const field of ['seasonAnswer','entryAnswer']){
    assert.ok(source.includes('"text": '+field));
    assert.ok(source.includes('{'+field+'}'));
  }
  assert.match(source,/data-weekly=/);
});
