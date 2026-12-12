// Check references and file signatures, including the noindex archives outside sitemap.
import { openSync, readSync, closeSync } from 'node:fs';
import { resolve, sep } from 'node:path';

export function journalAssetCheck(dist, origin) {
  const root = resolve(dist) + sep;
  const cached = new Map();
  return (href, type) => {
    if (!href) return 'missing image';
    let url, file;
    try {
      url = new URL(href, origin);
      file = resolve(root, '.' + decodeURIComponent(url.pathname));
    } catch { return 'invalid image URL'; }
    if (url.origin !== origin || !file.startsWith(root)) return 'non-local image';
    const mime = /\.png$/i.test(file) ? 'image/png' : /\.jpe?g$/i.test(file) ? 'image/jpeg' : null;
    if (!mime || (type && mime !== type)) return 'expected JPEG/PNG and matching MIME';
    if (!cached.has(file)) {
      let fd;
      try {
        fd = openSync(file,'r');
        const buf = Buffer.alloc(8);
        const size = readSync(fd,buf,0,8,0);
        const hex = buf.toString('hex');
        cached.set(file, size === 8 && (mime === 'image/png' ? hex === '89504e470d0a1a0a' : hex.startsWith('ffd8ff')));
      } catch {
        cached.set(file, false);
      } finally {
        if (fd !== undefined) closeSync(fd);
      }
    }
    return cached.get(file) ? null : 'missing or mislabeled file';
  };
}
