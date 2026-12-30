'use strict';
// "Back from adding the Shortcut": when a return to Wafra may run the next
// setup check by itself. That check leaves Wafra again for Shortcuts, so
// these rules decide what counts as a real hand-over. The two screens that
// use them are exercised in onboarding-extreme-setup.test.cjs and
// apple-pay-setup-screen.test.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('../repair/load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');
const rules = load(path.join(root, 'src/lib/ios-handover-return.ts'));

const SECOND = 1000, MINUTE = 60 * SECOND;
const T0 = 1_700_000_000_000;
const armed = (extra = {}) => ({ armedAt: T0, wentBackground: false, ...extra });
// Cross-realm objects: compare field by field.
const same = (watch, expected) => {
  if (expected === null) { assert.equal(watch, null); return; }
  assert.ok(watch, 'a watch is kept');
  for (const key of ['armedAt', 'wentBackground', 'sheetClosedAt', 'returnedAt']) {
    assert.equal(watch[key], expected[key], key);
  }
};

test('the limits are the documented ones', () => {
  assert.equal(rules.IOS_HANDOVER_RETURN_WINDOW_MS, 15 * MINUTE);
  assert.equal(rules.IOS_HANDOVER_LEAVE_GRACE_MS, 5 * SECOND);
  assert.equal(rules.IOS_HANDOVER_SETTLE_MS, 500);
});

test('leaving while the sheet is open, or within moments of it closing, is the hand-over', () => {
  same(rules.iosHandoverBackground(armed(), T0 + 5 * MINUTE), armed({ wentBackground: true }));
  const closed = rules.iosHandoverSheetClosed(armed(), T0 + 20 * SECOND);
  same(closed, armed({ sheetClosedAt: T0 + 20 * SECOND }));
  same(rules.iosHandoverBackground(closed, T0 + 23 * SECOND), armed({ wentBackground: true, sheetClosedAt: T0 + 20 * SECOND }));
  same(rules.iosHandoverBackground(closed, T0 + 25 * SECOND), armed({ wentBackground: true, sheetClosedAt: T0 + 20 * SECOND }),
    'exactly the grace still counts');
});

test('what counts is when Wafra stopped being in front, not when the background event was handled', () => {
  const closed = rules.iosHandoverSheetClosed(armed(), T0 + 20 * SECOND);
  // Wafra turned inactive a second after the sheet closed; iOS then suspended
  // it, and the background event was only handled minutes later. The screen
  // passes the inactive time.
  same(rules.iosHandoverBackground(closed, T0 + 21 * SECOND), armed({ wentBackground: true, sheetClosedAt: T0 + 20 * SECOND }));
  // The same late handling, stamped with the time it was handled, would have dropped a real hand-over.
  assert.equal(rules.iosHandoverBackground(closed, T0 + 4 * MINUTE), null);
});

test('leaving later than that, after a sheet that only closed, drops the check', () => {
  const closed = rules.iosHandoverSheetClosed(armed(), T0 + 20 * SECOND);
  assert.equal(rules.iosHandoverBackground(closed, T0 + 25 * SECOND + 1), null);
  assert.equal(rules.iosHandoverBackground(closed, T0 + 5 * MINUTE), null);
});

test('a return runs the check once, only after Wafra left, and only within fifteen minutes', () => {
  const stayed = rules.iosHandoverActive(armed(), T0 + SECOND, false);
  assert.equal(stayed.run, false, 'the sheet closing is not a return');
  same(stayed.watch, armed());

  const left = armed({ wentBackground: true });
  const back = rules.iosHandoverActive(left, T0 + 2 * MINUTE, false);
  assert.equal(back.run, true);
  assert.equal(back.watch, null, 'spent: a second return runs nothing');

  const late = rules.iosHandoverActive(left, T0 + 15 * MINUTE, false);
  assert.equal(late.run, false);
  assert.equal(late.watch, null, 'and it is not kept for a later return');
  assert.equal(rules.iosHandoverActive(left, T0 + 15 * MINUTE - 1, false).run, true);
});

test('a return while an operation is still open waits for its end, and counts only if that end is right behind it', () => {
  const left = armed({ wentBackground: true });
  const returned = rules.iosHandoverActive(left, T0 + MINUTE, true);
  assert.equal(returned.run, false);
  same(returned.watch, armed({ returnedAt: T0 + MINUTE }));

  // The share's completion was only delivered late: it ends right behind the return.
  const kept = rules.iosHandoverSheetClosed(returned.watch, T0 + MINUTE + 40);
  same(kept, armed({ returnedAt: T0 + MINUTE }));
  const ended = rules.iosHandoverOperationEnded(kept, T0 + MINUTE + 45);
  assert.equal(ended.run, true);
  assert.equal(ended.watch, null);

  // The sheet was still on screen: closing it seconds later is not a hand-over.
  const cancelled = rules.iosHandoverSheetClosed(returned.watch, T0 + MINUTE + 4 * SECOND);
  same(cancelled, armed({ sheetClosedAt: T0 + MINUTE + 4 * SECOND }));
  const after = rules.iosHandoverOperationEnded(cancelled, T0 + MINUTE + 4 * SECOND);
  assert.equal(after.run, false);
  same(after.watch, cancelled);
  assert.equal(rules.iosHandoverBackground(after.watch, T0 + 2 * MINUTE), null, 'a later trip out of Wafra runs nothing');

  // An operation that is not the share and ends late: the return is forgotten, the watch is kept.
  assert.equal(rules.iosHandoverOperationEnded(returned.watch, T0 + MINUTE + 499).run, true, 'just inside the limit');
  const stale = rules.iosHandoverOperationEnded(returned.watch, T0 + MINUTE + 500);
  assert.equal(stale.run, false);
  same(stale.watch, armed());
});

test('picking Shortcuts from a sheet that was still open after a return is a hand-over again', () => {
  const returned = rules.iosHandoverActive(armed({ wentBackground: true }), T0 + MINUTE, true).watch;
  const leftAgain = rules.iosHandoverBackground(returned, T0 + MINUTE + 6 * SECOND);
  same(leftAgain, armed({ wentBackground: true }));
  same(rules.iosHandoverSheetClosed(leftAgain, T0 + MINUTE + 6 * SECOND + 30), leftAgain);
  const ended = rules.iosHandoverOperationEnded(leftAgain, T0 + MINUTE + 6 * SECOND + 35);
  assert.equal(ended.run, false, 'nothing runs while Wafra is leaving');
  const back = rules.iosHandoverActive(ended.watch, T0 + 2 * MINUTE, false);
  assert.equal(back.run, true);
});

test('an operation that ends with no return waiting changes nothing', () => {
  for (const watch of [armed(), armed({ wentBackground: true }), armed({ sheetClosedAt: T0 + SECOND })]) {
    const step = rules.iosHandoverOperationEnded(watch, T0 + MINUTE);
    assert.equal(step.run, false);
    same(step.watch, watch);
  }
});

test('a late-delivered completion still obeys the fifteen-minute limit', () => {
  const returned = rules.iosHandoverActive(armed({ wentBackground: true }), T0 + 14 * MINUTE + 59 * SECOND + 900, true).watch;
  const ended = rules.iosHandoverOperationEnded(returned, T0 + 15 * MINUTE + 100);
  assert.equal(ended.run, false);
});
