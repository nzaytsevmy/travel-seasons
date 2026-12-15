import { getCollection as loadCollection } from 'astro:content';

// The site's routes, feeds and attribution use slug. Astro's glob loader
// stores the same URL segment in id, without the Markdown extension.
export async function getCollection<K extends 'blog' | 'news'>(name: K) {
  const entries = await loadCollection(name);
  return entries.map(entry => ({ ...entry, slug: entry.id }));
}
