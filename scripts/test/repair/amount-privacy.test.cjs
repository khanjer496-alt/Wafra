'use strict';
// Hiding amounts is one remembered choice for the whole app. These tests pin
// the choice itself, what a hidden figure draws and says, and that no screen
// can format money around it.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const load = require('./load-typescript.cjs');
const { createHarness, walk, text } = require('./reference-harness.cjs');

const root = path.join(__dirname, '../../..');
const KEY = 'wafra/ui/amounts-hidden/v1';

function privacy({ stored = null, read, write } = {}) {
  const saved = new Map(stored === null ? [] : [[KEY, stored]]);
  const storage = {
    getItem: read ?? (async (key) => saved.get(key) ?? null),
    setItem: write ?? (async (key, value) => { saved.set(key, value); }),
  };
  const module = load(path.join(root, 'src/lib/amount-privacy.ts'), {
    '@react-native-async-storage/async-storage': { __esModule: true, default: storage },
    react: { useSyncExternalStore: (_subscribe, get) => get() },
  });
  return { module, saved };
}

test('amounts are shown until the person hides them, and the choice survives a restart', async () => {
  const first = privacy();
  await first.module.loadAmountPrivacy();
  assert.equal(first.module.amountsHidden(), false);
  await first.module.setAmountsHidden(true);
  assert.equal(first.saved.get(KEY), '1');

  const next = privacy({ stored: '1' });
  await next.module.loadAmountPrivacy();
  assert.equal(next.module.amountsHidden(), true);
  await next.module.setAmountsHidden(false);
  assert.equal(next.saved.get(KEY), '0');
});

test('a failed read hides, a failed write still applies, and neither rejects', async () => {
  const unread = privacy({ read: async () => { throw new Error('locked'); } });
  await unread.module.loadAmountPrivacy();
  assert.equal(unread.module.amountsHidden(), true);
  const unwritten = privacy({ write: async () => { throw new Error('full'); } });
  await unwritten.module.setAmountsHidden(true);
  assert.equal(unwritten.module.amountsHidden(), true);
});

test('a tap while the saved choice is still being read wins, and saves land in tap order', async () => {
  let release;
  const slow = privacy({ read: () => new Promise((resolve) => { release = () => resolve('1'); }) });
  const loading = slow.module.loadAmountPrivacy();
  await slow.module.setAmountsHidden(true);
  await slow.module.setAmountsHidden(false);
  release();
  await loading;
  assert.equal(slow.module.amountsHidden(), false);
  assert.equal(slow.saved.get(KEY), '0');
});

const format = (options) => hook(options).useMoneyFormat();

function hook({ hidden, alwaysShown = false, language = 'en' }) {
  const figure = (name) => (fils) => `${name}:${fils}`;
  return load(path.join(root, 'src/hooks/use-money-format.tsx'), {
    react: { __esModule: true, default: {}, createContext: () => ({ Provider: 'Provider' }), useContext: () => alwaysShown },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }) },
    '@/lib/home-copy': load(path.join(root, 'src/lib/home-copy.ts'), {}),
    '@/lib/format': { formatAED: figure('aed'), formatAmount: figure('amount'), formatCompactAED: figure('compact') },
    '@/lib/fx': { formatOriginalCurrency: figure('original') },
    '@/lib/i18n': { getLanguage: () => language },
    '@/lib/ledger-money': { formatMinorUnits: figure('minor') },
    '@/lib/ui-money-text': { formatMoneyText: figure('text') },
    '@/lib/amount-privacy': { useAmountsHiddenPreference: () => hidden, amountsHidden: () => hidden },
  });
}

const NAMES = ['formatAED', 'formatAmount', 'formatCompactAED', 'formatMinorUnits', 'formatMoneyText', 'formatOriginalCurrency'];

test('a hidden figure draws dots and is said in words, in both languages', () => {
  for (const [language, said] of [['en', 'amount hidden'], ['ar', 'المبلغ مخفي']]) {
    const money = format({ hidden: true, language });
    for (const name of NAMES) {
      assert.equal(money[name](123456), '••••', name);
      assert.equal(money.say[name](123456), said, name);
    }
  }
});

test('an action names its real amount even while amounts are hidden', () => {
  const money = format({ hidden: true });
  for (const name of NAMES) assert.match(money.exact[name](123456), /123456/, name);
});

test('a drawn line is spoken in words, and the dots of a card number are left alone', () => {
  const { spokenAmounts } = hook({ hidden: true });
  assert.equal(spokenAmounts('was •••• · Price went up'), 'was amount hidden · Price went up');
  assert.equal(spokenAmounts('Netflix · •••• 12AB'), 'Netflix · •••• 12AB');
  assert.equal(hook({ hidden: false }).spokenAmounts('ending ••••'), 'ending ••••');
});

test('shown, and inside AmountsAlwaysShown, every formatter is the real one', () => {
  for (const money of [format({ hidden: false }), format({ hidden: true, alwaysShown: true })]) {
    assert.equal(money.hidden, false);
    for (const name of NAMES) assert.match(money[name](123456), /123456/, name);
    for (const name of NAMES) assert.match(money.say[name](123456), /123456/, name);
  }
});

for (const language of ['en', 'ar']) {
  test(`Compare and its chart axis show no amount while hidden (${language})`, () => {
    const h = createHarness({ language, width: 800 });
    const deps = { ...h.deps, '@/lib/amount-privacy': { useAmountsHiddenPreference: () => true, amountsHidden: () => true } };
    delete deps['@/hooks/use-money-format'];
    deps['@/components/ui/money'] = load(path.join(root, 'src/components/ui/money.tsx'), deps);
    const { SpendingTrends } = load(path.join(root, 'src/components/spending/spending-trends.tsx'), deps);
    const props = {
      months: [{ key: '2026-08', incomeFils: 7654300, expenseFils: 3456700 }, { key: '2026-09', incomeFils: 4321900, expenseFils: 8765400 }],
      selectedKey: '2026-09', merchants: [], movers: [], weekdays: [], periodLabel: 'September', comparisonLabel: 'August',
      onMonth() {}, onMerchant() {}, onCategory() {},
    };
    const read = (tree) => walk(tree).map((node) => `${node.props?.accessibilityLabel ?? ''} ${node.props?.accessibilityValue?.text ?? ''}`).join(' ') + text(tree);
    // Months and years are the only numbers left: 76k, 34,567 and the rest are gone.
    const figures = /\d[\d,.]*\s*k\b|\d{1,3},\d{3}|\d\.\d{2}|(?:76|34|43|87)/i;
    assert.match(read(h.deps['@/components/spending/spending-trends'].SpendingTrends(props)), figures, 'the same tree shows them otherwise');
    const hidden = read(SpendingTrends(props));
    assert.ok(hidden.includes('••••'), 'dots stand in for the figures');
    assert.doesNotMatch(hidden, figures);
  });
}

/** The formatters, and the whole-unit helpers a compact label can be built from. */
const PRINTERS = [...NAMES, 'wholeMajorUnits', 'ledgerWholeMajor'];

/** Files that format money themselves, and why hiding does not apply there. */
const RAW = {
  'src/hooks/use-money-format.tsx': 'the hook itself',
  'src/app/add-transaction.tsx': 'an amount being typed',
  'src/app/transfers.tsx': 'search matches the real amount; nothing it formats is drawn',
  'src/components/card-payment-sheet.tsx': 'a payment being chosen and recorded',
  'src/components/statement-reconciliation.tsx': 'an import being checked',
  'src/components/universal-review-fields.tsx': 'an alert being checked before it is added',
  'src/components/transaction-filter-sheet.tsx': "filter steps, not the person's money",
  'src/components/assistant-answer-extras.tsx': 'monthBarValue: Ask answers the figure that was asked for',
  'src/components/spending/spending-trends.tsx': "the chart's compact axis labels, replaced by dots when hidden",
  'src/components/ui/band/dial-limit.tsx': 'a limit being set',
  'src/components/ui/band/week-tiles.tsx': 'weekColumnText, replaced by dots when hidden',
};

/** Every screen, component and hook, as repository paths. */
function screenFiles() {
  const files = [];
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (/\.tsx?$/.test(entry.name)) files.push(path.relative(root, file).split(path.sep).join('/'));
    }
  };
  for (const dir of ['app', 'components', 'screens', 'hooks']) visit(path.join(root, 'src', dir));
  return files;
}

test('no other screen or component formats money around the hidden choice', () => {
  const used = new Set();
  for (const name of screenFiles()) {
    const file = path.join(root, name);
    // Onboarding shows example figures before there is a ledger to hide.
    if (name.startsWith('src/components/onboarding/')) continue;
    for (const match of fs.readFileSync(file, 'utf8').matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from '@\/lib\/(?:format|fx|ledger-money|ui-money-text)'/g)) {
      const raw = match[1].split(',').map((part) => part.trim().split(/\s+as\s+/)[0]).filter((part) => PRINTERS.includes(part));
      if (raw.length === 0) continue;
      assert.ok(RAW[name], `${name} imports ${raw.join(', ')}: use useMoneyFormat() so hidden amounts stay hidden`);
      used.add(name);
    }
  }
  assert.deepEqual([...used].sort(), Object.keys(RAW).sort(), 'every exception is still needed');
});

/** Library code that writes a sentence with its amount in it, and what hides that sentence on a screen. */
const WRITTEN = {
  'src/lib/accuracy.ts': 'the exported report',
  'src/lib/capture-toast.ts': 'ui/toast.tsx drops the amount and its announcement',
  'src/lib/charge-alert.ts': 'a notification',
  'src/lib/daily-summary.ts': 'a notification',
  'src/lib/insights.ts': 'journal-home-screen.tsx covers the whole insight (protectedSection)',
  'src/lib/paste-sample.ts': 'an example message',
  'src/lib/reminders.ts': 'a notification',
  'src/lib/wafra-assistant.ts': 'Ask answers the figure that was asked for (AmountsAlwaysShown); only assistant.tsx draws an answer',
};

test('no new library code writes an amount into a sentence unnoticed', () => {
  const dir = path.join(root, 'src/lib');
  const makers = ['format.ts', 'fx.ts', 'ledger-money.ts', 'ui-money-text.ts'];
  const writers = fs.readdirSync(dir).filter((file) => /\.tsx?$/.test(file) && !makers.includes(file)
    && new RegExp(`\\b(?:${PRINTERS.join('|')})\\(`).test(fs.readFileSync(path.join(dir, file), 'utf8')));
  assert.deepEqual(writers.map((file) => `src/lib/${file}`).sort(), Object.keys(WRITTEN).sort());
  const home = fs.readFileSync(path.join(root, 'src/screens/journal-home-screen.tsx'), 'utf8');
  assert.match(home, /const protectedSection = [^;]*id === 'insight'/);
  assert.match(home, /const content = masked && protectedSection/);
  // Ask's answers are shown on request, and only there: no other screen can ask it anything.
  const asks = screenFiles().filter((name) => /import (?!type\b)[^;]*from '@\/lib\/wafra-assistant'/.test(fs.readFileSync(path.join(root, name), 'utf8')));
  assert.deepEqual(asks, ['src/app/assistant.tsx']);
  assert.match(fs.readFileSync(path.join(root, asks[0]), 'utf8'), /return <AmountsAlwaysShown>/);
});

test('the ledger is not shown before the choice is known', () => {
  const store = fs.readFileSync(path.join(root, 'src/lib/store.tsx'), 'utf8');
  const hydrate = store.slice(store.indexOf('const hydrate = useCallback('));
  const wait = hydrate.indexOf('await amountPrivacy;');
  assert.ok(wait > 0 && wait < hydrate.indexOf("dispatch({ type: 'hydrate', state: next"));
});
