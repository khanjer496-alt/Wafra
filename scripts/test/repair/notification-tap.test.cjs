'use strict';
// Tapping a notification opens what it is about. This suite covers the closed
// list of places, what each notification carries, what a tap may bring back,
// the once-only inbox, and the native banners' own words. The component that
// opens the page is driven with real React in notification-tap-owner.test.cjs.
// Whether a phone delivers the tap needs a phone.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load-typescript.cjs');

const root = path.resolve(__dirname, '../../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const plain = (value) => JSON.parse(JSON.stringify(value));
const taps = load(path.join(root, 'src/lib/notification-tap.ts'));

const PLACES = ['bills', 'card', 'today', 'transactions', 'review', 'capture', 'pro'];
const CARD = 'acc-1766400000000-3-k9x2';
const MARK = '7f0e6f0a-6f43-4a3e-9a57-0b8a54a0c111';

/* ── Places and pages ───────────────────────────────────────────────── */

test('every place opens a page that exists', () => {
  assert.deepEqual([...taps.NOTIFICATION_PLACES].sort(), [...PLACES].sort());
  const expected = {
    bills: '/bills?view=upcoming', card: '/cards', today: '/transactions', transactions: '/transactions',
    review: '/review-alerts', capture: '/settings?section=imports', pro: '/pro',
  };
  for (const place of PLACES) {
    const href = taps.notificationHref({ place }, []);
    assert.equal(href, expected[place], place);
    const page = href.split('?')[0].slice(1);
    assert.ok(fs.existsSync(path.join(root, `src/app/${page}.tsx`)) || fs.existsSync(path.join(root, `src/app/(tabs)/${page}.tsx`)),
      `${place}: src/app has ${page}`);
  }
  // The parameters used above are the ones those screens read.
  assert.match(read('src/app/(tabs)/bills.tsx'), /const \{ view \} = useLocalSearchParams<\{ view\?: string \}>\(\);[\s\S]{0,200}view !== 'upcoming'/);
  assert.match(read('src/app/cards.tsx'), /const \{ card: cardParam \} = useLocalSearchParams<\{ card\?: string \}>\(\);/);
  assert.match(read('src/app/settings.tsx'), /const \{ section \} = useLocalSearchParams/);
});

test('a card payment opens that card, or Cards when the card is no longer there', () => {
  const card = { place: 'card', cardAccountId: CARD };
  assert.equal(taps.notificationHref(card, [{ id: 'acc-other' }, { id: CARD }]), `/cards?card=${CARD}`);
  assert.equal(taps.notificationHref(card, [{ id: 'acc-other' }]), '/cards');
  assert.equal(taps.notificationHref(card, []), '/cards');
  // An imported backup may hold an id with other characters; it stays one parameter.
  assert.equal(taps.notificationHref({ place: 'card', cardAccountId: 'a&b=/c?d' }, [{ id: 'a&b=/c?d' }]), '/cards?card=a%26b%3D%2Fc%3Fd');
});

test('each kind of reminder names its place, and a card due its card', () => {
  assert.deepEqual(plain(taps.reminderTarget({ kind: 'bill' })), { place: 'bills' });
  assert.deepEqual(plain(taps.reminderTarget({ kind: 'subscription' })), { place: 'bills' });
  assert.deepEqual(plain(taps.reminderTarget({ kind: 'card', cardAccountId: CARD })), { place: 'card', cardAccountId: CARD });
  assert.deepEqual(plain(taps.reminderTarget({ kind: 'card' })), { place: 'card' });
});

/* ── What a notification carries, and what a tap brings back ─────────── */

test('a notification carries only the place and, for a card, its account id; both read back', () => {
  for (const place of PLACES) {
    const data = taps.notificationData({ place });
    assert.deepEqual(plain(data), { wafraOpen: place });
    assert.deepEqual(plain(taps.readNotificationData(data)), { place });
  }
  const data = taps.notificationData({ place: 'card', cardAccountId: CARD });
  assert.deepEqual(plain(data), { wafraOpen: 'card', wafraCard: CARD });
  assert.deepEqual(plain(taps.readNotificationData(data)), { place: 'card', cardAccountId: CARD });
});

test('an old, damaged or unknown notification names no place', () => {
  for (const data of [undefined, null, '', 'bills', 7, true, [], ['bills'], {}, { wafraOpen: null }, { wafraOpen: 3 },
    { wafraOpen: ['bills'] }, { wafraOpen: '' }, { wafraOpen: 'Bills' }, { wafraOpen: ' bills' }, { wafraOpen: '/bills' },
    { wafraOpen: 'settings' }, { wafraOpen: 'constructor' }, { wafraOpen: '__proto__' }, { wafraOpen: 'toString' },
    { open: 'bills' }, { url: 'wafra://pro' }]) {
    assert.equal(taps.readNotificationData(data), null, JSON.stringify(data));
  }
});

test('a card id that is not text is ignored, and no other place takes one', () => {
  for (const wafraCard of [null, 7, {}, [], '', 'x'.repeat(201)]) {
    assert.deepEqual(plain(taps.readNotificationData({ wafraOpen: 'card', wafraCard })), { place: 'card' }, JSON.stringify(wafraCard));
  }
  assert.deepEqual(plain(taps.readNotificationData({ wafraOpen: 'bills', wafraCard: CARD })), { place: 'bills' });
});

/* ── Android's own banners open a link ───────────────────────────────── */

test('the banner link is recognised whole and read strictly', () => {
  const link = `wafra://open?to=transactions&tap=${MARK}`;
  assert.equal(taps.isNotificationLink(link), true);
  assert.deepEqual(plain(taps.tapFromLink(link, 50)),
    { key: MARK, mark: MARK, target: { place: 'transactions' }, receivedAt: 50 });
  // Ours by name, but not what a banner writes: Wafra opens, no page does.
  for (const url of ['wafra://open', 'wafra://open/', 'wafra://open?', 'wafra://open?to=transactions', `wafra://open?tap=${MARK}`,
    'wafra://open?to=transactions&tap=', 'wafra://open?to=transactions&tap=short', `wafra://open?to=nowhere&tap=${MARK}`,
    `wafra://open?to=constructor&tap=${MARK}`, `wafra://open?to=transactions&tap=${MARK}&x=1`, `wafra://open?to=/pro&tap=${MARK}`,
    `wafra://open?to=transactions&tap=${'a'.repeat(65)}`, `wafra://open#to=transactions&tap=${MARK}`]) {
    assert.equal(taps.isNotificationLink(url), true, url);
    assert.equal(taps.tapFromLink(url, 50), null, url);
  }
  for (const url of ['wafra://opening?to=pro', 'wafra://transactions', 'wafra://ios-setup?section=history', 'https://open?to=pro',
    'wafra:///open?to=pro', '/open', '', null, undefined, 4]) {
    assert.equal(taps.isNotificationLink(url), false, String(url));
    assert.equal(taps.tapFromLink(url, 50), null, String(url));
  }
});

/* ── A response from the phone ───────────────────────────────────────── */

const response = (over = {}) => ({ identifier: 'wafra-daily-summary', date: 1_766_422_800_000, data: { wafraOpen: 'today' }, ...over });

test('a response becomes one named tap; the nightly summary is a new tap each evening', () => {
  const ios = taps.tapFromResponse(response(), 'ios', 9);
  const posted = new Date(1_766_422_800_000);
  const day = `${posted.getFullYear()}-${String(posted.getMonth() + 1).padStart(2, '0')}-${String(posted.getDate()).padStart(2, '0')}`;
  assert.deepEqual(plain(ios.target), { place: 'today', day }, 'the summary keeps its own day, for a tap the next morning');
  assert.equal(taps.notificationHref(ios.target, []), `/transactions?day=${day}`);
  assert.deepEqual(plain(taps.tapFromResponse(response({ date: 1_766_422_800 }), 'ios', 9).target), { place: 'today', day }, 'a time in seconds is the same day');
  assert.equal(ios.receivedAt, 9);
  assert.equal(ios.mark, null, 'an iPhone never hands the same tap over in a later run');
  assert.equal(taps.tapFromResponse(response(), 'ios', 99).key, ios.key, 'the same tap has the same name');
  assert.notEqual(taps.tapFromResponse(response({ date: 1_766_509_200_000 }), 'ios', 9).key, ios.key);
  assert.equal(taps.tapFromResponse(response({ data: {} }), 'ios', 9), null);
  assert.equal(taps.tapFromResponse(response({ data: undefined }), 'android', 9), null);
});

test('what Android keeps about a response tells two apart but names neither', () => {
  const tapOf = (identifier, date = 1_766_422_800_000) => taps.tapFromResponse(response({ identifier, date }), 'android', 9);
  const netflix = tapOf('wafra-reminder-sub-netflix');
  assert.equal(netflix.mark, netflix.key);
  assert.match(netflix.mark, /^\d+-\d{1,4}$/, 'a time and a short checksum');
  assert.doesNotMatch(netflix.mark, /netflix|reminder/i);
  assert.equal(tapOf('wafra-reminder-sub-netflix').mark, netflix.mark);
  assert.notEqual(tapOf('wafra-reminder-sub-spotify').mark, netflix.mark, 'two reminders posted in the same moment');
  assert.notEqual(tapOf('wafra-reminder-sub-netflix', 1_766_422_800_001).mark, netflix.mark);
});

/* ── Whether a tap may open its page now ─────────────────────────────── */

test('a tap waits for the ledger, the lock and the pages, and is dropped where it means nothing', () => {
  const ready = { recovering: false, hydrated: true, onboarded: true, settingUp: false, visible: true, pagesMounted: true, page: '(tabs)' };
  const decide = (over, age = 0, place = 'bills') => taps.tapDecision({ receivedAt: 1000, target: { place } }, { ...ready, ...over }, 1000 + age);
  assert.equal(decide({}), 'open');
  assert.equal(decide({ hydrated: false, onboarded: false }), 'wait', 'a ledger still loading is not "not set up"');
  assert.equal(decide({ visible: false }), 'wait');
  assert.equal(decide({ pagesMounted: false }), 'wait');
  assert.equal(decide({ onboarded: false }), 'drop');
  assert.equal(decide({ settingUp: true }), 'drop');
  assert.equal(decide({ recovering: true, hydrated: true }), 'drop');
  assert.equal(decide({ recovering: true, hydrated: false }), 'drop');
  assert.equal(decide({ onboarded: false, visible: false }), 'drop', 'set-up behind the lock is still set-up');
  assert.equal(decide({}, taps.TAP_LIFETIME_MS), 'open');
  assert.equal(decide({}, taps.TAP_LIFETIME_MS + 1), 'drop', 'a tap from long before the unlock is forgotten');
  assert.equal(decide({ visible: false }, taps.TAP_LIFETIME_MS + 1), 'drop');
  assert.equal(decide({}, -taps.TAP_LIFETIME_MS - 1), 'drop', 'a clock that moved back does not keep a tap alive');
});

test('a reminder does not close a page that may hold unsaved work', () => {
  const ready = { recovering: false, hydrated: true, onboarded: true, settingUp: false, visible: true, pagesMounted: true };
  const decide = (page, place, age = 0) => taps.tapDecision({ receivedAt: 1000, target: { place } }, { ...ready, page }, 1000 + age);
  const files = fs.readdirSync(path.join(root, 'src/app')).filter((name) => /^[a-z].*\.tsx$/.test(name)).map((name) => name.replace('.tsx', ''));
  // A tab is reached by closing what stands above it. Everything else opens on top.
  for (const page of ['add-transaction', 'statement-import', 'import-sms', 'feedback', 'goal', 'categorise', 'pro', 'ios-setup', 'settings-data', 'review-alerts', 'assistant']) {
    assert.ok(files.includes(page), `${page} is a page`);
    assert.equal(decide(page, 'bills'), 'wait', page);
    assert.equal(decide(page, 'bills', taps.TAP_LIFETIME_MS + 1), 'drop', `${page}: not forever`);
    for (const place of taps.NOTIFICATION_PLACES.filter((name) => name !== 'bills')) assert.equal(decide(page, place), 'open', `${place} over ${page}`);
  }
  for (const page of ['(tabs)', 'settings', 'transactions', 'cards', 'merchants', 'widgets', null]) assert.equal(decide(page, 'bills'), 'open', String(page));
  // A page added later counts as one that may hold work until somebody says otherwise.
  assert.equal(decide('a-page-of-tomorrow', 'bills'), 'wait');
  // The one tab among the places is the one the rule names.
  const tabs = fs.readdirSync(path.join(root, 'src/app/(tabs)')).map((name) => `/${name.split('.')[0]}`.replace('/index', '/'));
  assert.deepEqual([...taps.NOTIFICATION_PLACES].filter((place) => tabs.includes(String(taps.notificationHref({ place }, [])).split('?')[0])), ['bills']);
});

/* ── The inbox: one tap, one page ────────────────────────────────────── */

function phone(saved = null, { failReads = false, failWrites = false } = {}) {
  const disk = new Map(saved === null ? [] : [['wafra/ui/notification-taps/v1', saved]]);
  const start = () => load(path.join(root, 'src/lib/notification-tap-inbox.ts'), {
    '@react-native-async-storage/async-storage': { __esModule: true, default: {
      getItem: async (key) => { if (failReads) throw new Error('unreadable'); return disk.get(key) ?? null; },
      setItem: async (key, value) => { if (failWrites) throw new Error('full'); disk.set(key, value); },
    } },
    '@/lib/notification-tap': taps,
  });
  return { disk, start };
}
const link = (mark, place = 'transactions') => taps.tapFromLink(`wafra://open?to=${place}&tap=${mark}`, 1);
const settled = () => new Promise((resolve) => setImmediate(resolve));

test('the same tap is taken once, however often it is handed over', async () => {
  const inbox = phone().start();
  let changes = 0;
  const stop = inbox.subscribeNotificationTaps(() => { changes += 1; });
  assert.equal(inbox.pendingNotificationTap(), null);
  const first = link(MARK);
  await inbox.offerNotificationTap(first);
  assert.equal(inbox.pendingNotificationTap(), first);
  assert.equal(changes, 1);
  inbox.settleNotificationTap(first);
  assert.equal(inbox.pendingNotificationTap(), null);
  await inbox.offerNotificationTap(link(MARK));
  assert.equal(inbox.pendingNotificationTap(), null, 'the router and the app both read the starting link');
  assert.equal(changes, 2);
  stop();
  await inbox.offerNotificationTap(link('another-mark-0001'));
  assert.equal(changes, 2, 'an owner that left hears nothing');
});

test('a later run ignores the link Android started the app with before', async () => {
  const device = phone();
  const first = device.start();
  await first.offerNotificationTap(link(MARK));
  await settled();
  assert.deepEqual(JSON.parse(device.disk.get('wafra/ui/notification-taps/v1')), [MARK], 'only the mark is kept');
  const second = device.start();
  await second.offerNotificationTap(link(MARK));
  assert.equal(second.pendingNotificationTap(), null);
  await second.offerNotificationTap(link('another-mark-0001'));
  assert.equal(second.pendingNotificationTap().key, 'another-mark-0001');
});

test('only the last marks are kept, and a tap without one leaves nothing on the phone', async () => {
  const device = phone();
  const inbox = device.start();
  await inbox.offerNotificationTap(taps.tapFromResponse(response(), 'ios', 1));
  await settled();
  assert.equal(device.disk.size, 0);
  for (let i = 0; i < 30; i += 1) await inbox.offerNotificationTap(link(`numbered-mark-${i}`));
  await settled();
  const kept = JSON.parse(device.disk.get('wafra/ui/notification-taps/v1'));
  assert.equal(kept.length, 20);
  assert.equal(kept.at(-1), 'numbered-mark-29');
});

test('unreadable or damaged saved marks never lose a tap', async () => {
  for (const device of [phone(null, { failReads: true }), phone(null, { failWrites: true }), phone('{'), phone('{"a":1}'), phone('[1,null,{}]')]) {
    const inbox = device.start();
    await inbox.offerNotificationTap(link(MARK));
    assert.equal(inbox.pendingNotificationTap()?.key, MARK);
    await settled();
  }
});

test('the latest tap wins, even when an earlier one is still being checked', async () => {
  const inbox = phone().start();
  const checking = inbox.offerNotificationTap(link(MARK));
  await inbox.offerNotificationTap(taps.tapFromResponse(response(), 'ios', 2));
  await checking;
  assert.equal(inbox.pendingNotificationTap().target.place, 'today');
  // Settling an older tap must not clear the one that replaced it.
  inbox.settleNotificationTap(link(MARK));
  assert.equal(inbox.pendingNotificationTap().target.place, 'today');
});

/* ── The router never sees the banner link ───────────────────────────── */

function nativeIntent(os) {
  const offered = [];
  const intent = load(path.join(root, 'src/app/+native-intent.tsx'), {
    'react-native': { Platform: { OS: os } },
    'expo-file-system': { Paths: { document: { uri: 'file:///documents/' } } },
    '@/lib/incoming-statement-file': { incomingStatementRedirect: () => '/statement-import?incomingStatement=x' },
    '@/lib/notification-tap': taps,
    '@/lib/notification-tap-inbox': { offerNotificationTap: async (tap) => { offered.push(tap); } },
  });
  return { offered, redirect: (url, initial) => intent.redirectSystemPath({ path: url, initial }) };
}

test('a banner link starts Wafra as usual and moves nothing while it runs; the tap goes to the inbox', () => {
  for (const os of ['android', 'ios']) {
    const { offered, redirect } = nativeIntent(os);
    assert.equal(redirect(`wafra://open?to=review&tap=${MARK}`, true), '/');
    assert.equal(redirect(`wafra://open?to=review&tap=${MARK}`, false), null);
    assert.deepEqual(offered.map((tap) => tap.target.place), ['review', 'review']);
    assert.equal(redirect('wafra://open?to=nowhere', true), '/', 'a damaged link is not an unknown page');
    assert.equal(redirect('wafra://open', false), null);
    assert.equal(offered.length, 2);
    for (const other of ['wafra://transactions', 'wafra://ios-setup?section=history', 'wafra://', '/']) {
      assert.equal(redirect(other, true), other);
      assert.equal(redirect(other, false), other);
    }
    assert.equal(offered.length, 2);
  }
});

/* ── What each source writes ─────────────────────────────────────────── */

test('the native banners write a place from the list and nothing from the message', () => {
  const kotlin = {
    'modules/sms-reader/android/src/main/java/expo/modules/smsreader/InstantAlert.kt': 'body.hashCode()',
    'modules/notification-reader/android/src/main/java/expo/modules/notificationreader/NotificationReaderModule.kt': 'noticeId',
  };
  for (const [file, id] of Object.entries(kotlin)) {
    const source = read(file);
    const links = source.match(/Uri\.parse\("[^"]*"\)/g) ?? [];
    assert.deepEqual(links, ['Uri.parse("wafra://open?to=transactions&tap=${UUID.randomUUID()}")'], file);
    assert.deepEqual(plain(taps.tapFromLink(`wafra://open?to=transactions&tap=${MARK}`, 0).target), { place: 'transactions' });
    const open = source.slice(source.indexOf('val open = '), source.indexOf('builder.setContentIntent(pending)'));
    assert.match(open, /getLaunchIntentForPackage\(context\.packageName\)/, `${file}: Wafra's own activity, never another app`);
    assert.match(open, /action = Intent\.ACTION_VIEW/, `${file}: React Native reads a link only from a VIEW intent`);
    assert.match(open, /removeCategory\(Intent\.CATEGORY_LAUNCHER\)/);
    assert.match(open, /Intent\.FLAG_ACTIVITY_NEW_TASK or Intent\.FLAG_ACTIVITY_CLEAR_TOP/);
    assert.match(open, /PendingIntent\.FLAG_UPDATE_CURRENT or PendingIntent\.FLAG_IMMUTABLE/);
    assert.ok(new RegExp(`PendingIntent\\.getActivity\\(\\s*context,\\s*${id.replace(/[.()]/g, '\\$&')},\\s*it,`).test(open),
      `${file}: each notification has its own request code`);
    assert.doesNotMatch(open, /putExtra/);
  }
  const swift = {
    'modules/wafra-live-capture/ios/WafraInstantAlert.swift': [
      'content.userInfo = ["wafraOpen": "transactions"]',
      'content.userInfo = ["wafraOpen": read.style == "review" ? "review" : "transactions"]',
    ],
    'modules/wafra-live-capture/ios/WafraLiveCaptureNotice.swift': ['content.userInfo = ["wafraOpen": keys.place]'],
  };
  for (const [file, lines] of Object.entries(swift)) {
    assert.deepEqual((read(file).match(/content\.userInfo.*/g) ?? []).map((line) => line.trim()), lines, file);
  }
  const notice = read('modules/wafra-live-capture/ios/WafraLiveCaptureNotice.swift');
  assert.match(notice, /case \.off: keys = \("live\.notice\.off\.title", "live\.notice\.off\.body", "capture"\)/);
  assert.match(notice, /case \.paused: keys = \("live\.notice\.paused\.title", "live\.notice\.paused\.body", "pro"\)/);
  for (const word of ['transactions', 'review', 'capture', 'pro']) assert.ok(PLACES.includes(word));
});

test('reminders, the 9 pm summary and the synced charge banner say where a tap goes', async () => {
  const built = (name) => require(`../build/${name}.js`);
  const now = new Date(2026, 8, 27, 12);
  const scheduled = new Map();
  const notifications = load(path.join(root, 'src/lib/notifications.ts'), {
    'expo-notifications': {
      setNotificationHandler() {}, getPermissionsAsync: async () => ({ granted: true }),
      IosAuthorizationStatus: { AUTHORIZED: 2, PROVISIONAL: 3 }, SchedulableTriggerInputTypes: { DATE: 'date' },
      getAllScheduledNotificationsAsync: async () => [], cancelScheduledNotificationAsync: async () => {},
      scheduleNotificationAsync: async (request) => { scheduled.set(request.identifier, request.content); },
    },
    'react-native': { Platform: { OS: 'ios' } },
    '@/lib/daily-summary': built('daily-summary'), '@/lib/format': built('format'), '@/lib/i18n': built('i18n'),
    '@/lib/ledger': built('ledger'), '@/lib/notification-tap': taps, '@/lib/reminders': built('reminders'),
    '@/lib/payment-alert-switch': load(path.join(root, 'src/lib/payment-alert-switch.ts')),
    '@/lib/reminder-schedule': built('reminder-schedule'),
    '@/lib/subscriptions': { ...built('subscriptions'), detectSubscriptionsCooperatively: async () => [{
      key: 'example music', title: 'Example Music', status: 'active', cadence: 'monthly', group: 'subscription', category: 'subscriptions',
      nextExpectedISO: '2026-09-30', lastDateISO: '2026-08-30', lastAmountFils: 2_199, monthlyFils: 2_199, count: 3, transactionIds: [],
    }] },
  });
  const state = {
    hydrated: true, onboarded: true, dailySummary: true, budgets: [], notSubscriptions: [], cancelledSubscriptions: [],
    accounts: [{ id: CARD, name: 'Everyday Card', kind: 'card', cardType: 'credit', openingFils: 0 }],
    transactions: [{ id: 't1', type: 'expense', title: 'Example Market', amountFils: 24_000, category: 'groceries', accountId: CARD, date: '2026-09-27' }],
    bills: [{ id: 'b1', title: 'Example Power', amountFils: 30_000, dueDay: 29, category: 'utilities', paidMonths: [] }],
    cardDues: [{ id: 'd1', accountId: CARD, totalDueFils: 924_964, minDueFils: 46_248, dueDate: '2026-09-30', paidFils: 0 }],
  };
  await notifications.syncPaymentReminders(state, now);
  const carried = Object.fromEntries([...scheduled].map(([id, content]) => [id, plain(content.data ?? null)]));
  const of = (prefix) => Object.entries(carried).filter(([id]) => id.startsWith(prefix)).map(([, data]) => data);
  assert.ok(of('wafra-reminder-bill-').length >= 1);
  for (const data of of('wafra-reminder-bill-')) assert.deepEqual(data, { wafraOpen: 'bills' });
  assert.deepEqual(of('wafra-reminder-card-'), [{ wafraOpen: 'card', wafraCard: CARD }, { wafraOpen: 'card', wafraCard: CARD }]
    .slice(0, of('wafra-reminder-card-').length));
  assert.ok(of('wafra-reminder-card-').length >= 1);
  assert.deepEqual(of('wafra-reminder-sub-'), [{ wafraOpen: 'bills' }]);
  assert.deepEqual(carried['wafra-daily-summary'], { wafraOpen: 'today' });
  // Nothing that describes the person's money leaves with it.
  assert.doesNotMatch(JSON.stringify(carried), /Example|Everyday|24|300|9249|462/);
  const relay = read('src/lib/background-relay.ts');
  const banner = relay.slice(relay.indexOf('async function announceCharges'), relay.indexOf('export async function readBackgroundRelayRows'));
  assert.match(banner, /data: notificationData\(\{ place: 'transactions' \}\),/);
  assert.equal((banner.match(/\bdata\b\s*:/g) ?? []).length, 1);
});

test('every notification Wafra posts names a place', () => {
  // A new notification has to join the list: this fails when one is posted from a file nobody mapped.
  const posting = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const file = `${dir}/${entry.name}`;
      if (entry.isDirectory()) { if (!/node_modules|\/Tests$|\/build$/.test(file)) walk(file); continue; }
      if (!/\.(ts|tsx|kt|swift)$/.test(entry.name)) continue;
      const source = read(file);
      if (/scheduleNotificationAsync\(|UNNotificationRequest\(|\bmanager\.notify\(/.test(source)) posting.push([file, source]);
    }
  };
  walk('src'); walk('modules'); walk('targets');
  assert.deepEqual(posting.map(([file]) => file).sort(), [
    'modules/notification-reader/android/src/main/java/expo/modules/notificationreader/NotificationReaderModule.kt',
    'modules/sms-reader/android/src/main/java/expo/modules/smsreader/InstantAlert.kt',
    'modules/wafra-live-capture/ios/WafraInstantAlert.swift',
    'modules/wafra-live-capture/ios/WafraLiveCaptureNotice.swift',
    'src/lib/background-relay.ts',
    'src/lib/notifications.ts',
  ]);
  for (const [file, source] of posting) {
    assert.match(source, /notificationData\(|"wafraOpen"|wafra:\/\/open\?to=/, `${file} says where a tap goes`);
  }
});
