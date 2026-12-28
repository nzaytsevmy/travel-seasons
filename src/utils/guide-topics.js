// Prefer topics that occur together, and only suggest a topic if the
// reader will find at least one additional article there.
export function topicsFor(posts) {
  const topics = new Map();
  for (const post of posts) {
    const tags = new Set(post.data.tags);
    for (const tag of tags) {
      if (!topics.has(tag)) topics.set(tag, { posts: [], shared: new Map() });
      const current = topics.get(tag);
      current.posts.push(post);
      for (const other of tags) {
        if (other !== tag) current.shared.set(other, (current.shared.get(other) || 0) + 1);
      }
    }
  }
  const pages = new Map();
  for (const [tag, group] of topics) {
    const related = [...group.shared]
      .filter(([other, count]) => topics.get(other).posts.length > count)
      .sort(([a, n], [b, m]) => m - n || a.localeCompare(b, 'ru'))
      .slice(0, 5).map(([other]) => other);
    pages.set(tag, { posts: group.posts, related });
  }
  return pages;
}
