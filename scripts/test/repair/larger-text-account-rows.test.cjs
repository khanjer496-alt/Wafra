'use strict';
// Accounts at a larger text size: a bank's name beside its figure had room for
// a few letters a line and was cut. The figure goes under the name before that.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const { createHarness, walk } = require('./reference-harness.cjs');

const root = path.resolve(__dirname, '../../..');
const flat = (style) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));

/** The shipped rule on a phone of this width (in points) at this text size. */
const roomOn = (width, fontScale) => load(path.join(root, 'src/hooks/use-large-text-layout.ts'), {
  'react-native': { useWindowDimensions: () => ({ width, fontScale }) },
}).useLargeTextLayout;

function firstRow(width, fontScale) {
  const h = createHarness();
  h.deps['@/hooks/use-large-text-layout'] = { useLargeTextLayout: roomOn(width, fontScale) };
  const { AccountGroups } = h.local('@/components/wallet/account-groups');
  const account = { id: 'a', name: 'North Coast Community Savings Bank', kind: 'bank', openingFils: 0, color: '#166CA2' };
  const tree = AccountGroups({
    rows: [{ account, kind: 'account', figureFils: 5284575, figureCaption: '', status: 'Updated today', statusTone: 'ok', spoken: '' }],
    onOpen() {}, onManage() {}, palette: h.deps['@/constants/theme'].BandPalettes.light.accounts ?? {},
  });
  const name = walk(tree).find((node) => node.props?.children === account.name);
  const line = walk(tree).find((node) => [node.props?.children].flat().includes(name));
  return { name: name.props, line: flat(line.props.style) };
}

test('the name and the figure share a line at the usual text size', () => {
  for (const [width, fontScale] of [[320, 1], [360, 1], [360, 1.15], [393, 1], [411, 1.3], [440, 1.35]]) {
    const { name, line } = firstRow(width, fontScale);
    assert.equal(line.flexDirection, 'row', `${width} pt at ${fontScale}`);
    assert.equal(name.numberOfLines, 3);
  }
});

test('with less room than that the figure goes under the name, which is then never cut', () => {
  for (const [width, fontScale] of [[320, 1.15], [360, 1.3], [393, 1.35], [411, 1.5], [411, 2]]) {
    const { name, line } = firstRow(width, fontScale);
    assert.equal(line.flexDirection, 'column', `${width} pt at ${fontScale}`);
    assert.equal(name.numberOfLines, undefined);
  }
});
