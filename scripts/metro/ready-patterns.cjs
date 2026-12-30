'use strict';
/**
 * The reader of bank messages puts hundreds of its patterns together from word lists: `new RegExp(WORDS.join('|'), 'iu')`. On a phone every
 * one of them costs its time each time the app starts, while a pattern that stands written out in the source costs nothing: the bundle holds
 * it ready. So they are worked out here, once, while the app is bundled (`pattern-transformer.cjs`), and the source goes on saying what they
 * are made of. A module is run as it stands; what it held in a pattern's place is then written there. Nothing inside a function is touched,
 * nor a module that needs the phone.
 *
 * "Any letter" is written out as well, in the scripts Wafra reads: the phone's engine otherwise carries, and walks through, some 650 ranges of
 * letters at each place it stands. `scripts/test/repair/ready-patterns.test.cjs` holds the two forms against each other.
 */
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '../..');
const SOURCE = path.join(ROOT, 'src');
const OPTIONS = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, isolatedModules: true };

// ── Any letter ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The scripts of the languages Wafra reads. */
const SCRIPTS = 'Latin Greek Cyrillic Armenian Hebrew Arabic Thaana Devanagari Bengali Gurmukhi Gujarati Oriya Tamil Telugu Kannada Malayalam Sinhala Thai Lao Tibetan Myanmar Georgian Hangul Ethiopic Khmer Mongolian Han Hiragana Katakana Bopomofo'.split(' ');
/** What stands in these scripts' tables but in no message: signs of phonetics, of old books and holy texts, letters of mathematics. */
const RARE = /[\u02C2-\u02FF\u0370-\u037D\u037F\u03F6\u066E\u066F\u06E5\u06E6\u06EE\u06EF\u06FA-\u06FF\u07B1\u0870-\u08FF\u093D\u0950\u0971\u0980\u09BD\u09FC\u0ABD\u0AD0-\u0AE3\u0AF9-\u0AFF\u0B3D\u0BD0\u0C3D\u0C58-\u0C63\u0C80\u0CBD\u0CDC-\u0CE3\u0CF1-\u0CF3\u0D04\u0D3D\u0D4E\u0D54-\u0D56\u0D58-\u0D63\u0F00\u0F88-\u0F8F\u1050-\u108F\u109A-\u109F\u10FB\u1380-\u1399\u17DC\u1885-\u18AA\u1CD0-\u1CFA\u1DC0-\u1DFF\u1FBD\u1FBF-\u1FC1\u1FCD-\u1FCF\u1FDD-\u1FDF\u1FED-\u1FEF\u1FFD\u1FFE\u2071\u207F\u2090-\u209C\u2102\u2107\u210A-\u2113\u2115\u2119-\u211D\u2124\u2126\u2128\u212A-\u212D\u212F-\u2139\u213C-\u213F\u2145-\u2149\u214E\u2183\u2184\u2E2F\u3031-\u3035\u303B\u303C\u31A0-\u31BF\u31F0-\u31FF\u4DC0-\u4DFF\uA640-\uABFF\uFB1E\uFB29\uFBB2-\uFBD2\uFD3E-\uFD4F\uFDC8-\uFDCF\u{10000}-\u{1D3FF}\u{1D7CC}\u{1D7CD}\u{1D800}-\u{1EFFF}]|(?!\p{L})[\u{1D400}-\u{1D7CB}]/u;
const IN_USE = new RegExp(`[${SCRIPTS.map((script) => `\\p{Script_Extensions=${script}}`).join('')}\\p{Script=Common}\\p{Script=Inherited}]`, 'u');
const NONE = /[\p{Cn}\p{Cs}]/u;
/** The makers' own signs: Apple's comes right before "Pay" and is no letter. */
const OWN_SIGN = /\p{Co}/u;
const LAST = 0x323AF;
const written = new Map();
/** The ranges of these properties together. Where no character stands that a message could hold, one range goes on into the next. */
const rangesOf = (...properties) => {
  const key = [...new Set(properties)].sort().join(' ');
  const kept = written.get(key);
  if (kept !== undefined) return kept;
  const has = new RegExp(`[${properties.map((property) => `\\p{${property}}`).join('')}]`, 'u');
  const ranges = [];
  for (let code = 0, open = false; code <= LAST; code += 1) {
    const character = String.fromCodePoint(code);
    if (!OWN_SIGN.test(character) && (NONE.test(character) || !IN_USE.test(character) || RARE.test(character))) continue;
    if (!has.test(character)) open = false;
    else if (open) ranges[ranges.length - 1][1] = code;
    else { ranges.push([code, code]); open = true; }
  }
  const show = (code) => String.fromCodePoint(code);
  const text = ranges.map(([from, to]) => (from === to ? show(from) : from + 1 === to ? show(from) + show(to) : `${show(from)}-${show(to)}`)).join('');
  written.set(key, text);
  return text;
};
const LETTERS = new Set(['L', 'Lu', 'Ll', 'Lo', 'M']);
const BESIDE_LETTERS = new Set([...LETTERS, 'N', 'Nd']);
const PROPERTY = /^\\([pP])\{(\w+)\}/;

/** The same pattern with "any letter" written out: `\p{L}` → `[A-Za-zª…]`, and within brackets the ranges of all that stands there together. */
function withLetters(pattern, flags) {
  if (!flags.includes('u')) return pattern;
  let out = '';
  for (let i = 0; i < pattern.length; i += 1) {
    if (pattern[i] === '\\') {
      const property = PROPERTY.exec(pattern.slice(i, i + 12));
      const all = property?.[0] ?? pattern.slice(i, i + 2);
      out += property && LETTERS.has(property[2]) && (property[1] === 'p' || !flags.includes('i')) ? `[${property[1] === 'P' ? '^' : ''}${rangesOf(property[2])}]` : all;
      i += all.length - 1;
    } else if (pattern[i] === '[') {
      const parts = []; const names = []; let end = i + 1;
      for (; pattern[end] !== ']'; end += 1) {
        const property = pattern[end] === '\\' ? PROPERTY.exec(pattern.slice(end, end + 12)) : null;
        const all = property?.[0] ?? pattern.slice(end, end + (pattern[end] === '\\' ? 2 : 1));
        if (property?.[1] === 'p' && BESIDE_LETTERS.has(property[2])) names.push(property[2]);
        parts.push(all);
        end += all.length - 1;
      }
      // All together where the first of them stood: what comes before and behind keeps its place, a dash above all.
      let ranges = names.some((name) => LETTERS.has(name)) ? rangesOf(...names) : null;
      if (ranges === null) out += pattern.slice(i, end + 1);
      else out += `[${parts.map((part) => { const property = PROPERTY.exec(part); if (property?.[1] !== 'p' || !BESIDE_LETTERS.has(property[2])) return part; const text = ranges; ranges = ''; return text; }).join('')}]`;
      i = end;
    } else out += pattern[i];
  }
  return out;
}

// ── A module, as it stands ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const fileOf = (name, from) => {
  const base = name.startsWith('@/') ? path.join(SOURCE, name.slice(2)) : name.startsWith('.') ? path.resolve(path.dirname(from), name) : null;
  if (base === null) return null;
  return [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')].find((file) => fs.existsSync(file) && fs.statSync(file).isFile()) ?? null;
};
const run = (source, file, keep) => {
  const { outputText } = ts.transpileModule(source, { fileName: file, compilerOptions: OPTIONS });
  const module = { exports: {} };
  const load = (name) => {
    const target = fileOf(name, file);
    if (target === null) throw new Error(`${name} is not of the reader's own`);
    return modules(target);
  };
  return { module, start: () => { vm.runInThisContext(`(function (exports, module, require, __keep) {${outputText}\n})`, { filename: file })(module.exports, module, load, keep); return module.exports; } };
};
const loaded = new Map();
const modules = (file) => {
  const known = loaded.get(file);
  if (known) { if (known.error) throw known.error; return known.module.exports; }
  if (file.endsWith('.json')) { const module = { exports: JSON.parse(fs.readFileSync(file, 'utf8')) }; loaded.set(file, { module }); return module.exports; }
  const started = run(fs.readFileSync(file, 'utf8'), file, (_, value) => value);
  loaded.set(file, started);
  try { return started.start(); } catch (error) { loaded.set(file, { error }); throw error; }
};

// ── What it held in a pattern's place ───────────────────────────────────────────────────────────────────────────────────────────────────────

const isPattern = (value) => Object.prototype.toString.call(value) === '[object RegExp]';
const isPlain = (value) => typeof value === 'object' && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const patternsIn = (value) => (isPattern(value) ? [value] : Array.isArray(value) ? value.flatMap(patternsIn) : isPlain(value) ? Object.values(value).flatMap(patternsIn) : []);
const outline = (value) => (isPattern(value) ? String(value) : Array.isArray(value) ? `[${value.map(outline)}]` : isPlain(value) ? `{${Object.entries(value).map(([name, held]) => `${name}:${outline(held)}`)}}` : typeof value === 'function' ? 'function' : JSON.stringify(value) ?? '');
/** The value written as source, or null when it holds anything but patterns, text and numbers. */
const writtenAs = (value) => {
  if (isPattern(value)) return value.lastIndex === 0 && value.flags.length === new Set(value.flags).size ? `/${withLetters(value.source, value.flags)}/${value.flags}` : null;
  if (value === null || value === undefined || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0))) return String(value);
  if (typeof value === 'string') return JSON.stringify(value).replace(/[\u2028\u2029]/g, (mark) => `\\u${mark.charCodeAt(0).toString(16)}`);
  if (Object.isFrozen(value) || (!Array.isArray(value) && !isPlain(value))) return null;
  const parts = Array.isArray(value) ? Array.from(value, writtenAs) : Object.entries(value).map(([name, held]) => { const text = writtenAs(held); return text === null ? null : `${JSON.stringify(name)}: ${text}`; });
  if (parts.includes(null)) return null;
  return Array.isArray(value) ? `[${parts.join(', ')}]` : `{ ${parts.join(', ')} }`;
};

/**
 * The source of a module of the reader's with its patterns worked out. Lines stay where they are. `left` tells why a module or a pattern was
 * left as it stands.
 */
function readyPatterns(source, file, left = () => {}) {
  if (!/\bRegExp\(|\\p\{/.test(source)) return source;
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.ES2022, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const places = []; const literals = [];
  const visit = (node, within, top) => {
    const literal = ts.isRegularExpressionLiteral(node);
    if (literal) literals.push(node);
    const place = top && (literal || ts.isCallExpression(node) || (ts.isNewExpression(node) && node.expression.getText(tree) === 'RegExp')) ? { node, literal, within, from: node.getStart(tree), to: node.end } : null;
    if (place) places.push(place);
    ts.forEachChild(node, (child) => visit(child, place ?? within, top && !ts.isFunctionLike(child) && !ts.isClassLike(child)));
  };
  visit(tree, null, true);
  const held = new Map(); const madeAt = new Map();
  const keep = (id, value) => {
    const patterns = patternsIn(value);
    // What was made elsewhere stays one and the same: this place only hands it on.
    const lent = patterns.some((pattern) => { const at = madeAt.get(pattern); if (at === undefined) madeAt.set(pattern, places[id]); return at !== undefined && (at.from < places[id].from || at.to > places[id].to); });
    held.set(id, held.has(id) || lent || !patterns.length ? { left: true } : { value, before: outline(value) });
    return value;
  };
  if (/\bRegExp\(/.test(source) && places.length) {
    // Outer first where two begin together, inner first where two end together.
    const marks = places.flatMap((place, id) => [{ at: place.from, order: id, text: `__keep(${id}, ` }, { at: place.to, order: -id - places.length, text: ')' }]).sort((a, b) => a.at - b.at || a.order - b.order);
    let told = ''; let at = 0;
    for (const mark of marks) { told += source.slice(at, mark.at) + mark.text; at = mark.at; }
    try { run(told + source.slice(at), file, keep).start(); } catch (error) { left(`${path.relative(ROOT, file)}: ${error.message}`); held.clear(); }
  }
  const edits = []; const done = new Set();
  places.forEach((place, id) => {
    const one = held.get(id);
    for (let outer = place.within; outer; outer = outer.within) if (done.has(outer)) return;
    if (!one || one.left || place.literal) return;
    // Not what the module went on working at after it was made.
    const text = outline(one.value) === one.before ? writtenAs(one.value) : null;
    if (text === null) { if (ts.isNewExpression(place.node)) left(`${path.relative(ROOT, file)}:${tree.getLineAndCharacterOfPosition(place.from).line + 1}: not written out`); return; }
    done.add(place);
    edits.push({ from: place.from, to: place.to, text: text + '\n'.repeat(source.slice(place.from, place.to).split('\n').length - 1) });
  });
  for (const node of literals) {
    const from = node.getStart(tree);
    if (edits.some((edit) => from >= edit.from && from < edit.to)) continue;
    const [, pattern, flags] = /^\/([\s\S]*)\/([a-z]*)$/.exec(node.text);
    const text = `/${withLetters(pattern, flags)}/${flags}`;
    if (text !== node.text) edits.push({ from, to: node.end, text });
  }
  edits.sort((a, b) => a.from - b.from);
  let out = ''; let at = 0;
  for (const edit of edits) { out += source.slice(at, edit.from) + edit.text; at = edit.to; }
  return out + source.slice(at);
}

/** Is this one of the modules it is for: Wafra's own logic, in TypeScript? */
const isReaders = (file) => path.dirname(file) === path.join(SOURCE, 'lib') && /\.ts$/.test(file) && !/\.d\.ts$/.test(file);

/** Changes whenever one of these modules does, or the way they are worked out. */
function stateOfReader() {
  const hash = createHash('sha256');
  const files = fs.readdirSync(path.join(SOURCE, 'lib')).filter((name) => /\.(?:ts|json)$/.test(name)).sort().map((name) => path.join(SOURCE, 'lib', name));
  for (const file of [__filename, path.join(__dirname, 'pattern-transformer.cjs'), ...files]) hash.update(path.basename(file)).update('\0').update(fs.readFileSync(file)).update('\0');
  return hash.digest('hex');
}

module.exports = { isReaders, rangesOf, readyPatterns, stateOfReader, withLetters };
