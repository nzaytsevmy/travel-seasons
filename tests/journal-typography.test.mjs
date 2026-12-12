import test from 'node:test';
import assert from 'node:assert/strict';
import { journalTypography } from '../src/utils/typo.js';
import { typoHtml } from '../tools/typo-dist.mjs';
import rehypeJournal from '../tools/rehype-journal.mjs';

test('Дневник. Типограф не удваивает символы при повторном прогоне', () => {
  const price = 'В "Каш" - на 2-3 дня за 12 300 ₽';
  assert.equal(journalTypography('2027 во Вьетнаме'), '2027 во\u00a0Вьетнаме');
  const once = journalTypography(price);
  assert.equal(once, 'В\u00a0«Каш»\u00a0— на\u00a02–\u20603\u00a0дня за\u00a012\u202f300\u00a0₽');
  assert.equal(journalTypography(once), once);
  assert.equal(journalTypography('https://traveltribe.ru/trips/11-22/'), 'https://traveltribe.ru/trips/11-22/');
});
test('Дневник. У MD и MDX сохраняются код, внешние параметры и якоря', () => {
  for (const extension of ['md', 'mdx']) {
    const text = 'На "рынок"';
    const tree = { type:'root', children: [
      {type:'element', tagName:'h2', properties:{id:'s-1'}, children:[{ type:'text',value:text }]},
      {type:'element', tagName:'code', children:[{ type:'text',value:text }]},
    ] };
    rehypeJournal()(tree,{path:'/src/content/blog/novyy-god-vietnam-2027.' + extension});
    assert.equal(tree.children[0].children[0].value,'На\u00a0«рынок»');
    assert.equal(tree.children[0].properties.id,'s-1');
    assert.equal(tree.children[1].children[0].value,text);
  }
  const opaque = '<code>в "коде"</code><script type="application/ld+json">{"a":"за 10 ₽"}</script><svg>за 10 ₽</svg>';
  const addr = '<a title="за 10 ₽" href="/?u=11-22&amp;erid=test">Каш</a>';
  const before = '<html data-journal="home"><p>Поездка в ' + addr + '</p>' + opaque + '</html>';
  const after = typoHtml(before);
  assert.equal(after, before.replace(' в ', ' в\u00a0'));
  assert.equal(typoHtml(after), after);
});

test('Дневник. Разделы сохраняют порядок, якоря и исходные узлы MDX', () => {
  const original = [
    {type:'mdxjsEsm', value:'import Photo from "./Photo.astro"'},
    {type:'element', tagName:'h2', properties:{id:'intro'}, children:[]},
    {type:'element', tagName:'p', children:[]},
    {type:'element', tagName:'h2', properties:{id:'town'}, children:[]},
    {type:'mdxJsxFlowElement', name:'figure', children:[]},
    {type:'element', tagName:'aside', properties:{className:['trip-context']}, children:[]},
    {type:'element', tagName:'h2', properties:{id:'visa'}, children:[]},
    {type:'element', tagName:'p', children:[]},
  ];
  const tree = {type:'root', children:[...original]};
  const transform = rehypeJournal();
  transform(tree,{path:'/src/content/news/update.mdx'});
  assert.deepEqual(tree.children,original);
  transform(tree,{path:'/src/content/blog/ordinary.mdx'});
  assert.equal(tree.children.length, 4);
  const post={path:'/src/content/blog/novyy-god-vietnam-2027.mdx'};
  transform(tree,post);
  transform(tree,post);
  const [esm,...chapters]=tree.children;
  assert.equal(esm, original[0]);
  assert.deepEqual(chapters.map(c=>c.properties.className[1]),['diary-intro','diary-photo','diary-text']);
  assert.deepEqual(chapters.flatMap(c=>c.children),original.slice(1));
});

test('Дневник. Снимок и alt остаются без подписи, сведения о правах сохраняются', () => {
  const img = {type:'element', tagName:'img', properties:{alt:'Мост в Каше', src:'photo.jpg'}};
  const legend = value => ({type:'element', tagName:'figcaption', children:[{ type:'text',value }]});
  const figure = {type:'element', tagName:'figure', children:[img,legend('Мост'),legend('© Автор')]};
  rehypeJournal()({type:'root', children:[figure]}, {path:'/src/content/blog/example.md'});
  assert.deepEqual(figure.children, [img,legend('© Автор')]);
});

test('Дневник. Таблица получает безопасные названия полей один раз и без изменений в скрипте', () => {
  const t = '<table><thead><tr><th>Отель &quot;А&quot;</th><th>Цена</th></tr></thead><tbody><tr><td>Каш</td><td>100 ₽</td></tr></tbody></table>';
  const before = '<html data-journal="calendar"><script>'+t+'</script>'+t;
  const after = typoHtml(before);
  assert.ok(after.startsWith('<html data-journal="calendar"><script>'+t+'</script>'));
  assert.ok(after.includes('data-label="Отель &quot;А&quot;"'));
  assert.ok(after.includes('data-label="Цена"'));
  assert.equal(typoHtml(after), after);
  assert.ok(!typoHtml(before.replace('calendar','seasons')).includes('data-diary-table'));
});

test('Дневник. До назначения id заголовок сохраняет пробелы, из которых Astro делает дефисы', () => {
  const title = 'Памуккале + Эфес (1 день каждый)';
  const heading = {type:'element', tagName:'h3', properties:{}, children:[{ type:'text',value:title }]};
  rehypeJournal()({type:'root',children:[heading]},{path:'/src/content/blog/turkey-guide-2026.mdx'});
  assert.equal(heading.children[0].value,title);
  const html='<html data-journal="article"><h3 id="памуккале--эфес-1-день-каждый">'+title+'</h3>';
  assert.ok(typoHtml(html).includes('id="памуккале--эфес-1-день-каждый"'));
  assert.ok(typoHtml(html).includes('1\u00a0день'));
});

test('Знак сравнения в media не закрывает тег и не меняет размеры изображения', () => {
  const links = `<link rel="preload" media="(width > 767px)" imagesizes="calc(100vw - 32px)">
    <img alt='Акция 3 > 2' sizes='calc((100vw - 32px) * .92)' src="/a.webp">`;
  const html = '<html data-journal="hotels">' + links + '<p>Жить в Каше</p></html>';
  assert.equal(typoHtml(html), html.replace('в Каше','в\u00a0Каше'));
});

test('без разрыва короткого уточнения, с переносом перед предлогом после года', () => {
  for (const [source, expected] of [
    ['$300–500 на 10 дней', '$300–\u2060500 на\u00a010\u00a0дней'],
    [' ($300–500 на 10 дней)', '\u00a0($300–\u2060500\u00a0на\u00a010\u00a0дней)'],
    ['2026 без франшизы', '2026 без\u00a0франшизы'],
    ['Royal Corin - Adults Only', 'Royal Corin - Adults Only'],
    ['Бали - остров', 'Бали\u00a0— остров'],
  ]) {
    assert.equal(journalTypography(source), expected);
    assert.equal(journalTypography(expected), expected);
  }
});

test('короткое пояснение после выделения измеряется вместе с предыдущим словом', () => {
  const format = content => typoHtml('<html data-journal="article"><p>' + content + '</p></html>');
  const long = format('<strong>Наличные в евро или долларах</strong>' + journalTypography(' ($300–500 на 10 дней)'));
  assert.ok(long.includes('</strong> ($300–\u2060500\u00a0на\u00a010\u00a0дней)'));
  assert.equal(typoHtml(long),long);
  assert.ok(format('<a>Турцию</a> (макс 90/180)').includes('</a>\u00a0(макс\u00a090/\u2060180)'));
});
