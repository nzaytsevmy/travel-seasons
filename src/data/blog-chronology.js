import articleCreationDates from './blog-creation-dates.json' with { type: 'json' };
import { slugOrder } from './freshness.js';

/** Блог сортируется по первому известному появлению статьи, свежее сверху. */
const creationDate = post => Object.hasOwn(articleCreationDates, post.slug)
  ? articleCreationDates[post.slug]
  : post.data.pubDate.toISOString();
export const byCreationDate = (a, b) => {
  const aDate = creationDate(a);
  const bDate = creationDate(b);
  return aDate < bDate ? 1 : aDate > bDate ? -1 : slugOrder(a, b);
};

const publicationDateFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric',
});
export const formatPublicationDate = date => publicationDateFormat.format(date);
