'use strict';
// Native Home Screen widgets in design language E (targets/widget, iOS, and
// modules/wafra-widgets/android). Neither platform builds here, so this checks
// what can be checked without Xcode projects or Gradle: band colours against
// src/constants/theme.ts, the Lock Screen / StandBy redaction and deep links
// that must survive a restyle, English/Arabic copy parity, and that every
// Android resource the layouts and Kotlin name exists. On macOS it also
// compiles and runs the widget's Foundation logic (due words, tiles, money).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const load = require('./load-typescript.cjs');
const { writeLogoAddresses } = require('../widget-native/logo-addresses.cjs');

const root = path.resolve(__dirname, '../../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const theme = load(path.join(root, 'src/constants/theme.ts'), { '@/global.css': {}, 'react-native': { Platform: { select: (x) => x.android } } });
const { BandPalettes } = theme;

const swiftViews = read('targets/widget/WafraWidgetViews.swift');
const swiftSnapshot = read('targets/widget/WafraSnapshot.swift');
const androidRes = 'modules/wafra-widgets/android/src/main/res';
const kotlinDir = 'modules/wafra-widgets/android/src/main/java/expo/modules/wafrawidgets';

/** Body of `static func <name>(` up to the next `static func` or struct end. */
function swiftBandHexes(name) {
  const start = swiftViews.indexOf(`static func ${name}(_ scheme: ColorScheme) -> WafraBand`);
  assert.ok(start >= 0, `WafraBand.${name} exists`);
  const body = swiftViews.slice(start, swiftViews.indexOf('\n  }\n', start));
  const [dark, light] = body.split('return WafraBand(').slice(1);
  const pick = (chunk) => Object.fromEntries(
    [...chunk.matchAll(/(\w+): Color\(hex: 0x([0-9A-F]{6})\)/g)].map((m) => [m[1], `#${m[2]}`]),
  );
  return { light: pick(light), dark: pick(dark) };
}

function androidColors(dir) {
  const xml = read(`${androidRes}/${dir}/colors.xml`);
  return Object.fromEntries([...xml.matchAll(/<color name="(\w+)">(#[0-9A-F]{6})<\/color>/g)].map((m) => [m[1], m[2]]));
}

test('iOS widgets wear the Home and Bills bands from theme.ts, light and dark', () => {
  for (const [widget, band] of [['home', 'home'], ['bills', 'bills']]) {
    const swift = swiftBandHexes(widget);
    for (const scheme of ['light', 'dark']) {
      const p = BandPalettes[scheme][band];
      assert.equal(swift[scheme].band, p.band, `${widget} ${scheme} band`);
      assert.equal(swift[scheme].onBand, p.onBand, `${widget} ${scheme} text`);
      assert.equal(swift[scheme].onBandSecondary, p.onBandSecondary, `${widget} ${scheme} secondary`);
      assert.equal(swift[scheme].tile, p.tile, `${widget} ${scheme} tile`);
      assert.equal(swift[scheme].mark, p.bandMark, `${widget} ${scheme} week-bar mark`);
    }
  }
  assert.equal(swiftBandHexes('home').light.accent, BandPalettes.light.home.accent, 'today bar is mint');
  assert.equal(swiftBandHexes('home').dark.accent, BandPalettes.dark.home.accent, 'today bar is mint in dark');
});

test('Android widgets wear the same bands, and night deepens them', () => {
  const light = androidColors('values');
  const dark = androidColors('values-night');
  assert.deepEqual(Object.keys(dark).sort(), Object.keys(light).sort(), 'every colour has a night value');
  for (const [scheme, colors] of [['light', light], ['dark', dark]]) {
    const home = BandPalettes[scheme].home;
    const bills = BandPalettes[scheme].bills;
    assert.equal(colors.wafra_widget_today_band, home.band, `today band ${scheme}`);
    assert.equal(colors.wafra_widget_today_text, home.onBand, `today text ${scheme}`);
    assert.equal(colors.wafra_widget_today_secondary, home.onBandSecondary, `today secondary ${scheme}`);
    assert.equal(colors.wafra_widget_today_mark, home.bandMark, `today bars ${scheme}`);
    assert.equal(colors.wafra_widget_today_accent, home.accent, `today accent ${scheme}`);
    assert.equal(colors.wafra_widget_upcoming_band, bills.band, `upcoming band ${scheme}`);
    assert.equal(colors.wafra_widget_upcoming_text, bills.onBand, `upcoming text ${scheme}`);
    assert.equal(colors.wafra_widget_upcoming_secondary, bills.onBandSecondary, `upcoming secondary ${scheme}`);
    assert.equal(colors.wafra_widget_upcoming_tile, bills.tile, `upcoming tile ${scheme}`);
  }
  // The wallpaper (Material You) overrides would replace the band colours.
  for (const dir of ['values-v31', 'values-night-v31']) {
    assert.ok(!fs.existsSync(path.join(root, androidRes, dir, 'colors.xml')), `${dir} does not override the bands`);
  }
});

test('iOS keeps Lock Screen and StandBy redaction, deep links and tinted legibility', () => {
  assert.match(swiftViews, /privacySensitive\(snapshot\.amountsSensitive\)/, 'redaction modifier');
  const structBody = (name) => {
    const start = swiftViews.indexOf(`struct ${name}`);
    assert.ok(start >= 0, `${name} exists`);
    const next = swiftViews.indexOf('\nstruct ', start + 1);
    return swiftViews.slice(start, next < 0 ? undefined : next);
  };
  const redactions = { WafraBandFigure: 1, WafraTodayLine: 2, WafraTodayView: 1, WafraComingUpView: 1, WafraLeftLine: 1, WafraLockScreenView: 2 };
  for (const [name, count] of Object.entries(redactions)) {
    const found = (structBody(name).match(/\.wafraAmount\(snapshot\)/g) || []).length;
    assert.ok(found >= count, `${name} redacts every amount it draws (${found} of ${count})`);
  }
  // Combining children would fold a redacted amount into one spoken label.
  assert.doesNotMatch(swiftViews, /accessibilityElement\(children: \.combine\)/);
  // The one-line inline family cannot redact part of itself: amounts only when not sensitive.
  assert.match(structBody('WafraLockScreenView'), /if !snapshot\.amountsSensitive, !snapshot\.hidden/);
  assert.equal((swiftViews.match(/\.widgetURL\(WafraShared\.appURL\)/g) || []).length, 4, 'every widget opens the app');
  // Tinted / clear Home Screen and StandBy: translucent tiles, system text.
  assert.match(swiftViews, /showsWidgetContainerBackground/);
  assert.match(swiftViews, /widgetRenderingMode/);
  assert.match(structBody('WafraBandFigure'), /\.widgetAccentable\(\)/, 'the band figure takes the tint');
  // Band figures never use a monospaced face.
  assert.doesNotMatch(swiftViews, /design: \.monospaced/);
});

test('widget copy has English and Arabic for every string', () => {
  const picks = [...swiftSnapshot.matchAll(/pick\("([^"]*)",\s*"([^"]*)"\)/g)];
  assert.ok(picks.length >= 15, 'iOS strings found');
  for (const [, en, ar] of picks) {
    assert.ok(en.trim() && ar.trim(), `iOS string "${en}" has both languages`);
    assert.match(ar, /[؀-ۿ]/, `iOS "${en}" Arabic is Arabic`);
  }
  const strings = (dir) => {
    const xml = read(`${androidRes}/${dir}/strings.xml`);
    const names = [...xml.matchAll(/<(string|plurals) name="(\w+)"( translatable="false")?/g)]
      .filter((m) => !m[3]).map((m) => m[2]);
    return new Set(names);
  };
  const en = strings('values');
  const ar = strings('values-ar');
  assert.deepEqual([...en].filter((n) => !ar.has(n)), [], 'every translatable Android string has Arabic');
  assert.deepEqual([...ar].filter((n) => !en.has(n)), [], 'no Arabic-only Android strings');
  assert.match(read(`${androidRes}/values/strings.xml`), /name="wafra_widget_left_in_budgets">%1\$s left in budgets</);
});

test('every Android resource the layouts and Kotlin name exists', () => {
  const resDir = path.join(root, androidRes);
  const defined = { color: new Set(), string: new Set(), plurals: new Set(), drawable: new Set(), layout: new Set(), xml: new Set(), id: new Set() };
  for (const dir of fs.readdirSync(resDir)) {
    for (const file of fs.readdirSync(path.join(resDir, dir))) {
      const text = file.endsWith('.xml') ? fs.readFileSync(path.join(resDir, dir, file), 'utf8') : '';
      const type = dir.split('-')[0];
      if (type === 'values') {
        for (const m of text.matchAll(/<(color|string|plurals) name="(\w+)"/g)) defined[m[1]].add(m[2]);
      } else if (defined[type]) {
        defined[type].add(file.replace(/\.(xml|png)$/, ''));
      }
      for (const m of text.matchAll(/@\+id\/(\w+)/g)) defined.id.add(m[1]);
      // Tag balance: a cheap well-formedness check (aapt2 does the full one).
      const opens = (text.match(/<[A-Za-z][^>]*[^/]>/g) || []).filter((t) => !t.startsWith('<?')).length;
      const closes = (text.match(/<\/[A-Za-z][^>]*>/g) || []).length;
      assert.equal(opens, closes, `${dir}/${file} tags balance`);
    }
  }
  const missing = [];
  for (const dir of fs.readdirSync(resDir)) {
    for (const file of fs.readdirSync(path.join(resDir, dir))) {
      const text = file.endsWith('.xml') ? fs.readFileSync(path.join(resDir, dir, file), 'utf8') : '';
      for (const m of text.matchAll(/@(color|string|drawable|layout|xml)\/(\w+)/g)) {
        if (!defined[m[1]].has(m[2])) missing.push(`${dir}/${file}: @${m[1]}/${m[2]}`);
      }
    }
  }
  for (const file of fs.readdirSync(path.join(root, kotlinDir))) {
    const text = read(`${kotlinDir}/${file}`);
    for (const m of text.matchAll(/\bR\.(id|string|plurals|color|drawable|layout|xml)\.(\w+)/g)) {
      if (!defined[m[1]].has(m[2])) missing.push(`${file}: R.${m[1]}.${m[2]}`);
    }
  }
  const manifest = read('modules/wafra-widgets/android/src/main/AndroidManifest.xml');
  for (const m of manifest.matchAll(/@(string|xml)\/(\w+)/g)) {
    if (!defined[m[1]].has(m[2])) missing.push(`AndroidManifest.xml: @${m[1]}/${m[2]}`);
  }
  assert.deepEqual(missing, []);
  // RemoteViews inflates only framework widgets it allows; a bare <View> fails at runtime.
  for (const file of fs.readdirSync(path.join(resDir, 'layout'))) {
    const tags = [...fs.readFileSync(path.join(resDir, 'layout', file), 'utf8').matchAll(/<([A-Za-z.]+)[\s>]/g)].map((m) => m[1]);
    for (const tag of tags) {
      assert.ok(['LinearLayout', 'FrameLayout', 'TextView', 'ImageView'].includes(tag), `${file}: <${tag}> is RemoteViews-safe`);
    }
  }
});

test('Android keeps amount hiding, spoken hidden amounts and the tap-to-open link', () => {
  const kotlin = read(`${kotlinDir}/WafraWidgets.kt`);
  assert.match(kotlin, /setOnClickPendingIntent\(R\.id\.wafra_widget_root/);
  assert.match(kotlin, /wafra_widget_amount_hidden/);
  const snapshotKt = read(`${kotlinDir}/WidgetSnapshot.kt`);
  assert.match(snapshotKt, /if \(hidden \|\| minor == null\) return DASH/);
  assert.match(snapshotKt, /optBoolean\("hidden", true\)/, 'a missing privacy flag reads as hidden, as on iOS');
  assert.match(kotlin, /left != null && !snapshot\.hidden/, 'no budget line when amounts are hidden');
  // Due words match iOS: today, tomorrow, weekday within the coming week, then a date.
  assert.match(kotlin, /in 2L\.\.6L ->/);
});

test('the widget Foundation logic compiles and passes on macOS', { skip: os.platform() !== 'darwin' && 'needs xcrun swiftc' }, (t) => {
  const which = spawnSync('xcrun', ['--find', 'swiftc'], { encoding: 'utf8' });
  if (which.status !== 0) { t.skip('swiftc not available'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-widget-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const out = path.join(dir, 'widget-logic');
  const addresses = path.join(dir, 'addresses.txt');
  writeLogoAddresses(addresses);
  const build = spawnSync('xcrun', [
    'swiftc', '-o', out,
    path.join(root, 'targets/widget/WafraSnapshot.swift'),
    path.join(root, 'targets/widget/WafraLogoLoader.swift'),
    path.join(root, 'scripts/test/widget-native/logo-loader.swift'),
    path.join(root, 'scripts/test/widget-native/main.swift'),
  ], { encoding: 'utf8' });
  assert.equal(build.status, 0, build.stderr);
  const run = spawnSync(out, [addresses], { encoding: 'utf8', timeout: 120_000 });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /all checks passed/);
});

test('native widgets take logo addresses only from the hosts the app draws from, never an artwork id', () => {
  const identities = read('src/lib/verified-logo-identities.ts');
  const constants = new Map([...identities.matchAll(/const (\w+) = '([^']+)';/g)].map((m) => [m[1], m[2]]));
  const hosts = identities.match(/const LOGO_IMAGE_HOSTS: readonly string\[\] = \[([^\]]+)\]/)[1]
    .split(',').map((entry) => entry.trim()).map((entry) => constants.get(entry) ?? entry.replace(/'/g, '')).sort();
  assert.equal(hosts.length, 3);
  const listed = (text) => [...text.matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(listed(swiftSnapshot.match(/static let hosts: Set<String> = \[([^\]]+)\]/)[1]), hosts, 'iOS');
  assert.match(swiftSnapshot, new RegExp(`static let refererHost = "${constants.get('BRANDFETCH_CDN_HOST').replace(/\./g, '\\.')}"`));
  assert.match(swiftSnapshot, new RegExp(`static let siteIconHost = "${constants.get('SITE_ICON_HOST').replace(/\./g, '\\.')}"`));
  const rules = read(`${kotlinDir}/WidgetLogoRules.kt`);
  assert.deepEqual(listed(rules.match(/val HOSTS = setOf\(([^)]+)\)/)[1]), hosts, 'Android');
  assert.match(rules, new RegExp(`const val REFERER_HOST = "${constants.get('BRANDFETCH_CDN_HOST').replace(/\./g, '\\.')}"`));
  assert.match(rules, new RegExp(`const val SITE_ICON_HOST = "${constants.get('SITE_ICON_HOST').replace(/\./g, '\\.')}"`));
  // An old build's artwork id is not read at all: those bills draw their letter.
  assert.doesNotMatch(swiftSnapshot, /logoId/);
  assert.doesNotMatch(read(`${kotlinDir}/WidgetSnapshot.kt`), /logoId|LOGO_IDS/);
});

test('iOS: only Coming up waits for logos, and it draws them as Bills does', () => {
  const index = read('targets/widget/index.swift');
  const body = (name) => {
    const start = index.indexOf(`func ${name}(`);
    assert.ok(start >= 0, `${name} exists`);
    return index.slice(start, index.indexOf('\n  }\n', start));
  };
  // The gallery, the placeholder and a first draw answer at once, with letters.
  for (const name of ['placeholder', 'getSnapshot']) assert.doesNotMatch(body(name), /logo/i, `${name} never waits for the network`);
  assert.match(body('getTimeline'), /guard loadsLogos, !context\.isPreview else \{ return finish\(\[:\]\) \}\s+WafraLogoLoader\(\)\.start\(for: snapshot, at: now, completion: finish\)/);
  assert.match(index, /var loadsLogos = false/);
  const comingUp = index.slice(index.indexOf('struct WafraComingUpWidget'), index.indexOf('struct WafraSpendingWidget'));
  assert.match(comingUp, /provider: WafraProvider\(loadsLogos: true\)/);
  assert.equal((index.match(/loadsLogos: true/g) || []).length, 1, 'Today, Spending and the Lock Screen draw no logo and never wait');
  // The loader is the extension's only way out.
  for (const file of fs.readdirSync(path.join(root, 'targets/widget')).filter((name) => name.endsWith('.swift') && name !== 'WafraLogoLoader.swift')) {
    assert.doesNotMatch(read(`targets/widget/${file}`), /URLSession|AsyncImage|contentsOf:|URLRequest/, `${file} makes no request`);
  }

  const tile = swiftViews.slice(swiftViews.indexOf('struct WafraMerchantTile'), swiftViews.indexOf('// MARK: - Lock Screen'));
  // Tinted and clear Home Screens and StandBy flatten a logo to one tone, so the letter stays there.
  assert.match(tile, /if let logo, !band\.isAdapted \{\s+Image\(decorative: logo, scale: 1\)/);
  // LogoTile in merchant-avatar.tsx: no ground, no margin, the tile's own corner, a hairline in dark mode only.
  assert.match(tile, /\.scaledToFit\(\)\s+\.frame\(width: size, height: size\)/);
  assert.match(tile, /if colorScheme == \.dark \{\s+shape\.strokeBorder\(Color\(hex: 0x([0-9A-F]{6})\), lineWidth: 1 \/ displayScale\)/);
  assert.equal(`#${tile.match(/strokeBorder\(Color\(hex: 0x([0-9A-F]{6})\)/)[1]}`, theme.Colors.dark.cardBorder);
  assert.match(swiftViews, /WafraMerchantTile\(title: bill\.title, logo: entry\.logo\(for: bill\), band: band\)/, 'the rows');
  assert.match(read('targets/widget/WafraCoins.swift'), /WafraMerchantTile\(title: bills\[index\]\.title, logo: logos\[index\], band: band, size: tile\)/, 'the date strip');
});

test('the iOS widget declares what a logo request can say, as the app does', () => {
  const manifest = read('targets/widget/PrivacyInfo.xcprivacy');
  const app = JSON.parse(read('app.json')).expo.ios.privacyManifests.NSPrivacyCollectedDataTypes;
  // A logo's address names a shop the person pays or a bank they use.
  for (const type of ['NSPrivacyCollectedDataTypePurchaseHistory', 'NSPrivacyCollectedDataTypeOtherFinancialInfo']) {
    const entry = manifest.match(new RegExp(`<string>${type}</string>([\\s\\S]*?)</dict>`))?.[1];
    assert.ok(entry, `${type} is declared`);
    const linked = app.find((item) => item.NSPrivacyCollectedDataType === type).NSPrivacyCollectedDataTypeLinked;
    assert.match(entry, new RegExp(`<key>NSPrivacyCollectedDataTypeLinked</key>\\s*<${linked}/>`), `${type} is linked as in the app's manifest`);
    assert.match(entry, /<key>NSPrivacyCollectedDataTypeTracking<\/key>\s*<false\/>/);
    assert.deepEqual([...entry.matchAll(/NSPrivacyCollectedDataTypePurpose(?!s)\w+/g)].map((m) => m[0]), ['NSPrivacyCollectedDataTypePurposeAppFunctionality']);
  }
  assert.equal((manifest.match(/<key>NSPrivacyCollectedDataType<\/key>/g) || []).length, 2, 'and nothing else leaves from the widget');
});

test('the week\u2019s bars keep their labelled total', () => {
  // The week's bars never stand alone: the exact, labelled total sits under them.
  assert.match(swiftViews, /strings\.last7Total[\s\S]{0,600}WafraWeekBars\(snapshot: snapshot, band: band\)[\s\S]{0,400}Text\(weekTotal\(snapshot\)\)/);
  assert.match(swiftViews, /guard !snapshot\.hidden, let total = snapshot\.weekTotalMinor else \{ return "—" \}/);
});
