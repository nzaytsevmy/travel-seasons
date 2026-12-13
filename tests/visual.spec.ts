import sharp from 'sharp';
import { test, expect } from './browser-fixture';

// Блокируем сторонние трекеры на КАЖДОМ тесте — чтобы Playwright не накручивал
// Я.Метрику и Ahrefs (визиты с localhost попадали в реальную статистику).
test.beforeEach(async ({ page }) => {
  await page.route(/mc\.yandex\.ru|analytics\.ahrefs\.com|googletagmanager|google-analytics/, route => route.abort());
});

// Страницы для visual regression.
// ПОЛИТИКА: пиксельно снимаем ШАБЛОНЫ (лендинги, хабы, тулы) и две статьи-канарейки.
// Обычные статьи помечены content: true и пиксельно НЕ снимаются — их текст мы
// намеренно обновляем ради свежести (Яндекс её поощряет), и каждый такой рефреш
// ломал бы эталон и тянул пересъёмку linux. Их держат структурные тесты ниже
// (no-overflow / no-broken-images / no-css-escapes), они от правок текста не падают.
// Канарейки на блоговую вёрстку (пиксельные, правишь — пересними эталон):
//   blog-kamchatka — единственный пост со всеми блоговыми компонентами сразу
//                    (PricingCards + FlightRoutes + TOC);
//   blog-novoafon  — прозовые markdown-таблицы (18 строк).
const PAGES: { slug: string; name: string; dynamic?: boolean; content?: boolean }[] = [
  // dynamic: главная, /trips/ и /bezviz/ рендерят ТЕКУЩИЙ месяц через
  // new Date().getMonth() («куда поехать в августе»). Первого числа любого
  // месяца пиксельный эталон разъезжается сам, без единой правки кода —
  // 01.08.2026 это уронило CI на двух PR подряд, и оба раза виноват был
  // календарь, а не изменения. Структуру этих страниц держат тесты
  // no-overflow / no-broken-images / no-css-escapes ниже.
  { slug: '/',                              name: 'home', dynamic: true },
  // dynamic: листинг блога меняется на КАЖДЫЙ новый пост (featured-карточка, счётчик
  // статей, облако тегов) → пиксельный снапшот тут даёт ложный фейл каждую публикацию
  // и тянет пересъёмку linux-эталонов. Best practice — не снапшотить волатильный
  // контент. Структуру ленты держат тесты no-overflow / no-broken-images ниже, а вид
  // карточек — baseline'ы самих постов. Итог: новый пост эталоны НЕ трогает.
  { slug: '/blog/',                         name: 'blog-index', dynamic: true },
  // Страница печатает дату ежедневной выгрузки цен — эталон устаревает каждое
  // утро. Проверено А/Б на чистом коде 02.08.2026: падает и без наших правок.
  { slug: '/seasons/',                      name: 'seasons', dynamic: true },
  { slug: '/trips/',                        name: 'trips', dynamic: true },     // сезонный блок «текущий месяц»
  { slug: '/countries/',                    name: 'countries' },
  { slug: '/blog/japan-guide-2026/',        name: 'blog-japan', content: true },
  { slug: '/blog/bolivia-guide-2026/',      name: 'blog-bolivia', content: true },   // 4-кол таблица сезонов + PricingCards
  { slug: '/blog/peru-guide-2026/',         name: 'blog-peru', content: true },      // wide table (Inca Trail vs Salkantay vs Lares)
  { slug: '/blog/kamchatka-guide-2026/',    name: 'blog-kamchatka' }, // РФ-пилот: TOC + FlightRoutes + богатые сезоны
  { slug: '/blog/chto-vzyat-na-more-2026/', name: 'blog-more-checklist', content: true }, // пиллар + интерактив-чеклист (sea preset, locked)
  { slug: '/packing/egypt/june/',           name: 'packing-egypt-june' },  // [month] + встроенный чеклист (sea)
  { slug: '/blog/ees-2026/',                name: 'blog-ees', content: true },            // YMYL explainer + тул-таблица (SEO-аудit)
  { slug: '/blog/kuda-na-more-s-rebenkom-2026/', name: 'blog-kuda-more-deti', content: true }, // дискавери-пилот: листикл + встроенный чеклист
  { slug: '/packing/',                      name: 'packing-landing' },        // /packing/ landing: 70 country cards
  { slug: '/packing/japan/',                name: 'packing-country-japan' },  // консолидированный хаб: упаковка по сезонам
  { slug: '/blog/ozero-ritsa-2026/',        name: 'blog-ritsa', content: true },             // support-страница Абхазии: POI + PricingCards
  { slug: '/blog/novoafonskaya-peschera-2026/', name: 'blog-novoafon' },      // support-страница Абхазии: POI + таблицы
  { slug: '/blog/kareliya-guide-2026/',     name: 'blog-karelia', content: true },           // пиллар Карелии: PricingCards + таблицы
  { slug: '/blog/gornyy-park-ruskeala-2026/', name: 'blog-ruskeala', content: true },        // POI Карелии: бюджет-таблицы
  { slug: '/blog/ostrov-kizhi-2026/',       name: 'blog-kizhi', content: true },             // POI Карелии
  { slug: '/blog/ostrov-valaam-2026/',      name: 'blog-valaam', content: true },            // POI Карелии
  // Лента «Свежее о стране» на хабе помечена data-volatile и в кадр не идёт (см. выше в тесте):
  // сам шаблон хаба остаётся под пиксельным эталоном, волатильным был только этот один блок.
  { slug: '/turkey/',                       name: 'country-hub-turkey' },     // хаб страны: manifest + TripSaveButton + aff-CTA
  { slug: '/trips/july/turkey/',            name: 'trips-july-turkey' },      // trips-детальная: findcta + TripSaveButton
  { slug: '/bezviz/',                       name: 'bezviz', dynamic: true },   // сезонный блок «текущий месяц»
  // Лента меняется каждый день, когда робот публикует: пиксельный эталон устарел
  // бы к следующему утру. Структурные проверки при этом идут.
  { slug: '/novosti/',                      name: 'novosti', dynamic: true },
  // Страница заметки — свой тип с 10.08.2026. Пиксельный эталон не снимаем:
  // набор заметок меняется ежедневно, и снимок конкретной был бы заложником
  // робота. Структуру держат no-overflow / no-broken-images / no-css-escapes.
  { slug: '/novosti/2026-05-01-torres-del-paine-tariff/', name: 'novosti-item', content: true },
  // ⛔ Хаб виз добавлен 28.08.2026: это денежная страница, и на ней появился
  //    блок-ответ первого экрана. До этого она не была канарейкой вовсе —
  //    новый блок на всю ширину прошёл бы мимо пиксельного прогона.
  { slug: '/visa/',                         name: 'visa-index' },
  { slug: '/compare/',                      name: 'compare-index' },          // компаратор-тул: пикер + динамический результат + CTA
  { slug: '/compare/turkey-vs-egypt/',      name: 'compare-pair' },           // кураторская пара: CompareTable + byline + CTA
  { slug: '/events/',                       name: 'events-index' },           // годовой хаб событий + byline
  { slug: '/events/july/',                  name: 'events-july' },            // месяц: списки событий + byline + CTA
  { slug: '/my/',                           name: 'my' },                     // «Моя поездка» (noindex, клиентское состояние)
];

for (const page of PAGES) {
  test(`${page.name} — visual`, async ({ page: pwPage }) => {
    // Динамические листинги пиксельно не сравниваем (см. коммент к PAGES): их структуру
    // держат тесты no-overflow / no-broken-images / no-css-escapes ниже.
    test.skip(!!page.dynamic, 'динамический листинг: снапшот меняется на каждый пост');
    test.skip(!!page.content, 'контентная статья: пиксельный снапшот ломался бы от каждого обновления текста');
    await pwPage.goto(page.slug);
    // ⛔ Шрифт бренда подключён с font-display:optional: не успел файл к ПЕРВОЙ раскладке —
    //    движок рисует страницу запасным шрифтом до конца её жизни и потом НЕ подменяет (так
    //    выбрано ради нулевого сдвига вёрстки). Значит одна и та же сборка даёт два законных
    //    вида, и fullPage-снимок краснеет через раз: 12.09.2026 реестр виз на телефоне выходил
    //    то 25 605, то 25 625 px высотой. Колонки сетки карточек считаются по самому длинному
    //    слову, а у запасного шрифта оно другой ширины — отсюда и разъезд. Повторный заход
    //    берёт шрифт из кеша и всегда укладывает текст брендовым: это вид, который видят
    //    читатели на любой странице после первой. Допуск и fullPage не тронуты.
    await pwPage.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
    await pwPage.reload();
    // Дай шрифтам и lazy-картинкам подгрузиться
    await pwPage.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
    // Принудительно сбрось theme в light чтобы baseline стабилен
    await pwPage.evaluate(() => {
      localStorage.removeItem('theme');
      document.documentElement.classList.remove('dark-theme');
    });
    // Сбрось анимации (для стабильных скринов)
    await pwPage.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    // ⛔ Блоки с появлением по прокрутке принудительно ПОКАЗЫВАЕМ. Гашения
    //    переходов мало: до того, как наблюдатель прокрутки заметит блок, у него
    //    стоит opacity 0, и полный снимок ловит страницу в случайном состоянии.
    //    28.08.2026 облако дважды объявило страницу виз нестабильной — два
    //    снимка подряд на ОДНОЙ машине выходили разными. Вылезло это после
    //    перестановки блоков: реестр из 74 карточек с появлением по прокрутке
    //    переехал наверх. Сама страница так и рисуется людям, которые просят
    //    убрать движение, — снимаем именно этот вид.
    await pwPage.addStyleTag({ content: '[data-reveal], [data-reveal].is-revealed { opacity: 1 !important; transform: none !important; }' });
    // Волатильные блоки (data-volatile) в пиксельный эталон НЕ берём: их наполняет робот
    // новостей, и снимок устаревал бы к следующему утру. 23.08.2026 первая же заметка про
    // Турцию удлинила /turkey/ с 14 546 до 14 802 px и уронила country-hub-turkey на всех
    // четырёх движках — на ЧИСТОМ main, без чужих правок (A/B в изолированной копии).
    // Почему display:none, а не mask: маска закрашивает прямоугольник, но НЕ фиксирует
    // высоту страницы, а fullPage-снимок сверяет размер ДО сравнения пикселей — рост
    // ленты на одну заметку всё равно давал бы жёсткий фейл.
    // Структуру самого блока держат no-overflow / no-broken-images / no-css-escapes ниже:
    // они идут по нетронутой странице, без этого стиля.
    await pwPage.addStyleTag({ content: '[data-volatile] { display: none !important; }' });
    // Детерминизм fullPage: догрузить lazy-картинки и дать им декодироваться ДО скрина —
    // иначе на длинных постах (kamchatka и др.) картинки догружаются во время capture → флейк.
    await pwPage.evaluate(() => {
      document.querySelectorAll('img').forEach((img: HTMLImageElement) => {
        img.loading = 'eager';
        img.fetchPriority = 'high';
        img.decoding = 'sync';
      });
    });
    await pwPage.evaluate(async () => {
      for (let y = 0; y <= document.body.scrollHeight; y += 600) {
        window.scrollTo(0, y);
        await new Promise(r => setTimeout(r, 80));
      }
      window.scrollTo(0, 0);
      await new Promise(r => setTimeout(r, 600));
    });
    await pwPage.evaluate(async () => {
      const imgs = Array.from(document.querySelectorAll('img')) as HTMLImageElement[];
      await Promise.all(imgs.filter(img => img.getBoundingClientRect().width > 0).map(img => img.decode()));
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    });
    // Главную клипуем до вьюпорта (не fullPage): её лента «Свежие истории» ниже сгиба
    // и в кадр не попадает, поэтому верхний регион стабилен. Контентные страницы — fullPage.
    const listing = page.name === 'home';
    // timeout 20с (дефолт expect — 5с). toHaveScreenshot крутит цикл стабилизации
    // (снимок → сравнить с предыдущим → повтор до совпадения двух подряд, внутри
    // ждёт и шрифты). На двух самых длинных fullPage (blog-japan, country-hub-turkey)
    // в webkit на linux-раннере 5с не хватало — падал на «waiting for fonts». 20с
    // даёт циклу дойти до совпадения. Строгость (maxDiffPixelRatio/threshold) та же:
    // это НЕ ослабление сравнения, а запас времени на устаканивание. timeout — опция
    // ВЫЗОВА (в конфиге expect.toHaveScreenshot этого ключа в текущей версии нет).
    await expect(pwPage).toHaveScreenshot(`${page.name}.png`, { fullPage: !listing, timeout: 20_000 });
    if (page.name === 'country-hub-turkey') {
      // На длинной странице допуск для всего снимка может пропустить пустой кадр.
      // Сверяем нижние фото в эталоне и после прокрутки к каждому на самой странице.
      const photos = pwPage.locator('.om-practice img');
      await expect(photos).toHaveCount(3);
      const reference = test.info().snapshotPath(`${page.name}.png`, {kind:'screenshot'});
      for (let index = 0; index < 3; index++) {
        const photo = photos.nth(index);
        const area = await photo.evaluate(async img => {
          img.scrollIntoView({block:'center', behavior:'instant'});
          await (img as HTMLImageElement).decode();
          await new Promise(requestAnimationFrame);
          const {x, y, width, height} = img.getBoundingClientRect();
          return {left: Math.round(x + scrollX), top: Math.round(y + scrollY),
            width: Math.floor(width), height: Math.floor(height)};
        });
        const actual = await photo.screenshot({scale:'css', animations:'disabled'});
        for (const [source, image] of [['эталон', sharp(reference).extract(area)], ['страница', sharp(actual)]] as const) {
          const values = await image.resize(45, 45, {fit:'fill'}).extract({left:9, top:9, width:27, height:27})
            .greyscale().raw().toBuffer();
          expect(Math.max(...values) - Math.min(...values), `${source}, фото ${index + 1}`).toBeGreaterThan(20);
        }
      }
    }
  });

  test(`${page.name} — no overflow horizontal`, async ({ page: pwPage }) => {
    await pwPage.goto(page.slug);
    await pwPage.waitForLoadState('domcontentloaded');
    const overflow = await pwPage.evaluate(() => {
      const vw = window.innerWidth;
      const bad: { tag: string; cls: string; w: number; right: number }[] = [];
      // Утилита: элемент внутри overflow-scroll контейнера? Это норма (карты, таблицы)
      const inScrollContainer = (el: Element): boolean => {
        let p: Element | null = el.parentElement;
        while (p && p !== document.body) {
          const o = getComputedStyle(p).overflowX;
          if (o === 'auto' || o === 'scroll' || o === 'hidden') return true;
          p = p.parentElement;
        }
        return false;
      };
      document.querySelectorAll('*').forEach(el => {
        if (inScrollContainer(el)) return;
        const r = el.getBoundingClientRect();
        if (r.right > vw + 1 && r.width > 0 && r.left < vw) {
          bad.push({
            tag: el.tagName.toLowerCase(),
            cls: (el as HTMLElement).className?.toString().slice(0, 60) || '',
            w: Math.round(r.width),
            right: Math.round(r.right),
          });
        }
      });
      return bad;
    });
    expect(overflow, JSON.stringify(overflow, null, 2)).toEqual([]);
  });

  test(`${page.name} — no broken images`, async ({ page: pwPage }) => {
    await pwPage.goto(page.slug);
    await pwPage.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
    // Сделай все картинки eager (lazy в Playwright не успевает) и подожди декодирование
    await pwPage.evaluate(() => {
      document.querySelectorAll('img').forEach((img: HTMLImageElement) => {
        img.loading = 'eager';
        img.fetchPriority = 'high';
      });
    });
    // У каталога все обложки — native img с src/srcset: eager выше и decode ниже
    // проверяют каждую, включая последнюю вне экрана. Искусственная прокрутка
    // всей ленты раздувает WebKit GPU >2 ГиБ даже на чистом main (24.09.2026).
    // На остальных страницах scroll нужен для IntersectionObserver карты.
    // Пиксельные снимки и overflow-проверки этим исключением не затронуты.
    if (page.name !== 'blog-index') {
      await pwPage.evaluate(async () => {
        for (let y = 0; y <= document.body.scrollHeight; y += 400) {
          window.scrollTo(0, y);
          await new Promise(r => setTimeout(r, 100));
        }
        window.scrollTo(0, 0);
        await new Promise(r => setTimeout(r, 1500));
      });
    }
    // Дополнительный wait — decode всех картинок которые получили src
    await pwPage.evaluate(async () => {
      // Ниже проверяем только свои картинки: внешние плитки карты могут
      // зависнуть в decode() и исчерпать timeout, хотя в broken не входят.
      const imgs = (Array.from(document.querySelectorAll('img')) as HTMLImageElement[])
        .filter(img => {
          const адрес = img.currentSrc || img.src;
          return адрес && (адрес.startsWith(location.origin) || адрес.startsWith('data:'));
        });
      await Promise.all(imgs.map(img => img.decode().catch(() => {})));
    });
    const broken = await pwPage.evaluate(() => {
      const bad: { src: string; alt: string }[] = [];
      document.querySelectorAll('img').forEach((img: HTMLImageElement) => {
        const адрес = img.currentSrc || img.src;
        if (!адрес) return;
        // ⛔ Карта тянет плитки с чужого сервера. Под нагрузкой часть из них
        //    не успевает прийти, и проверка краснела на нетронутых страницах
        //    (27.08: пять падений подряд, поодиночке те же страницы зелёные).
        //    Здесь мы охраняем СВОИ картинки — чужой сервер нам не подчиняется.
        if (!адрес.startsWith(location.origin) && !адрес.startsWith('data:')) return;
        if (img.naturalWidth === 0) {
          bad.push({ src: адрес.split('/').pop() || '', alt: img.alt.slice(0, 60) });
        }
      });
      return bad;
    });
    expect(broken, `Broken images: ${JSON.stringify(broken, null, 2)}`).toEqual([]);
  });

  test(`${page.name} — no literal CSS escapes`, async ({ page: pwPage }) => {
    await pwPage.goto(page.slug);
    await pwPage.waitForLoadState('domcontentloaded');
    // Catches "\00a0", "\\nnnn" в rendered text content (как баг с table data-label).
    const matches = await pwPage.evaluate(() => {
      const text = document.body.innerText;
      const regex = /\\[0-9a-fA-F]{4}/g;
      const m = text.match(regex);
      return m ? Array.from(new Set(m)) : [];
    });
    expect(matches, `Found literal CSS escapes in text: ${matches.join(', ')}`).toEqual([]);
  });
}
