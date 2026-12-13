import { journalPage } from '../src/utils/journal.js';

// Check the actual HTML during the existing build traversal. Astro redirects
// and the two verification files have no page shell. Everything else does.
export function journalProblems(path, html) {
  if (/^\/(?:zen_[\w-]+|yandex_[a-f0-9]{16})\.html$/.test(path) ||
      /<meta\b[^>]*\bhttp-equiv=["']?refresh\b/i.test(html)) return [];
  const problems = [];
  const edition = path.startsWith('/maps/') ? 'map' : path === '/go/' ? 'go' : journalPage(path);
  const detected = html.match(/<html\b[^>]*\sdata-journal=["']?([\w-]+)/i)?.[1];
  if (detected !== edition) problems.push('journal.edition');
  const content = html.replace(/<!--[\s\S]*?-->|<(script|template)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  if (/<style\b[^>]*>[^<]*\btext-wrap\s*:\s*pretty\b/i.test(content)) problems.push('type.webkit');
  const body = content.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
  const header = body.match(/<header\b[^>]*\sclass=["']([^"']*\bsw-head\b[^"']*)["']/i)?.[1];
  if (!!header?.split(/\s+/).includes('over') !== (path === '/')) problems.push('header.overlay');
  if (/\berid\b/i.test(body.replace(/<[^>]+>/g, ' ')) ||
      /\s(?:aria-label|alt|title)=(?:"[^"]*\berid\b|'[^']*\berid\b)/i.test(body)) problems.push('partner.identifier');
  if (/<p\b[^>]*\sclass=["'](?:[^"']*\s)?adm-row(?=[\s"'])/i.test(body)) problems.push('partner.caption');
  for (const [image] of body.matchAll(/<img\b[^>]*>/gi)) {
    const alt = image.match(/\salt=(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+))/i);
    if (!(alt?.[1] || alt?.[2] || alt?.[3])?.trim()) {
      problems.push('photo.alt');
      break;
    }
  }
  return problems;
}
