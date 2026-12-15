import { readFileSync, realpathSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { parse as parseYaml } from 'yaml';
import opentype from 'opentype.js';
import sharp from 'sharp';

// Resolve the original from the same frontmatter as the article. The image
// URL emitted by Astro is not yet a file when this endpoint is rendered.
export function articleCover(source) {
  const file = realpathSync(source);
  if (!file.startsWith(realpathSync('src/content/blog') + sep)) throw new Error('Article outside collection');
  const header = readFileSync(file, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!header) throw new Error('Missing cover frontmatter');
  const { coverImage } = parseYaml(header[1]);
  return relative(process.cwd(), checkedPhoto(resolve(dirname(file), coverImage)));
}

function checkedPhoto(source) {
  const photo = realpathSync(source);
  const local = ['src/content/blog/_images', 'src/assets'].some(root => photo.startsWith(realpathSync(root) + sep));
  if (!local || !/\.(jpe?g|png|avif|webp)$/i.test(photo)) throw new Error('Expected a local cover photo');
  return photo;
}

// Glyph outlines use the exact same locally installed fonts on the Mac and CI.
function family(name, weight) {
  return ['cyrillic', 'latin', 'latin-ext', 'cyrillic-ext'].map(script => {
    const file = 'node_modules/@fontsource/' + name + '/files/' + name + '-' + script + '-' + weight + '-normal.woff';
    try {
      const buf = readFileSync(file);
      return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    } catch (error) {
      if (error.code !== 'ENOENT' || !script.endsWith('-ext')) throw error;
      return null;
    }
  }).filter(Boolean);
}
const golos = family('golos-text', 500);
const display = [...family('old-standard-tt', 400), ...golos];
const stamp = [...family('pt-mono', 400), ...golos];

function shape(str, fonts) {
  const glyphs = Array.from(str.normalize('NFC'), ch => {
    const font = fonts.find(f => f.charToGlyphIndex(ch));
    if (!font) throw new Error('Missing preview glyph ' + JSON.stringify(ch));
    const glyph = font.charToGlyph(ch);
    return { font, glyph, advance: glyph.advanceWidth / font.unitsPerEm };
  });
  const units = glyphs.reduce((w, g) => w + g.advance, 0);
  return { units, draw(x, y, size, colour) {
    let path = '';
    for (const { font, glyph, advance } of glyphs) {
      path += glyph.getPath(x, y, size, {}, font).toPathData({ flipY: false, decimalPlaces: 2 });
      x += advance * size;
    }
    return '<path fill="' + colour + '" d="' + path + '"/>';
  }};
}

const width = 548;
export function titleLines(title) {
  const words = title.trim().replace(/\s+/gu, ' ').replace(/(^| )([авикосуя]|во|со|на|по|от|до|за|из|не|—) /giu, '$1$2\u00a0').split(' ');
  for (let size = 72; size >= 28; size -= 2) {
    const lines = [];
    let line = '';
    for (const word of words) {
      const candidate = line ? line + ' ' + word : word;
      if (line && shape(candidate, display).units * size > width) {
        lines.push(line);
        line = word;
      } else line = candidate;
    }
    lines.push(line);
    if (lines.length * size * 1.12 <= 320 && lines.every(t => shape(t, display).units * size <= width))
      return { size, lines };
  }
  throw new Error('Preview title cannot fit: ' + title);
}

export async function socialCover({ title, photo, tag }) {
  const { lines, size } = titleLines(title);
  const leading = size * 1.12;
  const baseline = 334 - (lines.length - 1) * leading / 2 + size * .29;
  const label = shape(tag.toUpperCase(), stamp);
  const paths = [
    shape('TravelTribe', golos).draw(52, 83, 37, '#1d40ae'),
    label.draw(52, 144, Math.min(20, width / label.units), '#555b64'),
    ...lines.map((s, i) => shape(s, display).draw(52, baseline + i * leading, size, '#15171a')),
    shape('traveltribe.ru', stamp).draw(52, 575, 22, '#1d40ae'),
  ];
  const svg = '<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">' +
    '<rect width="1200" height="630" fill="#f4f5f7"/>' +
    '<rect x="626" y="24" width="550" height="582" fill="#ffffff"/>' +
    '<path d="M52 525H585" stroke="#15171a" stroke-width="2"/>' + paths.join('') + '</svg>';
  const image = await sharp(checkedPhoto(photo)).rotate().resize(524, 556, { fit: 'cover' }).png().toBuffer();
  return sharp(Buffer.from(svg)).composite([{ input: image, top: 37, left: 639 }])
    .removeAlpha().png({ compressionLevel: 7 }).toBuffer();
}
