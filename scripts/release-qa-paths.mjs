// Keep release QA on site paths; generated blog tags also use encoded UTF-8.
export function isReleaseQaPath(path) {
  if (typeof path !== 'string' || path.trim() !== path) return false;
  if (/^\/(?:[a-z0-9-]+\/)*$/.test(path)) return true;
  if (['/404.html', '/japan_momiji/', '/mexico_old/'].includes(path)) return true;
  if (/^\/(?:yandex_[a-f0-9]{16}|zen_[A-Za-z0-9_-]+)\.html$/.test(path)) return true;
  if (!/^\/blog\/tag\/(?:[a-z0-9.-]|%[a-f0-9]{2})+\/$/i.test(path)) return false;
  try {
    const decoded = decodeURIComponent(path);
    const tag = decoded.slice('/blog/tag/'.length, -1);
    return tag.trim() === tag && /^[\p{L}\p{N} -]+(?:\.[\p{L}\p{N} -]+)*$/u.test(tag);
  } catch {
    return false;
  }
}
