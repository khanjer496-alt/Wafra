// Run against a local EXPO_PUBLIC_WAFRA_E2E_DEMO=1 export. Each case has its own sample ledger.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';

const base = (process.env.BASE ?? 'http://localhost:8164').replace(/\/$/, '');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname), 'Local synthetic export only');
const executablePath = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const browser = await chromium.launch(existsSync(executablePath) ? { executablePath } : {});
const routes = ['index', 'flow', 'bills', 'wallet'];
const pathFor = route => route === 'index' ? '/' : '/' + route;

async function seed(page, language) {
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  const sample = page.getByRole('button', { name: /Start with sample data|ابدأ ببيانات تجريبية/ });
  if (await sample.isVisible()) await sample.click();
  await page.getByTestId('home-spending-total').waitFor();
  await page.waitForFunction(() => !!localStorage.getItem('wafra/state/v1'));
  await page.evaluate(lang => {
    const key = 'wafra/state/v1';
    const state = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...state, language: lang, languagePreference: lang }));
  }, language);
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('home-spending-total').waitFor();
  await page.evaluate(() => document.fonts.ready);
}

// Chromium's input pipeline delivers trusted touch events, including pointer cancellation.
// Dispatching DOM events directly would skip hit testing, pointer capture and synthetic clicks.
async function pointer(page, touch) {
  if (!touch) return {
    async down({ x, y }) { await page.mouse.move(x, y); await page.mouse.down(); },
    move: ({ x, y }) => page.mouse.move(x, y, { steps: 5 }),
    up: () => page.mouse.up(),
  };
  const session = await page.context().newCDPSession(page);
  const send = (type, point) => session.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
  return {
    down: point => send('touchStart', point),
    move: point => send('touchMove', point),
    up: () => send('touchEnd'),
    cancel: () => send('touchCancel'),
  };
}

async function exercise(page, arabic, touch, reducedMotion) {
  const tab = name => page.getByRole('tab').and(page.getByTestId('main-tab-' + name));
  const selected = page.locator('[role="tab"][data-testid^="main-tab-"][aria-selected="true"]');
  const slider = page.getByTestId('main-tab-slider');
  await slider.waitFor({ state: 'visible' });
  const points = {};
  for (const route of routes) {
    const button = tab(route);
    const rect = await button.boundingBox();
    assert.ok(rect && rect.width >= 44 && rect.height >= 44, `${route} touch target`);
    assert.ok(await button.evaluate(node => node.tabIndex >= 0 && !!node.getAttribute('aria-label')), `${route} keyboard access`);
    points[route] = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }
  assert.deepEqual([...routes].sort((a, b) => points[a].x - points[b].x), arabic ? [...routes].reverse() : routes);

  // A drag that briefly opens each intermediate screen before landing on the right
  // one would pass a final-URL check. Record the actual in-app navigations too.
  const visits = ['/'];
  page.on('framenavigated', frame => {
    if (frame !== page.mainFrame()) return;
    const path = new URL(frame.url()).pathname;
    if (visits.at(-1) !== path) visits.push(path);
  });
  async function aligned(name, tolerance = 2) {
    const x = points[name].x;
    try {
      await page.waitForFunction(({ x, tolerance }) => {
        const box = document.querySelector('[data-testid="main-tab-slider"]')?.getBoundingClientRect();
        return box?.width > 0 && Math.abs(box.x + box.width / 2 - x) < tolerance;
      }, { x, tolerance }, { timeout: 2500 });
    } catch (cause) {
      const box = await slider.boundingBox();
      throw new Error(`Slider missed ${name} at x=${x}, got ${box ? box.x + box.width / 2 : 'no slider'}`, { cause });
    }
  }
  async function active(name) {
    await page.waitForURL(url => url.pathname === pathFor(name));
    await selected.and(tab(name)).waitFor();
    await aligned(name);
    assert.equal(await selected.count(), 1, 'one accessible selection');
  }
  async function preview(name, origin) {
    await input.move(points[name]);
    await aligned(name, 15);
    assert.equal(await selected.getAttribute('data-testid'), 'main-tab-' + origin, 'selection waits for release');
    assert.equal(new URL(page.url()).pathname, pathFor(origin), 'drag preview never navigates');
  }

  const input = await pointer(page, touch);
  await active('index');
  // Previewing a different label without dragging retains the original tab.
  await input.down(points.bills);
  await page.waitForTimeout(570);
  await aligned('bills');
  await input.up();
  await active('index');
  await input.down(points.index);
  await page.waitForTimeout(600); // Deliberately exceed the long-press interval.
  const between = { x: points.index.x + (points.flow.x - points.index.x) * 0.35, y: points.index.y };
  await input.move(between);
  await page.waitForTimeout(180);
  const moving = await slider.boundingBox();
  const expected = reducedMotion === 'reduce' ? points.index.x : between.x;
  assert.ok(Math.abs(moving.x + moving.width / 2 - expected) < 3, 'continuous tracking with discrete steps under Reduce Motion');
  for (const name of ['flow', 'bills', 'wallet']) await preview(name, 'index');
  await input.up();
  await active('wallet');
  if (!touch) {
    // A pointer can leave in one frame, before the pan has activated.
    await input.down(points.bills);
    await page.mouse.move(points.bills.x, points.bills.y - 130);
    await input.up();
    await page.waitForTimeout(220);
    await active('wallet');
  }

  await input.down(points.wallet);
  await preview('flow', 'wallet');
  await preview('wallet', 'wallet');
  await input.up();
  await active('wallet');

  await input.down(points.wallet);
  await preview('bills', 'wallet');
  await input.move({ x: points.flow.x, y: points.flow.y - 130 });
  await input.up();
  await active('wallet');
  if (touch) {
    await input.down(points.wallet);
    await preview('flow', 'wallet');
    await input.cancel();
    await active('wallet');
  }
  if (touch) await tab('flow').tap();
  else await tab('flow').click();
  await active('flow');
  await tab('bills').press('Enter');
  await active('bills');
  // Changing the OS preference in either direction should work without a reload.
  const reduce = reducedMotion !== 'reduce';
  await page.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference' });
  await page.waitForTimeout(160);
  const partial = { x: points.bills.x + (points.flow.x - points.bills.x) * 0.35, y: points.bills.y };
  await input.down(points.bills);
  await input.move(partial);
  await page.waitForTimeout(120);
  const updated = await slider.boundingBox();
  assert.ok(Math.abs(updated.x + updated.width / 2 - (reduce ? points.bills.x : partial.x)) < 3, 'React to live motion changes');
  await input.up();
  await active('bills');
  // A normal tap slides across the middle tab. Reduced motion skips those frames.
  await slider.evaluate(node => {
    window.tabFrames = [];
    const record = () => {
      const box = node.getBoundingClientRect();
      window.tabFrames.push(box.x + box.width / 2);
      window.tabFrameId = requestAnimationFrame(record);
    };
    record();
  });
  if (touch) await tab('index').tap();
  else await tab('index').click();
  await active('index');
  const frames = await page.evaluate(() => {
    cancelAnimationFrame(window.tabFrameId);
    return window.tabFrames;
  });
  const distance = Math.abs(points.bills.x - points.index.x);
  const animated = frames.some(x => Math.abs(x - points.flow.x) < distance * 0.45);
  assert.equal(animated, !reduce, 'tap animation follows the current OS setting');
  assert.deepEqual(visits, ['/', '/wallet', '/flow', '/bills', '/'], 'only releases and explicit activation navigate');
}

try {
  for (const [language, width, touch, reducedMotion] of [
    ['en', 390, true, 'no-preference'], ['ar', 320, true, 'reduce'],
    ['en', 768, false, 'reduce'], ['ar', 390, false, 'no-preference'],
  ]) {
    const name = `${language} ${width}px ${touch ? 'touch' : 'mouse'} ${reducedMotion}`;
    const arabic = language === 'ar';
    const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: touch, reducedMotion,
      locale: arabic ? 'ar-AE' : 'en-AE', colorScheme: arabic ? 'dark' : 'light', timezoneId: 'Asia/Dubai' });
    await context.route('**/*', route => {
      const url = route.request().url();
      return url.startsWith(base + '/') || /^(blob|data):/.test(url) ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    try {
      await seed(page, language);
      await exercise(page, arabic, touch, reducedMotion);
      assert.deepEqual(errors, [], 'no page errors');
      console.log('PASS', name);
    } catch (error) {
      console.error('FAIL', name, page.url(), errors);
      throw error;
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
