'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHarness, walk, text } = require('./reference-harness.cjs');

const flat = (style) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
const BANDS = { index: 'home', flow: 'spending', bills: 'bills', wallet: 'accounts' };

for (const theme of ['light', 'dark']) {
  for (const language of ['en', 'ar']) {
    test(`${theme} ${language}: each icon has a visible label and only the selected tab has a fill`, () => {
      const h = createHarness({ language, theme });
      const pill = h.deps['@/constants/theme'].TabPill[theme];
      const tree = h.tabTree('bills');
      const root = walk(tree).find((node) => node.type === 'GestureRoot');
      const bar = walk(tree).find((node) => node.type === 'View' && walk(node).includes(root) && flat(node.props.style).backgroundColor);
      assert.equal(flat(bar.props.style).backgroundColor, pill.bar, 'the floating bar is the ink pill');
      assert.equal(flat(bar.props.style).borderRadius, 32);
      // Android's gesture root draws a colour but no round corners: from 1.0.4 to 1.0.8 the pill was a box there.
      assert.deepEqual(Object.keys(flat(root.props.style)).filter(key => /background|border|elevation|shadow/i.test(key)), []);
      const sliders = walk(tree).filter(node => node.props?.testID === 'main-tab-slider');
      assert.equal(sliders.length, 1);
      const slider = sliders[0];
      assert.equal(slider.props.pointerEvents, 'none');
      assert.equal(slider.props.importantForAccessibility, 'no-hide-descendants');
      assert.equal(slider.props['aria-hidden'], true);
      const fill = flat(slider.props.style);
      assert.equal(fill.backgroundColor, pill.bills.fill);
      assert.equal(fill.transform[0].translateX, fill.width * (language === 'ar' ? -0.5 : 0.5));
      const activeLabels = walk(slider).filter(node => node.type === 'Text');
      assert.equal(activeLabels.length, 4);
      for (const name of ['index', 'flow', 'bills', 'wallet']) {
        const tab = walk(tree).find((node) => node.props?.testID === `main-tab-${name}`);
        const indicator = walk(tree).find((node) => node.props?.testID === `main-tab-${name}-indicator`);
        assert.ok(tab && indicator, name);
        const selected = name === 'bills';
        assert.equal(tab.props.accessibilityRole, 'tab');
        assert.equal(tab.props.accessibilityState.selected, selected);
        assert.equal(tab.props['aria-selected'], selected);
        assert.ok(tab.props.accessibilityLabel.length > 0, `${name} is always spoken`);
        const style = flat(indicator.props.style);
        assert.ok(style.minWidth >= 44 && style.minHeight >= 44, 'every target is at least 44pt');
        const icon = walk(indicator).find((node) => node.type === 'svg' || node.props?.name);
        assert.ok(icon, `${name} draws its icon`);
        assert.equal(style.flexDirection, 'column');
        assert.equal(text(indicator).trim(), tab.props.accessibilityLabel);
        const label = walk(indicator).find(node => node.type === 'Text');
        assert.equal(flat(label.props.style).color, pill.inactive);
        const overlay = activeLabels.find(node => text(node).trim() === tab.props.accessibilityLabel);
        assert.equal(flat(overlay.props.style).color, pill[BANDS[name]].text);
      }
    });
  }
}

test('at accessibility sizes all four labels stay visible and holding one enlarges the name', () => {
  const h = createHarness({ largeText: true });
  const tree = h.tabTree('home');
  const tabs = walk(tree).filter((node) => node.props?.accessibilityRole === 'tab');
  assert.equal(tabs.length, 4);
  for (const tab of tabs) {
    assert.equal(text(tab).trim(), tab.props.accessibilityLabel);
    assert.equal(typeof tab.props.onLongPress, 'function', 'hold to enlarge the name');
  }
  tabs[2].props.onLongPress();
  assert.ok(h.events.some((event) => event[0] === 'state' && event[2] === tabs[2].props.accessibilityLabel));
});

for (const language of ['en', 'ar']) for (const reducedMotion of [false, true]) {
  test(`${language}, reduced=${reducedMotion}: drag only opens the final tab and cancellation rolls back`, () => {
    const h = createHarness({ language, platform: 'android' });
    const animation = h.deps['react-native-reanimated'];
    const values = [], springs = [], changes = [];
    let prevented = true, ticks = 0;
    animation.useSharedValue = value => { const ref = { value }; values.push(ref); return ref; };
    animation.withSpring = target => { springs.push(target); return target; };
    h.deps['@/hooks/use-reduced-motion'].useMotionPreference = () => ({ ready: true, reducedMotion });
    h.deps['@/lib/haptics'].tapped = () => ticks++;
    const state = { index: 0, routes: ['index', 'flow', 'bills', 'wallet'].map(name => ({ name, key: name })) };
    const navigation = { emit: () => ({ defaultPrevented: prevented }), navigate: name => changes.push(name) };
    const tree = h.local('@/components/tab-bar').WafraTabBar({ state, navigation });
    const pan = walk(tree).find(n => n.type === 'GestureDetector').props.gesture;
    const slider = walk(tree).find(n => n.props?.testID === 'main-tab-slider');
    const width = flat(slider.props.style).width;
    const point = slot => ({ x: (language === 'ar' ? 3.5 - slot : slot + 0.5) * width, y: 22 });
    const [position, lift] = values;
    assert.equal(pan.limit, 1);
    pan.start(point(0));
    pan.move(point(1.25));
    assert.equal(position.value, reducedMotion ? 1 : 1.25);
    assert.equal(lift.value, reducedMotion ? 0 : 1);
    assert.deepEqual(changes, []);
    assert.equal(ticks, 1, 'the slide ticks on reaching a tab, not for the one it starts on');
    pan.move(point(1.3));
    assert.equal(ticks, 1, 'and is silent within one');
    pan.finish(point(1), true);
    assert.equal(position.value, 0, 'prevented navigation restores the current tab');
    prevented = false;
    for (const [end, success] of [[point(3), false], [{ ...point(3), y: -110 }, true], [point(0), true]]) {
      pan.start(point(0)); pan.move(point(2)); pan.finish(end, success);
      assert.equal(position.value, 0);
      assert.equal(lift.value, 0);
    }
    assert.deepEqual(changes, []);
    ticks = 0;
    pan.start(point(0)); pan.move(point(2)); pan.finish(point(2.9), true);
    assert.deepEqual(changes, ['wallet']);
    assert.equal(position.value, 3);
    assert.equal(ticks, 2, 'the tab passed, then the one opened');
    changes.length = 0; ticks = 0;
    const again = walk(h.local('@/components/tab-bar').WafraTabBar({ state, navigation })).find(n => n.type === 'GestureDetector').props.gesture;
    again.start(point(0)); again.move(point(1)); again.finish(point(1), true);
    assert.deepEqual(changes, ['flow']);
    assert.equal(ticks, 1, 'opening the tab it just ticked for does not tick again');
    assert.equal(springs.length === 0, reducedMotion);
  });
}

test('a press on the open tab is passed to its page, and opens, resets and ticks nothing', () => {
  const h = createHarness({ language: 'en', platform: 'android' });
  const told = [], changes = []; let ticks = 0;
  h.deps['@/lib/haptics'].tapped = () => ticks++;
  const state = { index: 1, routes: ['index', 'flow', 'bills', 'wallet'].map(name => ({ name, key: `key-${name}` })) };
  const navigation = { emit: event => { told.push(event); return { defaultPrevented: false }; }, navigate: (...to) => changes.push(to) };
  const tree = h.local('@/components/tab-bar').WafraTabBar({ state, navigation });
  const open = walk(tree).filter(n => n.props?.accessibilityRole === 'tab')[1];
  assert.equal(open.props.accessibilityState.selected, true);
  open.props.onPress();
  // BandScaffold listens for exactly this event and scrolls the page (band-foundation.test.cjs).
  assert.deepEqual(told.map(event => [event.type, event.target]), [['tabPress', 'key-flow']]);
  assert.deepEqual(changes, [], 'no navigation, so the page keeps its filters and its route');
  assert.equal(ticks, 0);
});

test('iOS leaves the way to the top to the page, so both platforms do the same and Reduce Motion is kept', () => {
  // The system bar's own effect always animates.
  const source = fs.readFileSync(path.resolve(__dirname, '../../../src/components/app-tabs-layout.ios.tsx'), 'utf8');
  const trigger = source.slice(source.indexOf('<NativeTabs.Trigger\n'), source.indexOf('listeners={{'));
  assert.match(trigger, /\n\s+disableScrollToTop\n/);
});

test('iOS keeps the native tab bar and tints each tab with its own colour', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../../../src/components/app-tabs-layout.ios.tsx'), 'utf8');
  assert.match(source, /from 'expo-router\/unstable-native-tabs'/);
  assert.match(source, /<NativeTabs\.Trigger\.Icon sf=\{tab\.sf\} selectedColor=\{bands\[tab\.band\]\.tabTint\} \/>/);
  assert.match(source, /<NativeTabs\.Trigger\.Label selectedStyle=\{\{ color: bands\[tab\.band\]\.tabTint \}\}>/);
  for (const [name, band] of Object.entries(BANDS)) assert.match(source, new RegExp(`name: '${name}', band: '${band}'`));
});
