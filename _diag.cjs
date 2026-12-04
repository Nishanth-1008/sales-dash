const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  await context.route('**/api/*', async (route) => {
    const req = route.request();
    const m = new URL(req.url()).pathname;
    if (m === '/api/session' && req.method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ admin: true }) });
    }
    if (m === '/api/datasets/latest/snapshot' && req.method() === 'GET') {
      return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'not found' }) });
    }
    return route.fulfill({ status: 404, body: 'x' });
  });
  const page = await context.newPage();
  page.on('console', m => console.log('CONSOLE:', m.type(), m.text().slice(0, 200)));
  page.on('pageerror', e => console.log('PAGE ERROR:', e.message));
  page.on('requestfailed', r => console.log('REQ FAILED:', r.method(), r.url(), r.failure && r.failure.errorText));
  await page.goto('http://localhost:8787/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(4000);
  const body = await page.locator('body').textContent();
  console.log('BODY TEXT (first 2500):', JSON.stringify(body.slice(0, 2500)));
  const btn = page.getByRole('button', { name: /Upload a workbook/i });
  console.log('upload button count:', await btn.count());
  const loading = page.locator('.loading-bar-wrap');
  console.log('loading-wrap count:', await loading.count());
  const err = page.locator('.err-panel');
  console.log('err-panel count:', await err.count());
  await browser.close();
})();
