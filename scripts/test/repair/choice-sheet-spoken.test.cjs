'use strict';
// A choice's own label replaces what is written in its row, so it has to say
// the explanation under it as well, above all why an option cannot be picked.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const { createHarness, walk } = require('./reference-harness.cjs');

test('a choice is spoken with its explanation, and without one it is only its name', () => {
  const h = createHarness();
  h.deps['@/components/ui/bottom-sheet'] = { BottomSheet: (p) => h.jsx('Sheet', p) };
  const { ChoiceSheet } = load(path.resolve(__dirname, '../../../src/components/ui/choice-sheet.tsx'), h.deps);
  const tree = ChoiceSheet({ visible: true, onClose() {}, title: 'Theme', value: 'system', onSelect() {}, options: [
    { value: 'system', label: 'System', detail: 'Follows the phone' },
    { value: 'dark', label: 'Dark' },
    { value: 'other', label: 'Saudi Arabia', detail: 'Your records are in AED', disabled: true },
  ] });
  const rows = walk(tree).filter((n) => n.type === 'Pressable');
  assert.deepEqual(rows.map((n) => n.props.accessibilityLabel),
    ['System. Follows the phone', 'Dark', 'Saudi Arabia. Your records are in AED']);
  assert.deepEqual(rows.map((n) => [n.props.accessibilityState.selected, n.props.accessibilityState.disabled]),
    [[true, false], [false, false], [false, true]]);
});
