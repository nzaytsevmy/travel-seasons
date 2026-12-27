import { feedEntries, addedAt, formatDateRu, newsUrl, TOPIC_LABEL } from '../data/news.js';
import { newsGeography } from '../data/editorial-geography.js';

export function newsSearchRows(entries, now = Date.now()) {
  return feedEntries(entries)
    .filter(entry => Number.isFinite(addedAt(entry)) && addedAt(entry) <= now)
    .map(entry => ({
      title: entry.data.title,
      places: newsGeography(entry).places.map(place => place.label).join(', '),
      topic: TOPIC_LABEL[entry.data.topic] || '',
      date: formatDateRu(addedAt(entry)),
      href: newsUrl(entry),
    }));
}
