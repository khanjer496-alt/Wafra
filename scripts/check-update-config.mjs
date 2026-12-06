import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const environmentIndex = process.argv.indexOf('--environment');
const environment = environmentIndex >= 0 ? process.argv[environmentIndex + 1] : null;
const failures = [];
const RETIRED_HISTORY_SHORTCUT_IDS = new Set([
  'cc85a21db99a4e4698c1a498de670199',
  '2869584d40ed454691cf3f916cbee158',
  'a0e52d2ffabc43a9ad539798b4f17f17',
  'b02fdd70b9b84805a8d8e9684dd684d5',
]);

const readJson = async (relative) => JSON.parse(
  await readFile(path.join(root, relative), 'utf8'),
);

const [app, eas, pkg] = await Promise.all([
  readJson('app.json'),
  readJson('eas.json'),
  readJson('package.json'),
]);

const expo = app.expo ?? {};
const projectId = expo.extra?.eas?.projectId;
const expectedUrl = `https://u.expo.dev/${projectId}`;
const fail = (message) => failures.push(message);

// The native parser source hash and resources must match the foreground parser
// before deriving a fingerprint or publishing an OTA update. Read-only check:
// regeneration belongs to the native build/source preparation route.
const nativeParserCheck = spawnSync(process.execPath,
  [path.join(root, 'scripts/generate-ios-background-parser.cjs'), '--check'],
  { cwd: root, encoding: 'utf8' });
if (nativeParserCheck.status !== 0) {
  fail(nativeParserCheck.stderr.trim() || 'Native parser resource freshness check failed.');
}

if (!pkg.dependencies?.['expo-updates']?.startsWith('~55.')) {
  fail('expo-updates must be installed at the Expo SDK 55-compatible version.');
}
if (expo.runtimeVersion?.policy !== 'fingerprint') {
  fail('expo.runtimeVersion.policy must be "fingerprint" for Wafra\'s custom native modules.');
}
if (expo.updates?.url !== expectedUrl) {
  fail(`expo.updates.url must be ${expectedUrl}.`);
}
if (expo.updates?.enabled !== true || expo.updates?.checkAutomatically !== 'ON_LOAD') {
  fail('EAS Update must be enabled and configured to check ON_LOAD.');
}
if (!Number.isInteger(expo.updates?.fallbackToCacheTimeout) ||
    expo.updates.fallbackToCacheTimeout < 0 ||
    expo.updates.fallbackToCacheTimeout > 2000) {
  fail('fallbackToCacheTimeout must be between 0 and 2000ms; never block ledger startup for 10 seconds.');
}

for (const [profile, channel, easEnvironment] of [
  ['preview', 'preview', 'preview'],
  ['corpus-preview', 'corpus-preview', 'preview'],
  ['capture-beta', 'capture-beta', 'preview'],
  ['production-candidate', 'production-candidate', 'production'],
  ['production', 'production', 'production'],
]) {
  const config = eas.build?.[profile];
  if (!config || config.channel !== channel || config.environment !== easEnvironment) {
    fail(`eas.json build.${profile} must use channel "${channel}" and environment "${easEnvironment}".`);
  }
}

if (eas.build?.['production-candidate']?.extends !== 'production') {
  fail('production-candidate must extend production so both builds have the same native runtime.');
}

if (environment) {
  if (environment !== 'production') fail('OTA release checks only accept the production EAS environment.');

  for (const [name, expected] of [
    ['EXPO_PUBLIC_WAFRA_FOUNDER_UNLOCK', '0'],
    ['EXPO_PUBLIC_WAFRA_PARSER_RESEARCH', '0'],
    ['EXPO_PUBLIC_WAFRA_SMS_CORPUS_EXPORT', '0'],
    ['WAFRA_SMS_CORPUS_EXPORT', '0'],
  ]) {
    if (process.env[name] !== expected) {
      fail(`${name} must exist in the EAS production environment and equal "${expected}".`);
    }
  }

  // An update's JavaScript is bundled from this hosted environment, not from
  // the build profile in eas.json. A variable the store build was given there
  // but that is missing here would publish JavaScript that behaves unlike the
  // binary it lands on: no billing key means nobody can buy or restore Pro and
  // a subscriber's capture lease is never renewed; without the setup-check
  // version, iPhone setup falls back to the route that has no connection test.
  if (process.env.EXPO_PUBLIC_WAFRA_SHORTCUT_SETUP_CHECK_VERSION !== '1') {
    fail('EXPO_PUBLIC_WAFRA_SHORTCUT_SETUP_CHECK_VERSION must exist in the EAS production environment and equal "1", as in the production build profile.');
  }
  for (const [name, value] of [
    ['EXPO_PUBLIC_SUPERWALL_IOS_API_KEY', process.env.EXPO_PUBLIC_SUPERWALL_IOS_API_KEY],
    ['EXPO_PUBLIC_SUPERWALL_ANDROID_API_KEY', process.env.EXPO_PUBLIC_SUPERWALL_ANDROID_API_KEY],
  ]) {
    if (typeof value !== 'string' || value.trim().length < 12 ||
        /(?:YOUR[_ -]?SUPERWALL|PLACEHOLDER|EXAMPLE)/i.test(value)) {
      fail(`${name} must be the Superwall public key in the EAS production environment; an update published without it cannot sell or restore Wafra Pro.`);
    }
  }

  const requireHttps = (name, host, pathPattern) => {
    try {
      const url = new URL(process.env[name]);
      if (url.protocol !== 'https:' ||
          (host && url.hostname !== host) ||
          (pathPattern && !pathPattern.test(url.pathname)) ||
          url.search || url.hash || url.username || url.password) throw new Error();
    } catch {
      fail(`${name} must be a valid${host ? ` ${host}` : ''} HTTPS URL in the EAS production environment.`);
    }
  };
  requireHttps('EXPO_PUBLIC_WAFRA_RELAY_URL');
  const canonicalShortcutId = (name) => {
    const match = /^https:\/\/www\.icloud\.com\/shortcuts\/([0-9A-Fa-f]{32})$/
      .exec(process.env[name] ?? '');
    if (!match) {
      fail(`${name} must use Apple's exact public Shortcut URL shape.`);
      return null;
    }
    return match[1].toLowerCase();
  };
  const captureId = canonicalShortcutId('EXPO_PUBLIC_WAFRA_SHORTCUT_URL');
  const historyValue = process.env.EXPO_PUBLIC_WAFRA_HISTORY_SHORTCUT_URL ?? '';
  const hostedHistory = historyValue === 'https://wafra-app-azg.pages.dev/wafra-history-import.shortcut';
  // Unset is the normal case: the app installs its bundled History Shortcut.
  // The source repository is private, so its release assets are not public.
  if (/^https:\/\/(?:github\.com|raw\.githubusercontent\.com)\/khanjer496-alt\/Wafra\//i.test(historyValue)) {
    fail('EXPO_PUBLIC_WAFRA_HISTORY_SHORTCUT_URL points into the private repository; remove it so the app installs its bundled History Shortcut.');
  }
  const historyId = hostedHistory || historyValue === '' || /^https:\/\/(?:github\.com|raw\.githubusercontent\.com)\//i.test(historyValue)
    ? null
    : canonicalShortcutId('EXPO_PUBLIC_WAFRA_HISTORY_SHORTCUT_URL');
  if (new Set([
    '03d2ab22a33f4fef9d503142575a70fb',
    '85bd1e080e5849b591049eccffb9a3a1',
  ]).has(captureId)) {
    fail('EXPO_PUBLIC_WAFRA_SHORTCUT_URL points to a retired Capture artifact.');
  }
  if (historyId && RETIRED_HISTORY_SHORTCUT_IDS.has(historyId)) {
    fail('EXPO_PUBLIC_WAFRA_HISTORY_SHORTCUT_URL points to a retired History artifact.');
  }
  if (captureId && historyId && captureId === historyId) {
    fail('Capture and History must use distinct published Shortcut artifacts.');
  }
}

if (failures.length) {
  console.error('Wafra OTA configuration is not safe to publish:\n');
  for (const message of failures) console.error(`  - ${message}`);
  process.exit(1);
}

console.log(`Wafra OTA configuration is valid${environment ? ` for the ${environment} environment` : ''}.`);
