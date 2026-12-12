import { test, expect } from './browser-fixture';

// Дашборд знал про чек-лист только «начат / не начат», хотя число собранных
// пунктов считается прямо в виджете сборов. Человеку перед вылетом важно именно
// «сколько осталось», а не факт, что он однажды открывал список.

const TRIP = { slug: 'peru', nom: 'Перу', monthIdx: 6, days: 7, people: 1, savedAt: 1 };

test.describe('Дашборд: прогресс сборов', () => {
  test('показывает, сколько пунктов собрано, а не просто «начат»', async ({ page }) => {
    // 1. Собираем часть чемодана на странице сборов.
    await page.goto('/packing/peru/july/');
    await page.evaluate(() => {
      for (const k of Object.keys(localStorage)) if (k.startsWith('pck:')) localStorage.removeItem(k);
    });
    await page.reload();

    const boxes = page.locator('.pck .pck-item:not([hidden]) .pck-cb');
    await boxes.nth(0).check();
    await boxes.nth(1).check();
    await boxes.nth(2).check();
    const progress = (await page.locator('.pck-progress-txt').first().textContent())!.trim();
    expect(progress).toMatch(/^Собрано 3 из \d+$/);

    // 2. Открываем дашборд с сохранённой поездкой в тот же месяц.
    await page.evaluate((t) => localStorage.setItem('tt_trips', JSON.stringify([t])), TRIP);
    await page.goto('/my/');

    // Ожидаем то же число, что видит человек в самом чек-листе.
    await expect(page.locator('#mypPacking')).toContainText(progress);
  });

  test('без начатых сборов зовёт открыть чек-лист', async ({ page }) => {
    await page.goto('/my/');
    await page.evaluate((t) => {
      for (const k of Object.keys(localStorage)) if (k.startsWith('pck:')) localStorage.removeItem(k);
      localStorage.setItem('tt_trips', JSON.stringify([t]));
    }, TRIP);
    await page.reload();
    await expect(page.locator('#mypPacking')).toContainText('Ещё не открыт');
  });
});

test.describe('Дашборд: шенгенские дни', () => {
  test('показывает остаток дней, посчитанный калькулятором', async ({ page }) => {
    // Считаем в калькуляторе на статье…
    await page.goto('/blog/ees-2026/');
    await page.evaluate(() => localStorage.removeItem('eesc:trips:v1'));
    await page.reload();
    const set = async (sel: string, v: string) => {
      await page.evaluate(({ sel, v }) => {
        const el = document.querySelector('.eesc')!.querySelector(sel) as HTMLInputElement;
        el.value = v; el.dispatchEvent(new Event('change', { bubbles: true }));
      }, { sel, v });
    };
    await set('[data-checkdate]', '2026-09-01');
    await set('[data-in]', '2026-06-01');
    await set('[data-out]', '2026-06-10');
    const left = (await page.locator('.eesc [data-left]').first().textContent())!.trim();
    expect(left).toBe('80');

    // …и ждём ту же цифру на дашборде.
    await page.evaluate((t) => localStorage.setItem('tt_trips', JSON.stringify([t])),
      { slug: 'peru', nom: 'Перу', monthIdx: 6, days: 7, people: 1, savedAt: 1 });
    await page.goto('/my/');
    const box = page.locator('#mypSchengenWrap');
    await expect(box).toBeVisible();
    await expect(box).toContainText('80');
  });

  test('без шенгенских поездок блок не показывается', async ({ page }) => {
    await page.goto('/my/');
    await page.evaluate((t) => {
      localStorage.removeItem('eesc:trips:v1');
      localStorage.removeItem('eesc:summary:v1');
      localStorage.setItem('tt_trips', JSON.stringify([t]));
    }, { slug: 'peru', nom: 'Перу', monthIdx: 6, days: 7, people: 1, savedAt: 1 });
    await page.reload();
    await expect(page.locator('#mypSchengenWrap')).toBeHidden();
  });
});

test('Моя поездка. При медленной загрузке пустое состояние не мигает и сбой не стирает поездку', async ({page})=>{
  await page.addInitScript(trip=>localStorage.setItem('tt_trips',JSON.stringify([trip])), TRIP);
  let release!: () => void;
  const waiting = new Promise<void>(resolve=>{release=resolve});
  await page.route('**/data/trip/peru.json',async route=>{
    await waiting;
    await route.abort();
  });
  try {
    await page.goto('/my/',{waitUntil:'domcontentloaded'});
    await expect(page.locator('.myp-pending')).toBeVisible();
    // Медленная сеть. До ответа формы пустого списка быть не должно и через 6 секунд.
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 6500)));
    await expect(page.locator('.myp-pending')).toBeVisible({timeout: 500});
    await expect(page.locator('#mypEmpty')).not.toBeVisible();
    await expect(page.locator('.myp-disclaimer')).not.toBeVisible();
  } finally { release(); }
  await expect(page.locator('#mypLede')).toContainText('Не удалось загрузить поездку');
  await expect(page.locator('#mypEmpty')).toBeVisible();
  await expect(page.locator('.myp-pending')).not.toBeVisible();
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('tt_trips')||'[]'))).toEqual([TRIP]);
});

test.describe('Переключение поездок', () => {
  const turkey = {...TRIP, slug:'turkey', nom:'Турция', days:13};
  test.beforeEach(async ({page}) => {
    await page.addInitScript(list => localStorage.setItem('tt_trips', JSON.stringify(list)), [TRIP, turkey]);
  });

  test('одно удаление после смены страны сохраняет другой план и старый ключ', async ({page}) => {
    await page.goto('/my/');
    await expect(page.locator('#mypTitle')).toHaveText('Перу');
    await page.locator('#mypTrips [data-trip="1"]').click();
    await expect(page.locator('#mypTitle')).toHaveText('Турция');
    await page.locator('#mypRemove').click();
    const [list, one] = await page.evaluate(() => ['tt_trips','tt_trip'].map(key => JSON.parse(localStorage.getItem(key) || 'null')));
    expect(list).toEqual([TRIP]);
    expect(one).toEqual(TRIP);
    await expect(page.locator('#mypTitle')).toHaveText('Перу');
  });

  test('ошибка первой страны не блокирует вторую', async ({page}) => {
    await page.route('**/data/trip/peru.json', route => route.abort());
    await page.goto('/my/');
    await expect(page.locator('#mypLede')).toContainText('Не удалось загрузить поездку');
    await expect(page.locator('#mypTrips')).toBeVisible();
    await page.locator('#mypTrips [data-trip="1"]').click();
    await expect(page.locator('#mypTitle')).toHaveText('Турция');
    await expect(page.locator('#mypDays')).toHaveValue('13');
  });

  test('запоздалый отказ не заменяет выбранный план, старая форма не пишет в другую поездку', async ({page}) => {
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.goto('/my/');
    await expect(page.locator('#mypTitle')).toHaveText('Перу');
    await page.route('**/data/trip/turkey.json', async route => {
      await pending;
      await route.abort();
    });
    try {
      const request = page.waitForRequest('**/data/trip/turkey.json');
      await page.locator('#mypTrips [data-trip="1"]').click();
      await request;
      await page.locator('#mypDays').dispatchEvent('change');
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tt_trips')!))).toEqual([TRIP, turkey]);
      await expect(page.locator('#mypDash')).toBeHidden();
      await page.locator('#mypTrips [data-trip="0"]').click();
      await expect(page.locator('#mypDash')).toBeVisible();
    } finally { release(); }
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#mypTitle')).toHaveText('Перу');
    await expect(page.locator('#mypDash')).toBeVisible();
  });

  test('при изменении порядка в соседней вкладке форма обновляет только выбранную страну', async ({page}) => {
    await page.goto('/my/');
    await expect(page.locator('#mypTitle')).toHaveText('Перу');
    await page.evaluate(() => {
      const list = JSON.parse(localStorage.getItem('tt_trips')!);
      localStorage.setItem('tt_trips', JSON.stringify(list.reverse()));
    });
    await page.locator('#mypDays').fill('9');
    await page.locator('#mypDays').blur();
    const list = await page.evaluate(() => JSON.parse(localStorage.getItem('tt_trips')!));
    expect(list[0]).toEqual(turkey);
    expect(list[1]).toMatchObject({slug:'peru',days:9});
    await page.locator('#mypRemove').click();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tt_trips')!))).toEqual([turkey]);
  });

  for (const action of ['изменение', 'удаление']) {
    test('Новая запись той же страны сохраняется при попытке выполнить ' + action + ' в старой форме', async ({page}) => {
      await page.goto('/my/');
      await expect(page.locator('#mypTitle')).toHaveText('Перу');
      const replacement = {...TRIP, monthIdx:10, savedAt:2};
      await page.evaluate(list => localStorage.setItem('tt_trips', JSON.stringify(list)), [replacement, turkey]);
      if (action === 'изменение') {
        await page.locator('#mypDays').fill('12');
        await page.locator('#mypDays').blur();
      } else {
        await page.locator('#mypRemove').click();
      }
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tt_trips')!))).toEqual([replacement, turkey]);
      await expect(page.locator('#mypMonth')).toHaveValue('10');
    });
  }

  test('Правки разных полей в двух вкладках сохраняются вместе', async ({page}) => {
    await page.goto('/my/');
    await expect(page.locator('#mypTitle')).toHaveText('Перу');
    const changed = {...TRIP, people:4, dateStart:'2027-07-14'};
    await page.evaluate(list => localStorage.setItem('tt_trips', JSON.stringify(list)), [changed, turkey]);
    await page.locator('#mypDays').fill('12');
    await page.locator('#mypDays').blur();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tt_trips')!))).toEqual([{...changed,days:12},turkey]);
    await expect(page.locator('#mypPeople')).toHaveValue('4');
    await expect(page.locator('#mypDate')).toHaveValue('2027-07-14');
  });
});
