import { test as base, type Page } from '@playwright/test';
export * from '@playwright/test';

// На Mac WebKit удерживает GPU-память даже между закрытыми контекстами.
// Изоляция, ранее применявшаяся только к visual.spec.ts, нужна и функциональным
// тестам: 24.09.2026 один header.spec.ts достиг лимита Browser Guard.
export const test = process.platform === 'darwin' ? base.extend<{}, { browserIsolation: boolean }>({
  browserIsolation: [async ({}, use) => { await use(true); }, { scope: 'worker', auto: true }],
  context: async ({ playwright, browserName }, use) => {
    // Playwright Test применяет разрешённые launch/context options и recorder
    // также к публичным launch()/newContext(). Не перекрываем их project.use:
    // иначе потеряются test.use() и опции, разрешённые для конкретного теста.
    const browser = await playwright[browserName].launch();
    let context;
    try {
      context = await browser.newContext();
      await use(context);
    } finally {
      try { await context?.close(); } finally { await browser.close(); }
    }
  },
}) : base;

function isLoopback(url: URL) {
  return ['localhost', '127.0.0.1'].includes(url.hostname);
}

export async function isolatePreviewFonts(page: Page, baseURL: string | undefined) {
  if (!baseURL || !isLoopback(new URL(baseURL))) return;

  await page.route('**/*', async route => {
    const request = route.request();
    if (!isLoopback(new URL(request.url()))) return route.abort();
    if (!request.isNavigationRequest() || request.frame() !== page.mainFrame()) return route.continue();

    const response = await route.fetch({ maxRedirects: 0 });
    if (!response.ok() || !response.headers()['content-type']?.includes('text/html')) {
      return route.fulfill({ response });
    }

    // WebKit can abandon optional fonts at first paint. These tests measure
    // loaded glyphs, so allow the real local fonts to finish without substituting them.
    const html = await response.text();
    const body = html.replace(/(@font-face\s*\{[^}]*?font-display\s*:\s*)optional\b/g, '$1block');
    const headers = response.headers();
    delete headers['content-length'];
    delete headers['content-encoding'];
    return route.fulfill({ response, headers, body });
  });
}
