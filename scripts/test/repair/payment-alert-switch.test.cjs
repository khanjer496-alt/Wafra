'use strict';
// "Alert me on every charge" in Settings: on only when Wafra's switch is on
// and the phone lets the alert through. The rule, the real permission reading
// (notifications.ts) and the real hook run here over a stand-in phone. What the
// phone's own question and settings page look like still needs a phone.
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const React = require('react');
const TestRenderer = require('react-test-renderer');
const load = require('./load-typescript.cjs');

const root = path.resolve(__dirname, '../../..');
const src = (file) => path.join(root, 'src', file);
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const { act } = React;
const rule = load(src('lib/payment-alert-switch.ts'));
const translate = load(src('lib/i18n.ts'));
const plain = (value) => JSON.parse(JSON.stringify(value));
const mounted = new Set();
test.afterEach(() => { for (const renderer of mounted) act(() => { renderer.unmount(); }); mounted.clear(); });

const IOS = { NOT_DETERMINED: 0, DENIED: 1, AUTHORIZED: 2, PROVISIONAL: 3, EPHEMERAL: 4 };
const IMPORTANCE = { NONE: 2, DEFAULT: 5, HIGH: 6 };
/** Permission answers in the shape expo-notifications 55 gives them. */
const iphone = (status) => ({ granted: status === IOS.AUTHORIZED, canAskAgain: status !== IOS.DENIED, ios: { status } });
const NEVER_ASKED = iphone(IOS.NOT_DETERMINED);
const ALLOWED = iphone(IOS.AUTHORIZED);
const REFUSED = iphone(IOS.DENIED);
const QUIET = iphone(IOS.PROVISIONAL);
const ANDROID = { neverAsked: { granted: false, canAskAgain: true }, allowed: { granted: true, canAskAgain: true },
  refused: { granted: false, canAskAgain: false } };

/** One phone, with Wafra's Settings row open on it. */
function open({ os = 'ios', permission = NEVER_ASKED, answer, switchedOn = true, relayOn = true, channels = {}, language = 'en', legacyRelay = false,
  slowRead = null, saveFails = false } = {}) {
  const phone = { permission, switchedOn, relayOn, channels, asked: 0, settingsOpened: 0, writes: [], channelReads: [] };
  const appState = new Set();
  const i18n = {
    t: (key) => translate.t(key, language),
    getLanguage: () => language,
  };
  const reactNative = {
    Platform: { OS: os },
    Linking: { openSettings: async () => { phone.settingsOpened += 1; } },
    AppState: { currentState: 'active', addEventListener: (_event, listener) => { appState.add(listener); return { remove() {} }; } },
  };
  const notifications = load(src('lib/notifications.ts'), {
    'expo-notifications': {
      IosAuthorizationStatus: IOS, AndroidImportance: IMPORTANCE,
      setNotificationHandler() {},
      setNotificationChannelAsync: async () => null,
      getNotificationChannelAsync: async (id) => {
        phone.channelReads.push(id);
        return phone.channels[id] === undefined ? null : { id, importance: phone.channels[id] };
      },
      getPermissionsAsync: async () => phone.permission,
      requestPermissionsAsync: async () => {
        phone.asked += 1;
        if (answer) phone.permission = answer;
        return phone.permission;
      },
    },
    'react-native': reactNative,
    '@/lib/payment-alert-switch': rule,
    '@/lib/notification-tap': load(src('lib/notification-tap.ts')),
    '@/lib/reminder-schedule': load(src('lib/reminder-schedule.ts')),
    '@/lib/i18n': i18n,
    '@/lib/daily-summary': {}, '@/lib/format': {}, '@/lib/history-import': {}, '@/lib/ledger': {}, '@/lib/reminders': {},
    '@/lib/runtime-performance': {}, '@/lib/subscriptions': {},
  });
  const save = async (enabled) => {
    if (saveFails) throw new Error('cannot save');
    phone.writes.push(enabled);
    phone.switchedOn = enabled;
  };
  let reads = 0;
  // The page's own focus: Settings stays mounted while a page opened from it is in front.
  let inFront = true;
  const { usePaymentAlertSwitch } = load(src('hooks/use-payment-alert-switch.ts'), {
    react: React,
    'react-native': reactNative,
    'expo-router': { useFocusEffect: (effect) => { React.useEffect(() => inFront ? effect() : undefined, [effect, inFront]); } },
    '@/hooks/use-app-active': load(src('hooks/use-app-active.ts'), { react: React, 'react-native': reactNative }),
    '@/lib/background-relay': {
      getChargeAlertPreference: async () => ({ enabled: phone.relayOn }),
      setChargeAlertsEnabled: async (enabled) => { phone.writes.push(`relay ${enabled}`); phone.relayOn = enabled; },
    },
    '@/lib/capture': {
      getIosInstantAlertsEnabled: async () => {
        const stored = phone.switchedOn;
        reads += 1;
        if (reads === 1 && slowRead) await slowRead;
        return stored;
      },
      setIosInstantAlertsEnabled: save,
    },
    '@/lib/i18n': i18n,
    '@/lib/notifications': notifications,
    '@/lib/payment-alert-switch': rule,
    '../../modules/sms-reader': { __esModule: true, default: os !== 'android' ? null : {
      getInstantAlerts: () => phone.switchedOn, setInstantAlerts: (enabled) => { void save(enabled); return true; },
    } },
  });
  let row = null;
  function Row(props) { row = usePaymentAlertSwitch(props.legacyRelay); return null; }
  let renderer = null;
  const settle = () => act(async () => { for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setImmediate(resolve)); });
  const move = async (next) => {
    await act(async () => { for (const listener of appState) listener(next); });
    await settle();
  };
  return {
    phone, notifications, settle,
    get row() { return row; },
    mount: async () => {
      await act(async () => { renderer = TestRenderer.create(React.createElement(Row, { legacyRelay })); });
      mounted.add(renderer);
      await settle();
    },
    turn: async (enabled) => { await act(async () => { await row.setEnabled(enabled); }); await settle(); },
    /** Away to the phone's settings, and back with what was chosen there. */
    visitPhoneSettings: async (chosen) => { await move('background'); phone.permission = chosen; await move('active'); },
    cover: async (covered) => {
      inFront = !covered;
      await act(async () => { renderer.update(React.createElement(Row, { legacyRelay })); });
      await settle();
    },
  };
}

/* ── The rule ────────────────────────────────────────────────────────── */

test('the row is on only when Wafra and the phone both say yes', () => {
  assert.deepEqual(plain(rule.paymentAlertRow(true, 'allowed')), { value: true, offInPhone: false });
  for (const phone of ['ask', 'blocked']) assert.equal(rule.paymentAlertRow(true, phone).value, false, phone);
  for (const phone of ['allowed', 'ask', 'blocked']) {
    assert.deepEqual(plain(rule.paymentAlertRow(false, phone)), { value: false, offInPhone: false }, `switched off in Wafra, phone ${phone}`);
  }
  assert.equal(rule.paymentAlertRow(true, 'blocked').offInPhone, true, 'only the phone holds it back');
  assert.equal(rule.paymentAlertRow(true, 'ask').offInPhone, false, 'a phone that was never asked has not refused');
});

test('what each phone says, from its real permission answer', async () => {
  const says = async (os, permission, channels) => open({ os, permission, channels }).notifications.paymentAlertsOnPhone();
  assert.equal(await says('ios', NEVER_ASKED), 'ask');
  assert.equal(await says('ios', ALLOWED), 'allowed');
  assert.equal(await says('ios', QUIET), 'allowed', 'a quiet iPhone still delivers');
  assert.equal(await says('ios', REFUSED), 'blocked');
  // Android 13 and later: a permission that can be asked for again after one refusal, not after two.
  assert.equal(await says('android', ANDROID.neverAsked), 'ask');
  assert.equal(await says('android', ANDROID.allowed), 'allowed');
  assert.equal(await says('android', ANDROID.refused), 'blocked');
  // Android 12 and earlier have no question to ask: off in the phone's settings reads the same as refused.
  assert.equal(await says('web', ALLOWED), 'blocked');
});

test('Android: payment alerts muted on their own count as off in the phone', async () => {
  const [texts, bankApps] = [
    read('modules/sms-reader/android/src/main/java/expo/modules/smsreader/InstantAlert.kt').match(/const val CHANNEL_ID = "([^"]+)"/)[1],
    read('modules/notification-reader/android/src/main/java/expo/modules/notificationreader/NotificationReaderModule.kt')
      .match(/IMPORT_NOTICE_CHANNEL_ID = "([^"]+)"/)[1],
  ];
  const says = (channels) => open({ os: 'android', permission: ANDROID.allowed, channels }).notifications.paymentAlertsOnPhone();
  assert.equal(await says({}), 'allowed', 'no alert has been posted yet, so nothing is muted');
  assert.equal(await says({ [texts]: IMPORTANCE.HIGH }), 'allowed');
  assert.equal(await says({ [texts]: IMPORTANCE.NONE }), 'blocked', 'the only kind this phone has had is muted');
  assert.equal(await says({ [bankApps]: IMPORTANCE.NONE }), 'blocked');
  assert.equal(await says({ [texts]: IMPORTANCE.NONE, [bankApps]: IMPORTANCE.HIGH }), 'allowed', 'the other kind still arrives');
  assert.equal(await says({ 'payment-reminders': IMPORTANCE.NONE }), 'allowed', 'muted bill reminders are not payment alerts');
  // An iPhone has no such channels and is not asked about them.
  const apple = open({ permission: ALLOWED });
  await apple.notifications.paymentAlertsOnPhone();
  assert.deepEqual(apple.phone.channelReads, []);
});

/* ── The row in Settings ─────────────────────────────────────────────── */

test('after "Not now" in set-up the row is off, and turning it on asks the phone', async () => {
  const app = open({ answer: ALLOWED });
  await app.mount();
  assert.deepEqual([app.row.available, app.row.value, app.row.reason, app.phone.asked], [true, false, null, 0], 'opening Settings asks nothing');
  await app.turn(true);
  assert.deepEqual([app.row.value, app.row.reason, app.row.busy], [true, null, false]);
  assert.deepEqual([app.phone.asked, app.phone.settingsOpened], [1, 0]);
});

test('Android 13: the same, through its own permission', async () => {
  const app = open({ os: 'android', permission: ANDROID.neverAsked, answer: ANDROID.allowed });
  await app.mount();
  assert.deepEqual([app.row.available, app.row.value], [true, false]);
  await app.turn(true);
  assert.deepEqual([app.row.value, app.phone.asked, app.phone.settingsOpened], [true, 1, 0]);
});

test('refused: the row stays off and says where, and the next try opens the phone\'s settings', async () => {
  for (const [os, neverAsked, refused, allowed] of [
    ['ios', NEVER_ASKED, REFUSED, ALLOWED], ['android', ANDROID.neverAsked, ANDROID.refused, ANDROID.allowed]]) {
    const app = open({ os, permission: neverAsked, answer: refused });
    await app.mount();
    await app.turn(true);
    assert.deepEqual([app.row.value, app.row.reason], [false, translate.t('paymentAlertsOffInPhone', 'en')], os);
    assert.equal(app.phone.settingsOpened, 0, 'a person who just said no is not sent anywhere');
    await app.turn(true);
    assert.deepEqual([app.phone.asked, app.phone.settingsOpened], [1, 1], 'asked once; then the settings page');
    assert.equal(app.row.value, false, 'nothing is claimed before the phone agrees');
    await app.visitPhoneSettings(allowed);
    assert.deepEqual([app.row.value, app.row.reason], [true, null], 'on, without another tap');
  }
});

test('a switch turned off in Wafra and blocked in the phone needs one try, not two', async () => {
  const app = open({ permission: REFUSED, switchedOn: false });
  await app.mount();
  assert.deepEqual([app.row.value, app.row.reason], [false, null], 'off in Wafra is the reason that matters first');
  await app.turn(true);
  assert.equal(app.phone.settingsOpened, 1);
  assert.deepEqual(app.phone.writes, [true], 'the choice is kept for the way back');
  await app.visitPhoneSettings(ALLOWED);
  assert.equal(app.row.value, true);
});

test('notifications switched off in the phone while Wafra waits are seen on return', async () => {
  const app = open({ permission: ALLOWED });
  await app.mount();
  assert.equal(app.row.value, true);
  await app.visitPhoneSettings(REFUSED);
  assert.deepEqual([app.row.value, app.row.reason], [false, translate.t('paymentAlertsOffInPhone', 'en')]);
  assert.deepEqual([app.phone.asked, app.phone.settingsOpened, app.phone.writes], [0, 0, []], 'looking changes nothing');
});

test('a change made while another page was in front is seen on the way back to Settings', async () => {
  const app = open({ permission: ALLOWED });
  await app.mount();
  await app.cover(true);
  app.phone.permission = REFUSED;
  await app.settle();
  await app.cover(false);
  assert.deepEqual([app.row.value, app.row.reason], [false, translate.t('paymentAlertsOffInPhone', 'en')]);
});

test('turning it off only turns Wafra\'s switch off', async () => {
  const app = open({ permission: ALLOWED });
  await app.mount();
  await app.turn(false);
  assert.deepEqual([app.row.value, app.row.reason], [false, null]);
  assert.deepEqual([app.phone.writes, app.phone.asked, app.phone.settingsOpened], [[false], 0, 0]);
});

test('an iPhone that delivers quietly is on and is never asked again', async () => {
  // Asking would show the full question, and "Don't Allow" there takes the quiet permission away too.
  const app = open({ permission: QUIET, answer: REFUSED, switchedOn: false });
  await app.mount();
  await app.turn(true);
  assert.deepEqual([app.row.value, app.phone.asked, app.phone.settingsOpened], [true, 0, 0]);
});

test('a switch that cannot be saved shows what is stored', async () => {
  const app = open({ permission: ALLOWED, saveFails: true });
  await app.mount();
  await app.turn(false);
  assert.deepEqual([app.row.value, app.row.busy], [true, false]);
});

test('two quick taps ask once', async () => {
  const app = open({ answer: ALLOWED });
  await app.mount();
  await act(async () => { await Promise.all([app.row.setEnabled(true), app.row.setEnabled(true)]); });
  await app.settle();
  assert.equal(app.phone.asked, 1);
  assert.deepEqual(app.phone.writes, [true]);
});

test('a slow first reading never undoes a newer choice', async () => {
  let finish;
  const app = open({ permission: ALLOWED, switchedOn: false, slowRead: new Promise((resolve) => { finish = resolve; }) });
  await app.mount();
  assert.equal(app.row.available, false, 'nothing is shown until it is known');
  await app.turn(true);
  finish();
  await app.settle();
  assert.deepEqual([app.row.available, app.row.value], [true, true]);
});

test('the old Shortcut relay keeps its own switch under the same rule', async () => {
  const app = open({ legacyRelay: true, switchedOn: false, permission: REFUSED });
  await app.mount();
  assert.deepEqual([app.row.available, app.row.value, app.row.reason], [true, false, translate.t('paymentAlertsOffInPhone', 'en')]);
  await app.visitPhoneSettings(ALLOWED);
  assert.equal(app.row.value, true);
  await app.turn(false);
  assert.deepEqual(app.phone.writes, ['relay false']);
});

test('a build without the alert, and the web, show no row and ask nothing', async () => {
  for (const app of [open({ switchedOn: null }), open({ os: 'web', permission: ALLOWED })]) {
    await app.mount();
    assert.deepEqual([app.row.available, app.row.value, app.phone.asked], [false, false, 0]);
  }
});

/* ── Words ───────────────────────────────────────────────────────────── */

test('the reason is short and plain in both languages', async () => {
  const words = { en: translate.t('paymentAlertsOffInPhone', 'en'), ar: translate.t('paymentAlertsOffInPhone', 'ar') };
  assert.equal(words.en, 'Off in your phone’s settings');
  assert.match(words.ar, /[؀-ۿ]/);
  for (const line of Object.values(words)) assert.ok(line.length <= 40 && !/[!！]/.test(line), line);
  const arabic = open({ permission: REFUSED, language: 'ar' });
  await arabic.mount();
  assert.equal(arabic.row.reason, words.ar);
});

test('the reminders step says new payments are part of the choice, in both languages', async () => {
  const { gate, profile } = require('../ios-journey/onboarding-extreme-navigation.test.cjs');
  for (const language of ['en', 'ar']) {
    const app = await gate({ language, profile: profile('alerts') });
    const item = app.byTestID('onboarding-remind-payments');
    assert.ok(item, `${language}: listed with what notifications turn on`);
    const { remindPaymentsTitle, remindPaymentsWhen, remindIncludedTitle } = app.eWords;
    assert.equal(item.props.accessibilityLabel, `${remindPaymentsTitle}. ${remindPaymentsWhen}`);
    assert.ok(app.text().includes(remindIncludedTitle));
    app.unmount();
  }
});
