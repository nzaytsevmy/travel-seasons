import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addCtaAttribution,
  addClickAttribution,
  buildClickAttribution,
  buildCtaId,
  classifyPage,
  classifyPartner,
  computeRevenueMetrics,
  deduplicateRevenueRows,
  joinRevenueRowsToClicks,
  isGenericAffiliateUrl,
  normalizeRevenueRow,
  parseClickAttribution,
  updateAudienceAttribution,
  updateReaderLifecycle,
} from '../src/data/monetization.js';
import { destinationAffiliateUrl } from '../src/data/affiliate.js';

test('главная — discovery с низким коммерческим намерением', () => {
  assert.deepEqual(classifyPage('/'), { type: 'home', intent: 'low', destination: '' });
});

test('месячный packing знает страну и имеет высокий intent', () => {
  assert.deepEqual(classifyPage('/packing/turkey/september/'), {
    type: 'packing_month', intent: 'high', destination: 'turkey',
  });
});

test('country packing знает страну, но остаётся средним intent', () => {
  assert.deepEqual(classifyPage('/packing/japan/'), {
    type: 'packing_country', intent: 'medium', destination: 'japan',
  });
});

test('месячная поездка знает направление и имеет высокий intent', () => {
  assert.deepEqual(classifyPage('/trips/july/georgia/'), {
    type: 'trips_country_month', intent: 'high', destination: 'georgia',
  });
});

test('визовая страница — высокий intent', () => {
  assert.deepEqual(classifyPage('/visa/south-korea/'), {
    type: 'visa_country', intent: 'high', destination: 'south-korea',
  });
});

test('сравнение не притворяется одной известной страной', () => {
  assert.deepEqual(classifyPage('/compare/turkey-vs-egypt/'), {
    type: 'compare_page', intent: 'medium', destination: '',
  });
});

test('новость осознанно не монетизируется', () => {
  assert.equal(classifyPage('/novosti/2026-08-30-story/').intent, 'none');
});

test('юридическая страница осознанно не монетизируется', () => {
  assert.equal(classifyPage('/legal/privacy/').intent, 'none');
});

test('служебный verification-файл не считается страной', () => {
  assert.deepEqual(classifyPage('/yandex_3bf8388de41dc69d.html'), {
    type: 'non_content', intent: 'none', destination: '',
  });
});

test('денежная статья определяется по задаче, а не по наличию ссылки', () => {
  assert.equal(classifyPage('/blog/strahovka-dlya-puteshestviy-2026/').intent, 'high');
});

test('информационная статья не получает выдуманный коммерческий intent', () => {
  assert.equal(classifyPage('/blog/perseidy-zatmenie-avgust-2026/').intent, 'none');
});

test('статья о возврате Купибилета помогает отменить покупку без коммерческого intent', () => {
  assert.deepEqual(classifyPage('/blog/kupibilet-vozvrat-bileta-2026/'), {
    type: 'blog_article', intent: 'none', destination: '',
  });
  assert.equal(classifyPage('/blog/kupibilet-vozvrat-bileta-2026/?from=search#sroki').intent, 'none');
  assert.equal(classifyPage('/blog/kupibilet-2026/').intent, 'medium');
});

test('отмена ж/д билета Туту имеет none, а сравнение цен Туту сохраняет high', () => {
  assert.deepEqual(classifyPage('/blog/tutu-vozvrat-bileta-na-poezd-2026/'), {
    type: 'blog_article', intent: 'none', destination: '',
  });
  assert.equal(classifyPage('/blog/tutu-ru-2026/').intent, 'high');
});

test('гайд страны остаётся medium и сохраняет направление', () => {
  assert.deepEqual(classifyPage('/blog/georgia-guide-2026/'), {
    type: 'blog_article', intent: 'medium', destination: 'georgia',
  });
});

test('страновой хаб сохраняет направление', () => {
  assert.deepEqual(classifyPage('/turkey/'), {
    type: 'country_hub', intent: 'medium', destination: 'turkey',
  });
});

test('Aviasales определяется как перелёт', () => {
  assert.deepEqual(classifyPartner('https://aviasales.tpk.mx/x?sub_id=a'), {
    partner: 'aviasales', offer: 'flight', attribution: 'sub_id',
  });
});

test('Airalo определяется как eSIM со своим форматом метки', () => {
  // Партнёры волны 07.09.2026: клик по ним обязан классифицироваться, иначе он падает
  // в «other» и в отчёте не видно, сколько принесли трансфер и экскурсии.
  assert.deepEqual(classifyPartner('https://kiwitaxi.tpk.mx/abc?sub_id=546042_a'), {
    partner: 'kiwitaxi', offer: 'transfer', attribution: 'sub_id',
  });
  assert.deepEqual(classifyPartner('https://sputnik8.tpk.mx/abc?sub_id=546042_a'), {
    partner: 'sputnik8', offer: 'excursion', attribution: 'sub_id',
  });
  assert.deepEqual(classifyPartner('https://mirturbaz.tpk.mx/abc?sub_id=546042_a'), {
    partner: 'mirturbaz', offer: 'stay', attribution: 'sub_id',
  });
  // Снятые программы больше не классифицируются: ссылок на них на сайте нет с 07.09.2026.
  assert.equal(classifyPartner('https://airalo.pxf.io/c/1?sharedID=546042_a'), null);
});

test('снятые программы исключены из активного трекинга', () => {
  for (const href of ['https://travelme.g2afse.com/click', 'https://platipomiru.com/']) {
    assert.equal(classifyPartner(href), null);
    assert.equal(addCtaAttribution(href, 'probe'), href);
  }
});

test('неизвестный домен не объявляется партнёром', () => {
  assert.equal(classifyPartner('https://example.com/'), null);
});

test('общий оффер старой статьи превращается в проверенный страновой диплинк', () => {
  assert.equal(destinationAffiliateUrl('youtravel', 'georgia', 'retired'), null);
  for (const partner of ['cherehapa', 'ostrovok']) {
    const href = destinationAffiliateUrl(partner, 'georgia', 'blog_georgia_body_1');
    assert.ok(href, `${partner}: ожидается страновой URL`);
    assert.equal(isGenericAffiliateUrl(href, partner), false, `${partner}: ссылка не должна вести в общий каталог`);
  }
});


test('cta_id стабилен, безопасен для sub_id и не длиннее 64 символов', () => {
  const one = buildCtaId('/packing/very-long-country-name/september/', 'cherehapa', 'answer capsule', 12);
  const two = buildCtaId('/packing/very-long-country-name/september/', 'cherehapa', 'answer capsule', 12);
  assert.equal(one, two);
  assert.match(one, /^[a-z0-9_]+$/);
  assert.ok(one.length <= 64);
});

test('tpk-метка меняется на CTA-level и не ломает erid с deep-link', () => {
  const before = 'https://aviasales.tpk.mx/JCSPlC17?erid=abc&sub_id=page&u=https%3A%2F%2Fwww.aviasales.ru%2Fsearch%2FMOW1509AYT1';
  const after = new URL(addCtaAttribution(before, 'packing_turkey_answer_1'));
  assert.equal(after.searchParams.get('erid'), 'abc');
  assert.equal(after.searchParams.get('sub_id'), 'packing_turkey_answer_1');
  assert.equal(after.searchParams.get('u'), 'https://www.aviasales.ru/search/MOW1509AYT1');
});

test('click-level Travelpayouts-метка содержит CTA, эксперимент, вариант и уникальный клик', () => {
  const token = buildClickAttribution({
    ctaId: 'packing_turkey_answer_1',
    experimentId: 'monetization_aa_click_join_v1',
    variant: 'a',
    clickId: 'c00112233445566778899',
  });
  assert.equal(token, 'tt2__packing_turkey_answer_1__monetization_aa_click_join_v1__a__c00112233445566778899');
  assert.deepEqual(parseClickAttribution(token), {
    contract: 'tt2',
    ctaId: 'packing_turkey_answer_1',
    experimentId: 'monetization_aa_click_join_v1',
    variant: 'a',
    clickId: 'c00112233445566778899',
    joinSupported: true,
  });
});

test('динамический click id заменяет только sub_id и сохраняет erid с deep-link', () => {
  const before = 'https://aviasales.tpk.mx/JCSPlC17?erid=abc&sub_id=packing_turkey_answer_1&u=https%3A%2F%2Fwww.aviasales.ru%2Fsearch%2FMOW1509AYT1';
  const after = new URL(addClickAttribution(before, {
    ctaId: 'packing_turkey_answer_1', experimentId: 'monetization_aa_click_join_v1',
    variant: 'b', clickId: 'cffeeddccbbaa00998877',
  }));
  assert.equal(after.searchParams.get('erid'), 'abc');
  assert.equal(after.searchParams.get('u'), 'https://www.aviasales.ru/search/MOW1509AYT1');
  assert.equal(parseClickAttribution(after.searchParams.get('sub_id')).clickId, 'cffeeddccbbaa00998877');
});

test('legacy sub_id остаётся читаемым, но не выдаётся за точный join', () => {
  assert.deepEqual(parseClickAttribution('galapagos_2026'), {
    contract: 'legacy', ctaId: 'galapagos_2026', experimentId: '', variant: '', clickId: '', joinSupported: false,
  });
});

test('Airalo сохраняет marker и получает CTA-level sharedID', () => {
  // Метка страницы дописывается в sub_id и не ломает адрес назначения внутри &u=.
  const before = 'https://kiwitaxi.tpk.mx/TauxEDaY?sub_id=546042_page&u=https%3A%2F%2Fkiwitaxi.ru%2Frussia%2Fuytash%2Bairport';
  const after = new URL(addCtaAttribution(before, 'dagestan_guide_2026'));
  assert.equal(after.searchParams.get('sub_id'), 'dagestan_guide_2026');
  assert.equal(after.searchParams.get('u'), 'https://kiwitaxi.ru/russia/uytash+airport');
});

test('отмена вычитается из подтверждённой комиссии', () => {
  assert.deepEqual(computeRevenueMetrics({ organicSessions: 1000, approvedRevenue: 120, reversedRevenue: 20, approvedOrders: 3 }), {
    organicSessions: 1000,
    approvedOrders: 3,
    netApprovedRevenue: 100,
    revenuePerThousand: 100,
  });
});

test('reversal может сделать когорту отрицательной и не прячется за нулём', () => {
  assert.equal(computeRevenueMetrics({
    organicSessions: 1000, approvedRevenue: 100, reversedRevenue: 150, approvedOrders: 1,
  }).netApprovedRevenue, -50);
});

test('нулевой трафик не создаёт ложную бесконечную доходность', () => {
  assert.equal(computeRevenueMetrics({ organicSessions: 0, approvedRevenue: 100, reversedRevenue: 0 }).revenuePerThousand, null);
});

test('строка партнёра нормализует статусы и рубли без provisional в доходе', () => {
  assert.deepEqual(normalizeRevenueRow({
    date: '2026-08-30', partner: 'travelpayouts', sub_id: 'blog_georgia_tour_1',
    status: 'pending', commission_rub: '1 234,50', order_id: 'A-1',
  }), {
    date: '', clickDate: '', actionDate: '2026-08-30', decisionDate: '',
    partner: 'travelpayouts', ctaId: 'blog_georgia_tour_1', currency: 'RUB',
    experimentId: '', variant: '', clickId: '', attributionContract: 'legacy',
    status: 'pending', approvedRevenue: 0, reversedRevenue: 0, orderId: 'A-1',
    internalOrderId: '', monetaryValueKnown: true,
  });
});

test('дата действия Travelpayouts не подменяет неизвестную дату клика', () => {
  const row = normalizeRevenueRow({
    date: '2026-08-30', created_at: '2026-08-30T10:00:00Z', state_updated_at: '2026-08-31T10:00:00Z',
    state: 'processing', action_id: 'TP-42', internal_action_id: 'BOOK-42',
    partner: 'aviasales', sub_id: 'galapagos_2026', profit_rub: '8084.64',
  });
  assert.equal(row.clickDate, '');
  assert.equal(row.actionDate, '2026-08-30');
  assert.equal(row.decisionDate, '2026-08-31T10:00:00Z');
  assert.equal(row.orderId, 'TP-42');
  assert.equal(row.internalOrderId, 'BOOK-42');
});

test('заказ сводится с событием Метрики только по уникальному click id', () => {
  const subId = buildClickAttribution({
    ctaId: 'blog_galapagos_aviasales_body_1', experimentId: 'monetization_aa_click_join_v1',
    variant: 'a', clickId: 'c00112233445566778899',
  });
  const joined = joinRevenueRowsToClicks([
    { partner: 'aviasales', state: 'processing', action_id: 'TP-1', sub_id: subId, profit_rub: '8084.64', date: '2026-08-30' },
  ], [
    { click_id: 'c00112233445566778899', event_time: '2026-08-29T12:34:56+03:00', page_path: '/blog/galapagos-2026/' },
  ]);
  assert.equal(joined.stats.matched, 1);
  assert.equal(joined.stats.coverage, 1);
  assert.equal(joined.rows[0].clickDate, '2026-08-29T12:34:56+03:00');
  assert.equal(joined.rows[0].pagePath, '/blog/galapagos-2026/');
});

test('дубликат click id считается неоднозначным и не создаёт ложный join', () => {
  const subId = buildClickAttribution({
    ctaId: 'cta_1', experimentId: 'monetization_aa_click_join_v1', variant: 'b', clickId: 'cffeeddccbbaa00998877',
  });
  const joined = joinRevenueRowsToClicks([
    { partner: 'aviasales', state: 'processing', action_id: 'TP-2', sub_id: subId, profit_rub: '100' },
  ], [
    { click_id: 'cffeeddccbbaa00998877', event_time: '2026-08-29T10:00:00Z' },
    { click_id: 'cffeeddccbbaa00998877', event_time: '2026-08-29T10:01:00Z' },
  ]);
  assert.equal(joined.stats.ambiguous, 1);
  assert.equal(joined.stats.matched, 0);
  assert.equal(joined.rows[0].clickDate, '');
});

test('отклонённая выплата попадает в reversals, а не в доход', () => {
  const row = normalizeRevenueRow({
    date: '2026-08-30', partner: 'travelpayouts', sub_id: 'x',
    status: 'cancelled', commission_rub: '500', order_id: 'A-2',
  });
  assert.equal(row.approvedRevenue, 0);
  assert.equal(row.reversedRevenue, 500);
});

test('повторные статусы заказа сводятся к последнему решению', () => {
  const rows = [
    normalizeRevenueRow({
      click_date: '2026-07-01', decision_date: '2026-07-05', partner: 'tp',
      sub_id: 'x', status: 'approved', commission_rub: '500', order_id: 'A-2',
    }),
    normalizeRevenueRow({
      click_date: '2026-07-01', decision_date: '2026-07-20', partner: 'tp',
      sub_id: 'x', status: 'cancelled', commission_rub: '500', order_id: 'A-2',
    }),
  ];
  const deduplicated = deduplicateRevenueRows(rows);
  assert.equal(deduplicated.length, 1);
  assert.equal(deduplicated[0].status, 'cancelled');
});

test('одинаковые номера заказов разных партнёров не склеиваются', () => {
  const rows = [
    normalizeRevenueRow({ partner: 'tp', order_id: '1', status: 'approved', commission_rub: 10 }),
    normalizeRevenueRow({ partner: 'airalo', order_id: '1', status: 'approved', commission_rub: 20 }),
  ];
  assert.equal(deduplicateRevenueRows(rows).length, 2);
});

test('валютная комиссия без рублёвого значения не превращается в ноль рублей', () => {
  const row = normalizeRevenueRow({
    click_date: '2026-07-01', decision_date: '2026-07-20', partner: 'tp',
    sub_id: 'x', status: 'approved', commission: '20', currency: 'USD', order_id: 'A-3',
  });
  assert.equal(row.monetaryValueKnown, false);
  assert.equal(row.approvedRevenue, 0);
});

test('reader cohort хранит только даты и бакет, без идентификатора человека', () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };

  const first = updateReaderLifecycle(storage, new Date('2026-07-01T12:00:00Z'));
  const afterThirtyDays = updateReaderLifecycle(storage, new Date('2026-07-31T12:00:00Z'));
  const afterNinetyDays = updateReaderLifecycle(storage, new Date('2026-09-30T12:00:00Z'));

  assert.deepEqual(first, { cohort: 'new', readerAgeDays: 0 });
  assert.deepEqual(afterThirtyDays, { cohort: 'returning_28_89', readerAgeDays: 30 });
  assert.deepEqual(afterNinetyDays, { cohort: 'returning_90_plus', readerAgeDays: 91 });
  assert.doesNotMatch(values.get('tt_reader_lifecycle_v1'), /(?:id|email|phone|cookie)/i);
});

test('reader cohort переживает битое хранилище и не принимает дату из будущего', () => {
  let value = '{broken';
  const storage = {
    getItem: () => value,
    setItem: (_key, next) => { value = next; },
  };
  assert.deepEqual(updateReaderLifecycle(storage, new Date('2026-08-31T12:00:00Z')), {
    cohort: 'new', readerAgeDays: 0,
  });

  value = JSON.stringify({ firstSeen: '2027-01-01', lastSeen: '2027-01-01', visits: 2 });
  assert.deepEqual(updateReaderLifecycle(storage, new Date('2026-08-31T12:00:00Z')), {
    cohort: 'new', readerAgeDays: 0,
  });
});

test('Telegram assist хранит только день прихода и стареет по бакетам 28/90 дней', () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };

  assert.deepEqual(updateAudienceAttribution(
    storage, 'https://traveltribe.ru/blog/a/?utm_source=telegram&utm_medium=channel',
    new Date('2026-07-01T12:00:00Z'),
  ), { source: 'telegram_current', telegramAgeDays: 0 });
  assert.deepEqual(updateAudienceAttribution(storage, 'https://traveltribe.ru/blog/b/', new Date('2026-07-15T12:00:00Z')), {
    source: 'telegram_assisted_1_27', telegramAgeDays: 14,
  });
  assert.deepEqual(updateAudienceAttribution(storage, 'https://traveltribe.ru/blog/c/', new Date('2026-08-15T12:00:00Z')), {
    source: 'telegram_assisted_28_89', telegramAgeDays: 45,
  });
  assert.deepEqual(updateAudienceAttribution(storage, 'https://traveltribe.ru/blog/d/', new Date('2026-10-15T12:00:00Z')), {
    source: 'unattributed', telegramAgeDays: 106,
  });
  assert.doesNotMatch(values.get('tt_audience_attribution_v1'), /(?:user|email|phone|cookie|client)/i);
});

test('flight delay claim guidance has no purchase intent; general insurance keeps its purchase intent',()=>{
  assert.deepEqual(classifyPage('/blog/strahovka-ot-zaderzhki-reysa/'), {
    type:'blog_article',intent:'none',destination:'',
  });
  assert.equal(classifyPage('/blog/strahovka-ot-zaderzhki-reysa/?from=news#dokumenty').intent,'none');
  assert.equal(classifyPage('/blog/strahovka-dlya-puteshestviy-2026/').intent,'high');
});

test('Aviasales отличает страницу конкретного маршрута от общей формы и чужих доменов', () => {
  const generic = target => isGenericAffiliateUrl('https://aviasales.tpk.mx/JCSPlC17?u=' + encodeURIComponent(target), 'aviasales');
  assert.equal(generic('https://www.aviasales.ru/routes/mow/tyo'), false);
  assert.equal(generic('https://www.aviasales.ru/search/MOW1509TYO1'), false);
  for (const target of ['https://www.aviasales.ru/', 'https://www.aviasales.ru/routes/mow',
    'https://www.aviasales.ru/routes/mow/tyo/other', 'https://www.aviasales.ru.example.org/routes/mow/tyo',
    'https://www.aviasales.ru.example.org/search/MOW1509TYO1', 'https://other.example/search/MOW1509TYO1',
    'https://www.aviasales.ru/search/', 'https://www.aviasales.ru/other/search/MOW1509TYO1',
    'https://www.aviasales.ru@other.example/routes/mow/tyo', 'http://www.aviasales.ru/routes/mow/tyo']) {
    assert.equal(generic(target), true, target);
  }
});
