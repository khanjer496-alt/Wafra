'use strict';
// Android leaves a plain View that draws nothing out of the native tree. When such a view gets its fill later, React
// Native 0.83 makes it again from the changed props alone, so the round corners from its style sheet are gone. A View
// whose fill comes and goes has to stay in the tree: `collapsable={false}`, or anything else that keeps it there.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const SRC = path.resolve(__dirname, '../../../src');
// Props that make React Native keep the view (ViewShadowNode.cpp); a border width in its style does so too.
const KEEPS = new Set(['collapsable', 'testID', 'nativeID', 'accessible', 'pointerEvents', 'importantForAccessibility', 'accessibilityElementsHidden']);

function dropped(name, code) {
  const file = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const each = (node, visit) => { visit(node); ts.forEachChild(node, child => each(child, visit)); };
  const bordered = new Set();
  each(file, node => {
    if (ts.isPropertyAssignment(node) && ts.isObjectLiteralExpression(node.initializer)
      && node.initializer.properties.some(style => /^border\w*Width$/.test(style.name?.getText(file) ?? ''))) bordered.add(node.name.getText(file));
  });
  const found = [];
  each(file, node => {
    if (!(ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) || node.tagName.getText(file) !== 'View') return;
    const props = node.attributes.properties.filter(ts.isJsxAttribute);
    const style = props.find(prop => prop.name.getText(file) === 'style');
    if (!style || props.some(prop => KEEPS.has(prop.name.getText(file)))) return;
    let comesAndGoes = false, border = false;
    each(style, part => {
      if (ts.isPropertyAssignment(part) && part.name.getText(file) === 'backgroundColor'
        && /[?:]\s*(?:'transparent'|undefined)/.test(part.initializer.getText(file))) comesAndGoes = true;
      if (ts.isPropertyAccessExpression(part) && part.expression.getText(file) === 'styles' && bordered.has(part.name.text)) border = true;
    });
    if (comesAndGoes && !border) found.push(`${name}:${file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1}`);
  });
  return found;
}

test('the search knows the faulty form and the three ways out of it', () => {
  const sheet = 'const styles = StyleSheet.create({ pill: { borderRadius: 18 }, ring: { borderRadius: 18, borderWidth: 1 } });';
  const pill = (rest, name = 'pill') => `${sheet}\nconst a = <View ${rest} style={[styles.${name}, { backgroundColor: on ? fill : 'transparent' }]} />;`;
  assert.deepEqual(dropped('a.tsx', pill('')), ['a.tsx:2']);
  assert.deepEqual(dropped('a.tsx', pill('collapsable={false}')), []);
  assert.deepEqual(dropped('a.tsx', pill('testID="pill"')), []);
  assert.deepEqual(dropped('a.tsx', pill('', 'ring')), []);
  assert.deepEqual(dropped('a.tsx', `${sheet}\nconst a = <View style={[styles.pill, { backgroundColor: on ? fill : ground }]} />;`), []);
});

test('no plain view with a fill that comes and goes can lose its round corners on Android', () => {
  const files = fs.readdirSync(SRC, { recursive: true }).filter(file => file.endsWith('.tsx'));
  assert.ok(files.length > 100);
  assert.deepEqual(files.flatMap(file => dropped(file, fs.readFileSync(path.join(SRC, file), 'utf8'))), []);
});
