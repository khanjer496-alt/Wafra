'use strict';
// The Android widgets' logos. The snapshot reader, the address rules and the
// loading (one request per logo, redirects, fallback, erase) are compiled and
// run here with a stand-in HTTP client and drawing: kotlin-harness/widget-logos.
// OkHttp, the bitmaps and the RemoteViews need a phone, so their part is
// checked against the source.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const load = require('./load-typescript.cjs');
const { ensureKotlinc, compilerEnv } = require('../kotlin-compiler.cjs');
const { writeLogoAddresses } = require('../widget-native/logo-addresses.cjs');

const root = path.resolve(__dirname, '../../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const android = 'modules/wafra-widgets/android/src/main';
const kotlinDir = `${android}/java/expo/modules/wafrawidgets`;
const kotlin = (name) => read(`${kotlinDir}/${name}.kt`);
/** A function's text, up to the next one at the same depth. */
const body = (source, name) => {
  const start = source.indexOf(`fun ${name}(`);
  assert.ok(start >= 0, `${name} exists`);
  return source.slice(start, source.indexOf('\n  }\n', start));
};
const count = (text, pattern) => (text.match(pattern) || []).length;

test('the Android widgets read, judge and load logo addresses as iOS does', async () => {
  const kotlinc = await ensureKotlinc();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-widget-logos-'));
  const harness = path.join(root, 'scripts/test/kotlin-harness');
  try {
    const addresses = path.join(dir, 'addresses.txt');
    writeLogoAddresses(addresses);
    const jar = path.join(dir, 'check.jar');
    try {
      execFileSync(kotlinc, [
        ...['AndroidContent.kt', 'AndroidClock.kt', 'OrgJson.kt'].map((file) => path.join(harness, 'notification-store', file)),
        ...['AndroidBitmap.kt', 'WidgetLogosCheck.kt'].map((file) => path.join(harness, 'widget-logos', file)),
        ...['WidgetSnapshot.kt', 'WidgetLogoRules.kt', 'WidgetLogos.kt'].map((file) => path.join(root, kotlinDir, file)),
        '-include-runtime', '-d', jar,
      ], { cwd: dir, env: compilerEnv(), stdio: 'pipe', timeout: 120_000 });
    } catch (error) {
      assert.fail(`the Kotlin does not compile:\n${error.stderr}`);
    }
    let out;
    try {
      out = execFileSync(process.env.JAVA || 'java', ['-Dfile.encoding=UTF-8', '-cp', jar, 'expo.modules.wafrawidgets.WidgetLogosCheckKt', addresses],
        { cwd: dir, encoding: 'utf8', timeout: 60_000 });
    } catch (error) {
      assert.fail(`${error.stdout}${error.stderr}`);
    }
    assert.match(out, /all \d+ checks passed/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('letters are drawn at once, and an update lives until its logos are in', () => {
  // goAsync() keeps the process alive; without it Android may stop the app as
  // soon as the letters are drawn.
  for (const name of ['Today', 'Upcoming', 'Spending']) {
    const provider = kotlin(`${name}WidgetProvider`);
    assert.equal(count(provider, /WafraWidgets\.refreshAll\(context, goAsync\(\)\)/g), 3, `${name}: placed, resized and refreshed`);
    assert.equal(count(provider, /refreshAll\(/g), 3, `${name}: and no other way in`);
  }
  const widgets = kotlin('WafraWidgets');
  const refresh = body(widgets, 'refreshAll');
  assert.ok(refresh.indexOf('draw(app)') < refresh.indexOf('WidgetLogos.load('), 'drawn before anything is asked for');
  // Finished once: after the logos, or straight away when there is nothing to load.
  assert.match(refresh, /finally \{\s+broadcast\?\.finish\(\)\s+\}/);
  assert.match(refresh, /if \(!loading\) broadcast\?\.finish\(\)/);
  assert.equal(count(refresh, /finish\(\)/g), 2);
  // The second draw is Coming up alone. It loads nothing and sets no alarm, so there is no loop.
  assert.match(refresh, /if \(arrived\) draw\(app, onlyUpcoming = true\)/);
  const draw = body(widgets, 'draw');
  assert.match(widgets, /@Synchronized\s+private fun draw\(/, 'an older snapshot never lands on a newer one');
  assert.doesNotMatch(draw, /WidgetLogos\.load|refreshAll/);
  assert.match(draw, /if \(!onlyUpcoming\) scheduleNextRefresh\(/);
  assert.equal(count(widgets, /alarms\.set\(/g), 1, 'the one alarm there always was');
  assert.doesNotMatch(widgets, /setExact|RTC_WAKEUP|WAKEUP/);
});

test('local-only mode and an erase take the logos with the summary', () => {
  const widgets = kotlin('WafraWidgets');
  assert.match(body(widgets, 'store'), /if \(json == null\) \{[\s\S]*WidgetLogos\.forget\([\s\S]*\} else \{/);
  // Storing or erasing a summary, and drawing one and asking for its logos, take
  // turns: an update can't go on to ask for the logos of a summary just erased.
  assert.match(widgets, /@Synchronized\s+fun store\(/);
  assert.match(body(widgets, 'refreshAll'), /synchronized\(this\) \{\s+val \(bills, referer\) = draw\(app\)\s+WidgetLogos\.load\(app, bills, referer\)/);
});

test('one client makes the requests: no cookies, no redirect of its own, an ordinary cache', () => {
  const http = kotlin('WidgetLogoHttp');
  assert.match(http, /\.cookieJar\(CookieJar\.NO_COOKIES\)/);
  assert.match(http, /\.followRedirects\(false\)\s+\.followSslRedirects\(false\)/, 'each redirect is judged first (WidgetLogos)');
  assert.match(http, /Cache\(directory\(context\), CACHE_BYTES\)/);
  assert.match(http, /File\(context\.cacheDir, /, 'where Android may clear it');
  assert.match(http, /call\.timeout\(\)\.timeout\(ms, TimeUnit\.MILLISECONDS\)/, 'the whole call, body included');
  assert.match(http, /source\.request\(WidgetLogoRules\.MAX_BYTES \+ 1\)/, 'a long answer is not read to its end');
  // The Referer and nothing else: no header says who or what is asking for it.
  assert.deepEqual([...http.matchAll(/(?:header|addHeader)\("([^"]+)"[,)]/g)].map((m) => m[1]).sort(), ['Location', 'Referer']);
  // The image cache is never made to keep a logo longer than its host allows.
  assert.doesNotMatch(http, /CacheControl|FORCE_CACHE|maxStale|Interceptor/);
  for (const file of fs.readdirSync(path.join(root, kotlinDir)).filter((name) => name !== 'WidgetLogoHttp.kt')) {
    assert.doesNotMatch(read(`${kotlinDir}/${file}`), /okhttp3|HttpURLConnection|openConnection|java\.net\.URL\b|HttpResponseCache|openFileOutput|\.compress\(/, `${file}: no request and no saved image`);
  }
  // The version React Native already ships, as the app's other native module declares it.
  const line = /implementation 'com\.squareup\.okhttp3:okhttp:[\d.]+'/;
  assert.equal(read('modules/wafra-widgets/android/build.gradle').match(line)?.[0], read('modules/wafra-complimentary-transport/android/build.gradle').match(line)[0]);
});

test('a logo is drawn as the app draws it: whole, on no ground, with the tile’s corner', () => {
  const upcoming = read(`${android}/res/layout/wafra_widget_upcoming.xml`);
  const element = (id) => {
    const at = upcoming.indexOf(`android:id="@+id/${id}"`);
    assert.ok(at >= 0, `${id} exists`);
    return upcoming.slice(upcoming.lastIndexOf('<', at), upcoming.indexOf('>', at) + 1);
  };
  for (const n of [1, 2, 3]) {
    const logo = element(`wafra_bill_logo_${n}`);
    assert.match(logo, /layout_width="match_parent"\s+android:layout_height="match_parent"/, 'no margin around it');
    assert.match(logo, /scaleType="fitCenter"/);
    assert.match(logo, /android:foreground="@drawable\/wafra_widget_logo_edge"/);
    assert.doesNotMatch(logo, /tint|background/, 'in its own colours, on the band itself');
    // The letter keeps its ground, and both make way for a logo together.
    const ground = element(`wafra_bill_ground_${n}`);
    assert.match(ground, /android:background="@drawable\/wafra_widget_tile"/);
    const inside = upcoming.slice(upcoming.indexOf(ground), upcoming.indexOf('</FrameLayout>', upcoming.indexOf(ground)));
    assert.match(inside, new RegExp(`wafra_bill_tile_${n}"[\\s\\S]*wafra_bill_glyph_${n}"`));
    assert.doesNotMatch(inside, /wafra_bill_logo_/);
  }
  assert.equal(count(upcoming, /@drawable\/wafra_widget_tile"/g), 3, 'one ground a row, under the letter');

  const widgets = kotlin('WafraWidgets');
  assert.match(widgets, /setViewVisibility\(BILL_LOGOS\[i\], if \(logo != null\) View\.VISIBLE else View\.GONE\)/);
  assert.match(widgets, /setViewVisibility\(BILL_GROUNDS\[i\], if \(logo != null\) View\.GONE else View\.VISIBLE\)/);
  assert.match(widgets, /logo = WidgetLogos\.tile\(bill\)/, 'the date strip shows the same tiles');

  // The hairline of the app's LogoTile: dark mode only, so the launcher picks it with its own night resources.
  const theme = load(path.join(root, 'src/constants/theme.ts'), { '@/global.css': {}, 'react-native': { Platform: { select: (x) => x.android } } });
  const night = read(`${android}/res/drawable-night/wafra_widget_logo_edge.xml`);
  assert.match(night, new RegExp(`<stroke android:width="1px" android:color="${theme.Colors.dark.cardBorder}" />`));
  assert.match(night, /<corners android:radius="8dp" \/>/);
  assert.doesNotMatch(read(`${android}/res/drawable/wafra_widget_logo_edge.xml`), /<stroke|#[0-9A-Fa-f]{6}/, 'nothing in light mode');

  // Read small: the size first, then only the pixels the tile needs.
  const graphics = kotlin('WidgetGraphics');
  const tile = body(graphics, 'logoTile');
  assert.ok(tile.indexOf('inJustDecodeBounds = true') < tile.indexOf('inSampleSize'), 'the size is known before any pixel is decoded');
  assert.match(tile, /< minSide \|\| [^\n]*> LOGO_MAX_SIDE\) return null/);
  assert.match(graphics, /const val LOGO_MAX_SIDE = 1024\b/);
  // On the strip a logo has no ground either.
  assert.match(body(graphics, 'billStrip'), /if \(pin\.logo == null\) tileCanvas\.drawRoundRect\(rect, radius, radius, paint\(\)\)/);
});
