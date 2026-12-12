'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const load = require('./load-typescript.cjs');

test('a scrolling list shares the two pickers only within one immutable catalog', () => {
  const categories = require('../build/categories');
  const id = 'custom:expense:' + 'a'.repeat(32);
  const first = Object.freeze([{ id, type: 'expense', name: 'School' }]);
  let state = { customCategories: first };
  let pickers = 0;
  const hook = load(path.resolve(__dirname, '../../../src/hooks/use-category-catalog.ts'), {
    react: { useMemo: fn => fn() },
    '@/lib/store': { useStoreSelector: selector => selector({ state }) },
    '@/lib/categories': { ...categories, categoriesForType(...args) {
      pickers++;
      return categories.categoriesForType(...args);
    } },
  });
  for (let i = 0; i < 100; i++) assert.equal(hook.useCategoryCatalog().getCategory(id).label, 'School');
  const view = hook.useCategoryCatalog();
  assert.equal(view.categoryLabel('groceries', 'en'), 'Groceries');
  assert.equal(view.categoryLabel('groceries', 'ar'), 'البقالة');
  assert.equal(pickers, 2);
  state = { customCategories: [{ ...first[0], name: 'Tuition' }] };
  const restored = hook.useCategoryCatalog();
  assert.equal(restored.expenseCategories.find(item => item.id === id).label, 'Tuition');
  assert.equal(pickers, 4);
  state = { customCategories: first };
  assert.equal(hook.useCategoryCatalog().categoryLabel(id, 'ar'), 'School');
  assert.equal(pickers, 4);
});

for (const selectors of [false, true]) test(`shared loader keeps real category lookup reactive with ${selectors ? 'selector' : 'legacy'} store boundary`, () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-catalog-harness-'));
  try {
    const file = path.join(directory, 'consumer.ts');
    fs.writeFileSync(file, "export { useCategoryCatalog } from '@/hooks/use-category-catalog'; export { isValidCustomCategoryCatalog } from '@/lib/custom-categories';");
    const id = 'custom:income:' + 'b'.repeat(32);
    let state = { customCategories: [{ id, name: 'Synthetic royalties', type: 'income' }] };
    let selections = 0;
    const store = selectors ? { useStoreSelector: selector => { selections++; return selector({ state }); } }
      : { useStore: () => { selections++; return { state }; } };
    const dependencies = { react: { useMemo: factory => factory() }, '@/lib/store': store };
    let unrelatedLoads = 0;
    Object.defineProperty(dependencies, '@/lib/widget-ledger', { enumerable: true, get() {
      unrelatedLoads++;
      throw new Error('Unrelated lazy module must not load for the category hook');
    } });
    const subject = load(file, dependencies);
    const before = subject.useCategoryCatalog();
    assert.equal(before.categoryLabel(id, 'en'), 'Synthetic royalties');
    assert.ok(before.incomeCategories.some(category => category.id === id));
    assert.ok(!before.expenseCategories.some(category => category.id === id));
    assert.equal(subject.isValidCustomCategoryCatalog(state.customCategories), true);
    state = { customCategories: [{ id, name: 'Restored royalties', type: 'income' }] };
    const after = subject.useCategoryCatalog();
    assert.equal(after.categoryLabel(id, 'ar'), 'Restored royalties');
    assert.equal(after.catalog, state.customCategories);
    assert.equal(selections, 2);
    assert.equal(unrelatedLoads, 0, 'loading the hook preserves unrelated lazy dependency boundaries');
    assert.equal(subject.isValidCustomCategoryCatalog([{ ...state.customCategories[0], type: 'expense' }]), false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
