'use strict';
/**
 * One Arabic word for a transaction, and one digit style, in everything people read.
 *
 * The copy used four words for the same thing (المعاملات، الحركات، القيود، العمليات)
 * and Arabic-Indic digits in about fifty sentences, beside amounts and dates that
 * are always in Western digits. Both crept back one sentence at a time, so this
 * reads every copy module: strings only, never comments or patterns.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const LIB = path.resolve(__dirname, '../../../src/lib');
const FILES = [
  'i18n.ts',
  ...fs.readdirSync(LIB).filter((name) => name.endsWith('-copy.ts')).sort(),
  'import-processing-disclosure.ts', 'ios-apple-pay-setup.ts', 'ios-capture-health.ts',
  'ios-setup-journey.ts', 'transaction-presentation.ts',
];

/** Allowed, with the reason. Each must still be in its file, so a stale one is noticed. */
const EXCEPTIONS = [
  // Apple's own Arabic names for the Shortcuts trigger; people have to find these words.
  ['i18n.ts', 'مشغّل المعاملة في الاختصارات'],
  ['ios-apple-pay-setup.ts', 'تسمى «المعاملة» في بعض إصدارات iOS'],
  ['ios-apple-pay-setup.ts', 'أضف مشغّل المعاملة'],
  ['ios-apple-pay-setup.ts', 'أنشئ أتمتة معاملة لبطاقتك'],
  // A bank's name for this kind of entry: an earlier credit taken back.
  ['i18n.ts', 'عكس قيد دائن'],
];

// Prefixes (و ف ب ك ل ال) and the forms each word takes: single, dual, plural, possessive.
const PREFIX = '(?:^|[^\\p{L}\\p{M}])(?:[وف]?(?:[بك]?(?:ال)?|لل|ل))';
const RETIRED = [
  ['المعاملات', new RegExp(`${PREFIX}معامل(?:ة|ات|تان|تين|ت)`, 'u')],
  ['الحركات', new RegExp(`${PREFIX}حرك(?:ة|ات|تان|تين|ت)`, 'u')],
  ['القيود', new RegExp(`${PREFIX}(?:قيود|قيد(?:ان|ين|اً|ًا|ك|ه|ها)?(?![\\p{L}\\p{M}]))`, 'u')],
];
/** قيد is also "in progress": قيد الانتظار، قيد التحقق… That meaning stays. */
const IN_PROGRESS = /قيد (?:التحقق|الانتظار|المتابعة|الإعداد|التحميل|المعالجة|التنفيذ)/gu;

function arabicStrings(file) {
  const text = fs.readFileSync(path.join(LIB, file), 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const found = [];
  (function walk(node) {
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      if (/\p{Script=Arabic}/u.test(node.text)) {
        found.push({ line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, text: node.text });
      }
    }
    ts.forEachChild(node, walk);
  })(source);
  return found;
}

const strings = FILES.flatMap((file) => arabicStrings(file).map((entry) => ({ file, ...entry })));

test('the copy modules are really being read', () => {
  assert.ok(strings.length > 2500, `only ${strings.length} Arabic strings found`);
});

test('Arabic copy uses Western digits, like every amount and date in the app', () => {
  const wrong = strings.filter(({ text }) => /[٠-٩۰-۹٬٫]/u.test(text));
  assert.deepEqual(wrong.map(({ file, line, text }) => `${file}:${line} ${text}`), []);
});

test('Arabic copy says عملية / العمليات for a transaction, never the three retired words', () => {
  const wrong = strings.flatMap(({ file, line, text }) => {
    let rest = text.replace(IN_PROGRESS, '');
    for (const [where, allowed] of EXCEPTIONS) if (where === file) rest = rest.replaceAll(allowed, '');
    return RETIRED.filter(([, pattern]) => pattern.test(rest)).map(([word]) => `${file}:${line} [${word}] ${text}`);
  });
  assert.deepEqual(wrong, []);
});

test('every exception is still needed', () => {
  for (const [file, allowed] of EXCEPTIONS) {
    assert.ok(strings.some((entry) => entry.file === file && entry.text.includes(allowed)), `${file}: ${allowed}`);
  }
});

test('the patterns catch the forms they are meant to, and leave other words alone', () => {
  const caught = (text) => RETIRED.some(([, pattern]) => pattern.test(text.replace(IN_PROGRESS, '')));
  for (const text of ['المعاملات', 'معاملة ثانية', 'ومعاملاته', 'بمعاملاتك', 'للمعاملات', 'حركة أموال', 'واحفظ حركاتك',
    'كحركة بين حساباتك', 'القيود', 'قيد مكرر', 'افتح قيداً', '3 قيود']) assert.equal(caught(text), true, text);
  for (const text of ['قيد الانتظار', 'تقييد', 'محرّك', 'متحركة', 'العمليات', 'عملية واحدة']) assert.equal(caught(text), false, text);
});
