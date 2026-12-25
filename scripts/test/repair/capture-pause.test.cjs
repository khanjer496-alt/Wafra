'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load-typescript.cjs');

const root = path.resolve(__dirname, '../../..');
const pause = load(path.join(root, 'src/lib/capture-pause.ts'));
const { detectCapturePause, DAY_MS } = pause;
const HOUR = 3_600_000;
const NOW = Date.parse('2026-09-25T09:00:00Z');

/** Captures every `stepMs` from `startAgoMs` until `endAgoMs` before NOW. */
function series(startAgoMs, endAgoMs, stepMs) {
  const out = [];
  for (let ago = startAgoMs; ago >= endAgoMs; ago -= stepMs) out.push(NOW - ago);
  return out;
}

test('no verdict without enough history or captures', () => {
  assert.equal(detectCapturePause({ captureTimes: [], nowMs: NOW, snoozedAtMs: null }), null);
  // Plenty of captures, but only ten days of them: a new user has no usual yet.
  assert.equal(detectCapturePause({ captureTimes: series(10 * DAY_MS, 5 * DAY_MS, 4 * HOUR), nowMs: NOW, snoozedAtMs: null }), null);
  // A long span but only five captures.
  assert.equal(detectCapturePause({ captureTimes: series(40 * DAY_MS, 8 * DAY_MS, 8 * DAY_MS), nowMs: NOW, snoozedAtMs: null }), null);
});

test('several texts a day: three quiet days is not yet stopped, four is', () => {
  const quiet2 = detectCapturePause({ captureTimes: series(30 * DAY_MS, 2 * DAY_MS, 6 * HOUR), nowMs: NOW, snoozedAtMs: null });
  assert.equal(quiet2.stopped, false);
  assert.equal(quiet2.rhythm, 'several-a-day');
  assert.equal(quiet2.thresholdMs, 3 * DAY_MS, 'the three-day floor applies to frequent captures');
  const quiet3 = detectCapturePause({ captureTimes: series(30 * DAY_MS, 3 * DAY_MS, 6 * HOUR), nowMs: NOW, snoozedAtMs: null });
  assert.equal(quiet3.stopped, false, 'exactly the threshold is not beyond it');
  const quiet4 = detectCapturePause({ captureTimes: series(30 * DAY_MS, 4 * DAY_MS, 6 * HOUR), nowMs: NOW, snoozedAtMs: null });
  assert.equal(quiet4.stopped, true);
  assert.equal(quiet4.silentDays, 4);
});

test('an infrequent rhythm needs three times its usual gap', () => {
  const everyThree = (lastAgo) => detectCapturePause({ captureTimes: series(60 * DAY_MS, lastAgo, 3 * DAY_MS), nowMs: NOW, snoozedAtMs: null });
  const eight = everyThree(8 * DAY_MS);
  assert.equal(eight.rhythm, 'every-few-days');
  assert.equal(eight.thresholdMs, 9 * DAY_MS);
  assert.equal(eight.stopped, false, 'eight days is under three usual gaps');
  assert.equal(everyThree(11 * DAY_MS).stopped, true);
});

test('one daily capture reads as about daily; bursts do not shrink the rule below three days', () => {
  const daily = detectCapturePause({ captureTimes: series(40 * DAY_MS, DAY_MS, DAY_MS), nowMs: NOW, snoozedAtMs: null });
  assert.equal(daily.rhythm, 'about-daily');
  assert.equal(daily.stopped, false);
  const burst = [...series(30 * DAY_MS, 5 * DAY_MS, DAY_MS), ...series(30 * DAY_MS, 5 * DAY_MS, DAY_MS).map((ms) => ms + 60_000)];
  const verdict = detectCapturePause({ captureTimes: burst, nowMs: NOW, snoozedAtMs: null });
  assert.equal(verdict.thresholdMs, 3 * DAY_MS);
  assert.equal(verdict.stopped, true);
});

test('"I was away" restarts the clock from the snooze, and only a later snooze counts', () => {
  const captures = series(30 * DAY_MS, 6 * DAY_MS, 6 * HOUR);
  assert.equal(detectCapturePause({ captureTimes: captures, nowMs: NOW, snoozedAtMs: null }).stopped, true);
  const snoozedToday = detectCapturePause({ captureTimes: captures, nowMs: NOW, snoozedAtMs: NOW - HOUR });
  assert.equal(snoozedToday.stopped, false);
  assert.equal(snoozedToday.silentDays, 6, 'the reported silence is still measured from the last capture');
  assert.equal(detectCapturePause({ captureTimes: captures, nowMs: NOW, snoozedAtMs: NOW - 4 * DAY_MS }).stopped, true,
    'silence continuing past the threshold after the snooze shows the notice again');
  assert.equal(detectCapturePause({ captureTimes: captures, nowMs: NOW, snoozedAtMs: NOW - 20 * DAY_MS }).stopped, true,
    'a snooze older than the last capture is ignored');
  assert.equal(detectCapturePause({ captureTimes: captures, nowMs: NOW, snoozedAtMs: NOW + DAY_MS }).stopped, true,
    'a snooze in the future is ignored');
});

test('future-dated and invalid timestamps are not evidence of a recent capture', () => {
  const captures = [...series(30 * DAY_MS, 5 * DAY_MS, 6 * HOUR), NOW + 5 * DAY_MS, NaN, -1];
  const verdict = detectCapturePause({ captureTimes: captures, nowMs: NOW, snoozedAtMs: null });
  assert.equal(verdict.stopped, true);
  assert.equal(verdict.lastCaptureMs, NOW - 5 * DAY_MS);
  assert.equal(detectCapturePause({ captureTimes: captures, nowMs: NaN, snoozedAtMs: null }), null);
});

/* ── Set up, switched on, and nothing has ever arrived ───────────────── */

const { captureNeverStarted, captureReadySince } = pause;
const waiting = (over = {}) => captureNeverStarted({
  status: 'waiting-for-alert', hasLiveCapture: false, readySinceMs: NOW - 10 * DAY_MS, notPaidYetAtMs: null, nowMs: NOW, ...over,
});
const OTHER_STATUSES = ['checking', 'first-alert-captured', 'needs-automation', 'queue-warning', 'migration-retry', 'off', 'paused', 'unsupported'];

test('a set-up that never delivered is mentioned after three full days, not before', () => {
  const after = (ms) => waiting({ readySinceMs: NOW - ms });
  assert.equal(after(HOUR), false);
  assert.equal(after(2 * DAY_MS), false, 'a quiet weekend is normal');
  assert.equal(after(3 * DAY_MS), false, 'exactly three days is not beyond them');
  assert.equal(after(3 * DAY_MS + 1), true);
  assert.equal(after(60 * DAY_MS), true);
  // The rhythm check never can: it needs captures to have come first.
  assert.equal(detectCapturePause({ captureTimes: [], nowMs: NOW, snoozedAtMs: null }), null);
});

test('only a finished set-up that is on, permitted and allowed can be called silent', () => {
  // By hand and a missing permission are 'off', no set-up or a statement-only
  // one 'needs-automation' or 'off', free days over 'paused', the web demo
  // 'unsupported'. The type keeps this list complete.
  const type = /export type CaptureSurfaceState =([\s\S]*?);/.exec(fs.readFileSync(path.join(root, 'src/hooks/use-auto-import.ts'), 'utf8'))[1];
  assert.deepEqual([...type.matchAll(/'([a-z-]+)'/g)].map((m) => m[1]).sort(), [...OTHER_STATUSES, 'waiting-for-alert'].sort());
  for (const status of OTHER_STATUSES) assert.equal(waiting({ status }), false, status);
  assert.equal(waiting({ hasLiveCapture: true }), false, 'one capture ever is enough to know it works');
});

test('"I haven\'t paid for anything yet" is believed for another three days', () => {
  assert.equal(waiting({ notPaidYetAtMs: NOW - HOUR }), false);
  assert.equal(waiting({ notPaidYetAtMs: NOW - 3 * DAY_MS }), false);
  assert.equal(waiting({ notPaidYetAtMs: NOW - 4 * DAY_MS }), true, 'then it may ask again');
  assert.equal(waiting({ readySinceMs: NOW - DAY_MS, notPaidYetAtMs: NOW - 30 * DAY_MS }), false, 'an old answer does not shorten a new wait');
  assert.equal(waiting({ notPaidYetAtMs: NOW + DAY_MS }), true, 'an answer from the future is ignored');
});

test('an unknown, broken or future start says nothing', () => {
  for (const readySinceMs of [null, NaN, 0, -1, NOW + DAY_MS]) assert.equal(waiting({ readySinceMs }), false, String(readySinceMs));
  assert.equal(waiting({ nowMs: NaN }), false);
});

test('the wait starts when capture is first seen ready, and only counts days it could deliver', () => {
  const since = (status, kept, live = false, now = NOW) => captureReadySince(status, live, kept, now);
  assert.equal(since('waiting-for-alert', null), NOW, 'an older install starts counting at its first run');
  assert.equal(since('waiting-for-alert', NOW - 2 * DAY_MS), NOW - 2 * DAY_MS);
  for (const status of ['off', 'paused', 'needs-automation', 'unsupported', 'first-alert-captured']) assert.equal(since(status, NOW - DAY_MS), null, status);
  for (const status of ['checking', 'queue-warning', 'migration-retry']) assert.equal(since(status, NOW - DAY_MS), NOW - DAY_MS, status);
  assert.equal(since('waiting-for-alert', NOW - DAY_MS, true), null, 'a first capture ends it');
  assert.equal(since('waiting-for-alert', NOW + DAY_MS), NOW, 'a clock set back starts again');
  assert.equal(since('waiting-for-alert', NOW - DAY_MS, false, NaN), NOW - DAY_MS);
  // Ready for a day, out of free days for a month, then Pro: ask in three days, not now.
  const paused = since('paused', NOW - 31 * DAY_MS, false, NOW - 30 * DAY_MS);
  assert.equal(waiting({ readySinceMs: since('waiting-for-alert', paused) }), false);
});

test('the start and both answers are kept on the phone, and a broken store never throws', async () => {
  const kept = new Map();
  const storage = {
    getItem: async (key) => kept.get(key) ?? null,
    setItem: async (key, value) => { kept.set(key, value); },
    removeItem: async (key) => { kept.delete(key); },
  };
  const file = path.join(root, 'src/lib/capture-pause-state.ts');
  const state = load(file, { '@react-native-async-storage/async-storage': storage, '@/lib/capture-pause': pause });
  assert.equal(await state.trackCaptureReadySince('checking', false, NOW), null);
  assert.equal(await state.trackCaptureReadySince('waiting-for-alert', false, NOW), NOW);
  assert.equal(await state.trackCaptureReadySince('checking', false, NOW + DAY_MS), NOW, 'opening the app again does not restart it');
  assert.equal(await state.trackCaptureReadySince('waiting-for-alert', false, NOW + 4 * DAY_MS), NOW);
  assert.equal(await state.loadCaptureNotPaidYet(), null);
  await state.saveCaptureNotPaidYet(NOW + 0.4);
  await state.saveCapturePauseSnooze(NOW - DAY_MS);
  assert.equal(await state.loadCaptureNotPaidYet(), NOW);
  assert.equal(await state.loadCapturePauseSnooze(), NOW - DAY_MS, 'the two answers are kept apart');
  assert.equal(kept.get('wafra/ui/capture-pause-snooze/v1'), String(NOW - DAY_MS), 'an answer given in an earlier version still counts');
  assert.equal(await state.trackCaptureReadySince('off', false, NOW), null);
  assert.equal(kept.has('wafra/ui/capture-ready-since/v1'), false);

  const fail = async () => { throw new Error('disk'); };
  const broken = load(file, { '@react-native-async-storage/async-storage': { getItem: fail, setItem: fail, removeItem: fail }, '@/lib/capture-pause': pause });
  assert.equal(await broken.trackCaptureReadySince('waiting-for-alert', false, NOW), NOW);
  assert.equal(await broken.loadCaptureNotPaidYet(), null);
  await broken.saveCaptureNotPaidYet(NOW);
});

test('the words exist for Android and for each iPhone route, in both languages', () => {
  const { homeSummaryCopy } = load(path.join(root, 'src/lib/reference-copy.ts'));
  for (const [language, words] of Object.entries(homeSummaryCopy)) {
    const said = ['nothingYet', 'nothingYetAndroid', 'nothingYetIosTexts', 'nothingYetIosApp', 'nothingYetIosApplePay', 'notPaidYet'].map((key) => words[key]);
    assert.equal(new Set(said).size, 6, language);
    for (const text of said) {
      assert.ok(text?.length > 8, language);
      assert.doesNotMatch(text, /[!\u0660-\u0669]/, text);
      if (language === 'ar') assert.match(text, /[\u0621-\u064A]/);
    }
  }
});
