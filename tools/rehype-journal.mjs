import { journalPage } from '../src/utils/journal.js';
import { journalTypography } from '../src/utils/typo.js';

const skip = new Set(['script', 'style', 'svg', 'textarea', 'code', 'pre', 'samp', 'kbd', 'math', 'noscript', 'title']);

export function journalNodes(node) {
  if (skip.has(node.tagName) || skip.has(node.name)) return;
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
    const className = ['diary-chapter'];
    if (i === 0) className.push('diary-intro');
    else if (photos.length === 1) className.push('diary-photo');
    else if (!photos.length) className.push('diary-text');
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
