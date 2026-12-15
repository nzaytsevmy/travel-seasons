import { test, expect } from './browser-fixture';
import sharp from 'sharp';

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

for (const suffix of ['', '&month=6']) {
  test(`Дневник. Сезоны сохраняют источник и якорь при фильтрации ${suffix || 'без месяца'}`, async ({page}) => {
    const path = `/seasons/?q=${encodeURIComponent('Турция')}&utm_source=telegram${suffix}#mainTable`;
    await page.goto(path);
    await expect(page.locator('#seasonsSearch')).toHaveValue('Турция');
    await expect(page.locator('#tbody tr[data-slug="turkey"]').first()).toBeVisible();
    const japan = page.locator('#tbody tr[data-slug="japan"]').first();
    await expect(japan).toHaveAttribute('hidden', '');
    await expect(page.locator('.month-btn[data-month="5"]')).toHaveAttribute('aria-pressed', String(!!suffix));
    const current = () => {
      const { searchParams, hash } = new URL(page.url());
      return { params: Object.fromEntries(searchParams), hash };
    };
    expect(current()).toEqual({ params: { q: 'Турция', utm_source: 'telegram', ...(suffix && { month: '6' }) }, hash: '#mainTable' });
    await page.locator('.month-btn[data-month="6"]').click();
    expect(current()).toEqual({ params: { q: 'турция', month: '7', utm_source: 'telegram' }, hash: '#mainTable' });
    await page.locator('#resetBtn').click();
    await expect(japan).not.toHaveAttribute('hidden', '');
    expect(current()).toEqual({ params: { utm_source: 'telegram' }, hash: '#mainTable' });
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
  await expect(page.locator('#emptyState a[href^="/trips/"]')).toHaveCount(12);
  await expect(page.locator('#emptyState a[href="/trips/july/"]')).toBeVisible();
  await page.locator('#resetBtn').click();
  await expect(page.locator('#emptyState')).not.toBeVisible();
  await expect(month).toHaveAttribute('aria-pressed','false');
});

test('Дневник. Изменение бюджета, ошибка суммы и исправление', async ({page}) => {
  await page.goto('/calculator/');
  await expect(page.locator('#addCountrySelect')).toBeEnabled();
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
  await expect(map.locator('.leaflet-tile-pane')).toHaveCSS('filter', 'none');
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

test('Дневник. Две ошибки в бюджете последовательно связаны со своими полями', async ({page}) => {
  await page.goto('/calculator/');
  const nights=page.locator('#personalNights');
  const money=page.locator('#personalCosts [data-money]:enabled').first();
  const box=page.locator('#costError');
  await nights.fill('91');
  await money.fill('-12');
  await expect(nights).toHaveAttribute('aria-errormessage','costError');
  await expect(box).toContainText('Проверьте число');
  await expect(box).toContainText('ночей');
  await nights.fill('7');
  await expect(nights).not.toHaveAttribute('aria-errormessage','costError');
  await expect(money).toHaveAttribute('aria-errormessage','costError');
  await expect(box).toContainText('Проверьте сумму');
  await expect(box).toContainText('положительную сумму');
  await money.fill('123');
  await expect(box).toBeHidden();
  await expect(page.locator('#personalCosts [aria-errormessage]')).toHaveCount(0);
});

test('Дневник. Описания фотографий и короткие ссылки без пояснений', async ({page}) => {
  await page.goto('/');
  const photos=page.locator('.journal-post .post-photo img');
  await expect(photos).toHaveCount(8);
  const repeated=await photos.evaluateAll(imgs=>imgs.filter(img=>{
    const alt=img.getAttribute('alt')?.trim();
    return !alt||alt.replace(/\s+/g,' ')===img.closest('article')?.querySelector('h3')?.textContent?.trim().replace(/\s+/g,' ');
  }).length);
  expect(repeated).toBe(0);
  await expect(page.locator('.sw-head .s-d, .mood-card p')).toHaveCount(0);
  await page.goto('/blog/novyy-god-vietnam-2027/');
  await expect(page.locator('.post-next-grid a > span')).toHaveCount(0);
  await expect(page.locator('.post-next-grid a b').first()).toBeVisible();
});

test('Дневник. Указатели и ответ о календаре в JSON-LD совпадают с текстом страницы', async ({page}) => {
  await page.goto('/seasons/');
  const result=await page.evaluate(()=>{
    const nodes=[...document.querySelectorAll('script[type="application/ld+json"]')].flatMap(tag=>{
      const data=JSON.parse(tag.textContent||'{}');
      return data['@graph']||[data];
    });
    const selectors=nodes.flatMap(node=>node.speakable?.cssSelector||[]);
    const help=nodes.flatMap(node=>node.mainEntity||[]).find(q=>q.name==='Как пользоваться таблицей сезонов?');
    const normalize=(text:string)=>text.replace(/[\u00a0\u202f\s]+/gu,' ').trim();
    return {selectors,valid:selectors.every(s=>document.querySelector(s)),help:normalize(help?.acceptedAnswer.text||''),text:normalize(document.querySelector('.season-key')?.textContent||'')};
  });
  expect(result.selectors).toContain('.season-key');
  expect(result.valid).toBe(true);
  expect(result.help).toBe(result.text);
});

test('Поездки. У ссылки на билет озвучиваются цена и направление',async ({page})=>{
  await page.goto('/trips/july/');
  const links=page.locator('a.find');
  expect(await links.count()).toBeGreaterThan(0);
  expect(await links.evaluateAll(items=>items.every(a=>{
    const norm=(s:string)=>s.toLowerCase().replace(/\s+/g,' ').trim();
    const label=norm(a.getAttribute('aria-label')||'');
    return label.includes(norm(a.textContent||'')) && label.includes('москва');
  }))).toBe(true);
});

test('Сезоны. Озвученное название содержит видимый статус, месяц и регион', async ({page}) => {
  await page.goto('/seasons/');
  const cells=page.locator('#mainTable td.cell');
  expect(await cells.count()).toBeGreaterThan(0);
  const omissions=await cells.evaluateAll(items=>items.flatMap(item=>{
    const label=(item.getAttribute('aria-label')||'').toLowerCase();
    const status=item.querySelector('.badge')?.textContent?.trim().replace(/\.$/,'');
    const displayed = Array.from(item.children, n => n.textContent?.trim()).filter(Boolean).join(' ');
    const words=[displayed,status,item.getAttribute('data-label'),item.getAttribute('data-region')];
    return words.every(word=>word && label.includes(word.toLowerCase())) ? [] : [label];
  }));
  expect(omissions).toEqual([]);
});

test('Каталог. Сначала загружаются фильтры, изображения сохраняют место и источники',async ({page})=>{
  await page.goto('/countries/');
  const photos=page.locator('#cgrid .cd-ph img');
  expect(await photos.count()).toBeGreaterThan(70);
  expect(await photos.evaluateAll(items=>items.every(el=>el.getAttribute('loading')==='lazy' &&
    el.getAttribute('srcset') && el.getAttribute('width') && el.getAttribute('height')))).toBe(true);
  await photos.first().scrollIntoViewIfNeeded();
  await expect.poll(()=>photos.first().evaluate((el:HTMLImageElement)=>el.naturalWidth)).toBeGreaterThan(0);
});

test('Дневник. Смена страны в панели сезонов обновляет маршрут и атрибуцию клика', async ({page}) => {
  await page.route('https://*.tpk.mx/**',r=>r.abort());
  await page.goto('/seasons/');
  const btn=page.locator('#panelAviasales');
  const ids=new Set();
  for(const [slug,month] of [['turkey',5],['thailand',1]] as const) {
    const cell=page.locator('td.cell[data-slug="'+slug+'"][data-month="'+month+'"]').first();
    const code=await cell.getAttribute('data-iata');
    expect(code).toMatch(/^[A-Z]{3}$/);
    await cell.focus();
    await page.keyboard.press('Enter');
    await expect(btn).toBeVisible();
    const event=await btn.evaluate((el:HTMLAnchorElement)=>{
      let click:Record<string,string>|undefined;
      const record=(e:Event)=>{click=(e as CustomEvent).detail};
      document.addEventListener('tt:affiliate-click',record);
      el.addEventListener('click',e=>e.preventDefault(),{once:true});
      el.click();
      document.removeEventListener('tt:affiliate-click',record);
      return {href:el.href,click};
    });
    const url=new URL(event.href);
    expect(url.searchParams.get('u')).toBe('https://www.aviasales.ru/search/MOW15'+String(month+1).padStart(2,'0')+code+'1');
    expect(url.searchParams.get('erid')).toBeTruthy();
    expect(event.click?.contract).toBe('revenue_v2');
    expect(event.click?.destination).toBe(slug);
    expect(event.click?.cta_id).toBeTruthy();
    expect(event.click?.click_id).toMatch(/^c[a-f0-9]{20}$/);
    expect(url.searchParams.get('sub_id')).toContain(event.click?.click_id);
    ids.add(event.click?.click_id);
    await page.keyboard.press('Escape');
  }
  expect(ids.size).toBe(2);
});

test('Дневник. Цена в панели появляется только при наличии оценки', async ({page}) => {
  await page.goto('/seasons/');
  const cell=page.locator('td.cell[data-slug="turkey"]').first();
  const cta=page.locator('#panelAviasales');
  // Меняем только данные в изолированном тесте. Срок свежести проверяется на сборке.
  for(const sample of ['', '12500', '']) {
    await cell.evaluate((td,value)=>{td.dataset.price=value},sample);
    await cell.focus(); await page.keyboard.press('Enter');
    await expect(cta).toBeVisible();
    if(sample) {
      await expect(page.locator('#panelPrice')).toBeVisible();
      await expect(cta).toContainText('12 500');
      await expect(cta).toHaveClass(/panel-cta-primary/);
    } else {
      await expect(page.locator('#panelPrice')).toBeHidden();
      await expect(cta).not.toContainText('₽');
      await expect(cta).not.toHaveClass(/panel-cta-primary/);
    }
    await page.keyboard.press('Escape');
  }
});

test('Дневник. Колонки расчёта выровнены влево, в узкой вёрстке есть подписи полей', async ({page}) => {
  await page.goto('/calculator/');
  const table = page.locator('.tc-example-table');
  await expect(table).toBeVisible();
  for (const width of [402, 1023, 1024, 1280]) {
    await page.setViewportSize({width, height: 840});
    const {rows, labels, align, indent, overflow} = await table.evaluate(t => {
      const norm = (cell: Element) => (cell.textContent || '').replace(/\s+/g,' ').trim();
      const names = Array.from(t.querySelectorAll('thead th'), norm).slice(1);
      const rows = [...t.querySelectorAll('tbody tr')];
      const labels = rows.every(r => {
        const shown = [...r.querySelectorAll<HTMLElement>('.tc-example-label')].filter(e => e.offsetWidth);
        return shown.length === names.length && shown.every((e, i) => norm(e) === names[i] && e.scrollWidth <= e.clientWidth + 1);
      });
      return { rows: rows.length, labels,
        align: [...new Set([...t.querySelectorAll('th,td')].map(e => getComputedStyle(e).textAlign))],
        indent: getComputedStyle(t.querySelector('tbody th')!).paddingLeft,
        overflow: document.documentElement.scrollWidth - innerWidth };
    });
    expect(rows).toBeGreaterThan(0);
    expect(labels).toBe(width < 1024);
    expect(overflow).toBe(0);
    expect(indent).toBe('0px');
    if (width >= 1024) expect(align).toEqual(['left']);
  }
});

test('Дневник. На компьютере короткие блоки занимают всю сетку без одинокого последнего кадра', async ({page}) => {
  await page.setViewportSize({width:1280, height:900});
  for (const route of routes) {
    await page.goto(route);
    await page.evaluate(() => document.fonts.ready);
    const services = page.locator('.trip-services');
    const rows = await services.locator('.trip-services-row').evaluateAll(nodes => nodes.map(e => e.getBoundingClientRect().top));
    expect.soft(rows.length).toBe(3);
    expect.soft(new Set(rows).size, route + ' — ссылки перед подвалом').toBe(1);
    if (route === '/') {
      const gap = await page.locator('.stories-grid').evaluate(grid => {
        const [first, next] = [grid.children[1], grid.children[3]].map(e => e.getBoundingClientRect());
        return next.top - first.bottom;
      });
      expect.soft(gap, 'фотографии гидов в отдельных рядах').toBeGreaterThanOrEqual(16);
      expect.soft(gap, 'интервал между соседними гидами').toBeLessThan(80);
      const lines = await page.locator('.stories-grid .journal-post').evaluateAll(nodes =>
        nodes.map(n => n.getBoundingClientRect().top));
      expect([...new Set(lines)].map(y => lines.filter(t => t === y).length)).toEqual([2, 3, 3]);
    } else if (route === '/turkey/') {
      const hotels = await page.locator('.best-hotel-photo').evaluateAll(nodes =>
        nodes.map(n => [n.getBoundingClientRect().top, n.getBoundingClientRect().bottom]));
      expect(hotels).toHaveLength(3);
      expect(new Set(hotels.map(pair => pair.join('/'))).size).toBe(1);
      const spread = await page.locator('.om-opening').evaluate(e =>
        ['.om-hero', '.om-answer'].map(s => e.querySelector(s)!.getBoundingClientRect().top));
      expect(Math.abs(spread[0] - spread[1])).toBeLessThan(1);
      // Explicit role keeps a markerless list discoverable with VoiceOver.
      await expect(page.locator('.om-months')).toHaveAttribute('role','list');
      await expect(page.locator('.om-months').getByRole('listitem')).toHaveCount(12);
      const spots = await page.locator('.cm-item').evaluateAll(nodes => nodes.map(e => e.getBoundingClientRect().top));
      expect.soft(spots.length).toBe(7);
      expect.soft(spots.filter(y => y === spots.at(-1)).length, 'ряд с Анкарой').toBeGreaterThan(1);
    } else if (route.includes('/blog/')) {
      const photos = await page.locator('.prose .figure-wide').evaluateAll(nodes => nodes.map(e => e.getBoundingClientRect().right));
      expect.soft(photos.filter(r => r > 1120).length, 'фотографии используют правую часть разворота').toBeGreaterThanOrEqual(3);
    } else if (route === '/seasons/') {
      const heights = await page.locator('#mainTable .region-cell').evaluateAll(nodes => nodes.map(e => e.getBoundingClientRect().height).sort((a,b)=>a-b));
      expect.soft(heights[Math.floor(heights.length/2)], 'обычная высота строки календаря').toBeLessThan(80);
      expect.soft(Math.min(...heights)).toBeGreaterThanOrEqual(44);
    } else if (route === '/calculator/') {
      const gap = await page.locator('.tc-workbench').evaluate(e =>
        e.getBoundingClientRect().bottom - e.querySelector('.tc-result-section')!.getBoundingClientRect().bottom);
      expect.soft(gap, 'разница длин формы и результата').toBeLessThan(180);
    }
  }
});

test('Дневник. Активный фильтр подчёркнут, а таблица начинается у левого края', async ({page}) => {
  await page.setViewportSize({width:1280, height:900});
  for (const seasons of [true,false]) {
    await page.goto(seasons ? '/seasons/' : '/calculator/');
    if (seasons) await page.locator('.month-btn[data-month="0"]').click();
    const active = page.locator(seasons ? '.month-btn.active' : '.tc-seg-btn.active').first();
    await expect.soft(active).toHaveCSS('color', 'rgb(29, 64, 174)', {timeout:1500});
    await expect.soft(active).toHaveCSS('text-decoration-thickness', '2px', {timeout:1500});
    const table = page.locator(seasons ? '#mainTable' : '.tc-example-table');
    const first = table.locator(seasons ? '.region-cell' : 'tbody th').first();
    expect.soft(await first.evaluate(e=>getComputedStyle(e).paddingLeft)).toBe('0px');
    const style = await table.evaluate(t => {
      const css = getComputedStyle(t);
      return [css.borderTopColor, css.borderBottomColor, css.borderTopStyle, css.borderBottomStyle];
    });
    expect.soft(style).toEqual(['rgb(21, 23, 26)', 'rgb(21, 23, 26)', 'solid', 'solid']);
  }
});

test('Каталог. Разрешение снимка учитывает обрезку по высоте и смену карточки после поиска', async ({page}) => {
  await page.setViewportSize({width:402,height:874});
  await page.goto('/countries/');
  const photo=page.locator('#cgrid .cd[data-slug="tanzania"] img');
  const enoughPixels=async () => {
    await photo.scrollIntoViewIfNeeded();
    await expect.poll(()=>photo.evaluate((img:HTMLImageElement)=>{
      const box=img.parentElement!.getBoundingClientRect();
      const ratio=Number(img.getAttribute('width'))/Number(img.getAttribute('height'));
      const candidates=img.srcset.split(',').map(s=>s.trim().split(/\s+/));
      const selected=candidates.find(([url])=>new URL(url,location.href).href===img.currentSrc);
      const largest=Math.max(...candidates.map(([,w])=>parseInt(w)));
      const needed=Math.max(box.width,box.height*ratio)*devicePixelRatio;
      return img.complete && img.naturalWidth>0 && box.height>0 &&
        parseInt(selected?.[1]||'0')>=Math.floor(Math.min(largest,needed));
    })).toBe(true);
  };
  await expect(photo).toHaveCSS('object-fit','cover');
  await enoughPixels();
  await page.locator('#catSearch').fill('Танзания');
  await expect(page.locator('#cgrid .cd:not([hidden])')).toHaveCount(1);
  await expect.poll(()=>photo.evaluate(img=>img.getBoundingClientRect().width)).toBeGreaterThan(300);
  await enoughPixels();
});

test('Каталог. Снимки соответствуют ширине, последний ряд заполнен при фильтрации', async ({page}) => {
  await page.goto('/countries/?visa=free_evisa');
  await expect(page.locator('#cgrid .cd[hidden]').first()).toBeAttached();
  const grid = page.locator('#cgrid');
  const cover = grid.locator('.cd:not([hidden]) img').first();
  await cover.scrollIntoViewIfNeeded();
  await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  const check = await cover.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const src = img.srcset.split(',').map(s => s.trim().split(/\s+/))
      .find(([url]) => new URL(url, location.href).href === img.currentSrc);
    return {selected: parseInt(src?.[1] || '0'), displayed: img.getBoundingClientRect().width};
  });
  expect(check.selected).toBeGreaterThanOrEqual(Math.floor(check.displayed));
  const gaps = await grid.evaluate(node => {
    const cards = [...node.querySelectorAll<HTMLElement>('.cd')];
    const visible = cards.filter(el => !el.hidden);
    const box = node.getBoundingClientRect();
    const missing: number[] = [];
    // The real filtered list, then every possible remainder after leading photos.
    for (const n of [visible.length,1,2,3,4,5,6,7,8,9,10,11]) {
      visible.forEach((card, idx) => card.hidden = idx >= n);
      const end = visible[n-1].getBoundingClientRect();
      if (Math.abs(end.right - box.right) > 2) missing.push(n);
    }
    return missing;
  });
  expect(gaps).toEqual([]);
});

test.describe('Калькулятор до первой отрисовки расчёта', () => {
  test.use({javaScriptEnabled:false, viewport:{width:412, height:915}});
  test('Поле сравнения уже занимает своё место над итогом', async ({page}) => {
    await page.goto('/calculator/');
    const field = page.locator('#addCountrySelect');
    await expect(field).toBeVisible();
    await expect(field).toBeDisabled();
    const box = await field.boundingBox();
    const total = await page.locator('.tc-result-section').boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(48);
    expect(total!.y).toBeGreaterThan(box!.y + box!.height);
  });
});

test('Сезоны. Длинные пояснения к сезону и стоимости рейса помещаются в сводке', async ({page}) => {
  for (const route of ['/seasons/bali/december/', '/seasons/kamchatka/august/']) {
    await page.goto(route);
    await expect(page.locator('.seasons-facts .fact-value')).toHaveCount(6);
    for (const width of [360, 402, 767, 768, 1024, 1280]) {
      await page.setViewportSize({width, height: 840});
      await page.evaluate(() => document.fonts.ready);
      const overflow = await page.locator('.seasons-facts .fact-value').evaluateAll(nodes =>
        nodes.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent));
      expect(overflow, route + ' ' + width).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    }
  }
});

test('Сборы. Названия стран, погода и виза помещаются при перестроении каталога', async ({page}) => {
  await page.goto('/packing/');
  for (const width of [360, 402, 767, 768, 979, 980, 1024, 1120, 1280]) {
    await page.setViewportSize({width, height: 840});
    await page.evaluate(() => document.fonts.ready);
    const sizes = await page.evaluate(() => {
      const row = document.querySelector('.pl-all-list')!;
      return [document.documentElement.scrollWidth - innerWidth, row.scrollWidth - row.clientWidth,
        ...[...row.querySelectorAll('.pl-all-link, .pl-all-tag, .pl-all-name')].map(e => e.scrollWidth - e.clientWidth)];
    });
    expect(Math.max(...sizes), String(width)).toBeLessThanOrEqual(1);
  }
});

test('Поездки. Любой текущий месяц остаётся в ряду с соседним', async ({page}) => {
  await page.goto('/trips/');
  const months = page.locator('.mgrid .mc');
  await expect(months).toHaveCount(12);
  for (const width of [360, 402, 768, 901, 1024, 1280]) {
    await page.setViewportSize({width, height: 900});
    await page.evaluate(() => document.fonts.ready);
    const errors = await months.evaluateAll(items => {
      const bad: string[] = [];
      const current = items.findIndex(el => el.classList.contains('mc-now'));
      const links = items.map(el => el.querySelector('.mc-name a')!);
      const original = links.map(a => a.textContent!);
      const now = original[current]?.match(/\s+·\s+сейчас$/)?.[0];
      if (!now) return ['Нет отметки текущего месяца'];
      const names = original.map(label => label.replace(now, ''));
      for (let i=0; i<items.length; i++) {
        items.forEach((el,j) => {
          el.classList.toggle('mc-now', j === i);
          links[j].textContent = names[j] + (j === i ? now : '');
        });
        const grouped = new Map<number, number>();
        for (const el of items) {
          const box = el.getBoundingClientRect(), top = Math.round(box.top);
          grouped.set(top,(grouped.get(top) ?? 0)+1);
          const photo = el.querySelector('.mc-ph')!.getBoundingClientRect();
          if (photo.right > box.right+1 || el.scrollWidth>el.clientWidth+1) bad.push('ширина ' + i);
        }
        if ([...grouped.values()].includes(1)) bad.push('ряд ' + i);
      }
      items.forEach((el,j) => {
        el.classList.toggle('mc-now', j === current);
        links[j].textContent = original[j];
      });
      return bad;
    });
    expect(errors, String(width)).toEqual([]);
  }
});

test('Банковские карты. Прямой вход, МИР и поиск меняют видимые страны', async ({page}) => {
  await page.goto('/cards/');
  const all = page.locator('#cardsGrid .ccard');
  const shown = page.locator('#cardsGrid .ccard:visible');
  const total = await all.count();
  const supported = await page.locator('#cardsGrid .ccard:not([data-mir="no"])').count();
  expect(supported).toBeGreaterThan(0);
  expect(supported).toBeLessThan(total);
  const mir = page.locator('button[data-system="mir"]');
  await mir.click();
  await expect(mir).toHaveAttribute('aria-pressed','true');
  await expect(shown).toHaveCount(supported);
  await expect(page.locator('#cardsGrid [data-mir="no"]:visible')).toHaveCount(0);
  await page.locator('#cardsSearch').fill('неттакойстраны');
  await expect(shown).toHaveCount(0);
  await expect(page.locator('#cardsEmpty')).toBeVisible();
  await page.locator('#cardsSearch').clear();
  await page.locator('button[data-system="all"]').click();
  await expect(shown).toHaveCount(total);
  await expect(page.locator('#cardsEmpty')).toBeHidden();
});

for (const path of ['/bali/', '/turkey/']) {
  test('Карточки мест. Фото заполняет ширину карточки ' + path, async ({page})=>{
    await page.goto(path);
    await page.evaluate(()=>document.fonts.ready);
    for(const width of [402,768,901,1024,1280]){
      await page.setViewportSize({width,height:844});
      const boxes=await page.locator('.cm-item .cm-ph img').evaluateAll(nodes=>nodes.map(img=>{
        const item=img.closest('.cm-item')!.getBoundingClientRect();
        const photo=img.getBoundingClientRect();
        return [item.width,photo.width,photo.height];
      }));
      expect(boxes.length).toBeGreaterThan(1);
      for(const [item,photo,h] of boxes){
        expect(photo,width+'px').toBeGreaterThanOrEqual(item-2);
        expect(photo,width+'px').toBeLessThanOrEqual(item+1);
        expect(h,width+'px').toBeGreaterThanOrEqual(photo*.49);
      }
    }
  });
}

for (const path of ['/bolivia/', '/serbia/', '/south-korea/']) {
  test('Карточки мест. Названия помещаются в строку или переносятся ' + path, async ({page}) => {
    await page.goto(path);
    const titles = page.locator('.cm-item .cm-name');
    await expect(titles).toHaveCount(7);
    for (const width of [402, 768, 900, 901, 1024, 1152, 1279, 1280]) {
      await page.setViewportSize({width, height: 900});
      const issues = await titles.evaluateAll(async nodes => {
        await document.fonts.ready;
        return nodes.flatMap(title => {
          const card = title.closest('.cm-item')!;
          const box = card.getBoundingClientRect();
          // Clipping at the document edge can hide overflow from a page-wide scroll test.
          const range = document.createRange();
          range.selectNodeContents(title);
          const visible = [...range.getClientRects()].every(r =>
            r.left >= Math.max(0, box.left) - 0.5 && r.right <= Math.min(innerWidth, box.right) + 0.5
          );
          return visible && card.scrollWidth <= card.clientWidth + 1 ? [] : [title.textContent];
        });
      });
      expect(issues, path + ' при ширине ' + width).toEqual([]);
    }
  });
}

for (const path of ['/compare/', '/compare/turkey-vs-egypt/']) {
  test('Сравнение. Контраст букв всех месяцев ' + path, async ({page}) => {
    await page.goto(path);
    const months = page.locator('.cmp-hcell');
    await expect(months).toHaveCount(24);
    const unreadable = await months.evaluateAll(cells => {
      function luminance(color: string) {
        const rgb = color.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
        if (!rgb) throw new Error('Ожидался сплошной фон и непрозрачный текст, получен ' + color);
        const [r, g, b] = rgb.slice(1).map(value => {
          const v = Number(value) / 255;
          return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }
      return cells.map(cell => {
        const css = getComputedStyle(cell);
        const fg = luminance(css.color);
        const bg = luminance(css.backgroundColor);
        const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
        return { label: cell.getAttribute('aria-label'), ratio };
      }).filter(cell => cell.ratio < 4.5);
    });
    expect(unreadable).toEqual([]);
  });

  test('Сравнение. Две равные колонки с отступом от разделителя ' + path, async ({page}) => {
    await page.goto(path);
    await expect(page.locator('.cmp-row--head .cmp-cell--b').first()).toBeVisible();
    for (const width of [360,390,402,640,641,720,767]) {
      await page.setViewportSize({width,height:844});
      const cells = await page.locator('.cmp-row:visible').evaluateAll(rows => rows.map(row => {
        const a = row.querySelector('.cmp-cell--a')!.getBoundingClientRect();
        const right = row.querySelector('.cmp-cell--b')!;
        const b = right.getBoundingClientRect();
        const style = getComputedStyle(right);
        const label = row.querySelector('.cmp-cell--label')?.getBoundingClientRect();
        return [a.width, b.width, b.x - a.right + parseFloat(style.paddingLeft),
          parseFloat(style.borderLeftWidth), parseFloat(style.paddingLeft), label?.bottom || 0, a.top];
      }));
      expect(cells.length).toBeGreaterThan(2);
      for (const [a,b,gap,border,padding,bottom,top] of cells) {
        expect(Math.abs(a-b), width+'px').toBeLessThan(1);
        expect(gap, width+'px').toBeGreaterThanOrEqual(8);
        if (border) expect(padding, width+'px').toBeGreaterThanOrEqual(8);
        expect(bottom, width+'px').toBeLessThanOrEqual(top+1);
      }
    }
  });
}

for (const path of ['/maps/diani-kenya/', '/turkey/']) {
  test('Карта. Монохромный фон и синие объекты до и после зума ' + path, async ({page}) => {
    // WebKit может показывать цветные изображения даже при верном
    // computedStyle родительского слоя Leaflet. Проверяем видимые пиксели.
    const tile = await sharp({create:{width:256,height:256,channels:3,background:'#f05008'}}).png().toBuffer();
    await page.route('https://tile.openstreetmap.org/**', route =>
      route.fulfill({ contentType:'image/png', body:tile }));
    await page.goto(path);
    const map = page.locator('.cm-map, #map').first();
    await map.scrollIntoViewIfNeeded();
    for (const zoom of [false,true]) {
      if (zoom) await map.locator('.leaflet-control-zoom-in').click();
      await expect(map.locator('.leaflet-tile-pane img.leaflet-tile-loaded').first())
        .toHaveCSS('filter', 'grayscale(1) contrast(1.06)');
      await expect(map.locator('.leaflet-marker-pane')).toHaveCSS('filter', 'none');
      await expect(map.locator('.leaflet-overlay-pane')).toHaveCSS('filter', 'none');
      await expect.poll(async () => {
        const image = await map.screenshot({ animations:'disabled', scale:'css' });
        const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({resolveWithObject:true});
        let color = 0, grey = 0, blue = 0;
        for (let i=0;i<data.length;i+=3) {
          const r=data[i], g=data[i+1], b=data[i+2];
          if (r>202 && g<130 && b<58) color++;
          if (Math.abs(r-g)<=2 && Math.abs(g-b)<=2 && r>94 && r<127) grey++;
          if (b>r+80 && b>g+50) blue++;
        }
        return { orangeTile:color>10, greyTile:grey>info.width*info.height*.25, blueMarker:blue>100 };
      }).toEqual({orangeTile:false,greyTile:true,blueMarker:true});
    }
  });
}

test('Главная. При раздельной загрузке прямого и курсивного начертания заголовок остаётся на месте', async ({page}) => {
  await page.setViewportSize({width:1280, height:900});
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  let italicRequested = false;
  await page.route(/\.woff2(\?|$)/i, async route => {
    if (/italic|golos[^/]*latin/i.test(route.request().url())) {
      if (/old-standard-tt-cyrillic-400-italic/i.test(route.request().url())) italicRequested = true;
      await wait;
    }
    await route.continue();
  });
  const title = page.locator('#homeTitle');
  const bounds = () => title.evaluate(el => {
    const {y, height} = el.getBoundingClientRect();
    return {y, height};
  });
  let before;
  try {
    await page.goto('/', {waitUntil:'domcontentloaded'});
    await page.evaluate(async () => {
      await document.fonts.load('700 88px "Old Standard TT"','Куда');
      await document.fonts.load('400 16px "Golos Text Variable"','Никита');
      await new Promise(requestAnimationFrame);
    });
    await expect.poll(() => italicRequested).toBe(true);
    await expect(title.locator('.rd')).toHaveCSS('font-style','italic');
    before = await bounds();
  } finally { release(); }
  const loaded = await page.evaluate(async () => {
    const faces = await document.fonts.load('italic 400 88px "Old Standard TT"', 'засколько');
    await document.fonts.ready;
    return faces.some(face => face.style === 'italic' && face.status === 'loaded' &&
      face.family.replace(/["']/g, '') === 'Old Standard TT');
  });
  expect(loaded).toBe(true);
  const after = await bounds();
  expect(Math.abs(after.y-before.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.height-before.height)).toBeLessThanOrEqual(1);
});

test('Дневник. В строке редакции остаются пробелы между ссылками и разделителями', async ({ page }) => {
  await page.goto('/novosti/');
  await expect(page.locator('.nv-byline')).toHaveText('Редакция TravelTribe · @traveltriberu · RSS');
});

test('Сезоны. Месяц сразу учитывает введённую страну, сброс отменяет отложенный поиск', async ({page}) => {
  await page.goto('/seasons/');
  const state = await page.evaluate(() => {
    const search = document.querySelector<HTMLInputElement>('#seasonsSearch')!;
    const month = document.querySelector<HTMLButtonElement>('.month-btn[data-month="5"]')!;
    search.value = 'Турция';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    month.click();
    return {
      query: new URL(location.href).searchParams.get('q'),
      month: new URL(location.href).searchParams.get('month'),
      hidden: document.querySelector('#tbody tr[data-slug="japan"]')?.hasAttribute('hidden'),
    };
  });
  expect(state).toEqual({ query: 'турция', month: '6', hidden: true });
  const reset = page.locator('#resetBtn');
  await expect(reset).toHaveAccessibleName(/^Сброс(?: |$)/);
  await page.reload();
  await expect(page.locator('#seasonsSearch')).toHaveValue('турция');
  await expect(page.locator('#tbody tr[data-slug="japan"]').first()).toBeHidden();
  await expect(page.locator('.month-btn[data-month="5"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#seasonsSearch').fill('абвгдежз');
  await reset.click();
  await expect(page.locator('#seasonsSearch')).toHaveValue('');
  await expect(page.locator('#tbody tr[data-slug="japan"]').first()).toBeVisible();
  await expect(page).toHaveURL(/\/seasons\/$/);
});

test('Сравнение. Данные и первая таблица появляются до списка готовых разборов', async ({page}) => {
  await page.goto('/compare/?a=turkey&b=egypt');
  const table = page.locator('#cpResult .cmp-table');
  await expect(table).toBeVisible();
  await expect(table).toHaveAccessibleName(/Турция.*Египет/);
  const analysis = page.locator('#cpResult .cp-deep a');
  await expect(analysis).toHaveAttribute('href', '/compare/turkey-vs-egypt/');
  const links = page.locator('.cp-pairs');
  await expect(links).toBeVisible();
  expect(await links.evaluate(list => {
    const data = document.querySelector('#cpData');
    const init = document.querySelector('#cpCurated + script');
    return [data, init].every(node => node && (node.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING));
  })).toBe(true);
  await page.locator('#cpB').selectOption('turkey');
  await expect(page.locator('#cpResult .cp-same')).toBeVisible();
  await expect(analysis).toHaveCount(0);
  await page.locator('#cpB').selectOption('egypt');
  await expect(analysis).toHaveAttribute('href', '/compare/turkey-vs-egypt/');
  await expect(table).toHaveAccessibleName(/Турция.*Египет/);
});
