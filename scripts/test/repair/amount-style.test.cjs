'use strict';
// One amount style on every screen (docs/design/language-e.md, Amounts):
// recorded and calculated money shows its currency's own decimals; a number
// someone chose is short when whole. Neither is ever rounded.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const load = require('./load-typescript.cjs');
const { createHarness, walk, text } = require('./reference-harness.cjs');

const root = path.join(__dirname, '../../..');
const ledger = load(path.join(root, 'src/lib/ledger-money.ts'), {});
const i18n = { getLanguage: () => 'en', t: (key) => key };
const run = load(path.join(root, 'src/lib/money-code-run.ts'), {});
const spec = (currency, exponent) => ({ schemaVersion: 1, currency, exponent });

const hook = load(path.join(root, 'src/hooks/use-money-format.tsx'), {
  react: { __esModule: true, default: {}, createContext: () => ({ Provider: 'Provider' }), useContext: () => false },
  'react/jsx-runtime': { jsx: (type, props) => ({ type, props }) },
  '@/lib/home-copy': { homeCopy: () => ({ hiddenAmount: 'amount hidden' }) },
  '@/lib/format': {
    formatAmount: (fils, options) => ledger.formatMinorUnits(fils, spec('AED', 2), { decimals: options?.decimals === true ? true : undefined }),
    formatAED: (fils, options) => run.leadWithSign(fils < 0 ? '−' : '',
      `AED ${ledger.formatMinorUnits(Math.abs(fils), spec('AED', 2), { decimals: options?.decimals === true ? true : undefined })}`),
    formatCompactAED: String,
  },
  '@/lib/fx': { formatOriginalCurrency: String },
  '@/lib/i18n': i18n,
  '@/lib/ledger-money': ledger,
  '@/lib/ui-money-text': load(path.join(root, 'src/lib/ui-money-text.ts'), { '@/lib/ledger-money': ledger, '@/lib/i18n': i18n, '@/lib/money-code-run': run }),
  '@/lib/amount-privacy': { amountsHidden: () => false, useAmountsHiddenPreference: () => false },
});

test('recorded money keeps the decimals of its own currency, whole or not', () => {
  for (const money of [hook.useMoneyFormat(), hook.useMoneyFormat().say, hook.useMoneyFormat().exact]) {
    assert.equal(money.formatAmount(550000), '5,500.00');
    assert.equal(money.formatAED(550000), 'AED 5,500.00');
    assert.equal(money.formatMinorUnits(5500000, spec('KWD', 3)), '5,500.000');
    assert.equal(money.formatMinorUnits(5500, spec('JPY', 0)), '5,500');
    assert.match(money.formatMoneyText(-550000, spec('AED', 2)), /^(?:−AED |AED −)5,500\.00$/);
  }
});

test('in text the sign leads the whole amount, and a screen reader hears it with the number', () => {
  const money = hook.useMoneyFormat();
  for (const format of ['formatAED', 'formatMoneyText']) {
    const args = format === 'formatAED' ? [-25027] : [-25027, spec('AED', 2)];
    assert.equal(money[format](...args), '−AED 250.27');
    assert.equal(money.exact[format](...args), '−AED 250.27');
    assert.equal(money.say[format](...args), 'AED −250.27');
  }
  assert.equal(money.formatMoneyText(-25027, spec('AED', 2), { decimals: false }), '−AED 250.27');
  assert.equal(run.leadWithSign('+', 'AED 7,993.64'), '+AED 7,993.64');
  assert.equal(run.leadWithSign('', 'AED 7,993.64'), 'AED 7,993.64');
  // Outside the Arabic run the line would draw it on the far side of the pair.
  assert.equal(run.leadWithSign('+', run.moneyCodeRun('7,993.64', 'AED', 'ar')), '\u2066+7,993.64\u00a0AED\u2069');
});

test('any drawn line is said with its signs on the numbers; hyphens, dates and phone numbers are left alone', () => {
  const { spokenAmounts } = hook;
  assert.equal(spokenAmounts('12 Dec · −AED 45.00'), '12 Dec · AED −45.00');
  assert.equal(spokenAmounts('Groceries (+AED 7,993.64)'), 'Groceries (AED +7,993.64)');
  assert.equal(spokenAmounts('−KWD\u00a00.828'), 'KWD\u00a0−0.828');
  for (const line of ['+7,993.64', '−$12.00', 'Apple Pay-AED 45.00', '2026-12-22', 'AED 45.00 - AED 60.00', '\u2066−45.00\u00a0AED\u2069']) {
    assert.equal(spokenAmounts(line), line);
  }
  // ThemedText says it for every line drawn without a label of its own.
  const { ThemedText } = createHarness().deps['@/components/themed-text'];
  const label = (children) => ThemedText({ children }).props.accessibilityLabel;
  assert.equal(label(['+', 'AED 7,993.64']), 'AED +7,993.64');
  assert.equal(label('−AED 45.00'), 'AED −45.00');
  assert.equal(label('AED 45.00'), undefined);
});

test('a chosen number is short when whole and exact when not: nothing is rounded', () => {
  const money = hook.useMoneyFormat();
  const chosen = { decimals: false };
  assert.equal(money.formatAED(120000, chosen), 'AED 1,200');
  assert.equal(money.formatAED(120050, chosen), 'AED 1,200.50');
  assert.equal(money.formatMinorUnits(120050, spec('AED', 2), chosen), '1,200.50');
  assert.match(money.formatMoneyText(120000, spec('AED', 2), chosen), /1,200$/);
  assert.equal(money.formatMinorUnits(1200500, spec('KWD', 3), chosen), '1,200.500');
});

test('Money and BandFigure draw recorded amounts fixed, and a chosen one short', () => {
  const h = createHarness();
  const deps = { ...h.deps, '@/hooks/use-money-format': hook };
  const { Money } = load(path.join(root, 'src/components/ui/money.tsx'), deps);
  const { BandFigure } = load(path.join(root, 'src/components/ui/band/band-figure.tsx'), deps);
  const palette = { onBand: '#fff', onBandSecondary: '#aaa' };
  const read = (tree) => text(tree).replace(/\s+/g, ' ');
  for (const moneySpec of [undefined, spec('AED', 2)]) {
    assert.match(read(Money({ fils: 550000, moneySpec })), /5,500\.00/);
    assert.match(read(BandFigure({ fils: 550000, moneySpec, palette })), /5,500\.00/);
    assert.doesNotMatch(read(BandFigure({ fils: 550000, moneySpec, palette, decimals: false })), /5,500\.00/);
    assert.ok(walk(BandFigure({ fils: 550000, moneySpec, palette })).some((node) => /5,500\.00/.test(node.props?.accessibilityLabel ?? '')));
  }
});

test('a limit with fils in it is written exactly on the dial, never rounded', () => {
  const h = createHarness();
  const deps = { ...h.deps, '@/lib/ledger-money': ledger, '@/hooks/use-money-format': hook,
    '@/lib/ui-money-text': load(path.join(root, 'src/lib/ui-money-text.ts'), { '@/lib/ledger-money': ledger, '@/lib/i18n': i18n, '@/lib/money-code-run': run }) };
  const palette = h.deps['@/constants/theme'].bandPalette('flow', 'light');
  const read = (tree) => [text(tree), ...walk(tree).map((node) => node.props?.accessibilityLabel ?? ''),
    ...walk(tree).map((node) => node.props?.accessibilityValue?.text ?? '')].join(' | ').replace(/[\s\u00a0]+/g, ' ');

  const { DialLimit } = load(path.join(root, 'src/components/ui/band/dial-limit.tsx'), deps);
  const dial = (valueMinor, stepMinor, money) => read(DialLimit({ valueMinor, stepMinor, maxMinor: valueMinor * 4,
    onChange() {}, palette, label: 'Dining', moneySpec: money }));
  assert.match(dial(1275, 25, spec('AED', 2)), /12\.75/);
  assert.match(dial(10000, 2500, spec('KWD', 3)), /KWD 2\.500/, 'the step is spoken as the amount it moves by');
  assert.doesNotMatch(dial(60000, 2500, spec('AED', 2)), /600\.00|25\.00/, 'whole choices stay short');
});

test('no screen asks the low-level formatters to round: there `decimals: false` drops the minor units', () => {
  const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory()
    ? files(path.join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [path.join(dir, entry.name)] : []);
  const direct = /import\s*\{[^}]*\b(?:formatMinorUnits|formatMoneyText)\b[^}]*\}\s*from '@\/lib\/(?:ledger-money|ui-money-text)'/;
  const rounding = ['src/app', 'src/components'].flatMap((dir) => files(path.join(root, dir)))
    .filter((file) => { const source = fs.readFileSync(file, 'utf8'); return direct.test(source) && /decimals: false/.test(source); })
    .map((file) => path.relative(root, file));
  // Whole-unit labels over seven narrow columns; the exact amounts are spoken.
  assert.deepEqual(rounding, ['src/components/ui/band/week-tiles.tsx']);
});

test('the two screens that always show real figures write recorded money with its decimals too', () => {
  const payment = fs.readFileSync(path.join(root, 'src/components/card-payment-sheet.tsx'), 'utf8');
  const calls = [...payment.matchAll(/\bformat(?:AED|Amount)\([^()]*\)/g)].map(([call]) => call);
  assert.ok(calls.length > 5);
  assert.deepEqual(calls.filter((call) => !/, FIXED\)$/.test(call)), []);
  assert.match(payment, /const FIXED = \{ decimals: true \}/);
  assert.match(fs.readFileSync(path.join(root, 'src/components/statement-reconciliation.tsx'), 'utf8'), /formatAED\(row\.amountFils, \{ decimals: true \}\)/);
});
