// Five reference layouts. Enable further routes only after the visual review.
const editions = new Map([
  ['/', 'home'],
  ['/turkey/', 'destination'],
  ['/blog/novyy-god-vietnam-2027/', 'article'],
  ['/seasons/', 'seasons'],
  ['/calculator/', 'calculator'],
]);

export function journalPage(pathname) {
  return editions.get(pathname.endsWith('/') ? pathname : pathname + '/');
}
