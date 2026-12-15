import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';

test('legacy social URLs use the approved TravelTribe cover and journal colours', () => {
  assert.ok(readFileSync('public/og-image.png').equals(readFileSync('public/og-traveltribe-v3.png')));
  const svg = readFileSync('public/og-image.svg', 'utf8');
  assert.match(svg, /#f4f5f7/);
  assert.match(svg, /#1d40ae/);
  assert.doesNotMatch(svg, /gradient|#c9973a/i);
});

test('article preview uses the article photo, readable type, a paper background and a white frame', async () => {
  const { articleCover, socialCover, titleLines } = await import('../src/data/social-cover.mjs');
  const photo = articleCover('src/content/blog/novyy-god-vietnam-2027.mdx');
  const title = 'Новый год во Вьетнаме 2027 — куда поехать и сколько стоит поездка из Москвы';
  const { size, lines } = titleLines(title);
  assert.ok(size >= 28 && size * lines.length * 1.12 <= 320);
  assert.equal(lines.join(' ').replaceAll('\u00a0', ' '), title);
  const bytes = await socialCover({ photo, title, tag: 'Вьетнам' });
  assert.equal((await sharp(bytes).metadata()).format, 'png');
  const { data, info } = await sharp(bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height, info.channels], [1200, 630, 3]);
  const pixel = (x, y) => data.toString('hex', (y * 1200 + x) * 3, (y * 1200 + x + 1) * 3);
  assert.equal(pixel(0, 0), 'f4f5f7');
  assert.equal(pixel(630, 300), 'ffffff');
  const expected = await sharp(photo).rotate().resize(524, 556, { fit: 'cover' }).removeAlpha().raw().toBuffer();
  const actual = await sharp(bytes).extract({ top: 37, left: 639, width: 524, height: 556 }).removeAlpha().raw().toBuffer();
  assert.ok(actual.equals(expected));
  let blue = 0, ink = 0;
  for (let y = 30; y < 510; y++) {
    for (let x = 25; x < 608; x++) {
      const colour = pixel(x, y);
      if (y < 110 && colour === '1d40ae') blue++;
      if (y > 160 && colour === '15171a') ink++;
    }
    assert.equal(pixel(614, y), 'f4f5f7');
  }
  assert.ok(blue > 150 && ink > 1000);
  assert.throws(() => articleCover('package.json'), /outside collection/);
  await assert.rejects(socialCover({ photo: 'public/og-image.png', title, tag: 'Тест' }), /local cover/);
});
