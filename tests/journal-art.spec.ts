import { test, expect } from './browser-fixture';
import sharp from 'sharp';

const openings = [
  ['/packing/', 'suitcase'],
  ['/calculator/', 'budget'],
  ['/cards/', 'wallet'],
  ['/compare/', 'compare'],
  ['/seasons/', 'seasons'],
  ['/my/', 'my-trip'],
  ['/404.html', 'lost'],
];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('tt_consent', 'denied'));
});

for (const [path, name] of openings) {
  test('Иллюстрация к разделу ' + path, async ({ page }) => {
    await page.goto(path);
    const art = page.locator('main img.journal-drawing');
    await expect(art).toHaveCount(1);
    await expect(art).toBeVisible();
    await expect(art).toHaveAttribute('loading', path === '/my/' ? 'lazy' : 'eager');
    if (path !== '/my/') await expect(art).toHaveAttribute('fetchpriority', 'high');
    await expect(art).toHaveAttribute('alt', /[а-яё]{3}/i);
    await expect(art).toHaveAttribute('src', new RegExp('/' + name + '\\.[^/]+\\.webp$'));
    await art.scrollIntoViewIfNeeded();
    await expect.poll(() => art.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.emulateMedia({ media: 'print' });
    await expect(art).toBeHidden();
    await expect(page.locator('main h1')).toBeVisible();
  });
}

test('Дневник скрыт, когда уже есть сохранённый план', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('tt_trips', JSON.stringify([
    { slug: 'peru', nom: 'Перу', monthIdx: 6, days: 7, people: 1, savedAt: 1 },
  ])));
  await page.goto('/my/');
  await expect(page.locator('#mypDash')).toBeVisible();
  await expect(page.locator('#mypEmpty .journal-drawing')).toBeHidden();
});

test('Рисунок в оглавлении раскрывается вместе со ссылками и не заменяет обложку', async ({ page }) => {
  await page.goto('/blog/esim-zagranicey-2026/');
  await expect(page.locator('.post-author .author-link')).toHaveAccessibleName('Никита Зайцев');
  await expect(page.locator('.post-cover img')).toBeVisible();
  const toc = page.locator('.toc-details');
  const label = toc.locator('summary');
  const spot = toc.locator('img.journal-spot');
  if (await toc.evaluate((d: HTMLDetailsElement) => d.open)) await label.press('Enter');
  await expect(spot).toBeHidden();
  await label.press('Enter');
  await expect(toc.locator('a').first()).toBeVisible();
  await expect(spot).toHaveAttribute('alt', /SIM/);
  await spot.scrollIntoViewIfNeeded();
  await expect.poll(() => spot.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
});

for (const slug of ['luchshie-oteli-mira-2026', 'strahovka-dlya-puteshestviy-2026']) {
  test('Таблица после введения не ждёт конца оглавления · ' + slug, async ({ page }) => {
    await page.goto('/blog/' + slug + '/');
    await page.evaluate(() => document.fonts.ready);
    const intro = page.locator('.diary-intro');
    const chapter = page.locator('.diary-intro + .diary-chapter');
    await expect(chapter.locator('.table-wrap').first()).toBeVisible();
    await expect(page.locator('.toc .journal-spot')).toHaveCount(1);
    if (await page.evaluate(() => innerWidth >= 901)) {
      for (const width of [901, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        const end = await intro.evaluate(el => el.getBoundingClientRect().bottom);
        const toc = await page.locator('.toc').evaluate(el => el.getBoundingClientRect().toJSON());
        const box = await chapter.evaluate(el => el.getBoundingClientRect().toJSON());
        expect(box.top - end).toBeLessThanOrEqual(40);
        expect(box.right).toBeLessThanOrEqual(toc.left);
        expect(box.top).toBeLessThan(toc.bottom);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('Пояснение к фото вагона остаётся под снимком в той же колонке', async ({ page }) => {
  await page.goto('/blog/bilety-na-poezd-novyy-god-2027/');
  const photo = page.locator('.diary-text img[alt*="Сапсана"]');
  await photo.scrollIntoViewIfNeeded();
  await photo.evaluate((img: HTMLImageElement) => img.decode());
  await page.evaluate(() => document.fonts.ready);
  const image = await photo.boundingBox();
  const note = await page.locator('.diary-text p').filter({ hasText: 'Схему мест' }).boundingBox();
  if (!image || !note) throw new Error('Не виден снимок или пояснение о схеме мест');
  const center = image.x + image.width / 2;
  expect(center).toBeGreaterThan(note.x);
  expect(center).toBeLessThan(note.x + note.width);
  expect(note.y).toBeGreaterThanOrEqual(image.y + image.height - 1);
});

for (const [slug, alt] of [
  ['fiji-shark-diving', 'Акулы и стаи рыб'],
  ['tonga-whales', 'Горбатый кит выходит'],
]) {
  test('В колонке видна сама фотография · ' + slug, async ({ page }) => {
    if ((page.viewportSize()?.width ?? 0) >= 901) await page.setViewportSize({ width: 1280, height: 930 });
    await page.goto('/blog/' + slug + '/');
    await page.evaluate(() => document.fonts.ready);
    const photo = page.locator('.diary-text').getByRole('img', { name: new RegExp('^' + alt) });
    await photo.scrollIntoViewIfNeeded();
    await photo.evaluate((img: HTMLImageElement) => img.decode());
    // В WebKit даже успешно декодированный снимок может остаться пустым при переносе колонки.
    const pixels = await photo.screenshot({ animations: 'disabled' });
    const { channels } = await sharp(pixels).stats();
    expect(Math.max(...channels.slice(0, 3).map(c => c.stdev))).toBeGreaterThan(5);
  });
}
