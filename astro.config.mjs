import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import sitemap from '@astrojs/sitemap';
import mdx from '@astrojs/mdx';
import compress from 'astro-compress';
import brokenLinks from 'astro-broken-links-checker';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import remarkNumerals from './tools/remark-numerals.mjs';
import { monthKey, FEED_SIZE, frontPageEntries } from './src/data/news.js';
import { inactiveNewsTopicPaths } from './src/data/news-topics.js';
import { newsFrontmatter } from './src/data/news-frontmatter.js';
import { topicLastmodFromGit } from './scripts/news-topic-freshness.mjs';
import { latestFeedModified, checkedCalendarDay } from './src/data/news-discovery.js';
import rehypeTableWrap from './tools/rehype-table-wrap.mjs';
import rehypeFaqAccordion from './tools/rehype-faq-accordion.mjs';
import rehypeCountryRow from './tools/rehype-country-row.mjs';
import rehypeHeadingNobr from './tools/rehype-heading-nobr.mjs';
import rehypeTripServices from './tools/rehype-trip-services.mjs';
import rehypeJournal from './tools/rehype-journal.mjs';
import ttTypography from './tools/typo-dist.mjs';
import { DATA_UPDATED } from './src/data/meta.js';
import ДАТЫ_НАПРАВЛЕНИЙ from './src/data/page-lastmod.generated.json' with { type: 'json' };
import { DIRECTIONS, MONTHS } from './src/data/directions.js';
import { isTravelPrepPilot, TRAVEL_PREP_UPDATED_AT } from './src/data/travel-prep-pilot.js';
import { ttAffiliateShield } from './scripts/affiliate-shield.mjs';
import { NICHE_TRIPS } from './src/data/niche-trips.js';
import { acquire } from './scripts/machine-lock.mjs';
import { SEASON_COUNTRY_REDIRECTS } from './src/data/season-country-redirects.js';

// Trips/packing closed (status='X' — направление недоступно в месяц) → noindex,
// исключаем из sitemap (noindex-URL в sitemap = противоречивый сигнал).
// Остальные trips-страницы индексируются после расширения шаблона
// (FAQ, бюджет 7/14/21, 12-month grid).
const CLOSED_TRIPS = new Set();
for (let i = 0; i < MONTHS.length; i++) {
  for (const d of DIRECTIONS) {
    if (d.r[i] === 'X') {
      CLOSED_TRIPS.add(`https://traveltribe.ru/trips/${MONTHS[i].slug}/${d.slug}/`);
      CLOSED_TRIPS.add(`https://traveltribe.ru/packing/${d.slug}/${MONTHS[i].slug}/`);
    }
  }
}

// Реальный lastmod вместо даты сборки: посты — по поздней из двух своих дат
// (публикация, updatedDate), программные страницы (visa/hub/seasons/trips/
// countries) — по DATA_UPDATED. Иначе sitemap инфлирует свежесть всех URL.
//
// ⛔ Журнал сверок (checks) сюда НЕ входит. До 09.09.2026 входил — и карта
// объявляла поиску «обновлено» при каждой технической записи: 07.09 у 64 статей
// разом, при этом заплатка minor: true в ленте карту не касалась, а гейт карты
// ловил только занижение даты и завышения не видел. Правило то же, что в
// src/data/freshness.js, — но здесь фронтматтер ещё не разобран коллекцией,
// поэтому читаем текстом.
const BLOG_DIR = new URL('./src/content/blog/', import.meta.url);
const blogLastmod = {};
for (const f of readdirSync(BLOG_DIR)) {
  if (!/\.mdx?$/.test(f)) continue;
  const fm = (readFileSync(new URL(f, BLOG_DIR), 'utf8').split(/^---\s*$/m)[1]) || '';
  const clean = (v) => (v || '').replace(/['"]/g, '').trim();
  const dates = [
    clean(fm.match(/^pubDate:\s*(.+)$/m)?.[1]),
    clean(fm.match(/^updatedDate:\s*(.+)$/m)?.[1]),
  ].filter(Boolean).map((d) => new Date(d)).filter((d) => !isNaN(d));
  if (dates.length) {
    blogLastmod[`https://traveltribe.ru/blog/${f.replace(/\.mdx?$/, '')}/`] =
      new Date(Math.max(...dates.map((d) => d.valueOf())));
  }
}
// Свежесть новостей — из самих заметок, а не из общей даты сайта. Единственный
// ежедневный раздел стоял с пометкой «обновляется раз в год» и датой сборки: и
// лента выглядела мёртвой, и замороженный архив притворялся свежим.
// Границу «свежее / архив» берём из того же места, что и сама лента, иначе она
// разъедется с тем, что видит читатель.
const NEWS_DIR = new URL('./src/content/news/', import.meta.url);
const newsChecked = [];
for (const f of readdirSync(NEWS_DIR)) {
  if (!/\.mdx?$/.test(f)) continue;
  const fm = newsFrontmatter(readFileSync(new URL(f, NEWS_DIR), 'utf8'));
  const { date, checked, added } = fm;
  // Validate the raw value before the collection coerces it to Date, so a
  // precise timestamp cannot be silently mistaken for a Moscow calendar day.
  checkedCalendarDay(checked);
  if (date && checked) newsChecked.push({
    date: new Date(date), checked: new Date(checked),
    // Дата выпуска — тот же ключ, по которому лента сортирует и режется.
    added: new Date(added || checked), slug: f.replace(/\.mdx?$/, ''),
    archived: fm.archived === true,
    topic: fm.topic || '',
    title: fm.title || '', tldr: fm.tldr || '',
    score: Number(fm.score ?? 0),
    impact: fm.impact || '',
  });
}
// ⛔ У самой заметки даты не было: лента и архив месяца её получали, а страница
//    заметки падала на общую справочную. Правка визовых правил делала вид, что
//    все 70 заметок переписаны заново.
const newsItemLastmod = {};
for (const e of newsChecked) if (e.slug) newsItemLastmod[`https://traveltribe.ru/novosti/${e.slug}/`] = e.checked;
const newsTopicEntries = newsChecked.map(data => ({ slug: data.slug, data }));
const inactiveNewsTopicUrls = new Set(inactiveNewsTopicPaths(newsTopicEntries)
  .map(path => `https://traveltribe.ru${path}`));
const topicDates = await topicLastmodFromGit({ root: fileURLToPath(new URL('.', import.meta.url)), entries: newsTopicEntries });
const newsTopicLastmod = Object.fromEntries(Object.entries(topicDates)
  .map(([path, value]) => [`https://traveltribe.ru${path}`, new Date(value)]));
// Учитываем только заметки, показанные в ленте, и датированную содержательную
// правку самой ленты. Скрытые старые заметки не должны двигать её lastmod.
const newsFeedLastmod = latestFeedModified(
  frontPageEntries(newsChecked.map(data => ({ slug: data.slug, data })), FEED_SIZE),
);
// Страница есть у каждого месяца с заметками, включая текущий: её дата — самая
// поздняя сверка внутри месяца.
const newsMonthLastmod = {};
for (const e of newsChecked) {
  const k = monthKey(e.date);
  if (!newsMonthLastmod[k] || e.checked > newsMonthLastmod[k]) newsMonthLastmod[k] = e.checked;
}
const currentMonthKey = monthKey(new Date());

const DATA_DATE = new Date(DATA_UPDATED + 'T00:00:00Z');

// ⛔ Дата справочных данных ОДНА на весь сайт, и в карте она доставалась всем
//    1665 программным страницам разом: тронул визовые правила одной страны —
//    и весь сайт заявлял поиску «мы обновились». Замер 27.08.2026: у 1930 адресов
//    из 2018 стояло 23 августа, Googlebot ушёл перепроверять их, а до статей,
//    вышедших после 19-го, не добрался вовсе — на прямой запрос отвечал
//    «адрес неизвестен». Теперь у страниц про страну — дата данных ЭТОЙ страны
//    (scripts/gen-page-lastmod.mjs), у остальных прежняя общая.
const датаНаправления = (slug, группа) => {
  // Дата по типу страниц: правка гидов двигает хаб и сборы, страницы поездок не трогает —
  // их шаблон этих данных не читает (scripts/page-groups.mjs).
  const по_группам = ДАТЫ_НАПРАВЛЕНИЙ.по_группам?.[группа];
  const d = по_группам
    ? (по_группам[slug] || ДАТЫ_НАПРАВЛЕНИЙ.общая_по_группам?.[группа])
    : ДАТЫ_НАПРАВЛЕНИЙ.направления?.[slug];
  return d ? new Date(d + 'T00:00:00Z') : DATA_DATE;
};

/** Направление, о котором страница: /packing/<страна>/…, /trips/<месяц>/<страна>/, /visa/<страна>/, /<страна>/ */
const КЛЮЧИ_НАПРАВЛЕНИЙ = new Set(DIRECTIONS.map((d) => d.slug));
const DOMESTIC_SLUGS = new Set(DIRECTIONS.filter((d) => d.domestic).map((d) => d.slug));
const TRAVEL_PREP_DATE = new Date(TRAVEL_PREP_UPDATED_AT + 'T00:00:00Z');
const ТИПЫ_АДРЕСОВ = [
  [/^\/packing\/([a-z0-9-]+)\//, 'packing'],
  [/^\/visa\/([a-z0-9-]+)\/$/, 'visa'],
  [/^\/trips\/[a-z]+\/([a-z0-9-]+)\/$/, 'trips'],
  [/^\/([a-z0-9-]+)\/$/, 'hub'],
];
const направлениеИз = (путь) => {
  const p = путь.replace(/^https:\/\/traveltribe\.ru/, '');
  for (const [шаблон, группа] of ТИПЫ_АДРЕСОВ) {
    const m = p.match(шаблон);
    if (m && КЛЮЧИ_НАПРАВЛЕНИЙ.has(m[1])) return { slug: m[1], группа };
  }
  return null;
};

/** Сравнение двух направлений — по самой свежей из двух дат. */
const датаСравнения = (путь) => {
  const m = путь.match(/\/compare\/([a-z0-9-]+)-vs-([a-z0-9-]+)\/$/);
  if (!m) return null;
  const [a, b] = [m[1], m[2]].map((s) => ДАТЫ_НАПРАВЛЕНИЙ.направления?.[s]);
  if (!a && !b) return null;
  return new Date(((a > b ? a : b) || a || b) + 'T00:00:00Z');
};

// Дата для sitemap-index.xml — самая свежая запись из тех, что попадут в карту.
// Если оставить дату справочных данных, указатель будет отставать от карты.
const SITEMAP_INDEX_DATE = [
  DATA_DATE,
  TRAVEL_PREP_DATE,
  ...Object.values(blogLastmod),
  ...(newsFeedLastmod ? [newsFeedLastmod] : []),
  ...Object.values(newsMonthLastmod),
  ...Object.values(newsTopicLastmod),
].reduce((a, b) => (b && b > a ? b : a), DATA_DATE);

let buildLockRelease = null;

export default defineConfig({
  site: 'https://traveltribe.ru',
  // Keep HTML spaces between inline elements, including links on separate source lines.
  compressHTML: true,
  trailingSlash: 'always',
  // Редиректы: .htaccess на REG.RU (nginx) НЕ применяется → через Astro (генерит
  // served-стабы с meta-refresh + canonical). Легаси-URL из старой выдачи.
  redirects: {
    ...SEASON_COUNTRY_REDIRECTS,
    '/japan_momiji': '/blog/japan-guide-2026/',
    '/japan-momiji': '/blog/japan-guide-2026/',
    '/mexico_old': '/blog/',
    // /altai: legacy-редирект старого тур-лендинга снят 2026-07 — направление
    // добавлено на сайт, бэклинки leadgid 2024 теперь ведут на тематический хаб.
  },
  build: {
    // Все стили inline в HTML — убирает render-blocking CSS (164ms по GTmetrix).
    // Trade-off: HTML +5-15KB, brotli сжимает до ~1-3KB. Net win.
    inlineStylesheets: 'always',
  },
  image: {
    service: { entrypoint: './tools/journal-image.mjs' },
    domains: ['images.unsplash.com'],
  },
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'viewport',
  },
  markdown: {
    processor: unified({
      remarkPlugins: [remarkNumerals],
      rehypePlugins: [rehypeTableWrap, rehypeFaqAccordion, rehypeCountryRow, rehypeTripServices, rehypeHeadingNobr, rehypeJournal],
    }),
  },
  integrations: [
    // Щит партнёрских ссылок: адреса партнёров прячутся от роботов без JavaScript,
    // каждая tpk.mx-ссылка получает метку страницы (scripts/affiliate-shield.mjs).
    ttAffiliateShield(),
    // Типограф готового сайта (tools/typo-dist.mjs): весь текст страниц после сборки проходит
    // typo() — предлоги, числа, короткие скобки, диапазоны. Правило Никиты 10.09.2026.
    ttTypography(),
    // Одна сборка на машину (scripts/machine-lock.mjs): три перезагрузки ноутбука
    // 04–06.09.2026 от параллельных сборок разных рабочих копий. В CI выключено.
    {
      name: 'tt-build-lock',
      hooks: {
        'astro:build:start': async () => { buildLockRelease = await acquire('build', { label: 'astro build' }); },
        'astro:build:done': async () => { buildLockRelease?.(); },
      },
    },
    mdx(),
    // Partytown снят 30.07.2026. Он был настроен на forward:['ym',…], то есть
    // подменял window.ym пересылкой в Web Worker — а аналитику в воркер намеренно
    // НЕ выносили (Вебвизору нужен DOM, об этом прямо сказано в Layout.astro).
    // Скриптов type="text/partytown" в репозитории не было ни одного, поэтому
    // воркер грузился впустую: 2582 байта инлайна на каждой из 2339 страниц плюс
    // два запроса partytown-sandbox-sw.html за визит. Итог проверки на проде:
    // window.ym не существовал вовсе, а обработчик исходящих ссылок защищён
    // условием `"function" == typeof window.ym` — единственная цель сайта не
    // срабатывала ни разу. Сторож от возврата: тест в content-invariants.spec.ts.
    //
    // astro-compress: минификация HTML/CSS/JS/SVG/JSON на build.
    // -5-15% размер страниц.
    //
    // ⛔ Минификация HTML выключена совсем — решение 19.08.2026 по замеру.
    //
    // 01.08.2026 её отключили только для проверок, а на выкладку оставили: она
    // самая дорогая часть сборки. Сегодня замерено, сколько она даёт НА САМОМ
    // ДЕЛЕ, и картина другая. Сервер отдаёт страницы с gzip (nginx, проверено
    // заголовком ответа), а после gzip разница между сжатым и несжатым HTML —
    // 6,5%: 46 995 против 50 225 байт на статье про Абхазию, 47 611 против
    // 51 138 на главной. Это 3,3 КБ на страницу.
    //
    // Стоит это половины времени сборки: 347 секунд со сжатием против 164 без
    // (два прогона подряд на одной машине). В выкладке сборка занимала 3 минуты
    // 26 секунд из 5 минут 43 секунд общего времени.
    //
    // Итог: 3,3 КБ на странице не стоят трёх минут на каждой выкладке, когда
    // сервер и так жмёт. Это компромисс, а не бесплатный выигрыш: страницы
    // стали на 6,5% тяжелее по сети. Вернуть — поставить HTML: true.
    compress({
      CSS: true,
      HTML: false,
      JavaScript: true,
      SVG: true,
      Image: false,  // изображения уже сжаты через astro:assets (AVIF/WebP)
    }),
    // Broken links checker: фейлит build если ссылка ведёт на несуществующую страницу.
    // На 800 страниц с программными ссылками — критично.
    brokenLinks({
      checkExternalLinks: false,  // не дёргать внешние API при build (slow + flaky)
    }),
    sitemap({
      filter: (page) => !page.includes('/404')
        && !page.includes('/blog/tag/')
        && !page.includes('sitemap-images')
        && !page.includes('/sitemap-news')
        && !page.includes('/og/')
        // юр-страницы noindex (privacy/cookie/terms) — не в sitemap (только индексируемые)
        && !page.includes('/legal/')
        // /my/ — персональный дашборд из localStorage, noindex, не в sitemap
        && !page.includes('/my/')
        // /status/ — служебная панель состояния статей, noindex, не в sitemap
        && !page.includes('/status/')
        // /data/trip/*.json — служебный endpoint для /my/, не HTML-страница
        && !page.includes('/data/trip/')
        // нишевые trips-направления noindex (≈0 трафика) — не в sitemap
        && ![...NICHE_TRIPS].some((s) => page.includes(`/trips/`) && page.endsWith(`/${s}/`))
        // /seasons/[c]/[m]/ — дубль /trips/[m]/[c]/; canonical ведёт на trips,
        // поэтому из sitemap исключаем (только canonical+200). Хаб /seasons/ остаётся.
        && !/\/seasons\/[^/]+\/[^/]+\//.test(page)
        && !CLOSED_TRIPS.has(page)
        // A retired news-topic URL stays reachable but is explicitly noindex.
        && !inactiveNewsTopicUrls.has(page),
      changefreq: 'weekly',
      priority: 0.7,
      // ⛔ Эта дата попадает НЕ на страницы, а в sitemap-index.xml — файл, с
      //    которого поисковик начинает обход. Стояла DATA_DATE (дата проверки
      //    справочных данных), и она не сдвигалась от новых статей блога:
      //    25.08.2026 карта на сервере была свежая, статья в ней с 24.08, а
      //    указатель заявлял 23.08 — Google читал его, решал «нового нет» и
      //    внутрь не заходил («URL неизвестен Google» на прямой запрос).
      //    Берём максимум из всех дат, которые реально попадут в карту.
      lastmod: SITEMAP_INDEX_DATE,
      serialize(item) {
        const url = item.url;
        const свой = направлениеИз(url);
        const lastmod = blogLastmod[url] || newsItemLastmod[url] || newsTopicLastmod[url] || датаСравнения(url)
          || (свой ? датаНаправления(свой.slug, свой.группа) : DATA_DATE);
        const domesticDocuments = свой && DOMESTIC_SLUGS.has(свой.slug) && ['visa', 'packing'].includes(свой.группа);
        const prepChanged = domesticDocuments || isTravelPrepPilot(url);
        item = { ...item, lastmod: prepChanged && TRAVEL_PREP_DATE > lastmod ? TRAVEL_PREP_DATE : lastmod };
        // Лента новостей обновляется ежедневно; месяц — пока он идёт, потом уже никогда.
        if (url === 'https://traveltribe.ru/novosti/') {
          return { ...item, lastmod: newsFeedLastmod || item.lastmod, priority: 0.8, changefreq: 'daily' };
        }
        const m = url.match(/^https:\/\/traveltribe\.ru\/novosti\/(\d{4}-\d{2})\/$/);
        if (m) {
          const текущий = m[1] === currentMonthKey;
          return { ...item, lastmod: newsMonthLastmod[m[1]] || item.lastmod,
                   priority: текущий ? 0.6 : 0.4, changefreq: текущий ? 'daily' : 'yearly' };
        }
        // Homepage and main tools — top priority, daily-ish updates
        if (url === 'https://traveltribe.ru/') {
          return { ...item, priority: 1.0, changefreq: 'daily' };
        }
        if (url === 'https://traveltribe.ru/seasons/' || url === 'https://traveltribe.ru/calculator/' || url === 'https://traveltribe.ru/compare/') {
          return { ...item, priority: 0.9, changefreq: 'weekly' };
        }
        // Blog index and trips — high priority, weekly
        if (url === 'https://traveltribe.ru/blog/' || url === 'https://traveltribe.ru/trips/') {
          return { ...item, priority: 0.8, changefreq: 'weekly' };
        }
        // Individual blog posts — solid priority, monthly
        if (url.startsWith('https://traveltribe.ru/blog/') && !url.includes('/tag/')) {
          return { ...item, priority: 0.7, changefreq: 'monthly' };
        }
        // Tag pages — lower
        if (url.includes('/blog/tag/')) {
          return { ...item, priority: 0.5, changefreq: 'monthly' };
        }
        // /trips/<month>/ — seasonal
        if (url.startsWith('https://traveltribe.ru/trips/')) {
          return { ...item, priority: 0.6, changefreq: 'monthly' };
        }
        // /about/ etc.
        return { ...item, priority: 0.4, changefreq: 'yearly' };
      },
    }),
  ],
});
