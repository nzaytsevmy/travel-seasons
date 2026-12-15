import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import journal from '../tools/journal-image.mjs';

const settings = { service: { config: {} } };

test('thumbnail dimensions leave the final crop to the responsive CSS frame', async () => {
  const input = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#f4f5f7' } }).png().toBuffer();
  const options = Object.freeze({ width: 600, height: 340, format: 'webp' });
  const result = await journal.transform(input, options, settings);
  const { width, height, format } = await sharp(result.data).metadata();
  assert.deepEqual([width, height, format], [600, 450, 'webp']);
  assert.equal(options.height, 340);
});

test('explicit cover and height-only requests retain their specified transformation', async () => {
  const input = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#555b64' } }).jpeg().toBuffer();
  for (const [options, expected] of [
    [{ width: 600, height: 340, fit: 'cover' }, [600, 340]],
    [{ height: 300 }, [400, 300]],
    [{ width: 1200, height: 600 }, [800, 600]],
  ]) {
    const { data } = await journal.transform(input, { ...options, format: 'webp' }, settings);
    const { width, height } = await sharp(data).metadata();
    assert.deepEqual([width, height], expected);
  }
});
