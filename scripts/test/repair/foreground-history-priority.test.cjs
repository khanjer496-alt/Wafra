'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const load = require('./load-typescript.cjs');

const root = path.resolve(__dirname, '../../..');

test('rapid navigation extends one foreground-history quiet deadline', () => {
  const priority = load(path.join(root, 'src/lib/foreground-history-priority.ts'));
  priority.prioritizeForegroundNavigation(20, 100);
  assert.equal(priority.foregroundHistoryBlockedFor(105), 15);
  priority.prioritizeForegroundNavigation(30, 110);
  assert.equal(priority.foregroundHistoryBlockedFor(115), 25);
  priority.prioritizeForegroundNavigation(5, 120);
  assert.equal(priority.foregroundHistoryBlockedFor(120), 20, 'a shorter one does not shorten it');
  assert.equal(priority.foregroundHistoryBlockedFor(140), 0);
  priority.prioritizeForegroundNavigation(30, 200);
  assert.equal(priority.foregroundHistoryBlockedFor(150), 0, 'the clock was set back');
  priority.prioritizeForegroundNavigation(30, 150);
  assert.equal(priority.foregroundHistoryBlockedFor(160), 20);
});

test('foreground history waits for the longer of its normal yield and navigation lease', async () => {
  let now = 1_000;
  let slept = 0;
  class Clock extends Date { static now() { return now; } }
  const priority = load(path.join(root, 'src/lib/foreground-history-priority.ts'), {}, {
    Date: Clock,
    setTimeout: (callback, milliseconds) => {
      slept += milliseconds;
      now += milliseconds;
      callback();
      return 1;
    },
  });
  priority.prioritizeForegroundNavigation(25, now);
  await priority.waitForForegroundHistoryIdle(5);
  assert.equal(slept, 25);
  assert.equal(now, 1_025);
});

test('work that nobody waits for leaves the screen alone for a moment after every touch, also when the clock is set back', async () => {
  let now = 10_000_000;
  class Clock extends Date { static now() { return now; } }
  const sleeps = [];
  const priority = load(path.join(root, 'src/lib/foreground-history-priority.ts'), {}, {
    Date: Clock, setTimeout: (callback, milliseconds) => { sleeps.push(milliseconds); now += milliseconds; callback(); return 1; },
  });
  await priority.waitForUntouchedScreen(60);
  assert.deepEqual(sleeps.splice(0), [60], 'nobody touches it');
  priority.noteTouch();
  await priority.waitForUntouchedScreen(60);
  assert.deepEqual(sleeps.splice(0), [60, 2_440]);

  priority.noteTouch(); priority.prioritizeForegroundNavigation();
  now -= 3_600_000;
  await priority.waitForUntouchedScreen(60);
  assert.deepEqual(sleeps.splice(0), [60], 'not for an hour');
  priority.noteTouch();
  await priority.waitForUntouchedScreen(60);
  assert.deepEqual(sleeps.splice(0), [60, 2_440], 'and the next touch counts again');
});
