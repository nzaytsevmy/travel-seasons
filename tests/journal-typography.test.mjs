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
