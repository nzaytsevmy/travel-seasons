import { test, expect } from './browser-fixture';

for (const path of ['/blog/', '/blog/bali-guide-2026/', '/blog/hram-uluvatu-bali/', '/bali/']) {
  test(`secondary font preloads have low priority on ${path}`, async ({ page }) => {
    expect((await page.goto(path, { waitUntil: 'domcontentloaded' }))?.status()).toBe(200);
    const secondary = page.locator('link[rel="preload"][as="font"][fetchpriority="low"]');
    await expect(secondary).toHaveCount(2);
    const hrefs = await secondary.evaluateAll(nodes => nodes.map(node => node.getAttribute('href') || ''));
    expect(hrefs.some(href => href.includes('old-standard-tt-700'))).toBe(true);
    expect(hrefs.some(href => href.includes('pt-mono-400'))).toBe(true);
    await expect(page.locator('link[rel="preload"][as="font"][href*="golos-text-cyrillic"]')).not.toHaveAttribute('fetchpriority', 'low');
  });
}

test.describe('local font fallback',()=>{
  test.use({javaScriptEnabled:false});
  test('supplementary faces and the cover are available without scripts',async ({page})=>{
    await page.goto('/blog/');
    const styles=page.locator('style#supplementary-fonts');
    await expect(styles).toHaveCount(1);
    expect(await styles.getAttribute('media')).not.toBe('print');
    await expect(page.locator('.featured-img img')).toBeVisible();
    await expect(page.locator('.post-thumb img').first()).toBeVisible();
    const loaded=await page.evaluate(async ()=>
      (await document.fonts.load('italic 400 32px "Old Standard TT"','Путешествие')).length);
    expect(loaded).toBeGreaterThan(0);
  });
});
