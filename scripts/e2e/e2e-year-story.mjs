import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

// Run against a local EXPO_PUBLIC_WAFRA_E2E_DEMO=1 export. The same disposable
// ledger crosses New Year so a watched preview cannot consume January's story.
const base = (process.env.BASE ?? 'http://localhost:8126').replace(/\/$/, '');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname));
const out = process.env.OUT ?? 'artifacts/e2e-year-story';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.CHROMIUM_CHANNEL, executablePath: process.env.CHROMIUM_PATH });
const results = [], errors = [];

async function seed(page, language) {
  // Home waits for an idle deadline based on Date.now(), so this clock must tick.
  await page.clock.install({ time: new Date('2026-12-21T08:00:00Z') });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!localStorage.getItem('wafra/state/v1'));
  await page.evaluate(lang => {
    const key = 'wafra/state/v1';
    const state = JSON.parse(localStorage.getItem(key));
    delete state.txChunks;
    delete state.txChunkOrder;
    const payment = (date, amountFils, title, category, hour = 10) => ({
      id: `${date}-${hour}`, date, amountFils, title, category, type: 'expense', accountId: 'everyday',
      source: 'manual', userEdited: true, ts: new Date(date + 'T00:00:00').setHours(hour),
    });
    const shops = [['Carrefour', 'groceries'], ['Noon', 'shopping'], ['Café Palm', 'dining'], ['Careem', 'transport']];
    const monthly = [13450, 6310, 5600, 10345, 2900, 9999, 16600, 11690, 4550, 10125, 10023, 9212]
      .map((amount, i) => payment(`2026-${String(i + 1).padStart(2, '0')}-15`, amount, ...shops[i % 4], [9, 13, 18, 19, 23][i % 5]));
    // Two October purchases from Noon still count as just one day there.
    monthly.push(payment('2026-10-15', 9000, 'Noon', 'shopping', 11));
    Object.assign(state, {
      userName: lang === 'ar' ? 'نورة' : 'Sara', language: lang, languagePreference: lang, monthStartDay: 1,
      onboarded: true, privateMode: true, captureOptOut: true, historyImport: null, onboardingPlan: null,
      marketId: 'AE', ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 }, themePreference: 'system',
      accounts: [{ id: 'everyday', kind: 'card', cardType: 'credit', last4: '1234', openingFils: 0,
        name: lang === 'ar' ? 'بطاقتي اليومية' : 'Everyday', color: '#1F6B52' }],
      transactions: [
        payment('2027-01-01', 90000, 'Next year', 'other'),
        payment('2026-12-31', 3915, 'Noon', 'shopping'),
        ...monthly.sort((a, b) => b.ts - a.ts),
        { ...payment('2026-01-01', 480000, 'Salary', 'salary'), type: 'income' },
        payment('2025-12-31', 50000, 'Last year', 'other'),
      ],
      bills: [], budgets: [], cardDues: [], goals: [], notSubscriptions: [], merchantOverrides: {}, billAliases: {},
    });
    localStorage.setItem(key, JSON.stringify(state));
    localStorage.removeItem('wafra/ui/recap-viewed/v1');
  }, language);
}

const digits = value => value.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660))
  .replace(/[,٬]/g, '').replace(/٫/g, '.');

async function checkPrivateLogo(scope, merchant) {
  // This ledger is local-only. The story must render the initial without
  // mounting any remote image, including for a known brand.
  await scope.getByText(merchant[0].toUpperCase(), { exact: true }).waitFor();
  assert.match(await scope.innerText(), new RegExp(merchant, 'i'));
  assert.equal(await scope.locator('[data-testid^="merchant-logo-"]').count(), 0);
}

async function watch(page, language, version) {
  const name = `${language}-${version}`;
  const monthly = version === 'month';
  const preview = version === 'preview';
  const kind = monthly ? 'month' : 'year';
  const byId = id => page.getByTestId(id);
  const previous = byId(`recap-${kind}-previous`);
  const next = byId(`recap-${kind}-next`);
  const edgeTap = async forward => {
    const scroll = await byId(`recap-${kind}-scroll`).boundingBox();
    const right = (language === 'en') === forward;
    await page.touchscreen.tap(scroll.x + (right ? scroll.width - 7 : 7), scroll.y + scroll.height / 2);
  };
  const shot = async scene => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await page.screenshot({ path: `${out}/${name}-${scene}.png` });
  };
  // After closing January's annual story, open December directly from Home.
  if (version === 'complete') await page.clock.setSystemTime(new Date('2027-01-05T08:00:00Z'));
  if (!monthly) await page.reload({ waitUntil: 'networkidle' });
  const banner = byId(`home-${kind}-story`);
  await banner.waitFor();
  const bannerText = digits(await banner.innerText());
  assert.match(bannerText, monthly ? /Dec|ديسمبر/i : /2026/);
  assert.equal(/so far|حتى الآن/i.test(bannerText), preview, 'Home distinguishes the preview from the closed year');
  await page.evaluate(() => document.fonts.ready);
  const [year, month] = await Promise.all(['year', 'month'].map(k => byId(`home-${k}-story`).boundingBox()));
  assert.ok(year.height >= 44 && month.height >= 44, 'both stories remain easy to tap');
  if (preview) {
    assert.ok(Math.abs(year.y - month.y) < 1, 'the two stories share one row');
    assert.ok(year.height <= 60 && month.height <= 60, 'no tall banners');
  }
  await banner.evaluate(node => node.scrollIntoView({ block: 'center' }));
  await shot('home');
  await banner.click();
  // Only the Dec 31 payment breaks the annual four-way tie in distinct days.
  // Both closed periods have a previous category to compare against.
  const introId = `${kind}-intro`;
  const scenes = [introId, 'cover', 'where-when', ...(version === 'complete' ? ['return'] : []),
    'categories', ...(preview ? [] : ['shift']), 'rhythm', 'time-of-day', 'account', 'highlight', 'final'];
  for (const scene of scenes) {
    const card = byId(`recap-${scene}`);
    await card.waitFor();
    assert.ok(await byId('recap-close').isVisible(), scene);
    if (scene !== introId) assert.ok(await previous.isVisible(), scene);
    if (scene === introId) {
      assert.equal(await card.evaluate(node => getComputedStyle(node).direction), language === 'ar' ? 'rtl' : 'ltr');
      const poster = digits(await card.innerText());
      assert.match(poster, monthly ? /Dec|ديسمبر/i : /2026/);
      assert.match(poster, language === 'ar' ? /نورة/ : /Sara/);
    }
    if (scene === 'cover') {
      const total = digits(await byId('recap-spend-total').innerText());
      assert.match(total, monthly ? /\b131\.27\b/ : preview ? /\b1198\.04\b/ : /\b1237\.19\b/,
        'Dec 31 counts only in the closed periods');
      assert.equal(await byId(`recap-${kind}-pause`).count(), 0, 'Reduce Motion disables autoplay');
    }
    if (scene === 'where-when') await checkPrivateLogo(card.getByTestId('recap-top-merchant'), monthly ? 'careem' : 'noon');
    if (scene === 'categories') {
      const shareBar = card.getByTestId('recap-category-share');
      assert.equal(await shareBar.locator(':scope > *').count(), monthly ? 2 : 4, 'rounded shares never invent a remaining category');
      const topShare = monthly ? '70.2' : preview ? '29.6' : '31.8';
      assert.ok(digits(await card.innerText()).includes(topShare), 'category shares match Spending');
      assert.ok(digits(await shareBar.getAttribute('aria-label')).includes(topShare), 'spoken share matches the chart');
    }
    if (scene === 'return') {
      const repeat = digits(await card.innerText());
      assert.match(repeat, /Noon/i);
      assert.match(repeat, /4\s+(different days|أيام)/i, 'Five Noon payments on four separate days');
      assert.equal(await card.getByTestId('recap-return-months').locator(':scope > *').count(), 4);
      await checkPrivateLogo(card, 'noon');
    }
    if (scene === 'shift') {
      const change = digits(await card.innerText());
      assert.match(change, monthly ? /Dining|المطاعم/i : /Other|أخرى/i);
      assert.match(change, /less than before|انخفاض في الإنفاق/i);
      assert.match(change, monthly ? /\b100\.23\b/ : /\b500\b/, 'The largest change is a category that dropped to zero');
      assert.match(change, /\b0\b/);
    }
    if (scene === 'highlight' && monthly) {
      await checkPrivateLogo(card, 'careem');
      assert.match(digits(await card.innerText()), /\b92\.12\b/, 'Largest December payment');
      assert.match(digits(await card.innerText()), /70[%٪]/, 'The purchase share uses December’s spending');
    }
    await shot(scene);
    if (scene === 'highlight') {
      if (!monthly) {
        const months = byId('recap-year-scroll');
        const top = (await card.boundingBox()).y - (await months.boundingBox()).y;
        assert.ok(top >= 0 && top < 64, `The month-by-month heading opens in view (offset ${top})`);
        assert.equal(await months.locator('[data-testid^="recap-year-month-"]').count(), 12);
        const december = months.getByTestId('recap-year-month-2026-12');
        await december.scrollIntoViewIfNeeded();
        assert.match(digits(await december.innerText()), preview ? /\b92\.12\b/ : /\b131\.27\b/);
        await shot('december');
      }
      await previous.click();
      await byId('recap-account').waitFor();
      await next.click();
      await card.waitFor();
    }
    if (scene === introId || scene === 'highlight') {
      await edgeTap(true);
    } else if (scene === 'cover') {
      await edgeTap(false);
      await byId(`recap-${introId}`).waitFor();
      await next.click();
      await card.waitFor();
      await edgeTap(true);
    } else if (scene !== 'final') await next.click();
  }
  const viewed = await page.evaluate(() => JSON.parse(localStorage.getItem('wafra/ui/recap-viewed/v1')));
  assert.ok(viewed.includes('year:2026:preview'));
  assert.equal(viewed.includes('year:2026'), !preview);
  assert.equal(viewed.includes('month:2026-12'), monthly);
  if (preview || monthly) {
    await byId('recap-replay').click();
    await byId(`recap-${introId}`).waitFor();
    await byId('recap-close').click();
  } else {
    await byId('recap-done').click();
  }
  await byId('recap-story').waitFor({ state: 'hidden' });
  await byId('home-screen').waitFor();
  results.push(name);
  console.log(`PASS ${name}`);
}

async function checkPendingMonth(page) {
  await page.goto(base + '/recap?kind=month&value=2026-12', { waitUntil: 'networkidle' });
  await page.getByTestId('recap-empty').waitFor();
  assert.match(await page.getByTestId('recap-empty').innerText(), /after the period ends/);
  const viewed = await page.evaluate(() => JSON.parse(localStorage.getItem('wafra/ui/recap-viewed/v1')));
  assert.ok(!viewed.includes('month:2026-12'));
  await page.goto(base, { waitUntil: 'networkidle' });
  results.push('en-pending-month');
}

async function checkIncomeOnly(page) {
  await page.evaluate(() => {
    const key = 'wafra/state/v1';
    const state = JSON.parse(localStorage.getItem(key));
    delete state.txChunks;
    delete state.txChunkOrder;
    state.transactions = [{ id: 'deposit', accountId: 'everyday', date: '2026-12-02', category: 'salary',
      amountFils: 456789, title: 'Salary', type: 'income', source: 'manual', userEdited: true }];
    localStorage.setItem(key, JSON.stringify(state));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('home-year-story').click();
  const next = page.getByTestId('recap-year-next');
  await next.click();
  assert.match(digits(await page.getByTestId('recap-income-total').innerText()), /4567\.89/);
  await next.click();
  const months = page.getByTestId('recap-year-bars');
  assert.match(digits(await months.getByTestId('recap-year-month-2026-12').innerText()), /4567\.89/);
  await next.click();
  await page.getByTestId('recap-final').waitFor();
  await page.getByTestId('recap-done').click();
  results.push('en-income-only');
}

try {
  for (const language of ['en', 'ar']) {
    const context = await browser.newContext({
      viewport: language === 'en' ? { width: 390, height: 844 } : { width: 360, height: 720 },
      locale: language === 'en' ? 'en-AE' : 'ar-AE', timezoneId: 'Asia/Dubai',
      colorScheme: language === 'en' ? 'light' : 'dark', reducedMotion: 'reduce', hasTouch: true,
    });
    await context.route('**/*', route => route.request().url().startsWith(base + '/') || /^(data|blob):/.test(route.request().url())
      ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', error => errors.push(String(error)));
    await seed(page, language);
    try {
      await watch(page, language, 'preview');
      if (language === 'en') await checkPendingMonth(page);
      if (language === 'ar') await page.addInitScript(() => { window.__WAFRA_E2E_FONT_SCALE__ = 1.8; });
      await watch(page, language, 'complete');
      await watch(page, language, 'month');
      if (language === 'en') await checkIncomeOnly(page);
    } catch (error) {
      await page.screenshot({ path: `${out}/${language}-failure.png` });
      throw error;
    }
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(`${out}/results.json`, JSON.stringify({ results, errors }, null, 2));
}
assert.deepEqual(errors, []);
