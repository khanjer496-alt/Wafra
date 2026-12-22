import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

// Only the synthetic local demo is allowed. Never use a live customer ledger.
const base = process.env.BASE || 'http://127.0.0.1:8126';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname));
const out = path.resolve('artifacts/e2e-home-cashflow');
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const results = [];
const minor = value => {
  const normalized = String(value).replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[\u061c\u200e\u200f]/g, '').replace(/٬/g, ',').replace(/٫/g, '.').replace(/−/g, '-');
  const match = normalized.match(/[+-]?\d[\d,]*(?:\.\d{1,2})?/);
  assert.ok(match, `No amount in ${value}`);
  return Math.round(Number(match[0].replace(/,/g, '')) * 100);
};

async function checkHiddenAmounts(page, language) {
  const label = (en, ar) => language === 'ar' ? ar : en;
  const tab = (en, ar) => page.getByRole('tab', { name: label(en, ar), exact: true }).click();
  // Dates, payment counts and percentages are still useful. Check only numbers
  // next to a currency marker and require the actual figure to be masked too.
  const money = /(?:AED|د\.إ\.?)\p{Zs}*[+−-]?\p{Nd}|\p{Nd}\p{Zs}*(?:AED|د\.إ)/u;
  async function checkScreen(id, figureId) {
    const screen = page.getByTestId(id);
    if (figureId) {
      const figure = screen.getByTestId(figureId);
      await figure.waitFor();
      assert.match(await figure.innerText(), /••••/, `${figureId} masks its digits`);
      assert.ok((await figure.getAttribute('aria-label'))?.includes(label('amount hidden', 'المبلغ مخفي')),
        `${figureId} announces a hidden amount`);
    }
    const labels = await screen.locator('[aria-label]').evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label')));
    const text = [await screen.innerText(), ...labels].join('\n').replace(/[\u061c\u200e\u200f\u2066-\u2069]/g, '');
    assert.doesNotMatch(text, money, `${id} hides visible and spoken amounts`);
  }

  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('home-month-story').waitFor();
  assert.equal(await page.getByTestId('home-toggle-amounts').getAttribute('aria-label'),
    label('Show amounts', 'إظهار المبالغ'), 'the eye setting survives a reload');
  const insight = page.getByTestId('home-section-insight');
  assert.match(await insight.innerText(), /••••/, 'an insight can include an amount inside its sentence');
  assert.equal(await insight.getByTestId('home-widget-insight').count(), 0, 'the spoken insight is replaced too');
  await checkScreen('home-screen');
  await tab('Spending', 'الإنفاق');
  await checkScreen('reference-spending-screen', 'spending-total');
  await tab('Bills', 'الفواتير');
  await checkScreen('bills-screen', 'bills-summary');
  await tab('Accounts', 'الحسابات');
  await checkScreen('wallet-screen', 'wallet-balance-figure');
  // Tabs remain mounted. Both the account row and its spoken label have to
  // reformat even if no transaction or balance changed in the meantime.
  const wallet = page.getByTestId('wallet-screen');
  const rows = wallet.getByTestId('account-groups').locator('[aria-label]');
  const rowLabels = () => rows.evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label')).join('\n'));
  await wallet.getByTestId('show-amounts').click();
  await wallet.getByTestId('show-amounts').waitFor({ state: 'detached' });
  assert.match(await rowLabels(), money, 'showing amounts also restores previously rendered account rows');
  await tab('Home', 'الرئيسية');
  await page.getByTestId('home-toggle-amounts').click();
  await tab('Accounts', 'الحسابات');
  await checkScreen('wallet-screen', 'wallet-balance-figure');
  await tab('Home', 'الرئيسية');
  await page.getByTestId('home-month-story').click();
  await page.getByTestId('recap-month-next').click();
  await checkScreen('recap-cover', 'recap-spend-total');
  await page.getByTestId('recap-close').click();
  await page.getByTestId('recap-story').waitFor({ state: 'hidden' });
}

try {
  for (const language of ['en', 'ar']) {
    for (const mode of ['light', 'dark']) {
      for (const width of [320, 390]) {
        const context = await browser.newContext({ viewport: { width, height: 900 },
          locale: language === 'ar' ? 'ar-AE' : 'en-AE', colorScheme: mode, reducedMotion: 'reduce' });
        // Start with every financial widget enabled, then keep the same ledger
        // and switch off the hero to exercise the full overview separately.
        const layout = { version: 3,
          order: ['greeting', 'hero', 'today', 'overview', 'week', 'activity', 'due', 'upcoming', 'transfers', 'insight', 'assistant', 'capture'],
          hidden: ['due', 'upcoming', 'transfers', 'assistant', 'capture'] };
        await context.addInitScript(prefs => {
          const key = 'wafra/ui/home-widgets/v1';
          if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(prefs));
        }, layout);
        await context.route('**/*', route => {
          const url = route.request().url();
          return url.startsWith(base + '/') || url.startsWith('data:') || url.startsWith('blob:')
            ? route.continue() : route.abort();
        });
        const page = await context.newPage();
        page.setDefaultTimeout(12000);
        page.on('pageerror', error => errors.push(String(error)));
        const name = `${language}-${mode}-${width}`;
        try {
          await page.goto(base + '/', { waitUntil: 'networkidle' });
          const overview = page.getByTestId('home-section-overview');
          const hero = page.getByTestId('home-section-hero');
          await hero.getByTestId('home-hero-card').waitFor();
          await page.evaluate(() => document.fonts.ready);
          const ids = ['home-income-summary', 'home-spending-total', 'home-net-summary'];
          for (const id of [...ids, 'reference-home-summary', 'home-today-total', 'home-week']) {
            assert.equal(await page.getByTestId(id).count(), 1, `${id} appears once`);
          }
          assert.equal(await overview.getByTestId('journal-summary').count(), 0, 'no second set of period totals');
          const categories = page.getByTestId('home-hero-categories');
          await categories.waitFor();
          assert.equal(await hero.getByTestId('home-hero-categories').count(), 0, 'categories no longer repeat inside the card');
          const heroAmounts = await Promise.all(ids.map(async id => minor((await hero.getByTestId(id).innerText())
            .replace(/[A-Z]{3}|د\.إ\.?/g, ' ').replace(/^\s*([−-])\s*/, '-').trim())));
          const heroLabel = await hero.getByTestId('home-hero-card').getAttribute('aria-label');
          assert.match(heroLabel, language === 'ar' ? /^الإنفاق في / : /^Spent in /, 'the hero speaks its month first');
          const [income, spending, heroNet] = heroAmounts;
          assert.deepEqual(heroLabel.split('AED ').slice(1).map(minor), [spending, income, heroNet],
            'the hero announces the visible spending, income and net');
          assert.equal(heroNet, income - spending, 'the single net reconciles exactly in cents');
          const controls = await Promise.all(['spend-day', 'spend-week', 'quick-month', 'quick-year', 'quick-custom']
            .map(id => page.getByTestId(`home-${id}`).boundingBox()));
          for (const box of controls) {
            assert.ok(box && box.width >= 44 && box.height >= 44, 'date controls keep a touch target');
            assert.ok(Math.abs(box.y - controls[0].y) < 1, 'date controls fit on one line at standard text size');
          }
          for (const id of ['day', 'week']) {
            const filter = page.getByTestId(`home-spend-${id}`);
            assert.equal(await filter.getAttribute('role'), 'button');
            for (const label of [await filter.innerText(), await filter.getAttribute('aria-label')]) {
              // The only numeral in these filters is the 7 in "Last 7 days".
              assert.doesNotMatch(id === 'week' ? label.replace(/[7٧۷]/, '') : label, /AED|[0-9٠-٩۰-۹]/,
                `${id} filter does not duplicate the widget amount`);
            }
          }
          const today = page.getByTestId('home-today-total');
          const week = page.getByTestId('home-week');
          const [weekTotal, ...daily] = (await week.getAttribute('aria-label')).split('AED ').slice(1).map(minor);
          assert.equal(daily.length, 7, 'the chart speaks seven exact daily values');
          assert.equal(weekTotal, daily.reduce((sum, day) => sum + day, 0), 'daily amounts reconcile with the week');
          assert.equal(minor((await page.getByTestId('home-week-block').innerText()).replace(/[7٧۷]/, '')), weekTotal);
          assert.equal(minor(await today.innerText()), daily.at(-1), 'Today matches the last chart day');
          assert.equal(minor(await today.getAttribute('aria-label')), daily.at(-1), 'Today speaks the same amount');
          await page.screenshot({ path: path.join(out, `${name}-combined.png`) });
          const privacy = page.getByTestId('home-toggle-amounts');
          await privacy.click();
          await hero.getByTestId('home-hero-card').waitFor({ state: 'detached' });
          for (const id of [...ids, 'home-today-total', 'home-week', 'home-week-change', 'home-left-to-spend', 'home-hero-categories']) {
            assert.equal(await page.getByTestId(id).count(), 0, `${id} is absent when amounts are hidden`);
          }
          const links = overview.getByTestId('home-overview-links');
          const linkLabels = await links.locator('[aria-label]').evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label')));
          assert.doesNotMatch([await links.innerText(), ...linkLabels].join(' '), /AED|د\.إ/);
          if (width === 390 && mode === 'dark') await checkHiddenAmounts(page, language);
          await privacy.click();
          await hero.getByTestId('home-hero-card').waitFor();
          await categories.waitFor();
          assert.equal(minor(await hero.getByTestId('home-spending-total').innerText()), spending, 'showing amounts restores spending');
          await overview.getByTestId('home-overview-income').click();
          await page.waitForURL(/transactions.*type=income/);
          await page.goBack();
          await overview.getByTestId('home-overview-spending').click();
          await page.waitForURL(/\/flow/);

          await page.evaluate(prefs => localStorage.setItem('wafra/ui/home-widgets/v1', JSON.stringify(prefs)),
            { ...layout, hidden: [...layout.hidden, 'hero'] });
          await page.goto(base + '/', { waitUntil: 'networkidle' });
          const summary = overview.getByTestId('reference-home-summary');
          await summary.waitFor({ state: 'visible' });
          assert.equal(await hero.count(), 0, 'the standalone overview works with the hero hidden');
          assert.equal(await categories.count(), 0, 'the standalone overview does not include the Spent card’s categories');
          await page.evaluate(() => document.fonts.ready);
          const incoming = overview.getByTestId('home-income-summary');
          const outgoing = overview.getByTestId('home-spending-total');
          const net = overview.getByTestId('home-net-summary');
          const labels = await Promise.all([incoming, outgoing, net].map(row => row.getAttribute('aria-label')));
          const visible = await Promise.all([incoming, outgoing, net].map(row => row.innerText()));
          assert.match(labels[0], language === 'ar' ? /^الدخل,/ : /^Income,/);
          assert.match(labels[1], language === 'ar' ? /^المصروفات,/ : /^Spending,/);
          assert.match(labels[2], language === 'ar' ? /^الصافي,/ : /^Net,/);
          const amounts = labels.map(minor);
          assert.deepEqual(visible.map(minor), amounts, 'visible and accessible amounts are identical');
          assert.equal(amounts[2], amounts[0] - amounts[1], 'net reconciles exactly in cents');
          assert.deepEqual(heroAmounts, amounts, 'both layouts give the same income, spending and net');
          const background = await summary.evaluate(node => {
            for (let n = node; n; n = n.parentElement) {
              const value = getComputedStyle(n).backgroundColor;
              if (value !== 'rgba(0, 0, 0, 0)' && value !== 'transparent') return value;
            }
            return null;
          });
          // Home v2: the selected total is the month line on the ink band,
          // under the Today tiles and above the week.
          assert.equal(background, mode === 'dark' ? 'rgb(11, 10, 8)' : 'rgb(22, 19, 15)');
          const weekBox = await page.getByTestId('home-week').boundingBox();
          const totalBox = await outgoing.boundingBox();
          assert.ok(totalBox.y < weekBox.y, 'the month line sits above the week on the band');
          const days = page.locator('[data-testid^="week-value-"]');
          assert.equal(await days.count(), 7, 'the entire week is present');
          for (const day of await days.all()) {
            const box = await day.boundingBox();
            assert.ok(box && box.x >= weekBox.x - 1 && box.x + box.width <= weekBox.x + weekBox.width + 1,
              'every day, including the weekend, fits inside the chart');
          }
          for (const row of [incoming, outgoing, net]) {
            await row.scrollIntoViewIfNeeded();
            const clipped = await row.evaluate(node => [...node.querySelectorAll('*')]
              .filter(n => n.children.length === 0 && n.textContent.trim())
              .some(n => n.scrollWidth > n.clientWidth + 1 || n.getBoundingClientRect().right > innerWidth + 1
                || n.getBoundingClientRect().left < -1));
            assert.equal(clipped, false, 'every complete amount fits the viewport');
          }
          await page.evaluate(() => {
            for (const n of document.querySelectorAll('*')) if (n.scrollTop) n.scrollTop = 0;
          });
          await page.screenshot({ path: path.join(out, `${name}.png`) });
          await incoming.click();
          await page.waitForURL(/transactions.*type=income/);
          await page.goBack();
          await outgoing.waitFor({ state: 'visible' });
          await outgoing.click();
          await page.waitForURL(/\/flow/);
          await page.goto(base + '/', { waitUntil: 'networkidle' });
          const budgets = page.getByTestId('home-left-to-spend');
          assert.equal(await budgets.getAttribute('role'), 'button', 'Left in budgets is actionable');
          await budgets.click();
          await page.waitForURL(/\/flow(?:\?|$)/);
          const limited = page.getByRole('button', { name: language === 'ar' ? 'بحد إنفاق' : 'With limits', exact: true });
          await limited.and(page.locator('[aria-pressed="true"]')).waitFor();
          assert.equal(await limited.getAttribute('aria-pressed'), 'true', 'budgeted categories are selected');
          assert.equal(await page.getByTestId('spending-category-other').count(), 0, 'unbudgeted rows are excluded');
          results.push({ name, passed: true });
          console.log('PASS ' + name);
        } catch (error) {
          results.push({ name, passed: false, error: String(error) });
          await page.screenshot({ path: path.join(out, `${name}-failure.png`) }).catch(() => {});
          console.log('FAIL ' + name + ': ' + String(error));
        } finally { await context.close(); }
      }
    }
  }
} finally {
  await writeFile(path.join(out, 'results.json'), JSON.stringify({ results, errors,
    scope: 'Synthetic local browser data; not the installed phone app or private bank messages' }, null, 2));
  await browser.close();
}
assert.deepEqual(errors, []);
assert.ok(results.every(result => result.passed), 'Home cashflow browser checks failed');
console.log(`${results.length} Home cashflow browser cases passed`);
