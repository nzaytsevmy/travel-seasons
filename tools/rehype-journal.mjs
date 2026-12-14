import { journalPage } from '../src/utils/journal.js';
import { journalTypography } from '../src/utils/typo.js';

const skip = new Set(['script', 'style', 'svg', 'textarea', 'code', 'pre', 'samp', 'kbd', 'math', 'noscript', 'title']);

export function journalNodes(node) {
  // Astro computes heading slugs from the text after rehype. NBSPs would
  // collapse to nothing there. Format these headings only in typo-dist.
  if (/^h[1-6]$/.test(node.tagName || node.name) && !node.properties?.id) return;
  if (skip.has(node.tagName) || skip.has(node.name)) return;
  // A photograph keeps its alt text. Diagrams, attribution and table
  // legends stay in the document, including the contents of custom components.
  const name = child => child.name || child.tagName;
  if (name(node) === 'figure' && node.children?.some(c => ['img', 'Picture', 'Image', 'picture'].includes(name(c)))) {
    node.children = node.children.filter(child => name(child) !== 'figcaption'
      || child.children?.some(c => name(c) === 'a' || /©|CC BY|Автор фото/i.test(c.value || '')));
  }
  if (node.type === 'text') node.value = journalTypography(node.value);
  for (const child of node.children || []) journalNodes(child);
}

// Keep paragraphs, photographs, heading ids and inserted travel links in reading
// order. Only the desktop layout needs these groups, one per second-level heading.
function groupChapters(tree) {
  const starts = tree.children.flatMap((child, i) => child.tagName === 'h2' ? [i] : []);
  if (starts.length < 2) return;
  const intro = tree.children.slice(0, starts[0]);
  const chapters = starts.map((from, i) => {
    const children = tree.children.slice(from, starts[i + 1]);
    const photos = children.filter(child => (child.name || child.tagName) === 'figure');
    const simpleText = children.every(c => c.type === 'text' || ['h2', 'h3', 'p', 'ul', 'ol', 'blockquote'].includes(c.name || c.tagName)
      || c.properties?.className?.includes('trip-context'));
    const className = ['diary-chapter'];
    if (i === 0) className.push('diary-intro');
    else if (photos.length === 1) className.push('diary-photo');
    else if (!photos.length && simpleText) className.push('diary-text');
    return { type: 'element', tagName: 'div', properties: { className }, children };
  });
  tree.children = [...intro, ...chapters];
}

export default function rehypeJournal() {
  return (tree, file) => {
    const source = file.path || file.history?.[0] || '';
    const slug = source.replaceAll('\\', '/').match(/\/src\/content\/blog\/(.+)\.mdx?$/)?.[1];
    if (slug && journalPage('/blog/' + slug + '/') === 'article') {
      journalNodes(tree);
      groupChapters(tree);
    }
  };
}
