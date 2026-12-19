import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from './browser-fixture';
import { articleTableProblems } from '../scripts/structural-checks.mjs';

const table = 'main.post-page .prose .table-wrap > table';
const sulak = '/blog/sulakskiy-kanon/';

// Срабатывает и в Content Gate, когда статья добавлена без изменения шаблона.
for (const slug of ['sulakskiy-kanon', 'ees-2026', 'novoafonskaya-peschera-2026', 'peresadka-v-dokhe']) {
  test('Таблицы статьи на телефоне и планшете · ' + slug, async ({ page }) => {
    await page.goto('/blog/' + slug + '/');
    const tables = page.locator(table);
    await expect(tables.first()).toBeVisible();
    for (const width of [360, 402, 720, 721, 767, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => document.fonts.ready);
      if (width < 768) {
        expect(await page.evaluate(articleTableProblems), slug + ' @' + width).toEqual([]);
      } else {
        await expect(tables.first()).toHaveCSS('display', 'table');
        await expect(tables.first().locator('thead')).toHaveCSS('display', 'table-header-group');
      }
    }
    await page.setViewportSize({ width: 360, height: 900 });
    await page.addStyleTag({ content: 'html { font-size: 200% !important }' });
    expect(await page.evaluate(articleTableProblems), slug + ' при 200%').toEqual([]);
    // В узкой колонке при таком масштабе рвалось даже слово «Взрослый».
    // Дать подписи собственную строку, оставив значение сразу под ней.
    const field = tables.first().locator('tbody td:nth-child(2)').first();
    const stacked = await field.evaluate(cell => {
      const rect = cell.getBoundingClientRect();
      const value = document.createRange();
      value.selectNodeContents(cell);
      const text = value.getBoundingClientRect();
      return text.left - rect.left < 1 && text.top - rect.top >= parseFloat(getComputedStyle(cell, '::before').lineHeight);
    });
    expect(stacked).toBe(true);
  });
}

test('Сулак · цены выровнены в одну колонку рядом с подписями', async ({ page }) => {
  await page.setViewportSize({ width: 402, height: 900 });
  await page.goto(sulak);
  const prices = page.locator(table).filter({ hasText: 'Зубутли' });
  await expect(prices).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
  const rows = await prices.locator('tbody tr').evaluateAll(nodes => nodes.map(row => {
    const box = row.getBoundingClientRect();
    const cells = [...row.querySelectorAll('td')];
    const starts = cells.map(cell => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      return range.getBoundingClientRect().left - box.left;
    });
    return { starts, width: box.width, height: box.height, line: parseFloat(getComputedStyle(cells[1]).lineHeight) };
  }));
  expect(rows.length).toBeGreaterThan(0);
  for (const { starts, width, height, line } of rows) {
    const [title, ...values] = starts;
    expect(Math.abs(title)).toBeLessThan(1);
    expect(values.length).toBeGreaterThan(1);
    expect(Math.max(...values) - Math.min(...values)).toBeLessThan(1);
    expect(values[0]).toBeGreaterThan(width * .25);
    expect(values[0]).toBeLessThan(width * .5);
    // У коротких однострочных цен нет повода занимать две строки на поле.
    expect(height).toBeLessThan(line * starts.length * 1.8);
  }
});

test('Единицы первого столбца видны один раз над числовыми строками', async ({ page }) => {
  await page.setViewportSize({ width: 402, height: 900 });
  await page.goto('/blog/philippines-guide-2026/');
  const days = page.locator(table).filter({ hasText: 'Сколько дней' });
  await expect(days).toHaveCount(1);
  const labels = await days.locator('tbody td:first-child').evaluateAll(cells =>
    cells.map(cell => getComputedStyle(cell, '::before').content));
  expect(labels.length).toBeGreaterThan(1);
  expect(labels[0]).toContain('Сколько дней');
  expect(labels.slice(1).every(text => text === 'none')).toBe(true);
});

test('Проверка отклоняет точки, смещение и лишние отступы внутри таблицы', async ({ page }) => {
  await page.setViewportSize({ width: 402, height: 900 });
  await page.goto(sulak);
  expect(await page.evaluate(articleTableProblems)).toEqual([]);
  for (const [css, problem] of [
    ['td::after { content: "•" !important }', 'лишний маркер'],
    ['td::before { text-align: right !important }', 'смещены вправо'],
    ['td + td { margin-top: .55rem !important }', 'интервал'],
    ['td:first-child::before { content: none !important }', 'нет заголовка первого столбца'],
  ]) {
    const style = await page.addStyleTag({ content: '#main .table-wrap table tbody tr ' + css });
    expect((await page.evaluate(articleTableProblems)).join(' ')).toContain(problem);
    await style.evaluate(node => node.remove());
  }
  await page.locator(table).first().evaluate(t => t.parentElement!.replaceWith(t));
  expect((await page.evaluate(articleTableProblems)).join(' ')).toContain('нет обёртки таблицы');
});

// Общий CSS меняет и статьи вне diff. Проверяем всю сборку, включая ручные
// таблицы MDX и пустой первый th, без ограничения MAX_PAGES и загрузки фото.
// Делим длинный обход, чтобы рост блога не упирался в таймаут одного теста.
const parts = 4;
for (let part = 0; part < parts; part++) {
  test(`Мобильные таблицы всех статей в сборке · ${part + 1}/${parts}`, async ({ page, baseURL }, info) => {
    test.skip(info.project.name !== 'chromium-desktop', 'Полный обход в Content Gate, характерные страницы во всех браузерах.');
    const blog = fileURLToPath(new URL('../dist/blog/', import.meta.url));
    await page.setViewportSize({ width: 402, height: 900 });
    const origin = new URL(baseURL!).origin;
    await page.route('**/*', route => new URL(route.request().url()).origin === origin &&
      ['document', 'stylesheet', 'font'].includes(route.request().resourceType())
      ? route.continue() : route.abort());
    const errors: string[] = [];
    let checked = 0;
    const articles = readdirSync(blog, { withFileTypes: true }).filter(dir => dir.isDirectory());
    for (let i = part; i < articles.length; i += parts) {
      const dir = articles[i];
      const file = join(blog, dir.name, 'index.html');
      if (!existsSync(file)) continue;
      const html = readFileSync(file, 'utf8');
      if (!html.includes('data-journal="article"') || !html.includes('<table')) continue;
      const path = '/blog/' + encodeURIComponent(dir.name) + '/';
      const response = await page.goto(path, { waitUntil: 'load' });
      expect(response?.status(), path).toBe(200);
      await page.evaluate(() => document.fonts.ready);
      const count = await page.locator(table).count();
      const expected = await page.locator('main.post-page .prose .table-wrap').count();
      if (count !== expected || (!count && html.includes('class="table-wrap'))) errors.push(path + ' — пропущена таблица');
      checked += count;
      for (const problem of await page.evaluate(articleTableProblems)) errors.push(path + ' — ' + problem);
    }
    info.annotations.push({ type: 'tables', description: String(checked) });
    expect(checked, 'В части сборки не найдено ни одной таблицы статей').toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
}
