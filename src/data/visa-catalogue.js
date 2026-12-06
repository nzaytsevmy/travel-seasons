export const VISA_CATALOGUE_CHECKED_AT = '2026-12-06';

const REVIEW_AFTER = '2027-01-05';
// Обычные российские загранпаспорта. Таблица КД МИД РФ от 13.11.2026
// подтверждает базовые режимы. Порядок электронного оформления и ограничения
// сверены по отдельным источникам. Здесь нет сборов, сроков и списков документов.
const CONSULAR_TABLE = 'https://www.kdmid.ru/info-for-traveling-abroad/reference-information-for-traveling-abroad/list-of-countries-with-simplified-entry/';

function mode(value, source = CONSULAR_TABLE, label) {
  return { value, source, label, checkedAt: VISA_CATALOGUE_CHECKED_AT, reviewAfter: REVIEW_AFTER };
}

const CATALOGUE_MODES = {
  abkhazia: mode('free'),
  antarctica: mode('route', 'https://www.ats.aq/e/tourism.html', 'Документы для экспедиции'),
  argentina: mode('free'),
  armenia: mode('free'),
  australia: mode('required'),
  bolivia: mode('free'),
  brazil: mode('free'),
  cambodia: mode('evisa', 'https://www.kdmid.ru/docs/cambodia/information-about-the-country/', 'eVisa или по прибытии'),
  canada: mode('required'),
  chile: mode('free'),
  china: mode('free', 'https://ru.china-embassy.gov.cn/rus/lsfw_143010/zytz_142816/202605/t20260520_11914284.htm'),
  'costa-rica-panama': mode('free'),
  croatia: mode('required'),
  cuba: mode('free'),
  cyprus: mode('required'),
  'dominican-republic': mode('free'),
  ecuador: mode('free'),
  egypt: mode('evisa', 'https://www.kdmid.ru/docs/egypt/information-about-the-country/', 'eVisa или по прибытии'),
  finland: mode('required', 'https://um.fi/current-affairs/-/asset_publisher/gc654PySnjTX/content/usein-kysytyt-kysymykset-venajan-kansalaisten-maahantulorajoituksia-koskevasta-periaatepaatoksesta-12.11.2026', 'Туристический въезд ограничен'),
  georgia: mode('free'),
  greece: mode('required'),
  'guatemala-belize': mode('route', CONSULAR_TABLE, 'Без визы в обе страны'),
  'hong-kong': mode('free', 'https://www.immd.gov.hk/eng/services/visas/visit-transit/visit-visa-entry-permit.html'),
  iceland: mode('required'),
  'india-goa': mode('evisa', 'https://indianvisaonline.gov.in/evisa/tvoa.html'),
  indonesia: mode('arrival', 'https://kemlu.go.id/en/moscow/pelayanan-perwakilan/visa/visa-on-arrival-voa', 'По прибытии или онлайн'),
  iran: mode('evisa', 'https://www.kdmid.ru/docs/iran/information-about-the-country/', 'Онлайн-заявка на визу'),
  israel: mode('evisa', 'https://embassies.gov.il/russia/en/services/foreign-citizens/application-eta-il-approval', 'Без визы с ETA-IL'),
  italy: mode('required'),
  japan: mode('required'),
  jordan: mode('free'),
  kazakhstan: mode('free'),
  kenya: mode('evisa', 'https://evisa.go.ke/how-to-apply', 'Разрешение eTA'),
  kyrgyzstan: mode('free'),
  madagascar: mode('arrival', 'https://cnlegis.gov.mg/page_acces_pdf/eoVfpUjtQblY1#page=2', 'По прибытии или онлайн'),
  malaysia: mode('free'),
  maldives: mode('free', 'https://www.immigration.gov.mv/visa/tourist-visa', 'Без визы заранее'),
  mauritius: mode('free', 'https://www.kdmid.ru/docs/mauritius/information-about-the-country/'),
  mexico: mode('evisa', 'https://embamex.sre.gob.mx/rusia/es/infovisas', 'Разрешение SAE при перелёте'),
  morocco: mode('free'),
  nepal: mode('arrival', 'https://immigration.gov.np/eta-visa-nepal/'),
  'new-zealand': mode('required'),
  norway: mode('required', 'https://www.udi.no/en/latest/restricting-the-possibilities-of-entry-for-russian-citizens/', 'Туристический въезд ограничен'),
  oman: mode('free', 'https://www.kdmid.ru/docs/oman/information-about-the-country/'),
  peru: mode('free'),
  philippines: mode('free'),
  qatar: mode('free'),
  'saudi-arabia': mode('free', 'https://www.kdmid.ru/docs/saudi-arabia/information-about-the-country/'),
  serbia: mode('free'),
  seychelles: mode('evisa', 'https://mfa.gov.sc/travelling-to-seychelles/', 'Без визы с разрешением TA'),
  singapore: mode('required', 'https://www.ica.gov.sg/information-and-e-services/entry-and-departure/entering-singapore/visa-guidelines'),
  'south-africa': mode('free'),
  'south-korea': mode('evisa', 'https://overseas.mofa.go.kr/ru-stpetersburg-ru/brd/m_7886/view.do?seq=759306', 'Безвизовый въезд и K-ETA'),
  spain: mode('required'),
  'sri-lanka': mode('evisa', 'https://www.immigration.gov.lk/content/files/visa/Free%20Tourist%20Visas%20for%20Nationals%20of%2040%20Selected%20Countries.pdf', 'Туристическая ETA'),
  switzerland: mode('required'),
  tajikistan: mode('free'),
  tanzania: mode('evisa', 'https://visa.immigration.go.tz/guidelines', 'eVisa или по прибытии'),
  turkey: mode('free', 'https://www.mfa.gov.tr/consular-info.ru.mfa'),
  uae: mode('free', 'https://www.kdmid.ru/docs/united-arab-emirates/information-about-the-country/'),
  usa: mode('required'),
  uzbekistan: mode('free'),
  vietnam: mode('free'),
};

const JURISDICTIONS = {
  'australia-east': 'australia',
  'australia-north': 'australia',
  bali: 'indonesia',
  'canada-east': 'canada',
  'canada-rockies': 'canada',
  'chile-fjords': 'chile',
  'chile-patagonia': 'chile',
  hainan: 'china',
  'italy-north': 'italy',
  'italy-south': 'italy',
  'japan-hokkaido': 'japan',
  'raja-ampat': 'indonesia',
  'sumatra-kalimantan': 'indonesia',
};

export function visaCatalogueMode(slug) {
  const jurisdiction = Object.hasOwn(JURISDICTIONS, slug) ? JURISDICTIONS[slug] : slug;
  return Object.hasOwn(CATALOGUE_MODES, jurisdiction) ? CATALOGUE_MODES[jurisdiction] : undefined;
}
