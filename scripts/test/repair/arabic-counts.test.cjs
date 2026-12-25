'use strict';
/**
 * Arabic says one, two, three to ten, eleven to ninety-nine and a hundred of a
 * thing with five different words. The sentences are written once with a
 * placeholder ("عرض {count} نتيجة"); `tf` puts the counted word in its form.
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const load = require('./load-typescript.cjs');

const file = path.resolve(__dirname, '../../../src/lib/i18n.ts');
const i18n = load(file, {});
const ar = (key, vars) => i18n.tf(key, vars, 'ar');

test('a counted word takes the form its number asks for', () => {
  const shown = (count) => ar('showResults', { count, s: '' });
  assert.equal(shown(1), 'عرض نتيجة واحدة');
  assert.equal(shown(2), 'عرض نتيجتين', 'after a verb');
  assert.equal(shown(3), 'عرض 3 نتائج');
  assert.equal(shown(10), 'عرض 10 نتائج');
  assert.equal(shown(11), 'عرض 11 نتيجة');
  assert.equal(shown(99), 'عرض 99 نتيجة');
  assert.equal(shown(100), 'عرض 100 نتيجة');
  assert.equal(shown(105), 'عرض 105 نتائج');
  assert.equal(shown('1,205'), 'عرض 1,205 نتائج', 'a number already written with its commas');
});

test('two of a thing are its subject at the start of a line', () => {
  const cost = (count) => ar('insightSubscriptionsCost', { count, amount: '84.00 AED' });
  assert.equal(cost(1), 'اشتراك واحد بتكلفة 84.00 AED شهرياً');
  assert.equal(cost(2), 'اشتراكان بتكلفة 84.00 AED شهرياً');
  assert.equal(cost(3), '3 اشتراكات بتكلفة 84.00 AED شهرياً');
  assert.equal(cost(12), '12 اشتراكاً بتكلفة 84.00 AED شهرياً');
  assert.equal(cost(100), '100 اشتراك بتكلفة 84.00 AED شهرياً');
});

test("only the sentence's own counted words change, never what a person or a bank wrote", () => {
  const line = ar('paidOfTotal', { paid: '5 شهر', total: '2 عملية' });
  assert.match(line, /5 شهر/); assert.match(line, /2 عملية/);
  assert.equal(ar('showResults', { count: '•••', s: '' }), 'عرض ••• نتيجة', 'a hidden number leaves the sentence as written');
  assert.equal(i18n.tf('showResults', { count: 2, s: 's' }, 'en'), 'Show 2 results');
});

test('text that ends its line: React Native turns "right" over by itself, a browser does not', () => {
  for (const [language, browser, want] of [['en', false, 'right'], ['en', true, 'right'], ['ar', false, 'right'], ['ar', true, 'left']]) {
    const module = load(file, {}, browser ? { document: {} } : {});
    module.setLanguage(language);
    assert.equal(module.alignEnd(), want, `${language}${browser ? ' in a browser' : ''}`);
  }
});
