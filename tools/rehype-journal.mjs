import { journalPage } from '../src/utils/journal.js';
import { journalTypography } from '../src/utils/typo.js';

const skip = new Set(['script', 'style', 'svg', 'textarea', 'code', 'pre', 'samp', 'kbd', 'math', 'noscript', 'title']);

export function journalNodes(node) {
  if (skip.has(node.tagName) || skip.has(node.name)) return;
  if (node.type === 'text') node.value = journalTypography(node.value);
  for (const child of node.children || []) journalNodes(child);
}

export default function rehypeJournal() {
  return (tree, file) => {
    const source = file.path || file.history?.[0] || '';
    const slug = source.replaceAll('\\', '/').match(/\/src\/content\/blog\/(.+)\.mdx?$/)?.[1];
    if (slug && journalPage('/blog/' + slug + '/')) journalNodes(tree);
  };
}
