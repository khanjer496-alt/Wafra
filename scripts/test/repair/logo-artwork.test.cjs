'use strict';
// What the session remembers of logo pictures, and logos applied together.
// Scrolling and searching Transactions drew the letter first in every row that
// came into view and swapped it for the logo a moment later, with two updates
// of the whole list per row (docs/performance/2026-12-28-logos-while-scrolling.md).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');

function session() {
  let now = 1_000_000, reset;
  const timers = [];
  const module = load(path.resolve(__dirname, '../../../src/lib/logo-artwork.ts'), {
    '@/lib/logo-cache-lifecycle': { registerLogoCacheReset: fn => { reset = fn; } },
  }, { setTimeout: (fn, ms) => timers.push({ fn, ms }), Date: { now: () => now } });
  return { ...module, timers, reset: () => reset(), wait: ms => { now += ms; }, land: () => { for (const { fn } of timers.splice(0)) fn(); } };
}
const [A, B] = ['https://cdn.example/a', 'https://icons.example/b'];

test('a picture that drew is remembered, and so is one that failed, for ten minutes', () => {
  const s = session();
  assert.equal(s.artworkSeen(A), undefined);
  assert.equal(s.artworkSeen(undefined), undefined, 'a logo without a second address');
  s.noteArtwork(A, true);
  s.noteArtwork(B, false);
  assert.equal(s.artworkSeen(A), 'drew');
  assert.equal(s.artworkSeen(B), 'failed');
  s.wait(11 * 60 * 1000);
  assert.equal(s.artworkSeen(A), 'drew');
  assert.equal(s.artworkSeen(B), undefined, 'the site may be back: it gets another try');
  s.noteArtwork(B, true);
  assert.equal(s.artworkSeen(B), 'drew');
});

test('the memory is bounded, keeps what was seen last, and is emptied with the lookups', () => {
  const s = session();
  s.noteArtwork('first', true);
  for (let i = 0; i < 1_500; i++) { s.noteArtwork(`https://cdn.example/${i}`, true); s.noteArtwork('kept', true); }
  assert.equal(s.artworkSeen('first'), undefined);
  assert.equal(s.artworkSeen('kept'), 'drew');
  assert.equal(s.artworkSeen('https://cdn.example/1499'), 'drew');
  s.reset();
  assert.equal(s.artworkSeen('kept'), undefined);
});

test('logos that arrive in the same moment are applied in one turn', () => {
  const s = session();
  const applied = [];
  for (const row of ['a', 'b', 'c']) s.applyTogether(() => applied.push(row));
  assert.equal(s.timers.length, 1, 'one timer, so one update of the screen');
  assert.ok(s.timers[0].ms <= 100, 'nobody notices the wait');
  assert.deepEqual(applied, []);
  s.applyTogether(() => s.applyTogether(() => applied.push('later')));
  s.land();
  assert.deepEqual(applied, ['a', 'b', 'c']);
  s.land();
  assert.deepEqual(applied, ['a', 'b', 'c', 'later'], 'an update that asks for another gets the next turn');
});
