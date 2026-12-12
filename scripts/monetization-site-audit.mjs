#!/usr/bin/env node

import { unshieldHtml } from './affiliate-shield.mjs';
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { classifyPage, classifyPartner, isGenericAffiliateUrl, expensiveDestinationSlug, EXPENSIVE_FIRST_OFFERS } from '../src/data/monetization.js';
import { destinationAffiliateUrl } from '../src/data/affiliate.js';
import { auditArticlePlacement, placementProblems } from './article-affiliate-placement.mjs';
import { auditTripServices } from './trip-service-audit.mjs';
import { SEASON_COUNTRY_REDIRECTS } from '../src/data/season-country-redirects.js';
import { parse } from 'parse5';

const coverage = JSON.parse(readFileSync(new URL('../reviews/article-affiliate-coverage.json', import.meta.url), 'utf8')).articles;

const DEEP_LINK_REQUIRED = new Set(['aviasales', 'cherehapa', 'ostrovok', 'yandex_travel', 'airalo']);

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : path.endsWith('.html') ? [path] : [];
  });
}

function pagePath(dist, file) {
  const rel = relative(dist, file).replaceAll('\\', '/');
  if (rel === 'index.html') return '/';
  return rel.endsWith('/index.html') ? `/${rel.slice(0, -'index.html'.length)}` : `/${rel}`;
}

function attr(tag, name) {
  const match = tag.match(new RegExp(`\\b${name}=(?:"([^"]*)"|'([^']*)')`, 'i'));
  return match?.[1] ?? match?.[2] ?? '';
}

// Разбираем query прямо из HTML-атрибута. Не декодируем всю строку в URL:
// такая цепочка превращает &amp;amp; в управляющий &, что CodeQL справедливо
// считает double-unescape. Здесь HTML-разделители только отделяют пары.
function queryParam(href, wanted) {
  const query = href.includes('?') ? href.slice(href.indexOf('?') + 1) : '';
  for (const pair of query.split(/(?:&amp;|&#x26;|&#38;|&)/i)) {
    const separator = pair.indexOf('=');
    const rawKey = separator === -1 ? pair : pair.slice(0, separator);
    if (decodeURIComponent(rawKey) !== wanted) continue;
    const rawValue = separator === -1 ? '' : pair.slice(separator + 1);
    try { return decodeURIComponent(rawValue.replace(/\+/g, ' ')); } catch { return ''; }
  }
  return '';
}

function isGenericBuiltHref(href, partner) {
  const target = queryParam(href, 'u') || queryParam(href, 'redirect');
  let targetUrl = null;
  try { targetUrl = target ? new URL(target) : null; } catch { return true; }
  const path = targetUrl?.pathname.replace(/\/+$/, '') ?? '';
  if (partner === 'aviasales') return !targetUrl || !targetUrl.pathname.includes('/search/');
  if (partner === 'cherehapa') return !targetUrl || !(targetUrl.searchParams.get('countries[0]') || targetUrl.searchParams.get('countryGroups[0]'));
  if (partner === 'ostrovok') return !targetUrl || path === '' || path === '/hotel';
  if (partner === 'yandex_travel') return !targetUrl || path === '' || path === '/hotels';
  if (partner === 'airalo') return !targetUrl || !/\/ru\/[a-z0-9-]+-esim$/i.test(path);
  return false;
}

function hasAttribution(href, partner) {
  if (partner === 'airalo') return /^546042_[a-z0-9_]+$/i.test(queryParam(href, 'sharedID'));
  return !!queryParam(href, 'sub_id');
}

// Only the explicit legacy route map may replace a content page with a redirect.
// A noindex/refresh tag alone never exempts a normal page from the money contract.
function validSeasonRedirect(html, target, dist) {
  const tags=[];
  const walk=node=>{if(node.tagName)tags.push(node);for(const child of node.childNodes || [])walk(child);};
  walk(parse(html));
  const value=(node,name)=>node.attrs?.find(a=>a.name===name)?.value;
  const metas=tags.filter(n=>n.tagName==='meta');
  const refresh=metas.filter(n=>value(n,'http-equiv')?.toLowerCase()==='refresh');
  const canonical=tags.filter(n=>n.tagName==='link' && value(n,'rel')==='canonical');
  return refresh.length===1 && value(refresh[0],'content')===`0;url=${target}`
    && canonical.length===1 && value(canonical[0],'href')===`https://traveltribe.ru${target}`
    && metas.some(n=>value(n,'name')==='robots' && value(n,'content')?.split(/[\s,]+/).includes('noindex'))
    && existsSync(join(dist,target.slice(1),'index.html'));
}

export function auditMonetization(dist, articleCoverage = coverage) {
  const pages = [];
  const links = [];
  const errors = [];
  const warnings = [];

  for (const file of walk(dist)) {
    const path = pagePath(dist, file);
    const info = classifyPage(path);
    const rendered = readFileSync(file, 'utf8');
    // Скрипт переходов ставит href через setAttribute. В таком адресе &#x26;
    // становится началом фрагмента, даже когда разбор HTML нашёл sub_id и u.
    for (const [, encoded] of rendered.matchAll(/\bdata-go=\\?"([A-Za-z0-9+/=]+)\\?"/g)) {
      const url = Buffer.from(encoded, 'base64').toString('utf8');
      if (/&(?:amp|AMP|#0*38|#[xX]0*26);[a-z0-9_-]+=/i.test(url)) {
        errors.push(`${path}: в data-go остался HTML-разделитель параметров ссылки`);
      }
    }
    const html = unshieldHtml(rendered);
    const redirectTarget=SEASON_COUNTRY_REDIRECTS[path.replace(/\/$/, '')];
    const isRedirect=Boolean(redirectTarget && validSeasonRedirect(html,redirectTarget,dist));
    if (redirectTarget && !isRedirect) errors.push(`${path}: некорректная переадресация на ${redirectTarget}`);
    const body = html.match(/<body\b[^>]*>/i)?.[0] || '';
    const destination = attr(body, 'data-destination') || info.destination;
    const pageLinks = [];

    for (const match of html.matchAll(/<a\b[^>]*\bhref=(?:"[^"]*"|'[^']*')[^>]*>/gi)) {
      const tag = match[0];
      const href = attr(tag, 'href');
      if (/(?:^|\b)(?:youtravel\.me|travelme\.g2afse\.com|platipomiru\.com)(?=[/:?#&"']|$)/i.test(href)) {
        errors.push(`${path}: ссылка на снятую программу`);
        continue;
      }
      const partner = classifyPartner(href);
      if (!partner) continue;
      const relValue = attr(tag, 'rel').split(/\s+/).filter(Boolean);
      const linkDestination = /\bdata-destination=/.test(tag) ? attr(tag,'data-destination') : destination;
      const record = { path, ...partner, href, destination:linkDestination, placement:attr(tag,'data-placement') || 'body', generic: isGenericBuiltHref(href, partner.partner) };
      pageLinks.push(record);
      links.push(record);

      // ⛔ Метка страницы, севшая в адрес партнёра вместо города: аргумент встал не
      //    в тот слот вызова. 09.09.2026 на /oman/ кнопка «Смотреть отели в Маскате»
      //    вела на ostrovok.ru/hotel/oman/hub_oman_stay/ — живой 404. Аудит молчал:
      //    он проверяет, что адрес НЕ общий, но не что такая страница существует.
      //    У партнёров нет городов с такими именами, поэтому проверка офлайн и точная.
      const target = queryParam(href, 'u');
      if (target) {
        let targetPath = '';
        try { targetPath = new URL(target).pathname; } catch { targetPath = ''; }
        if (/(?:^|\/)(?:hub|blog|trips|packing|visa|seasons)_[a-z0-9_]+(?:\/|$)/i.test(targetPath)) {
          errors.push(`${path}: у ${partner.partner} метка страницы попала в адрес вместо города — ${targetPath}`);
        }
      }

      if (!relValue.includes('sponsored')) errors.push(`${path}: ${partner.partner} без rel=sponsored`);
      if (!hasAttribution(href, partner.partner)) errors.push(`${path}: ${partner.partner} без постраничной метки`);
      if (linkDestination && attr(tag,'data-generic-fallback') !== '1' && DEEP_LINK_REQUIRED.has(partner.partner) && record.generic) {
        const clientDeepLink = destinationAffiliateUrl(partner.partner, linkDestination, 'audit');
        if (clientDeepLink && !isGenericAffiliateUrl(clientDeepLink, partner.partner)) {
          record.deepenedByContract = true;
        } else if (info.type === 'blog_article') {
          warnings.push(`${path}: у ${partner.partner} нет проверенного диплинка для ${destination}; оставлен общий fallback`);
        } else {
          errors.push(`${path}: ${partner.partner} ведёт в общий каталог при известном направлении ${destination}`);
        }
      }
    }

    // ⛔ Мёртвая денежная кнопка: <a rel="sponsored"> вообще без адреса. Регулярка
    //    выше её не видит — она требует href, — поэтому кнопка выпадает из счёта
    //    ссылок, и аудит честно рапортует «0 ошибок», пока главная кнопка страницы
    //    не кликается. 09.09.2026: на /oman/ обе кнопки билетов были такими
    //    (`href={x.href}` при строковом x — Astro молча выбрасывает атрибут со
    //    значением undefined), а аудит, инварианты и визуальный прогон промолчали.
    for (const match of html.matchAll(/<a\b(?![^>]*\bhref=)[^>]*>([^<]{0,60})/gi)) {
      const rel = attr(match[0], 'rel').split(/\s+/).filter(Boolean);
      if (!rel.includes('sponsored')) continue;
      const label = match[1].replace(/\s+/g, ' ').trim().slice(0, 40) || 'без текста';
      errors.push(`${path}: денежная кнопка «${label}» без адреса — ссылка не кликается`);
    }

    // Дорогое направление: первой денежной ссылкой идёт дорога или тур, а не полис.
    // Порядок берём в порядке разметки страницы, поэтому липкая панель и шапка тоже считаются.
    if (expensiveDestinationSlug(path) && pageLinks.length && !EXPENSIVE_FIRST_OFFERS.has(pageLinks[0].offer)) {
      errors.push(`${path}: дорогое направление, но первой денежной ссылкой идёт ${pageLinks[0].offer} (${pageLinks[0].partner}); первой должна быть дорога или тур`);
    }
    if (expensiveDestinationSlug(path) && !pageLinks.some((link) => EXPENSIVE_FIRST_OFFERS.has(link.offer))) {
      errors.push(`${path}: дорогое направление без ссылки на дорогу или тур`);
    }

    const planning=isRedirect ? {errors:[],eligible:false,blocks:0,redirectTarget} : auditTripServices(html,path);
    errors.push(...planning.errors.map(e=>`${path}: ${e}`));
    if (info.intent === 'none' && pageLinks.some(link=>!planning.eligible || link.placement!=='planning')) errors.push(`${path}: intent=none, но партнёрские ссылки прерывают справочный ответ`);
    if (info.intent === 'high' && !pageLinks.length) warnings.push(`${path}: высокий intent без партнёрского следующего шага`);
    let placement;
    if (info.type === 'blog_article' && info.intent !== 'none') {
      placement = auditArticlePlacement(html);
      const slug = path.split('/')[2];
      const rule = articleCoverage[slug];
      if (!Object.hasOwn(articleCoverage, slug) || !rule || !Array.isArray(rule.requiredSections) || !rule.requiredSections.every(heading => typeof heading === 'string' && heading.trim())) {
        errors.push(`${path}: нет редакционной карты requiredSections в реестре покрытия`);
      } else if (!rule.requiredSections.length && !(typeof rule.coverageReason === 'string' && rule.coverageReason.trim().length >= 20)) {
        errors.push(`${path}: пустая карта разделов без объяснения coverageReason`);
      }
      errors.push(...placementProblems(placement, rule).map(problem => `${path}: ${problem}`));
    }
    pages.push({ path, ...info, ...(isRedirect ? {type:'redirect',intent:'none'} : {}), destination, affiliateLinks: pageLinks.length, planning, ...(placement ? { placement } : {}) });
  }
  return { pages, links, errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}

export function renderAudit(result) {
  const counts = result.pages.reduce((map, page) => map.set(page.type, (map.get(page.type) || 0) + 1), new Map());
  const linkCounts = result.links.reduce((map, link) => map.set(link.partner, (map.get(link.partner) || 0) + 1), new Map());
  return `# Sitewide-аудит монетизации TravelTribe\n\n`
    + `- HTML-страниц: **${result.pages.length}**\n`
    + `- Партнёрских ссылок: **${result.links.length}**\n`
    + `- Блокирующих нарушений: **${result.errors.length}**\n`
    + `- Страниц высокого intent без следующего шага: **${result.warnings.length}**\n\n`
    + `## Покрытие типов\n\n${[...counts].sort((a, b) => b[1] - a[1]).map(([name, value]) => `- ${name}: ${value}`).join('\n')}\n\n`
    + `## Партнёры\n\n${[...linkCounts].sort((a, b) => b[1] - a[1]).map(([name, value]) => `- ${name}: ${value}`).join('\n')}\n\n`
    + `## Блокирующие нарушения\n\n${result.errors.length ? result.errors.map((item) => `- ${item}`).join('\n') : 'Не найдены.'}\n\n`
    + `## Контекстные ссылки в статьях\n\n| URL | В теле | Первый переход, % текста |\n|---|---:|---:|\n${result.pages.filter(p => p.placement).map(p => `| ${p.path} | ${p.placement.bodyLinks} | ${p.placement.firstLinkPercent ?? 'нет'} |`).join('\n')}\n\n`
    + `## Очередь высокого intent\n\n${result.warnings.length ? result.warnings.map((item) => `- ${item}`).join('\n') : 'Пусто.'}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  const dist = resolve(process.argv[2] || 'dist');
  const outputIndex = process.argv.indexOf('--output');
  const result = auditMonetization(dist);
  const report = renderAudit(result);
  if (outputIndex !== -1 && process.argv[outputIndex + 1]) writeFileSync(resolve(process.argv[outputIndex + 1]), report);
  console.log(`монетизация: страниц ${result.pages.length}, ссылок ${result.links.length}, ошибок ${result.errors.length}, предупреждений ${result.warnings.length}`);
  if (result.errors.length) {
    console.error(result.errors.slice(0, 30).map((item) => `- ${item}`).join('\n'));
    process.exitCode = 1;
  }
}
