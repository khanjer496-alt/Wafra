// GF(2^8) Shamir + AES-256-GCM open (src/open.ts) against the fixtures the
// client generated with sealLibraryContribution (src/lib/format-library.ts).
// If either side changes its seal, this is where it shows.
const fixtures = require('./fixtures.json');
const { openPattern, interpolate, hexToBytes, validPatternText } = require('../.test-build/open.cjs');
const { seal, canonical } = require('./seal.cjs');

let passed = 0;
let failed = 0;
function ok(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`✓ ${name}`);
  } else {
    failed += 1;
    console.log(`✗ ${name}${detail ? ` · ${detail}` : ''}`);
  }
}

const rowOf = (fixture) => {
  const c = fixture.contributions[0];
  return { tag: c.tag, stag: c.stag, s: c.s, m: c.m, d: c.d };
};
const bodyOf = (fixture) => {
  const { id, ...pattern } = fixture.pattern;
  return JSON.stringify(pattern);
};
function subsets(items, n) {
  if (n === 0) return [[]];
  if (items.length < n) return [];
  const [first, ...rest] = items;
  return [...subsets(rest, n - 1).map((s) => [first, ...s]), ...subsets(rest, n)];
}
const sameKey = (a, b) => Buffer.from(a).equals(Buffer.from(b));
const keyOf = (shares) => interpolate(shares.map((s) => ({ x: s.x, y: hexToBytes(s.y) })));

(async () => {
  // The test-side sealer is only trusted because it reproduces the client.
  for (const name of ['debit', 'credit', 'flippedDebit']) {
    const fixture = fixtures[name];
    const { id, ...pattern } = fixture.pattern;
    const mine = fixture.contributions.map((c) => seal(pattern, c.x, c.k));
    ok(`test sealer reproduces the client's ${name} contributions byte for byte`,
      fixture.contributions.every((c, i) => JSON.stringify(c) === JSON.stringify(mine[i])));
    ok(`${name} fixture id is its tag`, id === fixture.contributions[0].tag);
  }

  const debit = fixtures.debit;
  for (const three of subsets(debit.contributions, 3)) {
    const result = await openPattern(three, three[0].box, rowOf(debit));
    ok(`debit opens with shares x=${three.map((s) => s.x).join(',')}`,
      result.kind === 'opened' && result.text === bodyOf(debit), JSON.stringify(result).slice(0, 120));
  }
  for (const two of subsets(debit.contributions, 2)) {
    const result = await openPattern(two, two[0].box, rowOf(debit));
    ok(`debit stays locked with only x=${two.map((s) => s.x).join(',')}`, result.kind === 'locked');
  }
  // Two shares interpolate to some key, just not the right one: the
  // threshold is in the maths, not only in the share count check.
  const trueDebitKey = keyOf(debit.contributions.slice(0, 3));
  ok('two debit shares interpolate to a different key than three',
    subsets(debit.contributions, 2).every((two) => !sameKey(keyOf(two), trueDebitKey)));
  ok('every 3-subset of the debit shares interpolates to the same key',
    subsets(debit.contributions, 3).every((three) => sameKey(keyOf(three), trueDebitKey)));
  ok('all four debit shares at once open too',
    (await openPattern(debit.contributions, debit.contributions[0].box, rowOf(debit))).kind === 'opened');

  const credit = fixtures.credit;
  for (const five of subsets(credit.contributions, 5)) {
    const result = await openPattern(five, five[0].box, rowOf(credit));
    ok(`credit opens with shares x=${five.map((s) => s.x).join(',')}`,
      result.kind === 'opened' && result.text === bodyOf(credit));
  }
  const four = credit.contributions.slice(0, 4);
  ok('credit stays locked with four shares', (await openPattern(four, four[0].box, rowOf(credit))).kind === 'locked');
  // Feed four credit shares to a debit-threshold open: interpolation runs
  // with 3 of them and GCM must refuse the wrong key.
  ok('three credit shares treated as a debit pattern do not open',
    (await openPattern(four, four[0].box, { ...rowOf(credit), d: 'debit' })).kind === 'locked');
  const trueCreditKey = keyOf(credit.contributions.slice(0, 5));
  ok('four credit shares interpolate to a different key than five',
    subsets(credit.contributions, 4).every((s) => !sameKey(keyOf(s), trueCreditKey)));

  const flipped = fixtures.flippedDebit;
  const flippedResult = await openPattern(flipped.contributions, flipped.contributions[0].box, rowOf(flipped));
  ok('flipped-direction fixture opens as a credit pattern with five shares',
    flippedResult.kind === 'opened' && flippedResult.text === bodyOf(flipped));
  ok('flipped fixture shares the debit stag but not its tag',
    rowOf(flipped).stag === rowOf(debit).stag && rowOf(flipped).tag !== rowOf(debit).tag && rowOf(flipped).d === 'credit');

  // One bogus share must not block an honest pattern.
  const bogus = { x: 123, y: 'ab'.repeat(32) };
  const poisoned = [bogus, ...debit.contributions.slice(0, 3)];
  ok('a bogus share among honest ones is skipped',
    (await openPattern(poisoned, debit.contributions[0].box, rowOf(debit))).kind === 'opened');
  const sameX = { x: debit.contributions[0].x, y: 'cd'.repeat(32) };
  ok('a conflicting share at an honest x is skipped',
    (await openPattern([sameX, ...debit.contributions.slice(0, 3)], debit.contributions[0].box, rowOf(debit))).kind === 'opened');

  // The row binds the opened text: any disagreement makes it invalid, not published.
  const three = debit.contributions.slice(0, 3);
  for (const [field, value] of [['stag', '0'.repeat(64)], ['s', '1'.repeat(64)], ['m', 'DE']]) {
    const result = await openPattern(three, three[0].box, { ...rowOf(debit), [field]: value });
    ok(`an opened body that disagrees with the row's ${field} is invalid`, result.kind === 'invalid');
  }
  ok('a box under another tag does not open (the tag is the AAD and the nonce)',
    (await openPattern(three, three[0].box, { ...rowOf(debit), tag: credit.contributions[0].tag })).kind === 'locked');
  const tampered = three[0].box.slice(0, -2) + (three[0].box.endsWith('00') ? '01' : '00');
  ok('a tampered box does not open', (await openPattern(three, tampered, rowOf(debit))).kind === 'locked');

  // validPatternText: the phone's validateLibraryPattern rules.
  const { id, ...base } = debit.pattern;
  const check = async (pattern, text = canonical(pattern)) => {
    const c = seal(pattern, 1);
    return validPatternText(text, { tag: c.tag, stag: c.stag, s: c.s, m: c.m, d: c.d });
  };
  ok('the canonical debit pattern is valid', await check(base));
  ok('non-canonical spacing is refused', !(await check(base, JSON.stringify(base, null, 1))));
  ok('an extra key is refused', !(await check(base, JSON.stringify({ ...base, x: 1 }))));
  ok('a launch market is refused', !(await check({ ...base, m: 'AE' })));
  ok('a lowercase currency is refused', !(await check({ ...base, c: 'pln' })));
  ok('a bad token is refused', !(await check({ ...base, t: [...base.t, 'Q'] })));
  ok('two payee gaps are refused', !(await check({ ...base, t: [...base.t, 'G', 'G'] })));
  ok('fewer than two fixed words are refused', !(await check({ ...base, t: ['w0123456789ab', '$', '$'] })));
  ok('too few tokens are refused', !(await check({ ...base, t: ['w0123456789ab', 'w0123456789ac'], a: 0, b: -1 })));
  ok('more than 120 tokens are refused', !(await check({ ...base, t: [...base.t, ...Array(110).fill('#')] })));
  ok('amount equal to balance is refused', !(await check({ ...base, a: 1, b: 1 })));
  ok('amount out of range is refused', !(await check({ ...base, a: 2 })));
  ok('balance below -1 is refused', !(await check({ ...base, b: -2 })));
  ok('a non-integer amount ordinal is refused', !(await check({ ...base, a: 0.5 })));
  ok('balance -1 is allowed', await check({ ...base, b: -1 }));

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
