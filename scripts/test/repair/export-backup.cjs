'use strict';
// The shipping exportBackup callback, lifted out of StoreProvider: the file a
// person saves, for tests that restore it on another phone.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');

const STORE = path.resolve(__dirname, '../../../src/lib/store.tsx');
const { applyInboxCatchUp, displacedFromReview } = require('../build/inbox-catch-up.js');
const { emptyAlertReviewTray } = require('../build/alert-review-tray.js');
let source;

module.exports = function exportBackup(state) {
  source ??= ts.createSourceFile(STORE, fs.readFileSync(STORE, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let body;
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'exportBackup') body = node.initializer.arguments[0];
    ts.forEachChild(node, visit);
  };
  visit(source);
  assert.ok(body, 'exportBackup found in store.tsx');
  return vm.runInNewContext(ts.transpileModule(`(${body.getText(source)})`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, { authoritativeState: { current: state }, applyInboxCatchUp, displacedFromReview, emptyAlertReviewTray })();
};
