import { test, expect } from './browser-fixture';
import sharp from 'sharp';

/**
 * Первый экран главной.
 *
 * ⛔ Зачем отдельно. Главная помечена в визуальном прогоне как изменчивая
 *    (там живая выдача направлений и месяц), и пиксельный снимок для неё не
 *    делается ВОВСЕ. То есть первый экран не охраняет ничто: 27.08.2026 он был
 *    переделан целиком — вместо текста на светлом листе появился кадр во весь
 *    экран, — и все 431 проверка остались зелёными.
 *
 *    Кадр под текстом ломается иначе, чем обычная вёрстка: он может не
 *    загрузиться, может перекрыть шапку, может стать светлым ровно там, где
 *    стоит белая строка. Поэтому здесь меряем не пиксели, а четыре вещи,
 *    каждая из которых уже случалась в этой правке.
 */

test.beforeEach(({}, testInfo) => {
  test.skip(!['chromium-desktop', 'webkit-mobile'].includes(testInfo.project.name),
    'первый экран смотрим на настольном и телефонном движке');
});

test('1. кадр на первом экране есть и он загрузился', async ({ page }) => {
  await page.goto('/');
  const кадр = page.locator('.manifest .hero-ph');
  await expect(кадр).toBeVisible();
  const м = await кадр.evaluate((e: HTMLImageElement) => ({
    ширина_файла: e.naturalWidth,
    ширина: Math.round(e.getBoundingClientRect().width),
    высота: Math.round(e.getBoundingClientRect().height),
  }));
  expect(м.ширина_файла, 'кадр не загрузился — файл пустой').toBeGreaterThan(300);
  expect(м.ширина, 'кадр не во всю ширину').toBeGreaterThan(340);
  expect(м.высота, 'кадр слишком низкий для первого экрана').toBeGreaterThan(300);
  const src = await кадр.evaluate((e: HTMLImageElement) => e.currentSrc);
  const response = await page.request.get(src);
  expect(response.ok()).toBe(true);
  const metadata = await sharp(await response.body()).metadata();
  expect(metadata.height!, 'файл достаточно чёткий для вертикального кадрирования').toBeGreaterThanOrEqual(м.высота);

});

test('2. шапка видна поверх кадра, а не под ним', async ({ page }) => {
  // ⛔ Кадр дважды накрывал шапку целиком: первый раз из-за отрицательного
  //    отступа, второй — из-за собственного слоя наложения у блока.
  await page.goto('/');
  const марка = page.locator('.sw-head .wm');
  await expect(марка).toBeVisible();
  const м = await page.evaluate(() => {
    const wm = document.querySelector('.sw-head .wm')!.getBoundingClientRect();
    const точка = document.elementFromPoint(
      Math.round(wm.x + wm.width / 2), Math.round(wm.y + wm.height / 2));
    return { сверху: Math.round(wm.top), перекрыта: !точка?.closest('.sw-head') };
  });
  expect(м.сверху, 'марка ушла за верх экрана').toBeGreaterThanOrEqual(0);
  expect(м.сверху, 'марка уехала слишком низко').toBeLessThan(120);
  expect(м.перекрыта, 'марку перекрыл кадр — по ней нельзя попасть').toBe(false);
});

test('3. текст поверх кадра читается по контрасту', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('tt_consent', 'denied'));
  await page.goto('/');
  await page.locator('.manifest .hero-ph').evaluate((img: HTMLImageElement) => img.decode());
  await page.evaluate(() => document.fonts.ready);
  // Считаем фон каждой строки, без ограничения площади первого элемента.
  const selector = '.sw-head .wm, .sw-head #navmenu > ul > li > a, .sw-head #navmenu > ul > li > details > summary, .manifest .h1, .manifest .sub, .manifest .vi-l';
  const geometry = await page.locator(selector).evaluateAll(nodes => nodes.flatMap(node => {
    if (!node.getClientRects().length) return [];
    const result = [];
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode;
      if (!text.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      const color = getComputedStyle(text.parentElement!).color;
      for (const rect of range.getClientRects()) {
        if (rect.width && rect.height) result.push({ x: rect.x, y: rect.y,
          width: rect.width, height: rect.height, color, label: text.textContent });
      }
    }
    return result;
  }));
  expect(geometry.length).toBeGreaterThanOrEqual(10);
  const hidden = await page.addStyleTag({ content: selector + ' { visibility:hidden!important }' });
  try {
    const shot = await page.screenshot({ scale: 'css', animations: 'disabled' });
    for (const line of geometry) {
      const left = Math.max(0, Math.floor(line.x));
      const top = Math.max(0, Math.floor(line.y));
      const area = { left, top, width: Math.ceil(line.x + line.width) - left, height: Math.ceil(line.y + line.height) - top };
      const sample = await sharp(shot).extract(area).png().toBuffer();
      expect(await худшийКонтраст(sample, line.color), line.label).toBeGreaterThanOrEqual(4.5);
    }
  } finally { await hidden.evaluate(el => el.remove()); }
});

test('4. первый экран не даёт сдвига разметки', async ({ page }) => {
  // Кадр во весь экран — первый подозреваемый в сдвиге: если у него нет
  // заданного места, страница дёргается в момент загрузки.
  await page.goto('/', { waitUntil: 'load' });
  const сдвиг = await page.evaluate(() => new Promise<number>((res) => {
    let сумма = 0;
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as any[]) if (!e.hadRecentInput) сумма += e.value;
    }).observe({ type: 'layout-shift', buffered: true });
    setTimeout(() => res(+сумма.toFixed(4)), 2500);
  }));
  expect(сдвиг, 'первый экран дёргает страницу при загрузке').toBeLessThan(0.1);
});

test('5. на телефоне первый экран не уезжает вбок', async ({ page }) => {
  for (const w of [360, 402, 768, 1024, 1280]) {
    await page.setViewportSize({ width: w, height: 850 });
    await page.goto('/');
    await page.waitForTimeout(400);
    const м = await page.evaluate(() => ({
      вбок: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      портрет: Math.round(document.querySelector('.me-ph')?.getBoundingClientRect().width || 0),
    }));
    expect(м.вбок, `ширина ${w}: страница уехала вбок`).toBe(false);
    expect(м.портрет, `ширина ${w}: портрет автора пропал`).toBeGreaterThanOrEqual(32);
  }
});

/** Худший (самый светлый) участок фона против цвета текста — по формуле WCAG. */
async function худшийКонтраст(png: Buffer, цветТекста: string): Promise<number> {
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  const к = info.channels;
  const текст = яркость(разобратьЦвет(цветТекста));
  let худший = 21;
  for (let i = 0; i + к <= data.length; i += к) {
    const c = контраст(яркость([data[i], data[i + 1], data[i + 2]]), текст);
    if (c < худший) худший = c;
  }
  return худший;
}

function яркость([r, g, b]: number[]): number {
  const f = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function контраст(a: number, b: number): number {
  const [св, тм] = a > b ? [a, b] : [b, a];
  return (св + 0.05) / (тм + 0.05);
}

function разобратьЦвет(s: string): number[] {
  const m = s.match(/\d+/g);
  return m ? m.slice(0, 3).map(Number) : [255, 255, 255];
}


test('6. фотожурнал содержит 30 разных тревел-кадров и два портрета', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#homeRecommendations .home-card')).toHaveCount(6);
  await expect(page.locator('#homeFree .home-card')).toHaveCount(4);
  await expect(page.locator('#homeCheap .home-card')).toHaveCount(6);
  await expect(page.locator('.mood-card')).toHaveCount(4);
  await expect(page.locator('.journal-post')).toHaveCount(8);
  await expect(page.locator('main img')).toHaveCount(32);
  const files = await page.locator('[data-photo-file]').evaluateAll(e => e.map(x => x.getAttribute('data-photo-file')));
  expect(files).toHaveLength(30);
  expect(new Set(files).size).toBe(30);
});

test('7. перед широкой историей есть воздух', async ({ page }) => {
  for (const width of [402, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const gap = await page.evaluate(() => document.querySelector('.anchor2')!.getBoundingClientRect().top - document.querySelector('.mood-grid')!.getBoundingClientRect().bottom);
    expect(gap).toBeGreaterThanOrEqual(width <= 767 ? 32 : 48);
  }
});

test('8. первый экран сохраняет меню разделов без формы и сезонной кнопки', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  await expect(page.locator('#homePlanner')).toHaveCount(0);
  await expect(page.locator('.manifest form, .manifest select, .manifest button')).toHaveCount(0);
  await expect(page.locator('.manifest')).not.toContainText('Куда поехать в');
  const links = page.locator('.hero-nav a');
  await expect(links).toHaveCount(6);
  for (const link of await links.all()) {
    const box = await link.boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(800);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
});

test('мобильный первый экран получает отдельный чёткий кроп того же кадра', async ({ page }) => {
  await page.setViewportSize({ width: 402, height: 800 });
  await page.goto('/');
  const image = page.locator('.manifest .hero-ph');
  await expect(image).toBeVisible();
  const src = await image.evaluate((e: HTMLImageElement) => e.currentSrc);
  expect(src).toContain('georgia-mobile');
  const response = await page.request.get(src);
  expect(response.ok()).toBe(true);
  const metadata = await sharp(await response.body()).metadata();
  expect(metadata.width).toEqual(metadata.height);
  expect(metadata.height).toBeGreaterThanOrEqual(620);
  expect((await response.body()).length).toBeLessThan(65000);
});

test('фотографии подборок начинают загружаться после первого показа страницы', async ({ page }) => {
  await page.goto('/?m=10');
  await expect(page.locator('[data-home-month]').first()).toHaveText('октябре');
  await expect(page.locator('html')).not.toHaveClass(/home-photo-pending/);
  const image = page.locator('.seasonal-grid img').first();
  await image.scrollIntoViewIfNeeded();
  await image.evaluate((e: HTMLImageElement) => e.decode());
  const timing = await image.evaluate((e: HTMLImageElement) => ({
    firstPaint: performance.getEntriesByType('paint').find(p => p.name === 'first-contentful-paint')?.startTime,
    photoStart: performance.getEntriesByName(e.currentSrc).at(-1)?.startTime,
  }));
  // Paint Timing is Chromium-only; the WebKit run still proves visible decoded photos.
  if (timing.firstPaint !== undefined) {
    expect(timing.photoStart).toBeGreaterThanOrEqual(timing.firstPaint);
  }
  await expect(image).toBeVisible();
});

test('доступное название ссылки автора включает её видимый текст', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.manifest .me')).toHaveAccessibleName(/Никита.*60.*стран.*цены/s);
});

test('включение фотографий не сдвигает и не меняет размеры карточек', async ({ page }) => {
  await page.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      (window as any).__homePhotoBoxes = [...document.querySelectorAll('.seasonal-grid .home-card-photo')].map(e => {
        const r = e.getBoundingClientRect(); return { top: r.top, width: r.width, height: r.height,
          destination: e.closest('.home-card')?.getAttribute('data-destination'),
          photo: e.closest('.home-card')?.getAttribute('data-photo-file') };
      });
    }, { once: true });
  });
  // Compare photo visibility on the same SSR cards. A different requested month
  // intentionally replaces those cards and is covered by planner navigation tests.
  const response = await page.request.get('/');
  expect(response.ok()).toBe(true);
  const bootstrap = (await response.text()).match(/<script\b[^>]*\bid=["']?homeData["']?[^>]*>([\s\S]*?)<\/script>/);
  if (!bootstrap) throw new Error('Missing homepage bootstrap');
  const serverMonth = Number(JSON.parse(bootstrap[1]).month);
  expect(Number.isInteger(serverMonth)).toBe(true);
  expect(serverMonth).toBeGreaterThanOrEqual(1);
  expect(serverMonth).toBeLessThanOrEqual(12);
  await page.goto('/?m=' + serverMonth);
  await expect(page.locator('html')).not.toHaveClass(/home-photo-pending/);
  const sizes = await page.evaluate(() => ({
    before: (window as any).__homePhotoBoxes,
    after: [...document.querySelectorAll('.seasonal-grid .home-card-photo')].map(e => {
      const r = e.getBoundingClientRect(); return { top: r.top, width: r.width, height: r.height,
          destination: e.closest('.home-card')?.getAttribute('data-destination'),
          photo: e.closest('.home-card')?.getAttribute('data-photo-file') };
    }),
  }));
  expect(sizes.before).toHaveLength(6);
  expect(sizes.after).toHaveLength(6);
  for (let i = 0; i < sizes.after.length; i++) {
    expect(sizes.after[i].destination).toBe(sizes.before[i].destination);
    expect(sizes.after[i].photo).toBe(sizes.before[i].photo);
    for (const key of ['top', 'width', 'height']) {
      expect(Math.abs(sizes.after[i][key] - sizes.before[i][key]), i + ':' + key).toBeLessThanOrEqual(1);
    }
  }
});
