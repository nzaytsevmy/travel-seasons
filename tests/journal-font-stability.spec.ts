import { test, expect } from './browser-fixture';

const earlyLayout = [
  ['/bezviz/', '.bv-section'],
  ['/novosti/2026-05-01-torres-del-paine-tariff/', '.nvp-body'],
  ['/blog/ala-archa-iz-bishkeka/', '.article-spread'],
  ['/legal/cookie/', '.legal-doc'],
  ['/legal/terms/', '.legal-doc'],
  ['/legal/privacy/', '.legal-doc'],
  ['/trips/april/', '.wrap > .sec'],
  ['/packing/abkhazia/april/', '.pmu-section--first'],
] as const;

for (const [path, anchor] of earlyLayout) {
  test('Дневник. Устойчивость при смене шрифтов ' + path, async ({page, browserName}) => {
    await page.setViewportSize({width:1350, height:940});
    await page.addInitScript(() => {
      localStorage.setItem('tt_consent','denied');
      if (!PerformanceObserver.supportedEntryTypes.includes('layout-shift')) return;
      const report = window as Window & {journalCls: number};
      report.journalCls = 0;
      new PerformanceObserver(entries => {
        for (const item of entries.getEntries()) {
          const shift = item as PerformanceEntry & {hadRecentInput:boolean, value:number};
          if (!shift.hadRecentInput) report.journalCls += shift.value;
        }
      }).observe({type:'layout-shift',buffered:true});
    });
    let resume!: () => void;
    const hold = new Promise<void>(resolve => { resume = resolve; });
    // Обе страницы чувствительны к порядку загрузки кириллицы и цифр.
    const phased = anchor === '.bv-section' || path === '/trips/april/';
    let startCyrillic!: () => void;
    const cyrillic = new Promise<void>(resolve => { startCyrillic = resolve; });
    if (!phased) startCyrillic();
    let headline = false, latin = false;
    await page.route(/\.woff2(\?|$)/i, async route => {
      const url = route.request().url();
      if (url.includes('golos-text-cyrillic')) {
        await cyrillic;
      } else {
        if (url.includes('old-standard-tt-700-normal')) headline = true;
        if (/golos[^/]*latin/i.test(url)) latin = true;
        await hold;
      }
      await route.continue();
    });
    const position = () => page.locator(anchor).first().evaluate(el => {
      const {x, width} = el.getBoundingClientRect();
      const noteWidth = el.querySelector('.bv-note')?.getBoundingClientRect().width ?? 0;
      return {x, width, noteWidth};
    });
    const legalHeadings = async () => {
      const lines = [];
      if (anchor !== '.legal-doc') return lines;
      for (const width of [320, 360, 390, 402, 480, 768, 1024, 1280, 1350]) {
        await page.setViewportSize({width, height:940});
        lines.push(await page.locator('#main h1').evaluate(title => {
          const range = document.createRange();
          const text = title.firstChild!;
          const words = [...text.textContent!.matchAll(/\S+/g)];
          const split = words.filter(word => {
            range.setStart(text, word.index!);
            range.setEnd(text, word.index! + word[0].length);
            return range.getClientRects().length > 1;
          });
          return {
            width: innerWidth,
            split: split.map(word => word[0]),
            height: title.getBoundingClientRect().height,
          };
        }));
      }
      return lines;
    };
    let start, headingBefore;
    try {
      await page.goto(path,{waitUntil:'domcontentloaded'});
      if (phased) {
        await page.locator(anchor === '.bv-section' ? '.bv-note' : anchor).first().waitFor({state:'visible'});
        await page.evaluate(() => new Promise<void>(resolve =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        startCyrillic();
      }
      const cyr = await page.evaluate(async () => {
        const faces = await document.fonts.load('400 18px "Golos Text Variable"','Текст');
        await new Promise(requestAnimationFrame);
        return faces.some(f => f.status === 'loaded');
      });
      expect(cyr).toBe(true);
      await expect.poll(() => headline && latin).toBe(true);
      start = await position();
      headingBefore = await legalHeadings();
    } finally { startCyrillic(); resume(); }
    const faces = await page.evaluate(async () => {
      const requests = await Promise.all([
        document.fonts.load('700 60px "Old Standard TT"','Заголовок'),
        document.fonts.load('400 18px "Golos Text Variable"','0'),
      ]);
      await document.fonts.ready;
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      return requests.every(group => group.some(f => f.status === 'loaded'));
    });
    expect(faces).toBe(true);
    const end = await position();
    const headingAfter = await legalHeadings();
    for (const [index, before] of headingBefore.entries()) {
      const after = headingAfter[index];
      expect(before.split, 'системный шрифт, ' + before.width).toEqual([]);
      expect(after.split, 'Old Standard TT, ' + after.width).toEqual([]);
      expect(Math.abs(before.height - after.height), 'высота заголовка, ' + before.width).toBeLessThanOrEqual(1);
    }
    expect(Math.abs(start.x - end.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(start.width - end.width)).toBeLessThanOrEqual(1);
    if (anchor === '.bv-section') {
      expect(start.noteWidth).toBeGreaterThan(0);
      expect(Math.abs(start.noteWidth - end.noteWidth)).toBeLessThanOrEqual(1);
    }
    if (path === '/trips/april/') {
      const legend = page.locator('dl.legend');
      await expect(legend.locator('dt')).toHaveText(['Въезд для россиян', 'Бюджет на день', 'Перелёт']);
      await expect(legend.locator('.tiers span')).toHaveText(['$ до\u00a0$80', '$$ $80–\u2060250', '$$$ от\u00a0$250']);
    }
    if (browserName === 'chromium') {
      const cls = await page.evaluate(() => (window as Window & {journalCls: number}).journalCls);
      expect(cls).toBeLessThan(.1);
    }
  });
}

test('Без визы. Условия въезда следуют сразу за перечнем регионов', async ({page}) => {
  await page.setViewportSize({width:1280,height:900});
  await page.goto('/bezviz/');
  const gap = await page.locator('.bv-rf-list').evaluate(async list => {
    await document.fonts.ready;
    const contents = document.createRange();
    contents.selectNodeContents(list);
    const label = list.nextElementSibling!.getBoundingClientRect();
    const names = contents.getBoundingClientRect();
    return {horizontal: label.left - names.right, vertical: Math.abs(names.top - label.top)};
  });
  expect(gap.vertical).toBeLessThan(10);
  expect(gap.horizontal).toBeGreaterThan(0);
  expect(gap.horizontal).toBeLessThan(24);
});

test('Сборы. На компьютере обложка занимает свою колонку ещё до появления текста', async ({page}) => {
  await page.setViewportSize({ width: 1350, height: 940 });
  await page.goto('/packing/abkhazia/april/');
  await page.evaluate(() => document.fonts.ready);
  const positions = await page.locator('.guide-opening').evaluate(wrapper => {
    const cover = wrapper.querySelector<HTMLElement>('.pmu-cover')!;
    const text = wrapper.querySelector<HTMLElement>('.pmu-manifest')!;
    const bounds = () => {
      const { x, width } = cover.getBoundingClientRect();
      return [x, width];
    };
    const complete = bounds();
    text.remove();
    try {
      return { complete, firstChunk: bounds() };
    } finally {
      wrapper.append(text);
    }
  });
  expect(positions.complete[0]).toBeGreaterThan(400);
  expect(positions.firstChunk).toEqual(positions.complete);
});
