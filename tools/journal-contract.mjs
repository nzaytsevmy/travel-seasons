import { parse } from 'parse5';
import { isStaticResponse } from '../scripts/release-static.mjs';
import { journalPage } from '../src/utils/journal.js';

const attr = (node, name) => node.attrs?.find(a => a.name === name)?.value;
const hasClass = (node, name) => attr(node, 'class')?.split(/\s+/).includes(name);
const identifier = /\berid\b/i;
const pretty = /\btext-wrap\s*:\s*pretty\b/i;

// Inspect nodes in the built document. Never strip tags or reserialize HTML.
// The redirect and verification contracts are checked by release-static.
export function journalProblems(path, html) {
  if (isStaticResponse(path)) return [];
  // Inspect noscript fallback markup too, including image alt and link text.
  const doc = parse(html, { scriptingEnabled: false });
  const root = doc.childNodes.find(node => node.tagName === 'html');
  const edition = path.startsWith('/maps/') ? 'map' : path === '/go/' ? 'go' : journalPage(path);
  const problems = new Set();
  if (attr(root, 'data-journal') !== edition) problems.add('journal.edition');
  let overlay = false;
  function visit(node) {
    const tag = node.tagName;
    if (tag === 'script' || tag === 'template') return;
    if (node.nodeName === '#text') {
      if (identifier.test(node.value)) problems.add('partner.identifier');
      return;
    }
    if (tag === 'style') {
      if (node.childNodes.some(child => pretty.test(child.value))) problems.add('type.webkit');
      return;
    }
    for (const { name, value } of node.attrs || []) {
      if (name === 'style' && pretty.test(value)) problems.add('type.webkit');
      if ((name === 'alt' || name === 'title' || name === 'aria-label') && identifier.test(value)) {
        problems.add('partner.identifier');
      }
    }
    if (tag === 'header' && hasClass(node, 'sw-head') && hasClass(node, 'over')) overlay = true;
    if (tag === 'p' && hasClass(node, 'adm-row')) problems.add('partner.caption');
    if (tag === 'img' && !attr(node, 'alt')?.trim()) problems.add('photo.alt');
    for (const child of node.childNodes || []) visit(child);
  }
  visit(root);
  if (overlay !== (path === '/')) problems.add('header.overlay');
  return [...problems];
}
