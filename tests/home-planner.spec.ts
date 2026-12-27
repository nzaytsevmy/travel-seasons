import { test, expect } from './browser-fixture';
import { DIRECTIONS } from '../src/data/directions.js';
import { PRICES } from '../src/data/prices.js';
import { HOME_SEASON_CAPTIONS } from '../src/data/home-season-captions.js';
import { MONTHS_PREP } from '../src/utils/destination-selection.js';
const priceIndex = (slug: string) => PRICES.findIndex(p => p.name === DIRECTIONS.find(d => d.slug === slug)?.price?.name);
// SSR typography binds short words with NBSP; the dynamic payload has ordinary spaces.
const captionText = (value: string | undefined) => value?.replaceAll('\u00a0', ' ');

test('сезонные подписи обновляются вместе с месяцем во всех трёх подборках', async ({ page }) => {
  for (const month of [1, 7, 10, 11]) {
    await page.goto(`/?m=${month}`);
    await expect(page.locator('[data-home-month]').first()).toHaveText(MONTHS_PREP[month]);
    const cards = await page.locator('.home-card').evaluateAll(elements => elements.map(card => ({
      slug: card.getAttribute('data-destination')!,
      text: card.querySelector('.home-season')?.textContent?.trim(),
    })));
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) expect(captionText(card.text), `${card.slug}/${month}`).toBe(HOME_SEASON_CAPTIONS[card.slug][month - 1]);
  }
});

test('главная объясняет основу бюджета и не обещает неработающий поиск в разметке', async ({ page }) => {
  await page.goto('/?m=10');
  await expect(page.locator('[data-home-month]').first()).toHaveText('октябре');
  await expect(page.locator('.budget-basis')).toHaveText('Цены за неделю на одного с перелётом из Москвы.');
  await expect(page.locator('.home-season').first()).not.toContainText('AFL');
  const websites = await page.locator('script[type="application/ld+json"]').evaluateAll(scripts =>
    scripts.flatMap(script => {
      const data = JSON.parse(script.textContent || '{}');
      return data['@graph'] || [data];
    }).filter(node => node['@type'] === 'WebSite'));
  expect(websites).toHaveLength(1);
  expect(websites[0].potentialAction).toBeUndefined();
  await expect(page.locator('h1')).toHaveCount(1);
});

test('форматы кадров соответствуют роли и не растягиваются высотой соседних карточек', async ({ page }) => {
  await page.goto('/?m=10');
  await expect(page.locator('[data-home-month]').first()).toHaveText('октябре');
  // The month changes before first paint. Only the reserved frame has dimensions
  // until the browser reveals its image. The pending layout is tested separately.
  await expect(page.locator('html')).not.toHaveClass(/home-photo-pending/);
  for (const width of [360, 402, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const frames = await page.locator('.home-card-photo, .feature-photo').evaluateAll(nodes => nodes.map(e => {
      const photo = e.getBoundingClientRect();
      const image = e.querySelector('img')!;
      const r = image.getBoundingClientRect();
      const card = e.closest('.home-card')?.getBoundingClientRect();
      return {
        role: e.closest('.home-cards')?.id || 'kenya', width: photo.width, height: photo.height,
        cardHeight: card?.height, cardWidth: card?.width, fit: getComputedStyle(image).objectFit,
        imageWidth: r.width, imageHeight: r.height
      };
    }));
    expect(frames).toHaveLength(17);
    for (const [i, f] of frames.entries()) {
      const label = [width, f.role, i].join(' / ');
      expect(f.fit, label).toBe('cover');
      expect(Math.abs(f.imageWidth - f.width), label).toBeLessThan(1);
      expect(Math.abs(f.imageHeight - f.height), label).toBeLessThan(1);
      const side = (f.role === 'homeCheap' && width >= 700) || (f.role === 'homeFree' && width < 700);
      if (side) {
        expect(Math.abs(f.height - f.cardHeight!), label).toBeLessThan(1);
        expect(f.width / f.cardWidth!, label).toBeCloseTo(f.role === 'homeCheap' ? .3 : .33, 2);
        continue;
      }
      const ratio = f.role === 'kenya' ? (width < 768 ? 1.6 : width < 1024 ? 1.25 : 1.8)
        : f.role === 'homeCheap' ? 1
        : width < 700 ? 1.85 : width < 1024 ? 1.75 : i < 2 ? 2.2 : 1.5;
      expect(Math.abs(f.width / f.height - ratio), label).toBeLessThan(.02);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  }
});

test('название страны набирается с пробелом, очистка поиска сохраняет остальные условия', async ({ page }) => {
  await page.goto('/countries/?m=7&max_budget=100000&visa=free_evisa');
  await expect(page.locator('#catMonth')).toHaveValue('7');
  const count = await page.locator('#catN').innerText();
  await page.locator('#catSearch').pressSequentially('Новая Зеландия');
  await expect(page.locator('#catSearch')).toHaveValue('Новая Зеландия');
  await expect(page.locator('#catSearchClear')).toBeVisible();
  await page.locator('#catSearchClear').click();
  await expect(page.locator('#catSearch')).toHaveValue('');
  await expect(page.locator('#catSearch')).toBeFocused();
  await expect(page.locator('#catMonth')).toHaveValue('7');
  await expect(page.locator('#catMaxBudget')).toHaveValue('100000');
  await expect(page).toHaveURL(/visa=free_evisa/);
  await expect(page.locator('#catN')).toHaveText(count);
});

test('сезонная карточка меняет высоту вместе с экраном до загрузки фотографий', async ({ page }) => {
  // Отдельно проверяем разметку до снятия home-photo-pending. На медленной машине
  // двухсекундный резервный таймер не должен сработать во время измерения.
  const now = Date.now();
  await page.clock.install({time: now - 60_000});
  await page.clock.pauseAt(now);
  await page.setViewportSize({ width: 390, height: 900 });
  let release!: () => void;
  const images = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/*', async route => {
    if (route.request().resourceType() === 'image') await images;
    await route.continue();
  });

  const readCards = () => page.locator('.seasonal-grid .home-card').evaluateAll(cards =>
    cards.map(card => {
      const rect = (s: string) => card.querySelector(s)!.getBoundingClientRect();
      const photo = rect('.home-card-photo');
      const title = rect('h3 a');
      return {
        country: card.getAttribute('data-destination'),
        width: photo.width,
        height: photo.height,
        inset: photo.bottom - title.bottom,
        labelGap: title.top - rect('.home-entry').bottom,
        textGap: rect('.home-season').top - photo.bottom,
      };
    }));
  let frames;
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const initial = await readCards();
    expect(initial.length).toBeGreaterThan(0);
    await page.setViewportSize({ width: 360, height: 900 });
    frames = await readCards();
    expect(await page.locator('html').evaluate(el => el.classList.contains('home-photo-pending'))).toBe(true);
    expect(frames).toHaveLength(initial.length);
    for (const [i, card] of frames.entries()) {
      expect(card.width).toBeLessThan(initial[i].width);
      expect(Math.abs(card.height - card.width / 1.85)).toBeLessThan(1);
      expect(card.inset, card.country || '').toBeGreaterThanOrEqual(0);
      expect(Math.abs(card.inset - initial[i].inset)).toBeLessThan(1);
      expect(card.labelGap).toBeGreaterThanOrEqual(0);
      expect(card.textGap).toBeGreaterThanOrEqual(-1);
    }
  } finally {
    release();
    await page.clock.resume();
  }

  await page.waitForLoadState('load');
  await expect(page.locator('html')).not.toHaveClass(/home-photo-pending/);
  const photos = await page.locator('.seasonal-grid .home-card-photo img').all();
  expect(photos).toHaveLength(frames.length);
  for (const photo of photos) {
    await photo.scrollIntoViewIfNeeded();
    await photo.evaluate(async (image: HTMLImageElement) => { await image.decode(); });
    await expect(photo).toBeVisible();
    expect(await photo.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  }
  const after = await readCards();
  expect(after).toHaveLength(frames.length);
  for (const [i, card] of after.entries()) {
    expect(card.country).toBe(frames[i].country);
    for (const key of ['height', 'inset', 'textGap'] as const) {
      expect(Math.abs(card[key] - frames[i][key]), key).toBeLessThan(1);
    }
  }
});


test('четыре фотографии настроения сохраняют заданные форматы кадра и загружаются полностью', async ({ page }) => {
  await page.goto('/');
  for (const width of [360, 402, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const photos = await page.locator('.mood-card img').evaluateAll(elements =>
      elements.map(element => {
        const box = element.getBoundingClientRect();
        return { width: box.width, height: box.height };
      }));
    expect(photos).toHaveLength(4);
    for (const photo of photos) {
      const ratio = width < 768 ? 1 : 1.16;
      expect(photo.width).toBeGreaterThan(0);
      expect(Math.abs(photo.height - photo.width / ratio)).toBeLessThan(2);
    }
    const slots = await page.locator('.seasonal-grid .home-card').evaluateAll(cards => cards.map(card => {
      const rect = (selector: string) => card.querySelector(selector)!.getBoundingClientRect();
      const photo = rect('.home-card-photo');
      return {
        inset: card.getBoundingClientRect().bottom - rect('.home-stay').bottom,
        title: rect('h3 a').bottom <= photo.bottom && rect('h3 a').top >= rect('.home-entry').bottom,
        text: rect('.home-season').top >= photo.bottom - 1
      };
    }));
    for (const slot of slots) {
      expect(slot.inset).toBeGreaterThanOrEqual(0);
      expect(slot.inset).toBeLessThanOrEqual(16);
      expect(slot.title && slot.text).toBe(true);
    }
  }
  for (const width of [402, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const image of await page.locator('.mood-card img').all()) {
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => image.evaluate((element: HTMLImageElement, expectedRatio: number) =>
        element.naturalWidth > 0 && Math.abs(element.naturalWidth / element.naturalHeight - expectedRatio) < 0.02,
      width < 768 ? 1 : 0.8)).toBe(true);
    }
  }
});

test('на первом экране остаются шесть читаемых ссылок с зоной касания 44 px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  await expect(page.locator('.hero-nav a')).toHaveCount(6);
  const labels = await page.locator('.hero-nav .vi-l').evaluateAll(elements =>
    elements.map(element => ({ fontSize: parseFloat(getComputedStyle(element).fontSize), overflow: element.scrollWidth - element.clientWidth })));
  for (const label of labels) {
    expect(label.fontSize).toBeGreaterThanOrEqual(13);
    expect(label.overflow).toBeLessThanOrEqual(1);
  }
  const targets = await page.locator('main a, main button').evaluateAll(elements =>
    elements.map(element => {
      const box = element.getBoundingClientRect();
      return { text: element.textContent?.trim(), width: box.width, height: box.height };
    }).filter(box => box.width > 0 && box.height > 0));
  for (const target of targets) {
    expect(target.width, target.text).toBeGreaterThanOrEqual(44);
    expect(target.height, target.text).toBeGreaterThanOrEqual(44);
  }
});

test('ссылки сохраняют условия до загрузки сезонных карточек', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/home-planner-data-*.json', async route => {
    await pending;
    await route.continue();
  });
  try {
    await page.goto('/?m=7&max_budget=100000&visa=free_evisa');
    // The requested month must be available even while the cards still show SSR data.
    await expect(page.locator('#homeCatalog')).toHaveAttribute('href', '/countries/?m=7&max_budget=100000&visa=free_evisa');
    await expect(page.locator('[data-home-vibe="nature"]')).toHaveAttribute('href', '/countries/?m=7&max_budget=100000&visa=free_evisa&vibe=nature');
    await expect(page.locator('#homeFreeCatalog')).toHaveAttribute('href', '/countries/?m=7&visa=free');
    await expect(page.locator('#homeCheapCatalog')).toHaveAttribute('href', '/countries/?m=7&sort=asc');
  } finally {
    release();
  }
  await expect(page.locator('[data-home-month]').first()).toHaveText('июле');
});

test('условия из ссылки обновляют подборки, жильё и сохраняются при возврате', async ({ page }) => {
  await page.goto('/?m=7&max_budget=100000&visa=free_evisa');
  await expect(page.locator('[data-home-month]').first()).toHaveText('июле');
  await expect(page.locator('#homePlanner')).toHaveCount(0);
  const count = await page.locator('#homeRecommendations .home-card').count();
  await expect(page.locator('#homeResultCount')).toContainText(String(count));
  for (const a of await page.locator('#homeRecommendations .home-budget').all()) {
    expect(new URL((await a.getAttribute('href'))!, 'https://traveltribe.ru').searchParams.get('m')).toBe('7');
  }
  await expect(page.locator('#homeFree .home-card')).toHaveCount(4);
  await expect(page.locator('#homeCheap .home-card')).toHaveCount(6);
  const stay = page.locator('#homeCheap .home-stay').first();
  await expect(stay).toHaveAttribute('data-cta-prepared', '1');
  await expect(stay).toHaveAttribute('data-destination', /[a-z-]+/);
  const target = new URL((await stay.getAttribute('href'))!).searchParams;
  expect(target.get('erid')).toBeTruthy();
  expect(target.get('sub_id')).toContain('home_');
  await page.locator('#homeCatalog').click();
  await expect(page.locator('#catMonth')).toHaveValue('7');
  await expect(page.locator('#catMaxBudget')).toHaveValue('100000');
  const visible = await page.locator('#cgrid > .cd:visible').count();
  const visaCounts = await page.locator('[data-visa-count]').allTextContents();
  expect(Number(visaCounts[0]) + Number(visaCounts[1])).toBe(visible);
  await page.locator('.cf-opts[data-g="visa"] [data-v="free"]').click();
  await expect(page.locator('#cgrid > .cd:visible')).toHaveCount(Number(visaCounts[0]));
  await page.goBack();
  await expect(page.locator('[data-home-month]').first()).toHaveText('июле');
  await expect(page.locator('#homeCatalog')).toHaveAttribute('href', /max_budget=100000/);
  await expect(page.locator('#homeCatalog')).toHaveAttribute('href', /visa=free_evisa/);
});

test('меню первого экрана ведёт в существующие разделы', async ({ page }) => {
  await page.goto('/');
  const paths = ['/visa/', '/seasons/', '/calculator/', '/trips/', '/packing/', '/countries/'];
  const links = page.locator('.hero-nav a');
  for (let i = 0; i < paths.length; i++) {
    const href = await links.nth(i).getAttribute('href');
    expect(new URL(href!, page.url()).pathname).toBe(paths[i]);
  }
  await links.last().click();
  await expect(page).toHaveURL(/\/countries\/$/);
  await expect(page.locator('#catSearch')).toBeVisible();
  await expect(page.locator('#catMonth')).toBeVisible();
});

test('пустая выдача не заполняется неподходящими странами', async ({ page }) => {
  await page.goto('/?m=1&max_budget=100000&visa=required&vibe=beach');
  await expect(page.locator('#homeRecommendations .home-card')).toHaveCount(0);
  await expect(page.locator('#homeEmpty')).toBeVisible();
  await page.locator('#homeReset').click();
  await expect(page.locator('#homeRecommendations .home-card')).toHaveCount(6);
  await expect(page.locator('[data-home-month]').first()).toHaveText('январе');
});

test('переход по настроению сохраняет месяц, бюджет и ограничения въезда', async ({ page }) => {
  await page.goto('/?m=7&max_budget=100000&visa=free_evisa');
  await page.locator('[data-home-vibe="nature"]').click();
  await expect(page.locator('#catMonth')).toHaveValue('7');
  await expect(page.locator('#catMaxBudget')).toHaveValue('100000');
  await expect(page).toHaveURL(/visa=free_evisa/);
  await expect(page).toHaveURL(/vibe=nature/);
});

test('быстрый переход до загрузки подборки сохраняет выбранные условия', async ({ page }) => {
  let releaseData!: () => void;
  const pendingData = new Promise<void>(resolve => { releaseData = resolve; });
  await page.route('**/home-planner-data-*.json', async route => {
    await pendingData;
    await route.abort();
  });
  try {
    await page.goto('/?m=7&max_budget=100000&visa=free_evisa', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#homeCatalog')).toHaveAttribute('href', '/countries/?m=7&max_budget=100000&visa=free_evisa');
    for (const link of await page.locator('.home-budget, [data-home-calculator]').all()) {
      expect(new URL((await link.getAttribute('href'))!, 'https://traveltribe.ru').searchParams.get('m')).toBe('7');
    }
    await page.locator('[data-home-vibe="nature"]').click();
    await expect(page).toHaveURL(/m=7/);
    await expect(page).toHaveURL(/max_budget=100000/);
    await expect(page).toHaveURL(/visa=free_evisa/);
    await expect(page).toHaveURL(/vibe=nature/);
    await expect(page.locator('#catMonth')).toHaveValue('7');
    await expect(page.locator('#catMaxBudget')).toHaveValue('100000');
  } finally {
    releaseData();
  }
});

test('стоимость обязательной страховки Грузии явно остаётся неизвестной', async ({ page }) => {
  await page.goto(`/calculator/?r=${priceIndex('georgia')}&m=10`);
  await expect(page.locator('.tc-hero-label')).toHaveText('Известная часть бюджета');
  await expect(page.locator('.tc-incomplete')).toContainText('медицинская страховка');
  await expect(page.locator('.tc-hero-amount')).not.toHaveText('0 ₽');
});

test('главная без JavaScript сохраняет 30 фото, прямые гиды и расчёты', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(baseURL! + '/');
    await expect(page.locator('main img')).toHaveCount(32);
    await expect(page.locator('#homeRecommendations h3 a')).toHaveCount(6);
    await expect(page.locator('#homeCheap .home-budget')).toHaveCount(6);
    for (const a of await page.locator('#homeRecommendations h3 a').all()) await expect(a).toHaveAttribute('href', /^\/[a-z-]+\/$/);
    await expect(page.locator('#homePlanner')).toHaveCount(0);
    await expect(page.locator('.hero-nav a')).toHaveCount(6);
    const monthText = await page.locator('[data-home-month]').first().textContent();
    const month = MONTHS_PREP.indexOf(monthText!);
    expect(month).toBeGreaterThan(0);
    const cards = await page.locator('.home-card').evaluateAll(elements => elements.map(card => ({
      slug: card.getAttribute('data-destination')!, text: card.querySelector('.home-season')?.textContent?.trim(),
    })));
    for (const card of cards) expect(captionText(card.text), `${card.slug}/${month}, без JavaScript`).toBe(HOME_SEASON_CAPTIONS[card.slug][month - 1]);
    await page.locator('.hero-nav a[href="/countries/"]').click();
    await expect(page).toHaveURL(/\/countries\/$/);
    await expect(page.locator('h1')).toBeVisible();
  } finally { await context.close(); }
});

test('месяц проходит через гид в калькулятор, денежная ссылка сохраняет страну', async ({ page }) => {
  const response = await page.request.get('/');
  expect(response.ok()).toBe(true);
  const bootstrap = (await response.text()).match(/<script\b[^>]*\bid=["']?homeData["']?[^>]*>([\s\S]*?)<\/script>/);
  if (!bootstrap) throw new Error('Missing homepage bootstrap');
  const serverMonth = Number(JSON.parse(bootstrap[1]).month);
  expect(Number.isInteger(serverMonth)).toBe(true);
  expect(serverMonth).toBeGreaterThanOrEqual(1);
  expect(serverMonth).toBeLessThanOrEqual(12);
  // Always exercise a different month, including when the build itself is October.
  const month = serverMonth === 10 ? 7 : 10;
  let releaseData!: () => void;
  const pendingData = new Promise<void>(resolve => { releaseData = resolve; });
  await page.route('**/home-planner-data-*.json', async route => {
    await pendingData;
    await route.continue();
  });
  try {
    await page.goto('/?m=' + month, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-home-month]').first()).toHaveText(MONTHS_PREP[serverMonth]);
    releaseData();
    // Read the destination only after replacement; locators are resolved again on click.
    await expect(page.locator('[data-home-month]').first()).toHaveText(MONTHS_PREP[month]);
    const guide = page.locator('#homeCheap h3 a').first();
    const slug = (await guide.getAttribute('href'))!.split('/')[1];
    await guide.click();
    await expect.poll(() => new URL(page.url()).pathname).toBe('/' + slug + '/');
    const calc = page.locator('a[href*="/calculator/?r="]').first();
    await expect(calc).toHaveAttribute('href', new RegExp('[?&]m=' + month + '(?:&|$)'));
    await calc.click();
    await expect(page.locator('#calcRegion')).toHaveValue(String(priceIndex(slug)));
    await expect(page.locator('#monthSelect')).toHaveValue(String(month));
    const money = page.locator('#calcResult a[data-offer="stay"]').first();
    await expect(money).toHaveAttribute('data-destination', slug);
    await expect(money).toHaveAttribute('data-cta-prepared', '1');
  } finally {
    releaseData();
  }
});

test('неизвестный въезд не превращает стоимость калькулятора в ноль или самого дешёвого победителя', async ({ page }) => {
  await page.goto(`/calculator/?r=${priceIndex('australia-east')}&m=10`);
  await expect(page.locator('.tc-hero-label')).toHaveText('Известная часть бюджета');
  await expect(page.locator('.tc-incomplete')).toContainText('Полная стоимость пока неизвестна');
  await expect(page.locator('.tc-hero-amount')).not.toHaveText('0 ₽');
  await page.locator('#addCountrySelect').selectOption(String(priceIndex('dagestan')));
  await expect(page.locator('.tc-cmp-card')).toHaveCount(2);
  await expect(page.locator('.tc-cmp-badge')).toHaveCount(0);
});

 test('default hydration preserves server photo cards instead of rebuilding them', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).homeCardRemovals = 0;
    new MutationObserver(records => {
      for (const record of records) for (const removed of record.removedNodes)
        if (removed instanceof Element && removed.matches('.home-card')) (window as any).homeCardRemovals++;
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-journey-source', 'home_planner');
  expect(await page.evaluate(() => (window as any).homeCardRemovals)).toBe(0);
  await expect(page.locator('#homeRecommendations .home-card')).toHaveCount(6);
});

 test('deep journal anchor reveals its photographs and opens the existing story', async ({ page }) => {
  await page.goto('/#storiesTitle');
  await expect(page.locator('#storiesTitle')).toBeInViewport();
  const story = page.locator('[aria-labelledby="storiesTitle"] .journal-post').first();
  await expect(story.locator('img')).toBeVisible();
  const link = story.locator('h3 a');
  const href = await link.getAttribute('href');
  await link.click();
  await expect(page).toHaveURL(new RegExp(href!.replaceAll('/', '\\/') + '$'));
  await expect(page.locator('h1')).toBeVisible();
});

 test('default homepage does not download the complete planning library', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => { if (request.url().includes('home-planner-data-')) requests.push(request.url()); });
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-journey-source', 'home_planner');
  expect(requests).toEqual([]);
  await expect(page.locator('#homeRecommendations .home-card')).toHaveCount(6);
});
 test('failed planning data keeps guide cards and a catalog link with requested conditions', async ({ page }) => {
  await page.route('**/home-planner-data-*.json', route => route.abort());
  await page.goto('/?m=7&max_budget=100000&visa=free_evisa');
  await expect(page.locator('#homeLoadError')).toBeVisible();
  await expect(page.locator('#homeLoadError a')).toHaveAttribute('href', '/countries/?m=7&max_budget=100000&visa=free_evisa');
  await expect(page.locator('#homeRecommendations .home-card')).toHaveCount(6);
  await expect(page.locator('#homeRecommendations h3 a').first()).toBeVisible();
});

test('один ряд рекомендаций объединяет сопоставимые цены и фотографии', async ({page}) => {
  await page.goto('/?m=10');
  await expect(page.locator('[data-home-month]').first()).toHaveText('октябре');
  await expect(page.locator('#homeRecommendations .home-card')).toHaveCount(6);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [402, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({width, height:900});
    const rows = await page.locator('#homeRecommendations .home-card').evaluateAll(cards => {
      const byTop = new Map<number, number[][]>();
      for (const card of cards) {
        const {top, bottom, width} = card.getBoundingClientRect();
        const rect = (s:string) => card.querySelector(s)!.getBoundingClientRect();
        const values = [width, bottom, rect('.home-card-photo').bottom, rect('.home-budget').top, rect('.home-entry').top, rect('.home-stay').bottom];
        byTop.set(top, [...(byTop.get(top) || []), values]);
      }
      return [...byTop.values()];
    });
    expect(rows.map(r => r.length), String(width)).toEqual(width < 700 ? [1,1,1,1,1,1] : width < 1024 ? [2,2,2] : [2,4]);
    for (const row of rows) {
      for (const card of row) card.forEach((v,i) => expect(Math.abs(v - row[0][i]), String(width)).toBeLessThan(1));
    }
  }
});

test('пояснение к неполной стоимости не сдвигает соседние цены в летних подборках', async ({page}) => {
  for (const month of [6, 8]) {
    await page.goto('/?m=' + month);
    await expect(page.locator('[data-home-month]').first()).toHaveText(month === 6 ? 'июне' : 'августе');
    await page.evaluate(() => document.fonts.ready);
    for (const width of [1024, 1280]) {
      await page.setViewportSize({width, height: 900});
      const prices = await page.locator('#homeRecommendations .home-budget').evaluateAll(nodes =>
        nodes.slice(2).map(node => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return range.getClientRects()[0].top;
        }));
      expect(prices).toHaveLength(4);
      expect(Math.max(...prices) - Math.min(...prices)).toBeLessThan(1);
    }
  }
});

test('сравнение недели ставит цену рядом с кадром и не увеличивает мелкий файл по высоте', async ({page}) => {
  for (const width of [402, 1280]) {
    await page.setViewportSize({width,height:900});
    await page.goto('/?m=12');
    const cards = page.locator('#homeCheap .home-card');
    await expect(cards).toHaveCount(6);
    await page.evaluate(() => document.fonts.ready);
    for (const card of await cards.all()) {
      await card.scrollIntoViewIfNeeded();
      // Chromium can resolve scrollIntoView before native lazy loading has
      // selected a srcset candidate. A broken or missing image must still fail.
      await expect.poll(() => card.locator('img').evaluate((image: HTMLImageElement) =>
        Boolean(image.currentSrc && image.complete && image.naturalWidth && image.naturalHeight)
      )).toBe(true);
      const info = await card.evaluate(async c => {
        const image = c.querySelector('img')!;
        await image.decode();
        const original = new Image();
        original.src = image.currentSrc;
        await original.decode();
        const frame = image.getBoundingClientRect();
        const price = c.querySelector('.home-budget')!.getBoundingClientRect();
        const copy = c.querySelector('.home-season')!.getBoundingClientRect();
        return {
          slug:c.getAttribute('data-destination'), scaled:original.naturalHeight + 1 < frame.height ||
            original.naturalWidth + 1 < frame.width,
          beside: price.top < frame.bottom && price.left >= frame.right && price.bottom <= copy.top + 1
        };
      });
      if (width === 402) expect.soft(info.beside, String(info.slug)).toBe(true);
      else expect.soft(info.scaled, String(info.slug)).toBe(false);
    }
  }
});
