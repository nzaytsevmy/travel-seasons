// A stylesheet per kind of page, shared across every generated URL. Never
// classify by file extension: a tag (e.g. Trip.com) may itself contain a dot.
const sections = new Map([
  ['', 'home'], ['countries', 'catalog'], ['hotels', 'hotels'],
  ['calculator', 'calculator'], ['visa', 'documents'], ['cards', 'documents'],
  ['bezviz', 'documents'], ['compare', 'documents'], ['izmeneniya', 'news'],
  ['events', 'calendar'], ['packing', 'packing'], ['trips', 'calendar'],
  ['about', 'service'], ['legal', 'service'], ['my', 'service'],
  ['status', 'service'], ['404', 'service'], ['404.html', 'service'],
  ['japan', 'guide'], ['antarctica', 'guide'], ['oman', 'guide'],
]);

export function journalPage(pathname) {
  const [section = '', item] = pathname.split('/').filter(Boolean);
  if (section === 'blog') return item && item !== 'tag' ? 'article' : 'archive';
  if (section === 'novosti') return item && item !== 'tema' && !/^\d{4}-\d{2}$/.test(item) ? 'dispatch' : 'news';
  if (section === 'seasons') return item ? 'calendar' : 'seasons';
  return sections.get(section) ?? 'destination';
}
