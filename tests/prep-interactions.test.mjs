import assert from 'node:assert/strict';
import test from 'node:test';
import { recordPrepInteraction, recordPrepRouteClick } from '../src/scripts/prep-interactions.js';

test('preparation interaction requires explicit consent and tolerates blocked storage', () => {
  const calls = [];
  let consent = null;
  let blocked = false;
  const previousWindow = globalThis.window;
  globalThis.window = {
    __analyticsEnabled: true,
    ym: (...args) => calls.push(args),
    localStorage: { getItem: () => {
      if (blocked) throw new Error('Storage unavailable');
      return consent;
    } },
  };
  try {
    assert.equal(recordPrepInteraction('packing_copy'), false);
    consent = 'denied';
    assert.equal(recordPrepInteraction('packing_copy'), false);
    blocked = true;
    assert.equal(recordPrepInteraction('packing_copy'), false);
    assert.deepEqual(calls, []);
    blocked = false;
    consent = 'granted';
    assert.equal(recordPrepInteraction('packing_copy'), true);
    assert.deepEqual(calls, [[95832375, 'params', { travel_prep: { packing_copy: 1 } }]]);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('only consented pilot clicks to a second internal path send navigation parameters', t => {
  const source = new URL('https://traveltribe.ru/blog/kuba-tury-2027/?campaign=example');
  const calls = [];
  let consent = 'denied';
  const previousWindow = globalThis.window;
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });
  globalThis.window = {
    location: source,
    __analyticsEnabled: true,
    ym: (...args) => calls.push(args),
    localStorage: { getItem: () => consent },
  };

  const insurance = '/blog/cuba-insurance-2026/';
  function click(href, { placement, inlineTarget, type = 'click', button = 0, defaultPrevented = false, isTrusted = true } = {}) {
    const url = new URL(href, source);
    const link = {
      origin: url.origin,
      pathname: url.pathname,
      dataset: { prepRoute: placement },
      closest: () => inlineTarget ? { dataset: { prepInlineTarget: inlineTarget } } : null,
      getAttribute: () => href,
    };
    return recordPrepRouteClick({ target: { closest: () => link }, type, button, defaultPrevented, isTrusted });
  }

  assert.equal(click(insurance, { inlineTarget: insurance }), false);
  consent = 'granted';
  assert.equal(click('/blog/another/', { inlineTarget: insurance }), false);
  assert.equal(click('https://travel.example/path/', { placement: 'blog_after_article' }), false);
  assert.equal(click('#section', { placement: 'blog_after_article' }), false);
  assert.equal(click(insurance, { inlineTarget: insurance, isTrusted: false }), false);
  assert.equal(click(insurance, { inlineTarget: insurance, defaultPrevented: true }), false);
  assert.equal(click('/packing/cuba/', { placement: 'blog_after_article', type: 'auxclick', button: 2 }), false);
  assert.equal(click(insurance, { inlineTarget: insurance }), true);
  assert.equal(click('/packing/cuba/?campaign=example#list', { placement: 'blog_after_article', type: 'auxclick', button: 1 }), true);
  assert.deepEqual(calls, [
    [95832375, 'params', { travel_prep: { route_link: { '/blog/kuba-tury-2027/': { blog_inline: { [insurance]: 1 } } } } }],
    [95832375, 'params', { travel_prep: { route_link: { '/blog/kuba-tury-2027/': { blog_after_article: { '/packing/cuba/': 1 } } } } }],
  ]);
});
