import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

// Run against a freshly exported EXPO_PUBLIC_WAFRA_E2E_DEMO=1 app.
// All storage belongs to disposable browser contexts, never a user's ledger.
const base = (process.env.BASE ?? 'http://localhost:8126').replace(/\/$/, '');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname), 'Local synthetic export only');
const out = path.resolve(process.env.OUT ?? 'artifacts/e2e-spending-period-details');
await mkdir(out, { recursive: true });
const executablePath = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const browser = await chromium.launch(existsSync(executablePath) ? { executablePath } : {});
const results = []; const errors = [];
let assertions = 0;
const check = (actual, expected, message) => { assert.deepEqual(actual, expected, message); assertions++; };
const normalize = value => String(value).replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660))
  .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x6f0))
  .replace(/[\u061c\u200e\u200f\u2066-\u2069]/g, '').replace(/٬/g, ',').replace(/٫/g, '.');
const minor = value => {
  const number = normalize(value).match(/\d[\d,]*(?:\.\d{1,2})?/);
  assert.ok(number, `Missing exact amount: ${value}`);
  return Math.round(Number(number[0].replaceAll(',', '')) * 100);
};

// Mounted screens and the floating tabs require both scrolling and hit-testing.
async function expose(locator) {
  await locator.scrollIntoViewIfNeeded();
  await locator.evaluate(node => {
    for (let i = 0; i < 4; i++) {
      const rect = node.getBoundingClientRect();
      const overflow = rect.bottom - (innerHeight - 130);
      if (overflow <= 0) break;
      let parent = node.parentElement;
      while (parent && !(parent.scrollHeight > parent.clientHeight + 4 && parent.clientHeight > 160)) parent = parent.parentElement;
      if (!parent) break;
      parent.scrollTop += overflow + 16;
    }
  });
}
async function tap(locator) {
  for (const candidate of (await locator.all()).reverse()) {
    if (!await candidate.isVisible()) continue;
    await expose(candidate);
    const top = await candidate.evaluate(node => {
      const r = node.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !!hit && (node.contains(hit) || hit.contains(node));
    });
    if (!top) continue;
    await candidate.click();
    await candidate.page().waitForTimeout(150);
    return;
  }
  throw new Error(`No uncovered control: ${locator}`);
}
async function settle(page) { await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(200); }
async function shot(page, name, locator) {
  if (locator) await expose(locator);
  await settle(page);
  await page.screenshot({ path: path.join(out, `${name}.png`) });
}
async function seed(page, language) {
  await page.clock.setFixedTime(new Date('2026-09-27T08:00:00Z'));
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  const sample = page.getByRole('button', { name: /Start with sample data/i });
  if (await sample.isVisible().catch(() => false)) await tap(sample);
  await page.getByTestId('reference-home-summary').waitFor({ state: 'visible' });
  await page.waitForFunction(() => !!localStorage.getItem('wafra/state/v1'));
  await page.evaluate(lang => {
    const key = 'wafra/state/v1'; const meta = JSON.parse(localStorage.getItem(key));
    const row = (id, date, amountFils, extra = {}) => ({ id, title: id, date, amountFils, type: 'expense',
      category: 'groceries', accountId: 'qa-cash', source: 'manual', userEdited: true, ...extra });
    const transactions = [row('QA Today', '2026-09-27', 1234), row('QA Saturday', '2026-09-26', 2200),
      row('QA Monday', '2026-09-21', 666), row('QA Before week', '2026-09-20', 900, { category: 'shopping' }),
      row('QA September second', '2026-09-02', 444, { category: 'dining' }), row('QA Rent', '2026-09-01', 10000, { category: 'rent' }),
      row('QA August end', '2026-08-31', 555), row('QA August boundary', '2026-08-29', 777),
      row('QA Before thirty', '2026-08-28', 888), row('QA January', '2026-01-01', 222),
      row('QA Previous year', '2025-12-31', 333),
      row('QA Hidden', '2026-09-27', 999999, { accountId: 'qa-hidden' }),
      row('QA Transfer', '2026-09-27', 888888, { isTransfer: true }),
      row('QA Income', '2026-09-27', 50000, { type: 'income', category: 'salary' })]
      .sort((a, b) => b.date.localeCompare(a.date));
    delete meta.txChunks; delete meta.txChunkOrder;
    Object.assign(meta, { transactions, language: lang, languagePreference: lang, monthStartDay: 1,
      themePreference: 'system', onboarded: true, captureOptOut: true, historyImport: null,
      marketId: 'AE', ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 },
      accounts: [{ id: 'qa-cash', name: 'QA cash', kind: 'cash', openingFils: 0, color: '#1F6B52' },
        { id: 'qa-hidden', name: 'QA hidden', kind: 'cash', openingFils: 0, color: '#1F6B52', archived: true }],
      bills: Array.from({ length: 14 }, (_, i) => ({ id: `qa-bill-${i}`, title: i === 0 ? 'Netflix' : `QA Bill ${i + 1}`,
        category: 'utilities', amountFils: 1000 + i * 100, dueDay: 28, paidMonths: [], accountId: 'qa-cash' })),
      cardDues: [], budgets: [{ category: 'groceries', limitFils: 50000 }], goals: [], notSubscriptions: [],
      merchantOverrides: {}, billAliases: {}, privateMode: true });
    localStorage.setItem(key, JSON.stringify(meta));
  }, language);
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('home-spending-total').waitFor({ state: 'visible' });
  await settle(page);
}

try {
  for (const [language, scheme, width, scale] of [
    ['en', 'light', 390, 1], ['ar', 'dark', 320, 1], ['en', 'dark', 390, 1.8], ['ar', 'light', 390, 1.8],
  ]) {
    const name = `${language}-${scheme}-${width}-${scale}`;
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme,
      locale: language === 'ar' ? 'ar-AE' : 'en-AE', timezoneId: 'Asia/Dubai', reducedMotion: 'reduce' });
    await context.addInitScript(fontScale => { window.__WAFRA_E2E_FONT_SCALE__ = fontScale; }, scale);
    await context.route('**/*', route => {
      const url = route.request().url();
      return url.startsWith(base + '/') || /^(data|blob):/.test(url) ? route.continue() : route.abort();
    });
    const page = await context.newPage(); page.setDefaultTimeout(12000);
    page.on('pageerror', error => errors.push({ name, error: String(error) }));
    const label = (en, ar) => language === 'ar' ? ar : en;
    const homeTab = page.getByRole('tab', { name: label('Home', 'الرئيسية'), exact: true });
    const spendingTab = page.getByRole('tab', { name: label('Spending', 'الإنفاق'), exact: true });
    const flow = page.getByTestId('reference-spending-screen');
    const categoryList = flow.getByTestId('spending-categories');
    const visibleCategoryIds = () => categoryList.getByTestId(/^spending-category-/).evaluateAll(nodes => nodes.map(n => n.dataset.testid));
    const amount = () => flow.getByTestId('spending-total');
    const period = () => flow.getByTestId('spending-period');
    const view = mode => tap(flow.getByTestId(`spending-view-${mode}`));
    async function preset(en, ar) {
      await tap(period());
      const dialog = page.locator('[role="dialog"]:visible').last();
      await tap(dialog.getByRole('button', { name: label(en, ar), exact: true }));
      await dialog.waitFor({ state: 'hidden' }); await settle(page);
    }
    async function sameTotal(expected) {
      const selected = await period().innerText();
      check(selected.trim().length > 0, true, 'selected period is visibly named');
      for (const mode of ['categories', 'compare', 'calendar']) {
        await view(mode);
        check(minor(await amount().innerText()), expected, `${mode}: exact total for selected period`);
        check(await period().innerText(), selected, `${mode}: switching view preserves visible scope`);
      }
    }
    try {
      await seed(page, language);
      const homeTotal = page.getByTestId('home-spending-total');
      const shortcut = id => page.getByRole('button').and(page.getByTestId(`home-spend-${id}`));
      const hero = page.getByTestId('home-hero-card');
      const bars = page.getByTestId(/^home-spend-bar-/);
      const categories = page.getByTestId('home-hero-categories');
      const groceries = categories.getByTestId('home-hero-category-groceries');
      const allCategories = categories.getByTestId('home-categories-see-all');
      const privacy = page.getByTestId('home-toggle-amounts');
      const spokenMinor = async button => {
        const spoken = normalize(await button.getAttribute('aria-label'));
        check(spoken.includes('AED'), true, 'spoken amount names the ledger currency');
        return minor(spoken.split('AED').at(-1));
      };
      async function verifyDetail(button, expected, payments) {
        await tap(button);
        const sheet = page.getByTestId('home-spending-detail');
        await sheet.waitFor({ state: 'visible' });
        check(minor(await sheet.getByTestId('home-detail-total').innerText()), expected, 'detail total follows the tapped scope');
        const paymentRows = sheet.getByTestId('home-detail-payment');
        const rows = await paymentRows.allInnerTexts();
        check(rows.length, payments.length, 'detail excludes unrelated and hidden payments');
        for (const title of payments) check(rows.some(text => text.includes(title)), true, `detail includes ${title}`);
        if (payments.length) {
          await tap(paymentRows.filter({ hasText: payments[0] }));
          const entry = page.getByTestId('entry-detail-sheet');
          await entry.waitFor({ state: 'visible' });
          check((await entry.getByTestId('entry-detail-head').innerText()).includes(payments[0]), true, 'opens the tapped payment');
          check(await sheet.isVisible(), true, 'payment list stays mounted under the entry');
          await tap(entry.getByTestId('entry-detail-done'));
          await entry.waitFor({ state: 'hidden' });
          check(await paymentRows.allInnerTexts(), rows, 'Done returns to the same payments in the same order');
          check(minor(await sheet.getByTestId('home-detail-total').innerText()), expected, 'returning preserves the detail total');
        }
        await tap(sheet.getByRole('button', { name: label('Close', 'إغلاق'), exact: true }));
        await sheet.waitFor({ state: 'hidden' });
      }
      async function verifyMerchantLink(button) {
        await tap(button);
        const sheet = page.getByTestId('home-spending-detail');
        const entry = page.getByTestId('entry-detail-sheet');
        await tap(sheet.getByTestId('home-detail-payment').filter({ hasText: 'QA Today' }));
        await tap(entry.getByTestId('view-merchant-spending'));
        const merchant = page.getByTestId('merchant-total-spent');
        await merchant.waitFor({ state: 'visible' });
        check(new URL(page.url()).searchParams.get('name'), 'QA Today', 'opens the tapped payment’s merchant');
        check(await sheet.isVisible(), false, 'the payment list cannot cover the merchant screen');
        check(await entry.isVisible(), false, 'the entry closes for merchant navigation');
        await tap(page.getByRole('button', { name: label('Back', 'رجوع'), exact: true }));
        await merchant.waitFor({ state: 'hidden' });
        await homeTotal.waitFor({ state: 'visible' });
      }
      check(minor(await homeTotal.innerText()), 15444, 'Home selected-month amount is independently correct');
      for (const id of ['day', 'week']) {
        check((await shortcut(id).boundingBox()).y < (await hero.boundingBox()).y, true, `${id}: date filter precedes the hero total`);
      }
      check(await bars.count(), 0, 'monthly Home does not duplicate the weekly chart');
      const categoryIds = () => categories.getByTestId(/^home-hero-category-/).evaluateAll(nodes =>
        nodes.map(node => node.dataset.testid.slice('home-hero-category-'.length)));
      check((await categories.boundingBox()).y > (await page.getByTestId('home-widget-activity').boundingBox()).y, true,
        'the compact breakdown follows recent transactions');
      check(await categoryIds(), ['rent', 'groceries', 'shopping'], 'monthly preview ranks the top three categories');
      check(await spokenMinor(groceries), 4100, 'category amount excludes other September purchases');
      check(normalize(await groceries.innerText()).includes('41.00'), true, 'the whole grocery total shows its currency decimals');
      const septemberCategories = ['rent', 'groceries', 'shopping', 'dining'].map(id => 'spending-category-' + id);
      async function checkBreakdown(link, total, ids) {
        await tap(link);
        await categoryList.waitFor({ state: 'visible' });
        await settle(page);
        check(await spendingTab.getAttribute('aria-selected'), 'true', 'the Home link opens Spending');
        check(minor(await amount().innerText()), total, 'the spending breakdown keeps the period total');
        check(await visibleCategoryIds(), ids, 'the complete breakdown lists categories in order');
        check(await categoryList.evaluate(node => node.getBoundingClientRect().top >= 0), true,
          'the link starts above the first category even after scrolling down');
        check(await flow.getByTestId('spending-share-bar-legend').count(), 0, 'no repeated category legend under the coins');
      }
      await checkBreakdown(allCategories, 15444, septemberCategories);
      check(normalize(await categoryList.getByTestId('spending-category-groceries').innerText()).includes('41.00'), true,
        'Spending shows the same grocery total with both decimal places');
      await tap(homeTab);
      check(await categoryIds(), ['rent', 'groceries', 'shopping'], 'returning to Home restores the compact breakdown');
      await verifyDetail(groceries, 4100, ['QA Today', 'QA Saturday', 'QA Monday']);
      await verifyMerchantLink(groceries);
      check(minor(await homeTotal.innerText()), 15444, 'closing the category leaves the month selected');
      check(normalize(await page.getByTestId('home-seven-day-bills').innerText()).includes('231.00'), true,
        'the next seven days include all fourteen unpaid reminders');
      await tap(shortcut('week'));
      check(await bars.count(), 7, 'seven interactive daily bars');
      const expectedDays = [666, 0, 0, 0, 0, 2200, 1234];
      for (const [offset, expected] of expectedDays.entries()) {
        const iso = `2026-09-${21 + offset}`;
        const bar = page.getByTestId(`home-spend-bar-${iso}`);
        const figure = bar.getByTestId(`home-spend-value-${iso}`);
        check(await figure.isVisible(), true, `${iso}: amount visible without tapping`);
        check(minor(await figure.innerText()), expected, `${iso}: daily label preserves fractional amounts`);
        check(await spokenMinor(bar), expected, `${iso}: spoken and displayed values agree`);
      }
      check(normalize(await page.getByTestId('home-week-change').innerText()).includes('32.00'), true,
        '41.00 spent versus 9.00 in the previous seven days');
      await shot(page, `${name}-week`, page.getByTestId('home-week-chart'));
      await verifyDetail(page.getByTestId('home-spend-bar-2026-09-21'), 666, ['QA Monday']);
      await verifyDetail(page.getByTestId('home-spend-bar-2026-09-22'), 0, []);
      await verifyMerchantLink(page.getByTestId('home-spend-bar-2026-09-27'));
      check(minor(await homeTotal.innerText()), 4100, 'a day drill-down leaves the selected week intact');
      await checkBreakdown(hero, 4100, ['spending-category-groceries']);
      await tap(homeTab);
      await categories.waitFor({ state: 'visible' });
      await tap(privacy);
      const hidden = await page.getByTestId('home-screen').evaluate(root =>
        [root.innerText, ...Array.from(root.querySelectorAll('[aria-label]'), el => el.getAttribute('aria-label'))].join(' '));
      check(/AED|154\.44|41\.00|12\.34|6\.66|231\.00|500\.00|32\.00/.test(normalize(hidden)), false,
        'privacy hides totals, categories, chart, bills and visible and spoken transaction amounts');
      check(await bars.count(), 0, 'the shape of daily expenditure is also private');
      check(await categories.count(), 0, 'category names, shares and colours are removed when masked');
      await tap(privacy);
      check(minor(await homeTotal.innerText()), 4100, 'revealing amounts retains the applied week');
      check(await bars.count(), 7, 'revealing amounts restores all daily bars');
      await tap(page.getByTestId('home-quick-year'));
      check(minor(await homeTotal.innerText()), 17886, 'year shortcut includes earlier months');
      await tap(page.getByTestId('home-quick-month'));
      const shortcuts = [
        { id: 'day', title: label('Today', 'اليوم'), total: 1234, dates: ['2026-09-27'], payments: ['QA Today'] },
        { id: 'week', title: label('Last 7 days', 'آخر 7 أيام'), total: 4100, dates: ['2026-09-27', '2026-09-26', '2026-09-21'],
          payments: ['QA Today', 'QA Saturday', 'QA Monday'] },
      ];
      const recentDays = page.getByTestId('home-widget-activity').getByTestId(/^home-activity-day-/);
      for (const { id, title, total, dates, payments } of shortcuts) {
        const button = shortcut(id);
        check(normalize(await button.innerText()).trim(), id === 'week' ? label('7 days', '7 أيام') : title,
          `${id}: compact date filter has no second amount`);
        check(normalize(await button.getAttribute('aria-label')), title, `${id}: full period name is spoken`);
        await tap(button);
        check(await button.getAttribute('aria-pressed'), 'true', `${id}: date filter is selected`);
        check(minor(await homeTotal.innerText()), total, `${id}: shortcut filters Home spending`);
        check(await recentDays.evaluateAll(nodes => nodes.map(node => node.dataset.testid.slice(-10))), dates,
          `${id}: recent rows include both endpoints and exclude earlier dates`);
        for (const other of shortcuts) check(await shortcut(other.id).isVisible(), true, `${other.id} remains available`);
        check(await categoryIds(), ['groceries'], `${id}: only categories in the selected period remain`);
        check(await spokenMinor(groceries), total, `${id}: the category breakdown follows the selected dates`);
        check(normalize(await groceries.innerText()).includes((total / 100).toFixed(2)), true,
          `${id}: a single category shows the same exact value as its spoken amount`);
        await verifyDetail(groceries, total, payments);
        check(minor(await homeTotal.innerText()), total, `${id}: category drill-down preserves the applied period`);
        const next = page.getByTestId('home-range-next');
        check(await next.isDisabled(), true, `${id}: can't step into the future`);
        await tap(page.getByTestId('home-range-previous'));
        check(minor(await homeTotal.innerText()), id === 'day' ? 2200 : 900, `${id}: previous window excludes this one`);
        await tap(next);
        check(minor(await homeTotal.innerText()), total, `${id}: next returns to the live window`);
        await tap(button);
        check(await button.getAttribute('aria-pressed'), 'false', `${id}: date filter is cleared`);
        check(minor(await homeTotal.innerText()), 15444, `${id}: tapping again restores this month`);
      }

      await page.evaluate(layout => localStorage.setItem('wafra/ui/home-widgets/v1', JSON.stringify(layout)), { version: 3,
        order: ['greeting', 'hero', 'today', 'overview', 'week', 'activity', 'due', 'upcoming', 'transfers', 'insight', 'assistant', 'capture'],
        hidden: ['today', 'overview', 'due', 'upcoming', 'transfers', 'insight', 'assistant', 'capture'] });
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByTestId('home-week').waitFor({ state: 'visible' });
      await settle(page);
      const homeBox = await homeTotal.boundingBox(); const weekBox = await page.getByTestId('home-week').boundingBox();
      check(homeBox.y < weekBox.y, true, 'Home Spent hero on the band precedes the week');
      const comparison = page.getByTestId('home-section-week').getByTestId('home-week-change');
      check(await page.getByTestId('home-week-change').count(), 1, 'only one week comparison is rendered');
      check(normalize(await comparison.innerText()).includes('32.00'), true, 'the comparison follows the detailed week chart');
      check(await page.getByTestId('home-week').locator('[data-testid^="week-value-"]').count(), 7, 'seven daily values remain visible');
      // Columns are labelled in whole units (12); Larger Text lists the exact
      // 12.34. The exact amount is always in the week's spoken label.
      // Larger Text (useLargeTextLayout: font scale 1.6 or more) is the exact list.
      check(minor(await page.getByTestId('week-value-2026-09-27').innerText()), scale >= 1.6 ? 1234 : 1200,
        scale >= 1.6 ? 'Home today exact daily amount in the Larger Text list' : 'Home today column in whole units');
      check((await page.getByTestId('home-week').getAttribute('aria-label')).includes('12.34'), true, 'Home today exact daily amount is spoken');
      await tap(page.getByTestId('home-spend-bar-2026-09-26'));
      check(minor(await homeTotal.innerText()), 2200, 'the optional chart also opens the selected day');
      await tap(page.getByTestId('home-quick-month'));
      await shot(page, `${name}-home`, homeTotal);
      await spendingTab.click();
      await flow.getByTestId('spending-forecast').waitFor();
      check(normalize(await flow.getByTestId('spending-forecast').innerText()).includes('160.49'), true,
        'the pace estimate counts fixed rent once');
      check(await flow.getByTestId('spending-merchant-share').count() > 0, true, 'the top merchant rows show shares');
      await sameTotal(15444);
      await preset('Last 7 days', 'آخر 7 أيام');
      await sameTotal(4100);
      check(await flow.locator('[data-testid^="spending-calendar-day-"]').count(), 7, 'last seven days populate Calendar');
      await tap(flow.getByTestId('spending-calendar-day-2026-09-21'));
      check(minor(await flow.getByTestId('spending-calendar-selected-total').innerText()), 666, 'selected-day amount next to calendar');
      check(minor(await flow.getByTestId('spending-day-total').innerText()), 666, 'selected-day amount agrees with activity heading');
      check((await flow.getByTestId('spending-activity').innerText()).includes('QA Monday'), true, 'selected day lists its transaction');
      check((await flow.getByTestId('spending-activity').innerText()).includes('QA Today'), false, 'selected day excludes another day');
      check(minor(await amount().innerText()), 4100, 'day selection does not replace period total');
      await shot(page, `${name}-seven-days`, flow.getByTestId('spending-calendar'));
      await preset('Last 30 days', 'آخر 30 يوماً');
      await sameTotal(16776);
      check(await flow.locator('[data-testid^="spending-calendar-day-"]').count(), 30, 'last thirty days populate Calendar');
      check(await flow.getByTestId('spending-calendar-month-2026-08').count(), 1, 'August dates have a month heading');
      check(await flow.getByTestId('spending-calendar-month-2026-09').count(), 1, 'September dates have a month heading');
      await tap(period());
      const dialog = page.locator('[role="dialog"]:visible').last();
      await dialog.locator('input[aria-label="' + label('From date', 'تاريخ البداية') + '"]').fill('2026-08-29');
      await dialog.locator('input[aria-label="' + label('To date', 'تاريخ النهاية') + '"]').fill('2026-09-02');
      await tap(dialog.getByRole('button', { name: label('Apply range', 'تطبيق النطاق'), exact: true }));
      await dialog.waitFor({ state: 'hidden' });
      await sameTotal(11776);
      check(await flow.locator('[data-testid^="spending-calendar-day-"]').count(), 5, 'inclusive custom cross-month range has five days');
      await tap(flow.getByTestId('spending-calendar-day-2026-09-01'));
      check(minor(await flow.getByTestId('spending-calendar-selected-total').innerText()), 10000, 'rent-only day total includes the fixed payment');
      await shot(page, `${name}-cross-month`, flow.getByTestId('spending-calendar'));
      for (const [en, ar, total] of [['This year', 'هذا العام', 17886], ['All time', 'كل الفترات', 18219]]) {
        await preset(en, ar); await sameTotal(total);
        check(await flow.getByTestId('spending-daily-pager').count(), 1, `${en}: month pager is available`);
        check(await flow.locator('[data-testid^="spending-calendar-day-"]').count() <= 31, true, `${en}: bounded monthly calendar`);
        await tap(flow.getByTestId('spending-daily-previous'));
        check(await flow.getByTestId('spending-calendar-month-2026-08').count(), 1, `${en}: previous page is August`);
        const activity = await flow.getByTestId('spending-activity').innerText();
        check(activity.includes('QA August end'), true, `${en}: activity follows displayed month`);
        check(activity.includes('QA Today'), false, `${en}: another month's activity is excluded`);
        check(minor(await amount().innerText()), total, `${en}: paging keeps selected-period total`);
      }
      check(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'no horizontal document overflow');
      await shot(page, `${name}-all-time`, flow.getByTestId('spending-calendar'));
      await homeTab.click();
      await settle(page);
      check(minor(await homeTotal.innerText()), 18219, 'Home inherits all time from Spending');
      const homeFilter = page.getByTestId('home-quick-custom');
      await tap(homeFilter);
      await tap(page.getByTestId('period-previous-year'));
      await tap(page.getByTestId('period-whole-year'));
      await page.getByTestId('period-sheet').waitFor({ state: 'hidden' });
      check(minor(await homeTotal.innerText()), 333, 'previous reporting year contains only the December payment');
      check(minor(await page.getByTestId('home-income-summary').innerText()), 0, 'salary from another year stays out');
      const activity = await page.getByTestId('home-widget-activity').innerText();
      check(activity.includes('QA Previous year') && !activity.includes('QA Today'), true, 'recent rows follow the year');
      await tap(homeFilter);
      await page.getByTestId('period-range-from').fill(label('20251231', '٢٠٢٥١٢٣١'));
      await page.getByTestId('period-range-to').fill(label('20260101', '٢٠٢٦٠١٠١'));
      await tap(page.getByTestId('period-sheet').getByRole('button', { name: label('Apply range', 'تطبيق النطاق'), exact: true }));
      await page.getByTestId('period-sheet').waitFor({ state: 'hidden' });
      check(minor(await homeTotal.innerText()), 555, 'custom range includes both days across New Year');
      check((await page.getByTestId('home-hero-label').innerText()).includes('2025'), true, 'past date is labelled with its year');
      async function openBudgets() {
        await tap(page.getByTestId('home-left-to-spend'));
        await categoryList.waitFor({ state: 'visible' });
        check(minor(await amount().innerText()), 15444, 'Home budgets open the live month');
        check(await visibleCategoryIds(), ['spending-category-groceries'], 'each budget tap opens only categories with limits');
        const budget = categoryList.getByTestId('spending-category-groceries');
        await settle(page);
        check(await budget.evaluate(node => {
          const r = node.getBoundingClientRect();
          return r.top >= 0 && r.top < innerHeight - 130;
        }), true, 'the first limit is onscreen without having to scroll back');
      }
      await openBudgets();
      const scrollToEnd = () => categoryList.evaluate(node => {
        let parent = node.parentElement;
        while (parent && parent.scrollHeight <= parent.clientHeight + 4) parent = parent.parentElement;
        if (parent) parent.scrollTop = parent.scrollHeight;
      });
      await scrollToEnd();
      await tap(homeTab);
      await openBudgets();
      await view('calendar');
      await tap(homeTab);
      await openBudgets();
      await tap(categoryList.getByRole('button', { name: label('All', 'الكل'), exact: true }));
      check((await visibleCategoryIds()).length, 4, 'All restores the unbudgeted categories');
      await tap(homeTab);
      await openBudgets();
      await tap(categoryList.getByRole('button', { name: label('No limits', 'بلا حد'), exact: true }));
      await tap(homeTab);
      await tap(spendingTab);
      check((await visibleCategoryIds()).length, 3, 'an ordinary tab visit keeps No limits');
      await scrollToEnd();
      await tap(homeTab);
      await checkBreakdown(allCategories, 15444, septemberCategories);
      await view('calendar');
      await tap(homeTab);
      await tap(spendingTab);
      check(await flow.getByTestId('spending-calendar').isVisible(), true, 'an ordinary tab visit keeps Calendar');
      await page.getByRole('tab', { name: label('Bills', 'الفواتير'), exact: true }).click();
      const tiles = page.locator('[data-testid^="bills-timeline-payment-"]');
      await tiles.first().waitFor({ state: 'visible' });
      check(await page.getByTestId('bills-timeline-more').count(), 0, 'the band shows every payment, with no "and N more"');
      for (const tile of await tiles.all()) {
        await tile.scrollIntoViewIfNeeded();
        check(await tile.evaluate(node => {
          const r = node.getBoundingClientRect();
          return r.left >= -1 && r.right <= innerWidth + 1 && [...node.querySelectorAll('*')]
            .filter(n => n.children.length === 0 && n.textContent.trim())
            .every(n => { const t = n.getBoundingClientRect(); return n.scrollWidth <= n.clientWidth + 1 && t.left >= r.left - 1 && t.right <= r.right + 1; });
        }), true, 'every dated payment tile and full amount can be revealed');
      }
      await shot(page, `${name}-dense-bills`, tiles.first());
      await tap(page.getByTestId('bills-segment-all'));
      await tap(page.getByTestId('bills-filter-cards'));
      await homeTab.click();
      await settle(page);
      await tap(page.getByTestId('home-seven-day-bills'));
      await tiles.first().waitFor({ state: 'visible', timeout: 5000 });
      check(await tiles.count(), 14, 'Home opens the upcoming payments behind the total after a Cards-only visit');
      results.push({ name, passed: true }); console.log(`PASS ${name}`);
    } catch (error) {
      results.push({ name, passed: false, error: String(error) });
      await page.screenshot({ path: path.join(out, `${name}-failure.png`) }).catch(() => {});
      console.error(`FAIL ${name}: ${error}`);
    } finally { await context.close(); }
  }
} finally {
  await browser.close();
  await writeFile(path.join(out, 'results.json'), JSON.stringify({ assertions, results, errors,
    scope: 'Fresh local web export with synthetic ledger; browser font-scale emulation, not native device proof.' }, null, 2));
}
assert.deepEqual(errors, [], 'no page runtime errors');
assert.ok(results.every(result => result.passed), 'Spending period details regression failed');
console.log(`${results.length} cases, ${assertions} assertions passed`);
