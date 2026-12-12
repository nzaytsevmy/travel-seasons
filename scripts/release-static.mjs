import { readFileSync } from 'node:fs';
import { parse } from 'parse5';
import { SEASON_COUNTRY_REDIRECTS } from '../src/data/season-country-redirects.js';

const redirects = new Map(Object.entries({
  ...SEASON_COUNTRY_REDIRECTS,
  '/japan_momiji': '/blog/japan-guide-2026/',
  '/japan-momiji': '/blog/japan-guide-2026/',
  '/mexico_old': '/blog/',
}).map(([path,target]) => [path + '/', target]));

const verification = /^\/(?:yandex_[a-f0-9]{16}|zen_[\w-]+)\.html$/;
export const isStaticResponse = path => verification.test(path) || redirects.has(path);
export const requiresFooter = path => !isStaticResponse(path) &&
  !['/go/', '/izmeneniya/', '/status/'].includes(path) && !/^\/maps\/[a-z0-9-]+\/$/.test(path);

export function staticProblems(path, { status, body, location, origin }) {
  if (verification.test(path)) {
    const file = new URL('../public' + path, import.meta.url);
    const expected = readFileSync(file, 'utf8').trim();
    return status === 200 && expected && body.trim() === expected ? [] : ['Неверный файл подтверждения'];
  }
  const target = redirects.get(path);
  if (!target) throw new Error('Unknown redirect ' + path);
  if ([301,302,307,308].includes(status) && location) {
    if (new URL(location, origin + path).href === origin + target) return [];
  } else if (status === 200) {
    const doc = parse(body);
    const head = doc.childNodes.find(n => n.tagName === 'html')?.childNodes.find(n => n.tagName === 'head');
    const attr = (node,key) => node.attrs?.find(x => x.name === key)?.value;
    const elements = head?.childNodes ?? [];
    const refresh = elements.filter(n => n.tagName === 'meta' && attr(n,'http-equiv')?.toLowerCase() === 'refresh');
    const canonical = elements.filter(n => n.tagName === 'link' && attr(n,'rel') === 'canonical');
    if (refresh.length === 1 && attr(refresh[0],'content') === '0;url=' + target &&
        canonical.length === 1 && attr(canonical[0],'href') === 'https://traveltribe.ru' + target) return [];
  }
  return ['Ожидался редирект на ' + target];
}
