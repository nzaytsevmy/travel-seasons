import test from 'node:test';
import assert from 'node:assert/strict';
import { searchText, matchesGuide } from '../src/utils/guide-search.js';
test('search uses all terms, normalizes punctuation and ё, and handles a reset', () => {
  const item = searchText('Пересадка в Пекине — выход в город. Самолёт, Китай');
  for (const q of ['ПЕКИН пересадка', 'Китай самолет', '  Пекин,  город ', '']) assert.ok(matchesGuide(item,q));
  for (const q of ['Пекин поезд','япония','<img onerror>']) assert.ok(!matchesGuide(item,q));
});

test('topic pages prefer shared topics and only recommend links with more reading',async()=>{
  const {topicsFor}=await import('../src/utils/guide-topics.js');
  const posts=[['Japan','Rail','Asia','Visa'],['Japan','Rail','Asia'],['Rail'],['Visa'],['Visa']].map(tags=>({data:{tags}}));
  const result=topicsFor(posts).get('Japan');
  assert.equal(result.posts.length,2);
  assert.deepEqual(result.related,['Rail','Visa']);
  assert.deepEqual(topicsFor([{data:{tags:['A','B']}}]).get('A').related,[]);
});
