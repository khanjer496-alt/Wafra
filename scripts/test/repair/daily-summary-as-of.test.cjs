'use strict';
// The 9 pm summary is written when it is scheduled, and an iPhone does not run
// Wafra at nine, so its figure can be hours old. Until late evening the title
// says which time the figure is from. Real words, real clock, real ledger rules
// (compiled); only the phone's notification calls are stand-ins.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');

const root = path.resolve(__dirname, '../../..');
const { buildDailySummary } = require('../build/daily-summary.js');
const { formatAED } = require('../build/format.js');
const { setLanguage } = require('../build/i18n.js');
const { setDateTimeLocale } = require('../build/date-time-locale.js');

const DAY = '2026-09-27';
const at = (hours, minutes = 0) => new Date(2026, 8, 27, hours, minutes);
const spent = (...amounts) => ({
  accounts: [{ id: 'a1', name: 'Everyday', kind: 'bank', openingFils: 0, color: '#fff' }],
  budgets: [], bills: [], goals: [], cardDues: [], accountHints: {}, merchantOverrides: {},
  transactions: amounts.map((amountFils, i) => ({ id: `t${i}`, type: 'expense', amountFils, category: 'shopping',
    accountId: 'a1', title: `Shop ${i + 1}`, date: DAY, source: 'sms' })),
});
const three = spent(24_000, 6_000, 2_000);
/** Formatters may put a non-breaking space before AM/PM or beside a currency. */
const plainSpaces = (text) => text.replace(/[\u00a0\u202f]/g, ' ');
const clock = (uses24hourClock, regionCode = 'GB') => setDateTimeLocale({ languageTag: `en-${regionCode}`, regionCode, uses24hourClock });

test.beforeEach(() => { setLanguage('en'); clock(true); });
test.after(() => { setLanguage('en'); setDateTimeLocale(null); });

test('a figure read during the day says when it is from', () => {
  assert.equal(buildDailySummary(three, DAY, at(9, 5)).title, 'AED 320 spent today as of 09:05 · 3 transactions');
  assert.equal(buildDailySummary(three, DAY, at(14, 15)).title, 'AED 320 spent today as of 14:15 · 3 transactions');
  assert.equal(buildDailySummary(spent(24_000), DAY, at(0, 0)).title, 'AED 240 spent today as of 00:00 · 1 transaction');
});

test('from half past eight it stands as the day\'s figure', () => {
  assert.equal(buildDailySummary(three, DAY, at(20, 29)).title, 'AED 320 spent today as of 20:29 · 3 transactions');
  for (const late of [at(20, 30), at(20, 55), at(21, 0)]) {
    assert.equal(buildDailySummary(three, DAY, late).title, 'AED 320 spent today · 3 transactions');
  }
});

test('the time follows the phone\'s own clock style', () => {
  clock(false, 'US');
  assert.equal(plainSpaces(buildDailySummary(three, DAY, at(14, 15)).title), 'AED 320 spent today as of 2:15 PM · 3 transactions');
});

test('Arabic says the same, with Western digits', () => {
  setLanguage('ar');
  const amount = formatAED(32_000, { decimals: false });
  assert.match(amount, /320/);
  assert.equal(buildDailySummary(three, DAY, at(14, 15)).title, `صرفت ${amount} اليوم حتى الساعة 14:15 · 3 عمليات`);
  assert.equal(buildDailySummary(three, DAY, at(9, 5)).title, `صرفت ${amount} اليوم حتى الساعة 09:05 · 3 عمليات`);
  assert.equal(buildDailySummary(three, DAY, at(20, 45)).title, `صرفت ${amount} اليوم · 3 عمليات`);
  clock(false, 'SA');
  const twelve = plainSpaces(buildDailySummary(three, DAY, at(14, 15)).title);
  assert.equal(twelve, plainSpaces(`صرفت ${amount} اليوم حتى الساعة 2:15 م · 3 عمليات`));
  assert.doesNotMatch(twelve, /[\u0660-\u0669]/);
});

test('only the title changes; a day without spending still sends nothing at any hour', () => {
  const plain = buildDailySummary(three, DAY);
  const early = buildDailySummary(three, DAY, at(9));
  assert.equal(plain.title, 'AED 320 spent today · 3 transactions', 'a caller that names no time gets the plain words');
  assert.deepEqual([early.body, early.count, early.totalFils], [plain.body, plain.count, plain.totalFils]);
  for (const when of [undefined, at(9), at(14, 15), at(20, 45)]) assert.equal(buildDailySummary(spent(), DAY, when), null);
});

for (const os of ['ios', 'android']) {
  test(`${os}: tonight's notification is written with the time it was scheduled`, async () => {
    const scheduled = [];
    const { syncDailySummary } = load(path.join(root, 'src/lib/notifications.ts'), {
      'expo-notifications': {
        setNotificationHandler() {}, getPermissionsAsync: async () => ({ granted: true }), setNotificationChannelAsync: async () => {},
        IosAuthorizationStatus: {}, AndroidImportance: { DEFAULT: 3, LOW: 2 }, SchedulableTriggerInputTypes: { DATE: 'date' },
        cancelScheduledNotificationAsync: async () => { scheduled.push(null); },
        scheduleNotificationAsync: async ({ content, trigger }) => { scheduled.push([content.title, trigger.date.getHours()]); },
      },
      'react-native': { Platform: { OS: os } },
      '@/lib/daily-summary': { buildDailySummary }, '@/lib/format': require('../build/format.js'), '@/lib/i18n': require('../build/i18n.js'),
      '@/lib/ledger': require('../build/ledger.js'), '@/lib/notification-tap': load(path.join(root, 'src/lib/notification-tap.ts')),
      '@/lib/payment-alert-switch': load(path.join(root, 'src/lib/payment-alert-switch.ts')),
      '@/lib/reminders': require('../build/reminders.js'), '@/lib/reminder-schedule': require('../build/reminder-schedule.js'),
    });
    const state = { ...three, dailySummary: true };
    await syncDailySummary(state, at(14, 15));
    await syncDailySummary(state, at(20, 45));
    await syncDailySummary({ ...spent(), dailySummary: true }, at(20, 50));
    await syncDailySummary(state, at(21, 30));
    assert.deepEqual(scheduled, [
      ['AED 320 spent today as of 14:15 · 3 transactions', 21],
      ['AED 320 spent today · 3 transactions', 21],
      null, // nothing spent any more: the earlier one is taken back
    ], 'after nine there is nothing left to schedule for today');
  });
}
