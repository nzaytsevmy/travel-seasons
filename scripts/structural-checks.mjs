// Структурные проверки страницы: ловят ПОСЛЕДСТВИЕ, а не наличие — вылет по ширине, битые
// картинки, мусорные токены в тексте, отсутствие H1, месяц в ссылке на билет. Общая логика
// для теста в Content Gate (изменённые страницы на preview) и для живой проверки после
// выкладки (scripts/live-check.mjs). К текущей дате не обращается: ожидаемый месяц берётся
// из адреса страницы — иначе проверка повторит ту самую ошибку, которую должна ловить.
import { isStaticResponse, requiresFooter, staticProblems } from './release-static.mjs';
import { hasHeaderNoindex, hasNoindex } from './lib/search-indexability.mjs';

export const WIDTHS = [402, 768, 1024, 1280];
// Потолок страниц за прогон: слияние тегов в полусотне статей не должно превращать гейт в часовой прогон.
export const MAX_PAGES = 12;
const MONTHS = {
  january: '01', february: '02', march: '03', april: '04', may: '05', june: '06',
  july: '07', august: '08', september: '09', october: '10', november: '11', december: '12',
};

export function contentFileToUrl(rel) {
  let m = rel.match(/^src\/content\/blog\/([a-z0-9-]+)\.mdx?$/);
  if (m) return `/blog/${m[1]}/`;
  m = rel.match(/^src\/content\/news\/([a-z0-9-]+)\.md$/);
  if (m) return `/novosti/${m[1]}/`;
  return null;
}

export function expectedMonthCode(url) {
  const parts = new URL(url, 'https://traveltribe.ru').pathname.split('/').filter(Boolean);
  if (parts[0] === 'packing' && parts.length === 3 && MONTHS[parts[2]]) return MONTHS[parts[2]];
  if (parts[0] === 'trips' && parts.length === 3 && MONTHS[parts[1]]) return MONTHS[parts[1]];
  return null;
}

export function monthCodesInLinks(hrefs) {
  const codes = new Set();
  for (const href of hrefs) {
    let decoded = href;
    try { decoded = decodeURIComponent(decoded); } catch { /* оставляем как есть */ }
    try { decoded = decodeURIComponent(decoded); } catch { /* второй слой кодирования не обязателен */ }
    // Формат адреса поиска: {откуда}{день}{месяц}{куда}1 — день не зашиваем, иначе смена дня
    // в коде ссылок молча выключит проверку.
    for (const m of decoded.matchAll(/search\/[A-Z]{3}\d{2}(\d{2})[A-Z]{3}1/g)) codes.add(m[1]);
  }
  return [...codes];
}

// Выполняется в браузере и на preview, и после выпуска. В пределах экрана
// могут уместиться и оторванная от значения подпись, и лишние маркеры.
export function articleTableProblems() {
  const problems = [];
  const visible = s => s.display !== 'none' && s.visibility === 'visible' &&
    s.content !== 'none' && s.content !== 'normal';
  const tables = document.querySelectorAll('main.post-page .prose table');
  for (const [index, table] of tables.entries()) {
    // У календаря сезонов и цен перелётов собственная разметка.
    if (table.matches('figure.st > table, table.live-table')) continue;
    const faults = new Set();
    const wrap = table.parentElement;
    if (!wrap.classList.contains('table-wrap')) faults.add('нет обёртки таблицы');
    const heading = table.tHead?.rows[0]?.cells[0]?.textContent.trim();
    if (wrap.scrollWidth > wrap.clientWidth + 1) faults.add('таблица прокручивается по горизонтали');
    const rows = table.querySelectorAll(':scope > tbody > tr');
    if (!rows.length) faults.add('нет строк с данными');
    for (const row of rows) {
      const bounds = row.getBoundingClientRect();
      let bottom = bounds.top;
      for (const [i, cell] of Array.from(row.cells).entries()) {
        const box = cell.getBoundingClientRect();
        const style = getComputedStyle(cell);
        const label = getComputedStyle(cell, '::before');
        if (visible(getComputedStyle(cell, '::after'))) faults.add('лишний маркер');
        if (!box.height || box.width < bounds.width - 1 || box.left < bounds.left - 1 ||
            box.right > bounds.right + 1 || cell.scrollWidth > cell.clientWidth + 1) {
          faults.add('ячейка выходит за границы или не занимает строку');
        }
        if (i && (box.top < bottom - 1 || box.top - bottom > parseFloat(style.lineHeight) / 4)) {
          faults.add('нарушен интервал между полями');
        }
        bottom = box.bottom;
        if (!i) {
          const first = row === rows[0] && Boolean(heading);
          if (first && (!visible(label) || !cell.dataset.label?.trim())) faults.add('нет заголовка первого столбца');
          if ((!first && visible(label)) || parseFloat(style.paddingLeft) > 1) faults.add('название строки сдвинуто или продублировано');
          continue;
        }
        if (!cell.dataset.label?.trim() || !visible(label) || label.content === '""') faults.add('нет подписи поля');
        if (![label.textAlign, style.textAlign].every(a => a === 'left' || a === 'start')) {
          faults.add('подпись или значение смещены вправо');
        }
      }
    }
    for (const fault of faults) problems.push('Таблица ' + (index + 1) + ': ' + fault);
  }
  return problems;
}

export async function checkPageStructure(page, url, width, { live = false } = {}) {
  const findings = [];
  await page.setViewportSize({ width, height: 900 });
  const path = new URL(url, 'https://traveltribe.ru').pathname;
  if (isStaticResponse(path)) {
    const res = await page.request.get(url, { maxRedirects: 0 });
    try {
      return staticProblems(path, { status:res.status(), body:await res.text(),
        location:res.headers().location, origin:new URL(res.url()).origin });
    } finally { await res.dispose(); }
  }
  const response = await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  const notFound = path === '/404.html' && response?.status() === 404;
  if (!response || (response.status() >= 400 && !notFound)) {
    findings.push(`HTTP ${response ? response.status() : 'нет ответа'}`);
    return findings;
  }
  if (live) {
    const headers = await response.headersArray();
    const type = headers.find(header => header.name.toLowerCase() === 'content-type')?.value;
    if (!notFound && response.status() !== 200) findings.push(`Expected HTTP 200, got ${response.status()}`);
    if (!/^text\/html(?:\s*;|$)/i.test(type || '')) findings.push(`Expected HTML, got ${type || 'no Content-Type'}`);
    if (hasHeaderNoindex(headers)) {
      const directives = await page.locator('head meta[name="robots" i], head meta[name="googlebot" i]')
        .evaluateAll(tags => tags.map(tag => tag.content));
      if (!directives.some(hasNoindex)) findings.push('Unexpected X-Robots-Tag noindex for Googlebot');
    }
    if (findings.length) return findings;
  }
  if (requiresFooter(path) && !(await page.locator('footer.site-footer').last().isVisible())) {
    findings.push('Нет видимого подвала');
  }
  // Прокрутка до низа: ленивые картинки должны загрузиться, иначе битую не отличить от неначатой.
  await page.evaluate(async () => {
    const step = Math.max(400, window.innerHeight);
    for (let y = 0; y < document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForLoadState('networkidle');
  // Lazy images in horizontal galleries can be outside the vertical
  // scroll path. Ask for each image, including the last frame, and await
  // a successful decode. Remote base tiles are distinct from editorial photos.
  const failed = await page.evaluate(async () => {
    const images = [...document.images].filter(el => !el.closest('.leaflet-tile-pane'));
    const bad = [];
    await Promise.all(images.map(async img => {
      img.loading = 'eager';
      let timer;
      try {
        await Promise.race([img.decode(), new Promise((_,reject) => {
          timer = setTimeout(() => reject(new Error('decode timeout')), 15000);
        })]);
        if (!img.complete || !img.naturalWidth) throw new Error('incomplete');
      } catch {
        bad.push((img.currentSrc || img.src || 'missing src').slice(0,160));
      } finally { clearTimeout(timer); }
    }));
    return bad;
  });
  for (const src of failed) findings.push('Не удалось декодировать изображение ' + src);
  if (width < 768 && path.startsWith('/blog/')) {
    findings.push(...await page.evaluate(articleTableProblems));
  }
  const r = await page.evaluate(() => {
    const out = { overflow: null, brokenImages: [], junk: [], h1: 0, internalLinks: 0, moneyLinks: [] };
    const w = document.documentElement.clientWidth;
    // У сайта html и body стоят с overflow-x: clip — documentElement.scrollWidth при этом схлопывается
    // до ширины окна и вылета не показывает никогда. body.scrollWidth вылет видит (проверено 03.09.2026).
    const wide = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
    if (wide > w + 1) {
      let worst = null;
      for (const el of document.querySelectorAll('body *')) {
        const rect = el.getBoundingClientRect();
        if (rect.right > w + 1 && rect.width > 0 && rect.height > 0 && (!worst || rect.right > worst.right)) {
          const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
          worst = { right: Math.round(rect.right), tag: el.tagName.toLowerCase(), cls };
        }
      }
      out.overflow = { scrollWidth: wide, clientWidth: w, worst };
    }
    for (const img of document.images) {
      const src = img.currentSrc || img.src || '';   // currentSrc покрывает картинки только со srcset
      if (!src || src.startsWith('data:')) continue;
      if (img.complete && img.naturalWidth === 0) out.brokenImages.push(src.replace(location.origin, '').slice(0, 120));
    }
    const text = document.body.innerText || '';
    for (const token of ['undefined', '[object Object]', 'NaN']) {
      const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(^|[\\s>(«"])${escaped}($|[\\s<)».,!?:;"])`).test(text)) out.junk.push(token);
    }
    out.h1 = [...document.querySelectorAll('h1')].filter((h) => h.getClientRects().length > 0).length;
    out.internalLinks = document.querySelectorAll('a[href^="/"], a[href*="traveltribe.ru/"]').length;
    out.moneyLinks = [...document.querySelectorAll('a[href]')].map((a) => a.href).filter((h) => /tpk\.mx|aviasales/.test(h));
    return out;
  });
  if (r.overflow) {
    const worst = r.overflow.worst ? ` (${r.overflow.worst.tag}${r.overflow.worst.cls ? '.' + r.overflow.worst.cls : ''} до ${r.overflow.worst.right}px)` : '';
    findings.push(`вылет по ширине на ${width}px: scrollWidth ${r.overflow.scrollWidth} > ${r.overflow.clientWidth}${worst}`);
  }
  for (const src of r.brokenImages) findings.push(`битая картинка: ${src}`);
  for (const token of r.junk) findings.push(`мусорный токен в тексте: ${token}`);
  if (r.h1 === 0) findings.push('нет видимого H1');
  if (r.internalLinks === 0) findings.push('нет ни одной внутренней ссылки');
  const expected = expectedMonthCode(url);
  if (expected) {
    for (const code of monthCodesInLinks(r.moneyLinks)) {
      if (code !== expected) findings.push(`ссылка на билет ведёт в месяц ${code}, страница про ${expected}`);
    }
  }
  return findings;
}
