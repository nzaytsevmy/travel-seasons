import { getHolidays } from '../data/country-holidays.js';

// Same-country events in a month can share a category. Resolve their
// positions before any sorting or grouping by the page.
export function eventId(event) {
  const index = getHolidays(event.slug)
    .filter(item => item.month === event.month)
    .findIndex(item => item.name === event.name && item.dates === event.dates);
  if (index < 0) throw new Error('Нет события в календаре ' + event.slug);
  return 'event-' + event.slug + '-' + (index + 1);
}
