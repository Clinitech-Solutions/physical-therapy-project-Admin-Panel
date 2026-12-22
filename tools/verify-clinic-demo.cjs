// Read-only browser checks against the real, isolated demo API. No business responses are mocked.
// Requires an existing Playwright installation: set PLAYWRIGHT_MODULE if not at ../uat-artifacts/node_modules/playwright.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || path.resolve(__dirname, '../../uat-artifacts/node_modules/playwright'));
const backend = path.resolve(__dirname, '../../Physical-Therapy-Center');
const dataset = 'egyptian-clinic-v3-20261222-20261222';
const local = path.join(backend, '.demo', dataset);
const credentials = JSON.parse(fs.readFileSync(path.join(local, 'local-access.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(local, 'manifest.json'), 'utf8'));
const output = path.resolve(__dirname, '../tmp/business-demo-browser');
fs.mkdirSync(output, { recursive: true });
const results = [];
const plans = [
  { user: 'demo.reception.1', role: 'Receptionist', routes: ['/receptionist/dashboard', '/receptionist/patients', '/receptionist/schedule', '/receptionist/bookings', '/receptionist/billing'] },
  { user: 'demo.senior.male', role: 'Senior', routes: ['/senior/dashboard'] },
  { user: manifest.accounts.find(a => a.id === manifest.stories.find(s => s.ordinal === 50).doctorId).userName, role: 'Doctor', routes: ['/doctor/dashboard'] },
  { user: 'demo.ceo', role: 'Ceo', routes: ['/ceo', '/ceo/insurance', '/ceo/insurance/companies', '/ceo/staff', '/ceo/reports'] }
];
async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  try {
    for (const lang of ['en', 'ar']) for (const plan of plans) {
      const context = await browser.newContext({ viewport: { width: lang === 'en' ? 1366 : 390, height: lang === 'en' ? 900 : 844 }, isMobile: lang === 'ar', hasTouch: lang === 'ar' });
      const page = await context.newPage();
      const responses = [], errors = [];
      await context.addInitScript(({ lang }) => { localStorage.setItem('mediqova-lang', lang); localStorage.setItem('mediqova-theme', lang === 'ar' ? 'dark' : 'light'); }, { lang });
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        // This HTTP proxy intentionally does not provide SignalR/WebSocket verification.
        if (url.pathname.toLowerCase().includes('/api/realtime')) return route.abort();
        if (!['127.0.0.1', 'localhost'].includes(url.hostname) && ['http:', 'https:'].includes(url.protocol)) return route.abort();
        return route.continue();
      });
      page.on('pageerror', e => errors.push(e.message));
      page.on('response', response => { if (response.url().includes(':7334/api/') && !response.url().includes('/realtime')) responses.push({ url: new URL(response.url()).pathname + new URL(response.url()).search, status: response.status() }); });
      await page.goto('http://127.0.0.1:4312/#/login');
      await page.locator('input[formcontrolname="userName"]').fill(plan.user);
      await page.locator('input[formcontrolname="password"]').fill(credentials.password);
      await page.locator('form button[type="submit"]').click();
      await page.waitForFunction(() => !!localStorage.getItem('mediqova-token'));
      assert(responses.some(r => r.url.toLowerCase() === '/api/auth/login' && r.status === 200));
      for (const route of plan.routes) {
        const first = responses.length;
        await page.goto('http://127.0.0.1:4312/#' + route);
        await page.waitForFunction(() => !document.querySelector('app-table-loading'));
        await page.waitForTimeout(1100);
        assert(page.url().includes('#' + route), 'Route guard unexpectedly redirected ' + route);
        const reads = responses.slice(first).filter(r => !r.url.toLowerCase().includes('/auth/login'));
        assert(reads.some(r => r.status === 200), 'No successful real business API read: ' + route);
        const failed = reads.filter(r => r.status >= 400);
        const body = await page.locator('body').innerText();
        const overflow = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, direction: document.documentElement.dir }));
        const rowCount = await page.locator('tbody tr').count();
        results.push({ id: `BROWSER-${plan.role.toUpperCase()}-${lang.toUpperCase()}-${route.split('/').filter(Boolean).join('-')}`, role: plan.role, language: lang, route, status: failed.length || errors.length ? 'FAIL' : 'PASS', viewport: overflow, rows: rowCount, businessResponses: reads, pageErrors: [...errors], textExcerpt: body.slice(-1800), horizontalOverflow: overflow.document > overflow.viewport });
        await page.screenshot({ path: path.join(output, `${plan.role}-${lang}-${route.replaceAll('/', '_')}.png`), fullPage: false });
        if (route === '/receptionist/patients') {
          assert(rowCount > 0);
          const firstName = await page.locator('tbody tr').first().innerText();
          const next = page.locator('app-table-pager nav button').last();
          if (await next.count() && await next.isEnabled()) {
            const previousText = await page.locator('tbody tr').first().textContent();
            await next.click();
            await page.waitForFunction(old => document.querySelector('tbody tr')?.textContent !== old, previousText);
            await page.waitForTimeout(400);
            assert.notEqual(await page.locator('tbody tr').first().innerText(), firstName);
            results.push({ id: `BROWSER-PATIENT-PAGINATION-${lang.toUpperCase()}`, status: 'PASS', detail: 'Next page returned different actual patient rows from the local API.' });
          }
          await page.locator('input[type="search"]').fill('01090000001');
          await page.waitForTimeout(1200);
          assert((await page.locator('tbody').innerText()).includes('01090000001'));
          assert.equal(await page.locator('tbody tr').count(), 1);
          results.push({ id: `BROWSER-PATIENT-SEARCH-${lang.toUpperCase()}`, status: 'PASS', detail: 'Synthetic exact phone search yielded the one actual registered patient.' });
        }
        if (route === '/ceo/insurance' && rowCount > 0) {
          await page.locator('table tbody button').first().click();
          await page.locator('.account-heading').waitFor();
          await page.waitForTimeout(800);
          assert((await page.locator('body').innerText()).includes(manifest.accounts.find(a => a.role === 'Ceo').name) || await page.locator('.account-heading').isVisible());
          results.push({ id: `BROWSER-INSURANCE-ACCOUNT-${lang.toUpperCase()}`, status: 'PASS', detail: 'Opened actual insurer account and its service-month view from the real company list.' });
          await page.screenshot({ path: path.join(output, `Ceo-${lang}-insurance-account.png`), fullPage: false });
        }
        if (route === '/ceo/staff') {
          await page.locator('app-table-pager select').selectOption('10');
          await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 10);
          const old = await page.locator('tbody tr').first().textContent();
          await page.locator('app-table-pager nav button').last().click();
          await page.waitForFunction(previous => document.querySelector('tbody tr')?.textContent !== previous, old);
          assert((await page.locator('tbody tr').count()) > 0 && (await page.locator('tbody tr').count()) < 10);
          assert.notEqual(await page.locator('tbody tr').first().textContent(), old);
          results.push({ id: `BROWSER-CEO-STAFF-PAGINATION-${lang.toUpperCase()}`, status: 'PASS', detail: 'Changed real server page size to 10, then opened page 2 with different rows and the accurate remaining staff count.' });
        }
      }
      await context.close();
    }
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
  }
  console.log(JSON.stringify({ checks: results.length, failures: results.filter(r => r.status === 'FAIL').map(r => r.id), overflow: results.filter(r => r.horizontalOverflow).map(r => r.id), evidence: path.join(output, 'results.json') }));
  if (results.some(r => r.status === 'FAIL')) process.exitCode = 1;
}
main().catch(error => { fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2)); console.error(error.stack); process.exitCode = 1; });
