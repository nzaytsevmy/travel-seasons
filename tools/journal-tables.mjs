import { parseFragment } from 'parse5';

const children = (node, tag) => node?.childNodes?.filter(child => child.tagName === tag) ?? [];
const attr = (node, name) => node?.attrs?.find(a => a.name === name)?.value;
const text = node => node.value ?? (node.childNodes || []).map(text).join('');
const escape = s => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// Attach labels at build time. Insert only new attributes. Avoid reserializing
// inline links, partner payloads, the caption, native th cells or their scopes.
export function labelTable(source) {
  const table = children(parseFragment(source, { sourceCodeLocationInfo:true }), 'table')[0];
  if (!table || attr(table, 'data-diary-table') !== undefined) return source;
  const [head] = children(table, 'thead');
  const headers = children(children(head, 'tr')[0], 'th').map(th => {
    const long = children(th, 'span').find(el => attr(el, 'class') === 'l');
    return text(long || th).replace(/\s+/g,' ').trim();
  });
  const rows = children(table, 'tbody').flatMap(el => children(el, 'tr'));
  if (!rows.length || children(head, 'tr').length > 1) return source;
  const insert = [[table.sourceCodeLocation.startTag.endOffset - 1, ' data-diary-table']];
  for (const row of rows) {
    const cells = row.childNodes.filter(c => c.tagName === 'th' || c.tagName === 'td');
    for (const [i,cell] of cells.entries()) {
      if (attr(cell, 'colspan') || attr(cell, 'rowspan')) return source;
      const label = attr(cell,'data-label') || attr(cell,'data-l') || headers[i];
      if (!label) return source;
      if (!attr(cell, 'data-label')) insert.push([cell.sourceCodeLocation.startTag.endOffset-1, ' data-label="' + escape(label) + '"']);
    }
  }
  for (const [at,addition] of insert.reverse()) source = source.slice(0,at) + addition + source.slice(at);
  return source;
}
