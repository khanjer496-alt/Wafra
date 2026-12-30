'use strict';
// One page title: the page's name beside its way back (docs/design/language-e.md,
// "Page titles"). Reads the screens themselves, so a new page cannot bring the
// second style back; each page's own suite draws it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '../../..');
const app = path.join(root, 'src/app');
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((item) => item.isDirectory()
  ? files(path.join(dir, item.name)) : item.name.endsWith('.tsx') ? [path.join(dir, item.name)] : []);

const parse = (file) => ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const visit = (node, seen) => { seen(node); ts.forEachChild(node, (child) => visit(child, seen)); };

/** The nav of every band page in a file: what each one has, and the words it is named with. */
function navs(file) {
  const source = parse(file);
  const named = new Map(), found = [];
  visit(source, (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) named.set(node.name.text, node.initializer);
  });
  /** One { property: expression } for each way the nav can turn out. */
  const shapes = (node) => {
    if (!node) return [];
    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) return shapes(node.expression);
    if (ts.isIdentifier(node)) return shapes(named.get(node.text));
    if (ts.isConditionalExpression(node)) return [...shapes(node.whenTrue), ...shapes(node.whenFalse)];
    if (!ts.isObjectLiteralExpression(node)) return [];
    return [Object.assign({}, ...node.properties.map((property) => ts.isSpreadAssignment(property)
      ? shapes(property.expression)[0] : { [property.name.getText(source)]: (property.initializer ?? property.name).getText(source) }))];
  };
  visit(source, (node) => {
    if (!(ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) || node.tagName.getText(source) !== 'BandScaffold') return;
    const nav = node.attributes.properties.find((item) => ts.isJsxAttribute(item) && item.name.getText(source) === 'nav');
    if (!nav) return;
    const all = shapes(nav.initializer.expression);
    assert.ok(all.length, `${path.relative(root, file)}: this test could not read its nav`);
    const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    found.push(...all.map((has) => ({ page: `${path.relative(app, file)}:${line}`, has })));
  });
  return found;
}

test('every page with a way back or a way to close is named beside it', () => {
  const leave = files(app).flatMap(navs).filter(({ has }) => has.back || has.close);
  assert.ok(leave.length > 25, `${leave.length} pages were read`);
  assert.deepEqual(leave.filter(({ has }) => !has.title || /\bundefined\b/.test(has.title)).map(({ page }) => page), []);
});

test('the name is not set again, larger, in the band under it', () => {
  // A headline there says what the page found or asks: "12 names to place".
  const twice = [];
  for (const file of files(app)) {
    const titles = new Set(navs(file).map(({ has }) => has.title).filter(Boolean));
    const source = parse(file);
    visit(source, (node) => {
      if (ts.isJsxElement(node) && /accessibilityRole="header"/.test(node.openingElement.getText(source)) &&
        node.children.some((child) => titles.has(child.getText(source).replace(/^\{|\}$/g, '')))) twice.push(path.relative(app, file));
    });
  }
  assert.deepEqual(twice, []);
});
