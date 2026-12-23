import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { tourErrors, tourCollection, tourPresentation, tourAffiliateUrl, tourPrice, tourRatingLabel, TOUR_PICKS } from '../src/data/tour-picks.js';
import { isGenericAffiliateUrl, addCtaAttribution } from '../src/data/monetization.js';
import { prepareAffiliateLinks, monetizationPayload } from '../src/scripts/monetization-tracking.js';

const now = new Date('2026-10-24T12:00:00Z');
const valid = () => ({ id:'tokyo-walk', status:'approved', partner:'tripster', destination:'japan', title:'Токио пешком', city:'Токио', duration:'4 часа', language:'Русский', reason:'Сады и кварталы', experienceKey:'tokyo-gardens', kind:'excursion', url:'https://experience.tripster.ru/experience/13237/', rating:4.9, reviewCount:40, ratingScope:'tour', checks:{ source:'https://experience.tripster.ru/experience/13237/', method:'primary-page', checkedAt:'2026-10-24', reviewAfter:'2026-11-24', program:'Программа прочитана',positiveReviews:'Прочитаны отзывы',criticalReviews:'Негативные отзывы проверены',organizer:'Организатор проверен',payment:'Условия оплаты прочитаны',cancellation:'Условия отмены прочитаны',geography:'Старт в Токио' } });

test('registry audit checks actual destination IDs and editorial photographs', () => {
  assert.match(execFileSync(process.execPath, ['scripts/tour-picks-audit.mjs'], {cwd:new URL('../',import.meta.url),encoding:'utf8'}), /0 errors/);
});

test('coverage gaps are warnings in the build and errors in the strict inventory audit', () => {
  const command = ['scripts/tour-picks-audit.mjs'];
  const options = { cwd:new URL('../',import.meta.url), encoding:'utf8' };
  const build = spawnSync(process.execPath, command, options);
  assert.ifError(build.error);
  assert.equal(build.status, 0, build.stderr);
  const summary = build.stdout.match(/(\d+) coverage gaps; 0 errors\./);
  assert.ok(summary, build.stdout);
  const gaps = Number(summary[1]);
  const strict = spawnSync(process.execPath, [...command, '--strict-coverage'], options);
  assert.ifError(strict.error);
  assert.equal(strict.status, gaps === 0 ? 0 : 1, strict.stderr);
  assert.match(strict.stdout, new RegExp(`; ${gaps} errors\\.`));
});

test('approved offers require primary evidence, tour-specific reviews and correct target', () => {
  assert.deepEqual(tourErrors(valid()), []);
  for (const change of [{ratingScope:'organizer'},{reviewCount:29},{rating:4.6},{url:'https://experience.tripster.ru/experience/Tokyo/'},{url:'https://evil.test/experience/13237/'},{url:'javascript:alert(1)'},{checks:{}}]) {
    assert.ok(tourErrors({...valid(),...change}).length,JSON.stringify(change));
  }
  for (const offer of TOUR_PICKS.filter(t=>t.status==='approved')) assert.deepEqual(tourErrors(offer),[],offer.id);
  assert.ok(tourErrors({...valid(),checks:{...valid().checks,program:42}}).includes('checks.program'));
  assert.ok(tourErrors({...valid(),checks:{...valid().checks,checkedAt:'2026-02-30'}}).includes('evidence'));
});

test('selection excludes expired, future, duplicate, unapproved and unrelated offers', () => {
  const a=valid();
  const expired={...a,id:'expired',checks:{...a.checks,reviewAfter:'2026-10-24'}};
  const future={...a,id:'future',checks:{...a.checks,checkedAt:'2026-10-25'}};
  const records=[a,{...a,id:'duplicate'},expired,future,{...a,status:'candidate'},{...a,destination:'bali'}];
  assert.deepEqual(tourCollection('japan',{now,records}).map(t=>t.id),[a.id]);
  assert.equal(tourCollection('japan',{now,records:Array.from({length:12},(_,i)=>({...a,id:`tour-${i}`,experienceKey:`tour-${i}`}))}).length,10);
});

test('a published selection keeps verified links and all distinct photos after partial and full expiry', () => {
  const a = { ...valid(), image:'a.jpg' };
  const b = { ...a, id:'second', experienceKey:'second', image:'b.jpg' };
  const c = { ...a, id:'third', experienceKey:'third', image:'c.jpg', checks:{ ...a.checks, reviewAfter:'2026-10-24' } };
  const records = [a, b, c];
  const published = { japan:records.map(({ image }) => ({ image, imageAlt:'Токио' })) };
  const show = (options = {}) => tourPresentation('japan', { now, records, published, ...options });
  assert.deepEqual(show({ published:{} }), { tours:[], photos:[] }, 'no new collection with only two offers');
  assert.deepEqual(show({ now:new Date('2026-10-23'), published:{} }).tours, []);
  assert.deepEqual(show().tours, [a, b]);
  assert.deepEqual(show().photos, [published.japan[2]]);
  assert.deepEqual(show({ attached:['c.jpg'] }).photos, []);
  assert.deepEqual(show({ records:[a] }), { tours:[a], photos:published.japan.slice(1) });
  const after = new Date('2026-11-24T00:00:00Z');
  assert.deepEqual(show({ now:after }), { tours:[], photos:published.japan });
  assert.deepEqual(show({ records:[], attached:['b.jpg'] }).photos.map(p=>p.image), ['a.jpg','c.jpg']);
  assert.deepEqual(show({ records:[{ ...a, status:'withdrawn' }, { ...b, rating:1 }] }), { tours:[], photos:published.japan });
  assert.deepEqual(show({ records:[a, { ...b, image:a.image }] }).photos, published.japan.slice(1));
  assert.deepEqual(show({ published:{}, records:[a, b, { ...c, checks:a.checks }] }).tours.map(t=>t.id), [a.id,b.id,c.id]);
});

test('sparse-review programmes require corroborated reputation and keep statistics distinct', () => {
  const tour={...valid(),ratingScope:'organizer',rating:4.9,reviewCount:80,tourReviewCount:0,quality:{mode:'combined',organizerRating:4.9,organizerReviewCount:80,organizerUrl:'https://experience.tripster.ru/guide/123/',reason:'Проверены маршрут, условия и независимые отзывы путешественников об организаторе.',sources:[{url:valid().url,kind:'programme',checkedAt:'2026-10-24',finding:'Программа и условия'},{url:'https://experience.tripster.ru/guide/123/',kind:'traveler-reviews',checkedAt:'2026-10-24',finding:'Отзывы о нескольких поездках организатора'}]}};
  assert.deepEqual(tourErrors(tour),[]);
  assert.equal(tourRatingLabel(tour),'Организатор');
  assert.ok(tourErrors({...tour,reviewCount:81}).includes('organizer-statistics'));
  assert.ok(tourErrors({...tour,quality:{...tour.quality,sources:[tour.quality.sources[0]]}}).includes('quality-sources'));
  assert.ok(tourErrors({...tour,quality:undefined}).includes('tour-reviews'));
});

test('a lower bound on organizer reviews must equal distinct published tour counts',()=>{
  const base={...valid(),partner:'sputnik8',url:'https://www.sputnik8.com/ru/tokyo/activities/12345-walk',ratingScope:'organizer',rating:4.9,reviewCount:40,reviewCountLowerBound:true,tourReviewCount:0};
  base.checks={...base.checks,source:base.url};
  const quality={mode:'combined',organizerRating:4.9,organizerReviewCount:40,organizerUrl:'https://www.sputnik8.com/ru/guides/123-guide',reason:'Проверены программа, отзывы туристов и история организатора на площадке.',
    sources:[{url:base.url,kind:'programme',checkedAt:'2026-10-24',finding:'Программа и условия'},
      {url:'https://www.sputnik8.com/ru/guides/123-guide',kind:'traveler-reviews',checkedAt:'2026-10-24',finding:'Отзывы опубликованных программ организатора'}],
    organizerReviewCountLowerBound:true,organizerReviewEvidence:[{url:base.url,reviewCount:40}]};
  assert.deepEqual(tourErrors({...base,quality}),[]);
  assert.ok(tourErrors({...base,quality:{...quality,organizerReviewEvidence:[...quality.organizerReviewEvidence,...quality.organizerReviewEvidence]}}).includes('organizer-review-bound'));
  assert.ok(tourErrors({...base,quality:{...quality,organizerReviewEvidence:[{url:base.url,reviewCount:39}]}}).includes('organizer-review-bound'));
  assert.ok(tourErrors({...base,quality:{...quality,organizerReviewEvidence:[
    {url:'https://www.sputnik8.com/ru/tokyo/activities/12345-old-slug',reviewCount:20},
    {url:'https://www.sputnik8.com/ru/tokyo/activities/12345-new-slug',reviewCount:20},
  ]}}).includes('organizer-review-bound'));
});

test('Travelpayouts links keep erid and per-offer attribution outside encoded target', () => {
  for (const [partner,url] of [['tripster',valid().url],['sputnik8','https://www.sputnik8.com/ru/istanbul/activities/12345-city-walk'],['tiqets','https://www.tiqets.com/en/tokyo-attractions-c72181/tickets-for-tower-p12345/']]) {
    const link=tourAffiliateUrl({...valid(),partner,url},'/japan/');
    const parsed=new URL(link.href);
    assert.equal(parsed.searchParams.get('u'),url);
    assert.ok(parsed.searchParams.get('erid'));
    assert.equal(parsed.searchParams.get('sub_id'),link.ctaId);
  }
  assert.throws(()=>tourAffiliateUrl({...valid(),url:'https://evil.test/'},'/japan/'));
});

test('a curated affiliate offer survives browser preparation without replacement by country catalogue', () => {
  const tour=valid();
  const link=tourAffiliateUrl(tour,'/japan/');
  assert.equal(isGenericAffiliateUrl(link.href,tour.partner),false);
  const rel=new Set(['sponsored']);
  const anchor={href:link.href,dataset:{ctaId:link.ctaId,tourId:tour.id,placement:'tour_picks',destination:'japan'},textContent:'Посмотреть тур',relList:{contains:x=>rel.has(x),add:x=>rel.add(x)},classList:{contains:()=>false},closest:()=>null};
  const doc={body:{dataset:{}},querySelectorAll:()=>[anchor]};anchor.ownerDocument=doc;
  prepareAffiliateLinks(doc,'/japan/');
  assert.equal(new URL(anchor.href).searchParams.get('u'),new URL(link.href).searchParams.get('u'));
  assert.equal(new URL(addCtaAttribution(link.href,'different_tour')).searchParams.get('sub_id'),'different_tour');
  assert.equal(monetizationPayload(anchor,'/japan/').tour_id,tour.id);
  assert.equal(monetizationPayload(anchor,'/japan/').partner_join,'click_id');
});

test('stale prices disappear without suppressing the reviewed tour', () => {
  const tour={...valid(),price:{rub:12000,unit:'group',checkedAt:'2026-10-24',reviewAfter:'2026-10-31'}};
  assert.match(tourPrice(tour,now),/за группу/);
  assert.equal(tourPrice(tour,new Date('2026-10-31')),'Уточнить стоимость');
  assert.equal(tourPrice(valid(),now),'Уточнить стоимость');
});

test('partner prices retain their original currency and group unit without an invented FX rate', () => {
  const tour={...valid(),price:{amount:110,currency:'USD',unit:'group',maxPersons:5,checkedAt:'2026-10-26',reviewAfter:'2026-11-02'}};
  assert.deepEqual(tourErrors(tour),[]);
  const label=tourPrice(tour,new Date('2026-10-26'));
  assert.match(label,/110/);
  assert.match(label,/\$|USD/);
  assert.match(label,/за группу до 5/);
  assert.doesNotMatch(label,/NaN|₽/);
  assert.ok(tourErrors({...tour,price:{...tour.price,currency:'FAKE'}}).includes('price'));
  assert.ok(tourErrors({...tour,price:{...tour.price,amount:NaN}}).includes('price'));
  assert.equal(tourPrice(tour,new Date('2026-11-02')),'Уточнить стоимость');
});

test('small samples need documented history or verified identity and disclose the external rating source', () => {
  const record = { ...valid(), "rating": 5,
    "reviewCount": 5,
    "ratingSource": "Tripster",
    "ratingScope": "organizer",
    "tourReviewCount": 0,
    "quality": {
      "mode": "combined",
      "organizerRating": 5,
      "organizerReviewCount": 5,
      "organizerUrl": "https://experience.tripster.ru/experience/13238/",
      "organizerSince": "2024-09-17",
      "reason": "Организатор сопоставлен между платформами по уникальному описанию проекта, конкретной программе официального сайта и юридическим реквизитам в Tripster. Малую выборку из пяти отзывов дополняет история компании; рейтинг явно подписан Tripster.",
      "sources": [
        {
          "kind": "program",
          "url": "https://example.test/tour-evidence/1",
          "checkedAt": "2026-10-24",
          "finding": "Точное предложение SH Vega 15–25 февраля 2028. В данных первичной страницы указана прямая ссылка на программу официального сайта: https://krugosvetka.group/tours/novye-tury/Antarktida_na_SH_Vega_2028/"
        },
        {
          "kind": "traveler-reviews",
          "url": "https://example.test/tour-evidence/2",
          "checkedAt": "2026-10-24",
          "finding": "{\"count\": 5, \"next\": null, \"previous\": null, \"results\": [{\"id\": 1169839, \"name\": \"Николай\", \"avatar\": {\"small\": null, \"medium\": null}, \"created_at\": \"2025-04-25T10:05:40+03:00\", \"created_on\": \"2025-04-25\", \"created_on_dt\": \"2025-04-25 10:05:40\", \"rating\": 5, \"text\": \"Прекрасный организатор.  Организация высший уровень, люди очень любознательные, интересуются животными, природой. А какие посиделки мы устраивали ночью в горячих источниках — пели песни, оперные арии. Я много путешествовал за свою жизнь. Это была одна из лучших организаций поездок. Ангелов вам в дорогу!\", \"guide_reply\": null, \"experience\": {\"id\": 76089, \"title\": \"Арктическая одиссея: гранд-круиз на ледоколе к Северному полюсу (всё включено)\", \"url\": \"https://experience.tripster.ru/experience/76089/\", \"is_bookable\": false, \"is_visible\": false, \"type\": \"tour\", \"format\": \"activity\", \"is_under_sanctions\": false}, \"traveler_level\": 1, \"photos\": [], \"is_showing_processing_photos\": false, \"is_showing_processing_videos\": false, \"videos\": []}, {\"id\": 1095946, \"name\": \"Иван\", \"avatar\": {\"small\": null, \"medium\": null}, \"created_at\": \"2025-01-19T17:19:35+03:00\", \"created_on\": \"2025-01-19\", \"created_on_dt\": \"2025-01-19 17:19:35\", \"rating\": 5, \"text\": \"С организатором были в Кении, Танзании, Ботсване, Замбии, собираемся в Коста-Рику. Я там, где уникальные места и много животных в дикой природе. Это, конечно, еще и труднодоступные места. Так вот этой компании удается даже сложнейшие маршруты создавать с высококлассным сервисом и лучшими отелями и обслуживанием. Никаких проблем, все решается, даже если возникают форс-мажоры в дороге. В общем 100 баллов из 100. А мне есть с чем сравнивать. Вы — лучшие! Я с вами!\", \"guide_reply\": null, \"experience\": {\"id\": 77196, \"title\": \"Из Токио в Пусан на яхте: VIP-круиз по побережью Восточной Азии\", \"url\": \"https://experience.tripster.ru/experience/77196/\", \"is_bookable\": false, \"is_visible\": false, \"type\": \"tour\", \"format\": \"activity\", \"is_under_sanctions\": false}, \"traveler_level\": 1, \"photos\": [], \"is_showing_processing_photos\": false, \"is_showing_processing_videos\": false, \"videos\": []}, {\"id\": 1095941, \"name\": \"Сергей\", \"avatar\": {\"small\": null, \"medium\": null}, \"created_at\": \"2025-01-19T17:17:39+03:00\", \"created_on\": \"2025-01-19\", \"created_on_dt\": \"2025-01-19 17:17:39\", \"rating\": 5, \"text\": \"Самому мне довелось или посчастливилось провести много времени в воздухе. Это "
        },
        {
          "kind": "platform-history",
          "url": "https://example.test/tour-evidence/3",
          "checkedAt": "2026-10-24",
          "finding": "Организатор начал работу 17 сентября 2024; ИНН 5260179302 указан платформой."
        },
        {
          "kind": "official-supplier",
          "url": "https://example.test/tour-evidence/4",
          "checkedAt": "2026-10-24",
          "finding": "ООО «Кругосветка», ИНН 5260179302; на главной опубликован тот же спецпроект SH Vega 15–25 февраля 2028."
        }
      ]
    }
  };
  assert.deepEqual(tourErrors(record),[]);
  assert.equal(tourRatingLabel(record),'Организатор (Tripster)');
  const shortHistory={...record,quality:{...record.quality,organizerSince:'2026-01-01'}};
  assert.ok(tourErrors(shortHistory).includes('organizer-reputation'));
  for (const sources of [null, {}, [null,null], [{url:record.url},null]]) {
    assert.ok(tourErrors({...record,quality:{...record.quality,sources}}).includes('quality-sources'));
  }
  const mismatch={...record,ratingScope:'tour',tourReviewCount:0};
  assert.ok(tourErrors(mismatch).includes('tour-review-count'));
  const futureEvidence=structuredClone(record);
  futureEvidence.quality.sources[0].checkedAt='2026-10-25';
  assert.ok(tourErrors(futureEvidence).includes('quality-sources'));
});



test('a regional promise in the title cannot substitute for an actual Hokkaido programme', () => {
  const offer={...valid(),destination:'japan-hokkaido',title:'От Токио до Хоккайдо'};
  assert.ok(tourErrors({...offer,checks:{...offer.checks,program:'Токио, Фукусима, Товада, Мацусима. Возвращение в Токио.'}}).includes('geography-program'));
  assert.deepEqual(tourErrors({...offer,checks:{...offer.checks,program:'Прилёт в Саппоро, катание в Нисеко и канал Отару.'}}),[]);
});
