// Проверка системного Safari через WebDriver. Сборка смонтирована только для чтения.
// Размер iframe задаёт ширину в CSS-пикселях даже при небольшом экране машины CI.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createReadStream, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { relative, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

export const routes = [
  '/', '/turkey/', '/blog/novyy-god-vietnam-2027/', '/seasons/', '/calculator/',
  '/about/', '/antarctica/', '/bezviz/', '/blog/', '/blog/tag/2026/', '/cards/',
  '/compare/abkhazia-vs-turkey/', '/compare/', '/countries/', '/events/april/', '/events/',
  '/hotels/croatia/', '/izmeneniya/', '/japan/', '/legal/cookie/', '/legal/photos/',
  '/legal/privacy/', '/legal/terms/', '/my/', '/novosti/2026-05/',
  '/novosti/2026-05-01-torres-del-paine-tariff/', '/novosti/', '/novosti/tema/kultura-i-sobytiya/',
  '/oman/', '/packing/abkhazia/', '/packing/abkhazia/april/', '/packing/',
  '/seasons/abkhazia/august/', '/status/', '/trips/april/', '/trips/november/egypt/',
  '/trips/', '/visa/abkhazia/', '/visa/', '/404.html',
  '/bali/', '/blog/tag/Trip.com/', '/blog/ala-archa-iz-bishkeka/',
];

export function preview(root) {
  const types = {html:'text/html; charset=utf-8', css:'text/css', js:'text/javascript',
    mjs:'text/javascript', json:'application/json', svg:'image/svg+xml', png:'image/png',
    jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp', avif:'image/avif', woff2:'font/woff2'};
  const files = new Map();
  for (const entry of readdirSync(root, {recursive:true, withFileTypes:true})) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath,entry.name);
    files.set('/' + relative(root,file),file);
  }
  return createServer((req,res) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'");
    if (req.method !== 'GET') return res.writeHead(405).end();
    if (req.url === '/__probe') {
      return res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><style>body{margin:0}iframe{display:block;border:0}</style><body></body>');
    }
    let path;
    try { path = decodeURIComponent(req.url.split('?')[0]); }
    catch { return res.writeHead(400).end(); }
    const file = files.get(path.endsWith('/') ? path+'index.html' : path);
    if (!file) return res.writeHead(404).end();
    res.writeHead(200,{'Content-Type':types[extname(file).slice(1)] || 'application/octet-stream'});
    createReadStream(file).on('error',() => res.destroy()).pipe(res);
  });
}

// Эта функция исполняется внутри Safari. Контроль загрузки не зависит от скорости сети.
export async function inspect({url,width}) {
  if (location.hostname !== '127.0.0.1' || location.pathname !== '/__probe') throw new Error('Ожидалась локальная проверка');
  localStorage.clear();
  localStorage.setItem('tt_consent','denied');
  const frame = document.createElement('iframe');
  frame.width = String(width);
  frame.height = '874';
  const loaded = new Promise(resolve => frame.onload = resolve);
  frame.src = url;
  document.body.replaceChildren(frame);
  await loaded;
  const w = frame.contentWindow, d = frame.contentDocument;
  const q = selector => d.querySelector(selector);
  const visible = el => !!el?.getClientRects().length;
  const tick = () => new Promise(resolve => w.requestAnimationFrame(resolve));
  const check = (ok,name) => { if (!ok) throw new Error(name); };
  check(w.location.pathname === url && w.innerWidth === width, 'URL или ширина окна');
  check(d.documentElement.dataset.journal && visible(q('h1')), 'Оформление или заголовок');
  check(!!q('.sw-head.over') === (url === '/'), 'Режим шапки');
  const images = [...d.images].filter(img => !img.closest('.leaflet-container,noscript'));
  images.forEach(img => img.loading = 'eager');
  await tick();
  await d.fonts.ready;
  const fonts = [];
  for (const el of [d.body,q('h1')]) {
    const style = w.getComputedStyle(el);
    const family = style.fontFamily.split(',')[0].replace(/["']/g,'').trim();
    check(['Golos Text Variable','Old Standard TT'].includes(family), 'Гарнитура ' + family);
    const text = el === d.body ? 'Поездка' : el.innerText.trim();
    const sample = style.fontStyle+' '+style.fontWeight+' 18px "'+family+'"';
    const faces = await d.fonts.load(sample,text);
    check(faces.length && faces.every(face => face.status === 'loaded' &&
      face.family.replace(/["']/g,'') === family), 'Загрузка шрифта ' + family);
    fonts.push(family);
  }
  await tick();
  await Promise.all(images.map(async img => {
    const source = img.currentSrc;
    try { await img.decode(); }
    catch (error) {
      // Выбор другого srcset во время декодирования отменяет запрос предыдущего файла.
      if (source === img.currentSrc) throw error;
      await img.decode();
    }
    check(img.complete && img.naturalWidth && img.alt.trim(), 'Фотография или alt');
  }));
  await tick();
  check(!/\berid\b/i.test(d.body.innerText), 'Видимый идентификатор');
  if (!['/izmeneniya/','/status/'].includes(url)) check(visible(q('footer.site-footer')), 'Подвал');
  // Safari на Mac может резервировать часть окна для вертикальной полосы прокрутки.
  const scrollWidth = () => Math.max(d.body.scrollWidth,d.documentElement.scrollWidth);
  const overflow = () => scrollWidth()-d.documentElement.clientWidth;
  check(overflow() <= 1, 'Горизонтальная прокрутка');
  if (url === '/seasons/') {
    q('.month-btn[data-month="5"]').click();
    await tick();
    check(q('#tbody tr[data-slug="turkey"] td[data-month="5"]')?.classList.contains('col-highlight'), 'Июнь');
  }
  if (url === '/calculator/') {
    q('#daysUp').click();
    await tick();
    check(q('#calcDaysDisplay')?.textContent.trim() === '8', 'Продолжительность поездки');
    const field = q('#personalCosts [data-money]:enabled');
    for (const amount of ['-12','1234']) {
      field.value = amount;
      field.dispatchEvent(new w.Event('input',{bubbles:true}));
      await tick();
      check(visible(q('#costError')) === (amount === '-12'), 'Проверка суммы');
    }
  }
  if (url === '/cards/') {
    q('button[data-system=mir]').click();
    await tick();
    check(q('#cardsGrid .ccard:not([hidden])') && !q('#cardsGrid .ccard[data-mir=no]:not([hidden])'), 'Фильтр карт');
  }
  check(overflow() <= 1, 'Прокрутка после действия');
  return {url,width,fonts,photos:images.length,height:d.documentElement.scrollHeight,
    clientWidth:d.documentElement.clientWidth,scrollWidth:scrollWidth(),overflow:overflow()};
}

async function nativeSafari() {
  const built = JSON.parse(readFileSync('dist/build-version.json','utf8'));
  assert.deepEqual(built, {commit:process.env.GITHUB_SHA,run:process.env.GITHUB_RUN_ID,attempt:process.env.ARTIFACT_PRODUCER_ATTEMPT});
  const report = {built,head:process.env.PR_HEAD,results:[],errors:[]};
  assert.match(report.head,/^[0-9a-f]{40}$/);
  const server = preview('dist');
  await new Promise((resolve,reject) => server.on('error',reject).listen(0,'127.0.0.1',resolve));
  const driver = spawn('/usr/bin/safaridriver',['--port','4445'],{stdio:'inherit'});
  let session;
  async function call(path, body, method=body ? 'POST' : 'GET') {
    const response = await fetch('http://127.0.0.1:4445'+path,{
      method,signal:AbortSignal.timeout(45000),headers:{'Content-Type':'application/json'},
      body:JSON.stringify(body),
    });
    const {value} = await response.json();
    if (!response.ok || value?.error) throw new Error(value?.message || 'WebDriver '+response.status);
    return value;
  }
  try {
    for (let i=0; i<50; i++) {
      if (driver.exitCode !== null) throw new Error('SafariDriver stopped');
      if ((await call('/status').catch(() => null))?.ready) break;
      await delay(200);
    }
    const opened = await call('/session',{capabilities:{alwaysMatch:{}}});
    assert.equal(typeof opened.sessionId,'string');
    assert.match(opened.sessionId,/^[\w-]+$/);
    session = '/session/'+opened.sessionId;
    const {browserName,browserVersion} = opened.capabilities;
    assert.match(browserName,/^safari$/i);
    assert.ok(browserVersion);
    report.browser = {browserName,browserVersion};
    console.log(report.browser,built);
    await call(session+'/url',{url:'http://127.0.0.1:'+server.address().port+'/__probe'});
    const script = 'const done=arguments[1]; ('+inspect.toString()+')(arguments[0]).then(done,e=>done({failure:e.message}));';
    for (const url of routes) for (const width of [402,1280]) {
      const row = await call(session+'/execute/async',{script,args:[{url,width}]});
      if (row?.failure || row?.url !== url || row?.width !== width) {
        report.errors.push({url,width,reason:row?.failure || 'Incomplete result'});
        console.error(url,width,row?.failure);
      } else report.results.push(row);
    }
    assert.equal(report.results.length,routes.length*2);
  } finally {
    try { if (session) await call(session,undefined,'DELETE'); }
    finally {
      if (driver.exitCode === null) driver.kill('SIGTERM');
      server.close();
      writeFileSync('safari-report.json',JSON.stringify(report,null,2));
    }
  }
  console.log('Safari:',report.results.length,'checks passed');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await nativeSafari();
}
