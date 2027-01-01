import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

// Merchant and bank logos are on by default with no prompt, opt-in or switch;
// only a saved local-only preference stops them. This deterministic suite
// exercises the real image lifecycle and intercepts every logo request,
// including the alternate image hosts.
const base = process.env.BASE || 'http://127.0.0.1:8126';
const out = path.resolve(process.env.LOGO_EVIDENCE || 'artifacts/e2e-merchant-logos');
await mkdir(out, { recursive: true });
const browser = await chromium.launch(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {});
const results = [];
const errors = [];
const searches = [];
const cdnRequests = [];
// Fixed App Store icons for reviewed brands (Apple's artwork CDN).
const iconRequests = [];
const otherLogoHosts = [];
// Opaque, two-colour artwork. A transparent pixel used to pass as a logo.
const artwork = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#043"/><circle cx="32" cy="32" r="20" fill="#fff"/></svg>';
const loaded = img => img.complete && img.naturalWidth >= 48 && img.naturalHeight >= 48 &&
  img.getBoundingClientRect().width > 0 && img.checkVisibility({ checkOpacity: true });
const logoTiles = '[data-testid^="merchant-logo-"], [data-testid^="bank-logo-"]';

async function open(mode, patch, { primaryFails = false, imageFails = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: mode, reducedMotion: 'reduce' });
  await context.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (['api.brandfetch.io', 'itunes.apple.com'].includes(url.hostname)) {
      // Unknown merchants and banks are searched by cleaned name; the search
      // itself is aborted so the run stays deterministic.
      searches.push(url.href);
      return route.abort();
    }
    const primary = url.hostname === 'cdn.brandfetch.io';
    if (primary || ['is1-ssl.mzstatic.com', 't3.gstatic.com'].includes(url.hostname)) {
      (primary ? cdnRequests : iconRequests).push(url.hostname);
      return imageFails || (primaryFails && primary)
        ? route.fulfill({ status: 404, body: '' })
        : route.fulfill({ status: 200, contentType: 'image/svg+xml', body: artwork });
    }
    if (/(?:logo\.clearbit\.com|logo\.dev|logos\.world|google\.com\/s2)/i.test(url.hostname)) otherLogoHosts.push(url.hostname);
    const local = url.origin === new URL(base).origin || ['data:', 'blob:'].includes(url.protocol);
    return local ? route.continue() : route.abort();
  });
  // Demo purchases are dated from today, and on some days Home lists only
  // reviewed brands, which are never searched. This day lists one that is.
  await context.clock.install({ time: new Date('2026-12-27T12:00:00Z') });
  const page = await context.newPage();
  // The sample payments end today, so the shops on Home follow the date. On this day two of them are not in the
  // reviewed catalogue (Arabian Tea House, RTA Nol) and are searched by name; on others, such as 31 December, none is.
  await page.clock.install({ time: new Date('2026-12-22T08:00:00Z') });
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.getByTestId('reference-home-summary').waitFor({ state: 'visible' });
  await page.waitForFunction(() => localStorage.getItem('wafra/state/v1') !== null);
  if (patch) {
    await page.evaluate(values => {
      const key = 'wafra/state/v1';
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), ...values }));
    }, patch);
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByTestId('reference-home-summary').waitFor({ state: 'visible' });
  }
  assert.equal(await page.getByTestId('home-logo-choice').count(), 0, 'no logo prompt on Home');
  return { context, page };
}

async function check(name, action) {
  await action();
  results.push({ name, passed: true });
  console.log('PASS ' + name);
}

try {
  for (const mode of ['light', 'dark']) {
    // Upgrades: a pre-1.0 saved opt-in value, or a "Keep initials" answer from
    // the 1.0.2 (431) prompt, no longer matters: logos load by default.
    for (const [label, patch] of [['fresh', null], ['old opt-in false', { onlineLogosEnabled: false, privateMode: false }],
      ['old opt-in true', { onlineLogosEnabled: true, privateMode: false }], ['1.0.2 initials', { artworkConsentV1: false, privateMode: false }]]) {
      const { context, page } = await open(mode, patch);
      await check(`${mode}, ${label}: online logos load by default`, async () => {
        await page.locator(logoTiles).first().waitFor({ state: 'attached' });
        const image = page.locator('[data-testid^="merchant-logo-brandfetch"] img').first();
        await image.waitFor({ state: 'visible' });
        await page.waitForFunction(loaded, await image.elementHandle());
        assert.match(await image.getAttribute('src'), /^https:\/\/cdn\.brandfetch\.io\/domain\//);
      });
      await page.screenshot({ path: path.join(out, `home-${mode}-${label.replace(/[^a-z0-9.]+/gi, '-')}.png`) });
      await context.close();
    }
    const privateRun = await open(mode, { privateMode: true });
    const before = searches.length + cdnRequests.length + iconRequests.length;
    await check(`${mode}: saved local-only preference keeps letters and sends nothing`, async () => {
      for (const tab of ['Spending', 'Accounts', 'Bills', 'Home']) {
        await privateRun.page.getByRole('tab', { name: tab, exact: true }).click();
        await privateRun.page.waitForTimeout(300);
        assert.equal(await privateRun.page.locator(logoTiles).count(), 0, `${tab}: no remote logo tiles`);
      }
      assert.ok(await privateRun.page.getByTestId('monogram-avatar').count() > 0, 'letters render');
      assert.equal(searches.length + cdnRequests.length + iconRequests.length, before, 'no Brandfetch search, CDN or App Store icon request in local-only mode');
    });
    await privateRun.context.close();

    const failing = await open(mode, null, { primaryFails: true });
    await check(`${mode}: a failed primary image yields a visible site icon`, async () => {
      const image = failing.page.locator('[data-testid^="merchant-logo-brandfetch"] img[src^="https://t3.gstatic.com/"]').first();
      await image.waitFor({ state: 'visible' });
      await failing.page.waitForFunction(loaded, await image.elementHandle());
      await failing.page.getByRole('button', { name: 'Settings', exact: true }).click();
      await failing.page.getByTestId('settings-privacy').waitFor();
    });
    await failing.context.close();

    const cdnBefore = cdnRequests.length;
    const broken = await open(mode, null, { imageFails: true });
    await check(`${mode}: a logo image that fails to load falls back to letters`, async () => {
      for (let i = 0; i < 50 && cdnRequests.length === cdnBefore; i++) await broken.page.waitForTimeout(100);
      assert.ok(cdnRequests.length > cdnBefore, 'logo images were requested');
      await broken.page.waitForLoadState('networkidle');
      assert.equal(await broken.page.locator('[data-testid^="merchant-logo-"] img:visible').count(), 0, 'no broken image tiles');
      assert.ok(await broken.page.getByTestId('monogram-avatar').count() > 0);
    });
    await broken.context.close();
  }
  await check('Name searches carry only a cleaned name', async () => {
    // Logos stay on by default: a purchase from an unreviewed merchant is still searched.
    assert.ok(searches.length > 0, 'at least one merchant purchase is searched');
    for (const href of searches) {
      const url = new URL(href);
      const query = url.hostname === 'itunes.apple.com' ? url.searchParams.get('term') || '' : decodeURIComponent(url.pathname.split('/').pop() || '');
      assert.ok(query.trim().length > 0, `empty search: ${href}`);
      assert.doesNotMatch(query, /\p{N}/u, `a digit (amount, card, reference) in search: ${href}`);
    }
  });
  await check('No other logo provider is contacted', async () => assert.deepEqual(otherLogoHosts, []));
  await check('No JavaScript page errors', async () => assert.deepEqual(errors, []));
  console.log('PASS web export: logos by default, local-only blocks every lookup, failures show letters');
} catch (error) {
  results.push({ name: 'Run failure', passed: false, error: String(error) });
  process.exitCode = 1;
  console.error(error);
} finally {
  await browser.close();
  await writeFile(path.join(out, 'results.json'), JSON.stringify({ results, searches, cdnRequests, otherLogoHosts, errors }, null, 2) + '\n');
}
