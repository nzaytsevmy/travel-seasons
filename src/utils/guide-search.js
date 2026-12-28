export function searchText(value) {
  return value.toLowerCase().replaceAll('ё','е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}

export function matchesGuide(text, input) {
  return searchText(input).split(' ').every(word => text.includes(word));
}
