import { test, expect } from './browser-fixture';
import { checkPageStructure, WIDTHS } from '../scripts/structural-checks.mjs';
import { getVisaCountryGuidance } from '../src/data/entry-requirements.js';

const paths = ['/visa/japan/', '/visa/japan-hokkaido/', '/visa/italy-north/', '/visa/italy-south/', '/seasons/'];
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'chromium-desktop', 'address-specific structure uses the existing Chromium project');
});
for (const path of paths) for (const width of WIDTHS) {
  test(`SEO publication ${path} @${width}`, async ({ page }, info) => {
    expect(await checkPageStructure(page, path, width)).toEqual([]);
    expect(await page.locator('head link[rel="canonical"]').getAttribute('href')).toBe(`https://traveltribe.ru${path}`);
    if (width === 402 || width === 1280) {
      await info.attach('changed-page', { body: await page.screenshot(), contentType: 'image/png' });
    }
  });
}
test('regional visa pages keep independent titles, descriptions and canonicals', async ({ page }) => {
  const titles = new Set(), descriptions = new Set();
  for (const path of paths.filter(p=>p.startsWith('/visa/'))) {
    await page.goto(path);
    titles.add(await page.title());
    descriptions.add(await page.locator('meta[name="description"]').getAttribute('content'));
    expect(await page.locator('head link[rel="canonical"]').getAttribute('href')).toBe(`https://traveltribe.ru${path}`);
  }
  expect(titles.size).toBe(4);
  expect(descriptions.size).toBe(4);
});

test('country links from the visa catalogue explain checked entry conditions without JavaScript', async ({ browser, baseURL }) => {
  const checks = [
    { slug: 'mexico', condition: /перелёта.*SAE.*по\s+суше/u, authority: /^https:\/\/embamex\.sre\.gob\.mx\// },
    { slug: 'israel', condition: /до\s+вылета.*ETA-IL/iu, authority: /^https:\/\/embassies\.gov\.il\// },
    { slug: 'seychelles', condition: /до\s+вылета.*Travel\s+Authorisation/iu, authority: /^https:\/\/mfa\.gov\.sc\// },
    { slug: 'finland', condition: /независимо\s+от\s+страны\s+отправления/u, authority: /^https:\/\/um\.fi\// },
  ];
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    const page = await context.newPage();
    for (const { slug, condition, authority } of checks) {
      await page.goto('/visa/');
      await page.locator(`a.va-card[href="/visa/${slug}/"]`).click();
      await expect(page.locator('.visa-sub')).toContainText(getVisaCountryGuidance({ slug })?.summary
        ? condition
        : 'Проверьте условия въезда для вашей поездки');
      await expect(page.getByRole('link', { name: 'Проверить условия въезда для своей поездки' })).toHaveAttribute('href', authority);
      await expect(page.locator('.visa-facts')).not.toContainText('Стоимость визы');
    }
  } finally {
    await context.close();
  }
});
