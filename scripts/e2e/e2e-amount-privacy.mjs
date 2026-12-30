import assert from 'node:assert/strict';
import { chromium } from 'playwright';

// The eye on Home hides amounts everywhere and is remembered. Opens every
// screen of the synthetic demo with amounts hidden and looks for a figure in
// what is drawn and in what a screen reader is given.
const base = process.env.BASE || 'http://127.0.0.1:8126';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname));

const TABS = ['', 'flow', 'bills', 'wallet'];
const SCREENS = ['transactions', 'merchants', 'merchant?name=Carrefour', 'currency', 'transfers', 'review-transfers',
  'cards', 'goal', 'widgets', 'settings', 'settings-data', 'accuracy', 'categorise', 'home-customize', 'recap',
  'payday', 'capture-health', 'assistant', 'stats'];
// Views and sheets opened by one tap on a screen.
const TAPS = [['flow', 'spending-view-compare'], ['flow', 'spending-view-calendar'], ['flow', 'spending-category-groceries'],
  ['transactions', 'transaction-details-link'], ['bills', /^bills-timeline-tap-bill-/], ['bills', /^bills-timeline-tap-sub-/],
  ['bills', 'bills-segment-all'], ['wallet', 'wallet-goal-goal-demo'], ['cards', 'card-row-acc-card']];
// The in-app widget previews show what a widget without amounts shows, which is no dots.
const NO_DOTS = new Set(['widgets']);
// Money is a currency beside a number, or a grouped or two-decimal number. The app's version (1.0.10) is not.
const MONEY = /(?:AED|د\.إ\.?|SAR|USD|EUR|GBP|[$€£])\s*[+\-−≈]?\s*\d|\d(?:[\d,.]*\d)?\s*(?:AED|د\.إ|SAR|USD|EUR|GBP|[$€£])|\d{1,3}(?:,\d{3})+|(?<!\d\.)\d\.\d{2}(?!\d)/;
for (const text of ['0.10', '-12.34', '1,234.56', '1,234', 'AED 5', '7 USD']) assert.match(text, MONEY);
assert.doesNotMatch('Wafra 1.0.10 · No account', MONEY);

const read = (page) => page.evaluate(() => {
  const found = [];
  const seen = (element) => {
    if (element.closest('[aria-hidden="true"]') && !element.checkVisibility()) return false;
    const box = element.getBoundingClientRect();
    return element.checkVisibility() && box.width > 0 && box.height > 0;
  };
  // A block's whole text: a currency and its digits are often separate spans.
  for (const element of document.querySelectorAll('div, span, a, button, input, textarea')) {
    if (!seen(element)) continue;
    for (const name of ['aria-label', 'aria-valuetext', 'aria-description', 'title', 'placeholder']) {
      const value = element.getAttribute(name);
      if (value) found.push(`[${name}] ${value}`);
    }
    if (element.matches('input, textarea')) found.push(`[value] ${element.value}`);
    if (element.childNodes.length && [...element.childNodes].some((node) => node.nodeType === 3)) found.push(`[text] ${element.textContent}`);
  }
  return found.map((value) => value.replace(/[\u061c\u200e\u200f\u2066-\u2069]/g, '')
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660)).replace(/٬/g, ',').replace(/٫/g, '.'));
});

/** Reads the screen top to bottom, so rows drawn only when scrolled to are read too. */
async function sweep(page) {
  const found = new Set();
  for (let step = 0; step < 12; step += 1) {
    for (const value of await read(page)) found.add(value);
    const moved = await page.evaluate(() => {
      let best = null;
      for (const element of document.querySelectorAll('div')) {
        if (element.scrollHeight <= element.clientHeight + 20 || !/auto|scroll/.test(getComputedStyle(element).overflowY)) continue;
        if (!element.contains(document.elementFromPoint(innerWidth / 2, innerHeight / 2))) continue;
        if (!best || element.clientHeight > best.clientHeight) best = element;
      }
      if (!best) return false;
      const before = best.scrollTop;
      best.scrollTop += best.clientHeight * 0.8;
      return best.scrollTop - before > 8;
    });
    if (!moved) break;
    await page.waitForTimeout(250);
  }
  return [...found];
}

const browser = await chromium.launch(process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {});
const problems = [];
try {
  for (const language of ['en', 'ar']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 },
      locale: language === 'ar' ? 'ar-AE' : 'en-AE', reducedMotion: 'reduce' });
    await context.addInitScript(() => {
      const key = 'wafra/ui/home-widgets/v1';
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 3, hidden: [],
        order: ['greeting', 'hero', 'today', 'overview', 'week', 'activity', 'due', 'upcoming', 'transfers', 'insight', 'assistant', 'capture'] }));
    });
    await context.route('**/*', (route) => (/^(data|blob):/.test(route.request().url()) || route.request().url().startsWith(`${base}/`)
      ? route.continue() : route.abort()));
    const page = await context.newPage();
    page.on('pageerror', (error) => problems.push(`${language} page error: ${String(error).slice(0, 200)}`));
    const open = async (path, tap) => {
      await page.goto(`${base}/${path}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(1200);
      // Home's insight, a sentence with amounts in it, is worked out after the first frames.
      if (path === '') await page.waitForTimeout(3000);
      if (!tap) return;
      await page.getByTestId(tap).filter({ visible: true }).first().click();
      await page.waitForTimeout(900);
    };
    const places = [...[...TABS, ...SCREENS].map((path) => [path]), ...TAPS];
    const named = ([path, tap]) => `/${path}${tap ? ` then ${tap}` : ''}`;
    await open('');
    if (language === 'ar') {
      await page.evaluate(() => {
        const key = 'wafra/state/v1';
        const state = JSON.parse(localStorage.getItem(key));
        localStorage.setItem(key, JSON.stringify({ ...state, language: 'ar', languagePreference: 'ar' }));
      });
      await open('');
    }
    const eye = page.getByTestId('home-toggle-amounts').filter({ visible: true });

    // The search below must be able to see money, or it proves nothing.
    const control = {};
    for (const place of places) {
      await open(...place);
      control[named(place)] = (await sweep(page)).some((value) => MONEY.test(value));
    }
    for (const place of [...[...TABS, 'transactions', 'merchants', 'currency', 'transfers'].map((path) => [path]), ...TAPS]) {
      assert.ok(control[named(place)], `${language} ${named(place)} shows amounts before they are hidden`);
    }

    await open('');
    await eye.click();
    for (const place of places) {
      // A fresh load each time, so this also proves the choice was remembered.
      await open(...place);
      const values = await sweep(page);
      for (const value of values.filter((text) => MONEY.test(text))) problems.push(`${language} ${named(place)}: ${value.slice(0, 160)}`);
      // Dots are drawn and words are spoken, never the other way round (a card number keeps its dots).
      for (const value of values.filter((text) => /^\[text\].*(?:amount hidden|المبلغ مخفي)|^\[aria-label\].*••••(?! ?[0-9A-Z]{4})/s.test(text))) {
        problems.push(`${language} ${named(place)}: ${value.slice(0, 160)}`);
      }
      if (control[named(place)] && !NO_DOTS.has(place[0]) && !values.some((text) => text.includes('••••'))) {
        problems.push(`${language} ${named(place)}: no dots where amounts were`);
      }
    }

    // Spending, Bills and Accounts bring them back without a trip to Home.
    await open('flow');
    await page.getByTestId('show-amounts').filter({ visible: true }).click();
    assert.ok((await sweep(page)).some((value) => MONEY.test(value)), 'one tap shows the amounts again');
    assert.equal(await page.getByTestId('show-amounts').filter({ visible: true }).count(), 0, 'and the eye leaves the bar');
    await open('');
    assert.ok((await read(page)).some((value) => MONEY.test(value)), 'on every screen, after a reload');
    console.log(`${language}: ${places.length} screens, views and sheets, ${Object.values(control).filter(Boolean).length} with amounts`);
    await context.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(problems, []);
console.log('Hidden amounts stay hidden on every screen');
