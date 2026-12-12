import { test, expect } from './browser-fixture';

const routes = ['/', '/turkey/', '/blog/novyy-god-vietnam-2027/', '/seasons/', '/calculator/'];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('tt_consent', 'denied'));
});

for (const path of routes) {
  test('Дневник. Видимый текст и партнёрские адреса ' + path, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('html')).toHaveAttribute('data-journal', /.+/);
    await expect(page.locator('main h1')).toHaveCount(1);
    await expect(page.locator('.sw-head.over')).toHaveCount(path === '/' ? 1 : 0);
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(244, 245, 247)');
    await page.evaluate(() => document.fonts.ready);
    const results = await page.evaluate(() => {
      const brand = document.querySelector('.sw-head .wm')!.getBoundingClientRect();
      const menu = document.querySelector('#navmenu')!.getBoundingClientRect();
      const collision = menu.width > 0 && menu.height > 0 && brand.right > menu.left && menu.bottom > brand.top && menu.top < brand.bottom;
      const bad: string[] = [];
      const links = Array.from(document.links).filter(a => a.hostname.endsWith('.tpk.mx'));
      const visible = [document.body.innerText, ...Array.from(document.querySelectorAll('[title],[aria-label],[alt]')).flatMap(
        x => ['title','aria-label','alt'].map(a => x.getAttribute(a) || ''))].join('\n');
      if (/\berid\b/i.test(visible)) bad.push('видимое имя параметра');
      for (const a of links) {
        const erid = new URL(a.href).searchParams.get('erid');
        if (!erid || visible.includes(erid)) bad.push('ошибка идентификатора');
        if (!a.relList.contains('sponsored') || !a.relList.contains('noopener') || a.target !== '_blank') bad.push('атрибуты перехода');
      }
      return { links: links.length, bad, collision, overflow: document.documentElement.scrollWidth > innerWidth, captions: document.querySelectorAll('figure:has(img) figcaption').length };
    });
    expect(results.links).toBeGreaterThan(0);
    expect(results.collision).toBe(false);
    expect(results.bad).toEqual([]);
    expect(results.overflow).toBe(false);
    expect(results.captions).toBe(0);
    if (path === '/turkey/' || path === '/seasons/') {
      const offer = page.locator('.tp-cta .tp-cta-btn');
      await expect(offer).toHaveCount(1);
      await expect(offer.locator('span')).toHaveCSS('color', 'rgb(29, 64, 174)');
      await expect(offer).toHaveCSS('text-decoration-line','underline');
    }
    await expect(page.locator('.trip-services-row dd > p')).toHaveCount(0);
    expect(await page.locator('.trip-context p').evaluateAll(paragraphs => paragraphs.every(
      p => p.textContent?.trim() === p.querySelector('a')?.textContent?.trim()
    ))).toBe(true);
  });
}

test('Дневник. Сезоны — поиск, выбор, открытие месяца и сброс', async ({page}) => {
  await page.goto('/seasons/');
  await expect(page.locator('#cellPanel')).toBeHidden();
  await page.locator('#seasonsSearch').fill('турция');
  const month = page.locator('.month-btn[data-month="5"]');
  await month.click();
  await expect(month).toHaveAttribute('aria-pressed','true');
  const row = page.locator('#tbody tr[data-slug="turkey"]').first();
  await expect(row).toBeVisible();
  const cell = row.locator('td[data-month="5"]');
  await expect(cell).toHaveClass(/col-highlight/);
  await cell.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#panelTitle')).toContainText('июне');
  await expect(page.locator('#panelAviasales')).toHaveAttribute('href',/[?&]erid=/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#cellPanel')).not.toHaveClass(/is-open/);
  await page.locator('#seasonsSearch').fill('абвгдежз');
  await expect(page.locator('#emptyState')).toBeVisible();
  await page.locator('#resetBtn').click();
  await expect(page.locator('#emptyState')).not.toBeVisible();
  await expect(month).toHaveAttribute('aria-pressed','false');
});

test('Дневник. Изменение бюджета, ошибка суммы и исправление', async ({page}) => {
  await page.goto('/calculator/');
  await page.locator('#daysUp').click();
  await expect(page.locator('#calcDaysDisplay')).toHaveText('8');
  const field = page.locator('#personalCosts [data-money]:enabled').first();
  await field.fill('-12');
  await expect(field).toHaveAttribute('aria-invalid','true');
  await expect(page.locator('#costError')).toBeVisible();
  await field.fill('1234');
  await expect(page.locator('#costError')).toBeHidden();
  await page.locator('[data-cur="usd"]').click();
  await expect(page.locator('[data-cur="usd"]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.tc-hero-amount')).toContainText('$');
});

test('Дневник. Карта Турции сохраняет точки и координаты без внешней сети', async ({page}) => {
  await page.route('https://unpkg.com/**',r=>r.abort());
  await page.route('https://tile.openstreetmap.org/**',r=>r.abort());
  await page.goto('/turkey/');
  const map = page.locator('.cm-map');
  await map.scrollIntoViewIfNeeded();
  await expect(map.locator('.cm-pin')).toHaveCount(7);
  await expect(page.locator('.cm-tile-status')).toBeVisible();
  await expect(page.locator('.cm-list .cm-item')).toHaveCount(7);
  await expect(page.locator('.cm-list a[href*="maps"]')).toHaveCount(14);
  await expect(map.locator('.leaflet-tile-pane')).toHaveCSS('filter', 'grayscale(1) contrast(1.06)');
  await expect(map.locator('.leaflet-marker-pane')).toHaveCSS('filter', 'none');
  await map.locator('.cm-pin').first().click();
  await expect(map.locator('.leaflet-popup-content')).toBeVisible();
});

test('Дневник. Печать статьи скрывает интерфейс и сохраняет пометку и снимки', async ({page}) => {
  await page.goto('/blog/novyy-god-vietnam-2027/');
  // Состояние первого визита, когда читатель ещё не закрыл уведомление.
  const consent = page.locator('#cookie-consent');
  await consent.evaluate(el => { el.hidden = false; document.body.style.paddingBottom = (el.offsetHeight + 16) + "px" });
  await expect(consent).toBeVisible();
  await page.emulateMedia({media:'print'});
  await expect(consent).toBeHidden();
  await expect(page.locator('body')).toHaveCSS('padding-bottom', '0px');
  await expect(page.locator('.sw-head')).toBeHidden();
  await expect(page.locator('.trip-services')).toBeHidden();
  await expect(page.locator('.paper-grain')).toBeHidden();
  await expect(page.locator('.taped-note')).toBeVisible();
  await expect(page.locator('.polaroid')).toHaveCSS('transform','none');
  await expect(page.locator('article img')).toHaveCount(9);
  await expect(page.locator('article img').last()).toBeVisible();
});

test('Дневник. Сумма бюджета и знак рубля набраны PT Mono 400', async ({page,browserName}) => {
  await page.goto('/calculator/');
  const amount=page.locator('.tc-hero-amount');
  await expect(amount).toContainText('₽');
  await expect(amount).toHaveCSS('font-weight','400');
  await page.evaluate(()=>document.fonts.ready);
  await expect.poll(()=>page.evaluate(()=>Array.from(document.fonts).some(face =>
    face.family.replace(/["']/g,'')==='PT Mono' && /^U\+20BD(?:-20BD)?$/i.test(face.unicodeRange) && face.status==='loaded'
  ))).toBe(true);
  if (browserName === 'chromium') {
    // Проверяем реальные глифы, а не только запрошенное семейство в CSS.
    const session=await page.context().newCDPSession(page);
    try {
      await session.send('DOM.enable');
      await session.send('CSS.enable');
      const {root}=await session.send('DOM.getDocument');
      const {nodeId}=await session.send('DOM.querySelector',{nodeId:root.nodeId,selector:'.tc-hero-amount'});
      const {fonts}=await session.send('CSS.getPlatformFontsForNode',{nodeId});
      expect([...new Set(fonts.map(f=>f.postScriptName))]).toEqual(['PTMono-Regular']);
    } finally { await session.detach(); }
  }
});
