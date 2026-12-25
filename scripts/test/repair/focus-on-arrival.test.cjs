'use strict';
// A field that takes the keyboard when its page has arrived: once, not during
// the push, not again on the way back, and also when no arrival is reported.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');

const root = path.resolve(__dirname, '../../..');

function arrival({ wanted = true, os = 'android' } = {}) {
  const listeners = new Set(); const timers = new Map(); let nextTimer = 1; let cleanup;
  const field = { current: { focused: 0, focus() { this.focused++; } } };
  const hook = load(path.join(root, 'src/hooks/use-focus-on-arrival.ts'), {
    react: { useEffect: (run) => { cleanup = run(); } },
    'react-native': { Platform: { OS: os } },
    '@react-navigation/native': { useNavigation: () => ({ addListener: (type, listener) => {
      assert.equal(type, 'transitionEnd');
      listeners.add(listener); return () => listeners.delete(listener);
    } }) },
  }, { setTimeout: (run, ms) => { timers.set(nextTimer, { run, ms }); return nextTimer++; }, clearTimeout: (id) => timers.delete(id) });
  hook.useFocusOnArrival(field, wanted);
  return { field, timers,
    transition: (closing) => { for (const listener of [...listeners]) listener({ data: { closing } }); },
    late: () => { for (const { run } of [...timers.values()]) run(); },
    leave: () => cleanup?.(), listening: () => listeners.size };
}

test('the field takes the keyboard when the page has arrived, and only then', () => {
  const h = arrival();
  assert.equal(h.field.current.focused, 0, 'nothing during the push');
  h.transition(false);
  assert.equal(h.field.current.focused, 1);
});

test('coming back from a page opened over it does not bring the keyboard up again', () => {
  const h = arrival();
  h.transition(false); // arrived
  h.transition(true); // covered by the next page
  h.transition(false); // back
  h.late();
  assert.equal(h.field.current.focused, 1);
});

test('a page whose arrival is never reported still gets its keyboard; the web has no push to wait for', () => {
  const phone = arrival();
  assert.ok([...phone.timers.values()][0].ms >= 500, 'longer than the push');
  phone.late();
  assert.equal(phone.field.current.focused, 1);
  assert.equal([...arrival({ os: 'web' }).timers.values()][0].ms, 0);
});

test('an ordinary visit asks for nothing, and leaving early leaves nothing behind', () => {
  const ordinary = arrival({ wanted: false });
  assert.equal(ordinary.listening(), 0); assert.equal(ordinary.timers.size, 0);
  const left = arrival();
  left.leave();
  assert.equal(left.listening(), 0); assert.equal(left.timers.size, 0);
});
