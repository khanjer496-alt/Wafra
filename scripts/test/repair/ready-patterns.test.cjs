'use strict';
/**
 * The reader's patterns are worked out while the app is bundled (`scripts/metro/ready-patterns.cjs`), so that a phone need not put them together
 * each time the app starts. What stands in the bundle has to be what the source says: the same patterns in the same places, the same letters,
 * and next to nothing left to be done at the start.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { isReaders, rangesOf, readyPatterns, stateOfReader, withLetters } = require('../../metro/ready-patterns.cjs');

const root = path.resolve(__dirname, '../../..');
const lib = path.join(root, 'src/lib');
const place = path.join(lib, 'of-the-test.ts');
const ready = (source) => readyPatterns(source, place);
/** What the module's exports are when it is run. */
const exportsOf = (source) => {
  const module = { exports: {} };
  vm.runInThisContext(`(function (exports, module) {${ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText}\n})`)(module.exports, module);
  return module.exports;
};
/** `new RegExp` that is still run while the module loads. */
const leftAtTheStart = (source, file) => {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.ES2022, true); const found = [];
  const visit = (node, top) => {
    if (top && ts.isNewExpression(node) && node.expression.getText(tree) === 'RegExp') found.push(`${path.basename(file)}:${tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1}`);
    ts.forEachChild(node, (child) => visit(child, top && !ts.isFunctionLike(child) && !ts.isClassLike(child)));
  };
  visit(tree, true);
  return found;
};

test('a pattern put together from words stands written out, with its lines where they were', () => {
  const source = [
    "const WORDS = ['paid', 'betaald', 'оплачено'];",
    'export const PAID = new RegExp(',
    "  `(?<!\\\\p{L})(?:${WORDS.join('|')})`,",
    "  'iu',",
    ');',
    'export const after = 1;',
  ].join('\n');
  const made = ready(source);
  assert.doesNotMatch(made, /RegExp\(/);
  assert.match(made, /PAID = \/\(\?<!\[A-Z[^\]]+\]\)\(\?:paid\|betaald\|оплачено\)\/iu/);
  assert.equal(made.split('\n').length, source.split('\n').length);
  assert.equal(made.split('\n').indexOf('export const after = 1;'), 5);
  const { PAID } = exportsOf(made);
  assert.ok(PAID.test('Betaald: € 12,40')); assert.ok(!PAID.test('unpaid')); assert.ok(!PAID.test('неоплачено'));
});

test('lists and tables of patterns are written out whole, and what holds more than patterns keeps its shape', () => {
  const made = ready([
    "const any = (words: string[]) => new RegExp(words.join('|'), 'u');",
    "export const LIST = ['a', 'b'].map((word) => new RegExp(`^${word}$`));",
    "export const TABLE = Object.fromEntries([['de', any(['ja', 'nein'])], ['fr', any(['oui', 'non'])]]);",
    "export const SHAPES = [[any(['x', 'y']), (text: string) => text.length > 3], [any(['z'])]] as const;",
    "export const FROZEN = Object.freeze([any(['q'])]);",
  ].join('\n'));
  assert.match(made, /LIST = \[\/\^a\$\/, \/\^b\$\/\];/);
  assert.match(made, /TABLE = \{ "de": \/ja\|nein\/u, "fr": \/oui\|non\/u \};/);
  assert.match(made, /SHAPES = \[\[\/x\|y\/u, \(text: string\) => text\.length > 3\], \[\/z\/u\]\] as const;/);
  assert.match(made, /FROZEN = Object\.freeze\(\[\/q\/u\]\);/);
  assert.match(made, /const any = \(words: string\[\]\) => new RegExp\(words\.join\('\|'\), 'u'\);/, 'a pattern made inside a function is made when the function is called');
  assert.ok(Object.isFrozen(exportsOf(made).FROZEN));
});

test('a pattern with a memory of its own stays one and the same, and a list the module goes on filling stays unfilled', () => {
  const shared = ready("const each = new RegExp('x', 'g');\nconst same = (pattern: RegExp) => pattern;\nexport const first = each;\nexport const second = same(each);");
  const { first, second } = exportsOf(shared);
  assert.equal(first, second);
  const filled = exportsOf(ready("const list = ['a'].map((word) => new RegExp(word));\nlist.push(new RegExp('b'));\nexport const words = list.map(String);"));
  assert.deepEqual([...filled.words], ['/a/', '/b/']);
});

test('a module that needs the phone is left as it stands but for its letters', () => {
  const told = [];
  const made = readyPatterns("import { Platform } from 'react-native';\nexport const A = new RegExp(Platform.OS);\nexport const B = /\\p{L}+/u;", place, (why) => told.push(why));
  assert.match(made, /new RegExp\(Platform\.OS\)/);
  assert.match(made, /B = \/\[A-Z[^\]]+\]\+\/u/);
  assert.equal(told.length, 1);
});

test('letters within brackets: one set for all that stands there, a dash where it stood', () => {
  const together = rangesOf('L', 'M', 'N');
  assert.equal(withLetters("[\\p{L}\\p{M}'\\p{N}-]+", 'u'), `[${together}'-]+`);
  assert.equal(withLetters('[^\\p{L}\\d]', 'iu'), `[^${rangesOf('L')}\\d]`);
  assert.equal(withLetters('[-\\p{L}]\\[\\p{L}', 'u'), `[-${rangesOf('L')}]\\[[${rangesOf('L')}]`);
  assert.equal(withLetters('\\P{L}\\p{Nd}[\\p{N}.]', 'u'), `[^${rangesOf('L')}]\\p{Nd}[\\p{N}.]`, 'figures alone are the engine\'s own');
  assert.equal(withLetters('\\P{Lu}', 'iu'), '\\P{Lu}', 'where either case counts, "no capital" is not the same as "any but capitals"');
  assert.equal(withLetters('\\p{L}', ''), '\\p{L}', 'without the flag it is a p');
});

test('every letter, sign and figure of the scripts Wafra reads is told apart as the engine itself does', () => {
  // Beside what no message holds: signs of phonetics, of old books and holy texts, and scripts none of its languages is written in.
  const blocks = [[0x20, 0x2C1], [0x300, 0x36F], [0x384, 0x3E1], [0x3F0, 0x3F5], [0x400, 0x588], [0x589, 0x5F4], [0x600, 0x66D], [0x670, 0x6E4], [0x6F0, 0x6F9], [0x750, 0x7B0], [0x900, 0x93C], [0x93E, 0x94F], [0x951, 0x970], [0x972, 0x97F], [0x981, 0x9BC], [0x9BE, 0x9FB], [0xA00, 0xABC], [0xABE, 0xACF], [0xAE4, 0xAF1], [0xB01, 0xB3C], [0xB3E, 0xBCF], [0xBD1, 0xC3C], [0xC3E, 0xC57], [0xC64, 0xC6F], [0xC81, 0xCBC], [0xCBE, 0xCD6], [0xCE6, 0xCEF], [0xD05, 0xD3C], [0xD3E, 0xD4D], [0xD66, 0xDF3], [0xE01, 0xEDF], [0xF01, 0xF87], [0x1000, 0x104F], [0x1090, 0x1099], [0x10A0, 0x10FA], [0x10FC, 0x137C], [0x1780, 0x17DB], [0x17E0, 0x1884], [0x1C90, 0x1CBF], [0x1E00, 0x1FBC], [0x2000, 0x2070], [0x2074, 0x207E], [0x2080, 0x208E], [0x20A0, 0x20C0], [0x2103, 0x2106], [0x2116, 0x2118], [0x2120, 0x2123], [0x2190, 0x2BFF], [0x3000, 0x3030], [0x3036, 0x303A], [0x303D, 0x318E], [0x3200, 0x4DBF], [0x4E00, 0x9FFF], [0xAC00, 0xD7A3], [0xE000, 0xFAD9], [0xFB01, 0xFB1D], [0xFB1F, 0xFB28], [0xFE00, 0xFFEE], [0x1D7CE, 0x1D7FF], [0x1F000, 0x1FAFF], [0x20000, 0x2A6DF]];
  for (const names of [['L'], ['M'], ['Lu'], ['Ll'], ['Lo'], ['L', 'M'], ['L', 'N'], ['L', 'Nd'], ['L', 'M', 'N'], ['L', 'M', 'Nd']]) {
    const own = new RegExp(`^[${names.map((name) => `\\p{${name}}`).join('')}]$`, 'u'); const out = new RegExp(`^[${rangesOf(...names)}]$`, 'u'); const apart = [];
    for (const [from, to] of blocks) for (let code = from; code <= to; code += 1) {
      const character = String.fromCodePoint(code);
      if (!/\p{Cn}/u.test(character) && own.test(character) !== out.test(character)) apart.push(code.toString(16));
    }
    assert.deepEqual(apart, [], names.join('+'));
  }
  assert.ok(!new RegExp(`[${rangesOf('L')}]`, 'u').test('\uF8FF'), "Apple's sign comes right before Pay and is no letter");
});

test('the letters of every word the reader knows are letters in the bundle too', () => {
  const words = fs.readFileSync(path.join(lib, 'world-alert-data.generated.ts'), 'utf8');
  const out = new RegExp(`^[${rangesOf('L')}]$`, 'u'); const marks = new RegExp(`^[${rangesOf('M')}]$`, 'u');
  const apart = [...new Set(words)].filter((character) => /\p{L}/u.test(character) !== out.test(character) || /\p{M}/u.test(character) !== marks.test(character));
  assert.deepEqual(apart, []);
});

test('nearly nothing is left to be put together when the app starts', () => {
  const left = []; let changed = 0;
  for (const name of fs.readdirSync(lib)) {
    const file = path.join(lib, name);
    if (!isReaders(file)) continue;
    const source = fs.readFileSync(file, 'utf8'); const made = readyPatterns(source, file);
    if (made !== source) changed += 1;
    assert.equal(made.split('\n').length, source.split('\n').length, `${name}: its lines moved`);
    left.push(...leftAtTheStart(made, file));
  }
  assert.ok(changed > 60, `${changed} modules`);
  assert.ok(left.length <= 10, `still put together at every start: ${left.join(', ')}`);
});

test('the bundler works them out for a phone, and neither for the web nor while the app is being worked on', () => {
  const config = require('../../../metro.config.cjs');
  assert.equal(config.transformer.babelTransformerPath, path.join(root, 'scripts/metro/pattern-transformer.cjs'));
  const transformer = require(config.transformer.babelTransformerPath);
  const generate = require('@babel/generator').default;
  const src = "const WORDS = ['paid', 'pagado'];\nexport const PAID = new RegExp(`(?:${WORDS.join('|')})\\\\s\\\\p{Nd}`, 'iu');\n";
  const bundled = (platform, dev) => generate(transformer.transform({ src, filename: 'src/lib/of-the-test.ts', options: { projectRoot: root, platform, dev, type: 'module', enableBabelRuntime: true, customTransformOptions: { routerRoot: 'src/app' } } }).ast).code;
  for (const platform of ['android', 'ios']) assert.match(bundled(platform, false), /PAID = \/\(\?:paid\|pagado\)\\s\\p\{Nd\}\/iu;/, 'and the engine reads "any figure" itself');
  assert.match(bundled('android', true), /new RegExp\(/);
  assert.match(bundled('web', false), /new RegExp\(/);
  const elsewhere = generate(transformer.transform({ src, filename: 'src/components/of-the-test.ts', options: { projectRoot: root, platform: 'ios', dev: false, type: 'module', enableBabelRuntime: true, customTransformOptions: { routerRoot: 'src/app' } } }).ast).code;
  assert.match(elsewhere, /new RegExp\(/);
});

test('what an earlier bundle kept is only used as long as none of the reader\'s modules changed', () => {
  assert.match(stateOfReader(), /^[0-9a-f]{64}$/);
  assert.equal(stateOfReader(), stateOfReader());
  const transformer = require('../../metro/pattern-transformer.cjs'); const before = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production'; assert.ok(transformer.getCacheKey().endsWith(stateOfReader()));
    process.env.NODE_ENV = 'development'; assert.ok(transformer.getCacheKey().endsWith(stateOfReader()), 'whoever starts the bundler, a phone never gets the patterns of older words');
  } finally { if (before === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = before; }
});
