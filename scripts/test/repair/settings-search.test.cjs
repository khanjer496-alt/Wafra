'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkflowHarness, walk, text } = require('../workflows/workflow-harness.cjs');

const byId = (tree, name) => walk(tree).find(node => node.props?.testID === 'settings-' + name);

// Locate the query hook through a real input change. The Settings screen also
// owns permission states which should never be overwritten by search.
function search(options) {
  const initial = createWorkflowHarness(options);
  const screen = initial.renderScreen('settings');
  const input = byId(screen, 'search');
  assert.equal(input.props.inputMode, 'search');
  assert.equal(input.props.returnKeyType, 'search');
  const scaffold = byId(screen, 'screen').props;
  assert.equal(scaffold.keyboardAware, true);
  assert.equal(scaffold.scrollProps.keyboardShouldPersistTaps, 'handled');
  input.props.onChangeText('find');
  const [[event, slot, query]] = initial.events;
  assert.deepEqual([event, query], ['state', 'find']);
  return value => {
    const h = createWorkflowHarness({ ...options, states: { [slot]: value } });
    const tree = h.renderScreen('settings');
    assert.equal(byId(tree, 'search').props.value, value);
    assert.deepEqual(h.events, [], 'search cannot write preferences or open a route');
    return { tree, h, slot };
  };
}

for (const language of ['en', 'ar']) {
  test(`${language}: subscription searches find Pro without changing the offer wording`, () => {
    const find = search({ language, platform: 'android' });
    const queries = language === 'ar' ? ['اشتراك', 'تجر', 'تَجْرِبَة'] : ['subscription', 'tria', 'Trial'];
    for (const query of queries) {
      const { tree, h } = find(query);
      const card = byId(tree, 'pro-card');
      assert.ok(card, query);
      assert.doesNotMatch(text(card), /\btrial\b|تجربة/i);
      assert.doesNotMatch(card.props.accessibilityLabel, /\btrial\b|تجربة/i);
      card.props.onPress();
      assert.deepEqual(h.events.at(-1), ['route', '/pro']);
    }
  });

  test(`${language}: search filters actual settings and keeps native actions and disclosures intact`, () => {
    const find = search({ language, platform: 'android', theme: 'dark', state: { privateMode: false } });
    const { tree, h, slot } = find(language === 'ar' ? '  إحْصَائِيَّات  ' : '   AnALyTics  ');
    const row = byId(tree, 'usage-counts');
    assert.ok(row);
    assert.equal(walk(tree).filter(node => node.props?.accessibilityRole === 'switch').length, 1);
    assert.equal(byId(tree, 'pro-card'), undefined);
    assert.equal(byId(tree, 'privacy'), undefined);
    assert.equal(byId(tree, 'imports'), undefined);
    assert.ok(!text(row).includes(h.deps['@/lib/i18n'].t('usageCountsSettingBody')));
    byId(tree, 'search-clear').props.onPress();
    assert.deepEqual(h.events, [['state', slot, '']]);
    const data = find(language === 'ar' ? 'نسخة احتياطية' : 'backup');
    const dataButton = walk(byId(data.tree, 'data-and-help')).find(n => n.props?.onPress);
    dataButton.props.onPress();
    assert.deepEqual(data.h.events.at(-1), ['route', '/settings-data']);
  });

  test(`${language}: group names, dark mode and empty results work at large text`, () => {
    const find = search({ language, platform: 'ios', largeText: true });
    const { tree, h } = find(language === 'ar' ? 'الاشعارات' : 'notifications');
    assert.ok(text(tree).includes(h.deps['@/lib/i18n'].t('dailySummarySetting')));
    const theme = find(language === 'ar' ? 'داكن' : 'dark mode');
    const label = theme.h.deps['@/lib/settings-copy'].settingsCopy(language).theme;
    const control = walk(theme.tree).find(n => n.props?.accessibilityLabel?.startsWith(label) && n.props?.onPress);
    control.props.onPress();
    assert.equal(theme.h.events.at(-1)[2], 'appearance');
    const empty = find('definitely-no-match');
    const reset = walk(byId(empty.tree, 'search-empty')).find(n => n.props?.onPress);
    assert.ok(reset);
    reset.props.onPress();
    assert.deepEqual(empty.h.events, [['state', empty.slot, '']]);
    const all = find('   ');
    assert.ok(byId(all.tree, 'privacy'));
    assert.ok(byId(all.tree, 'imports'));
    assert.ok(!byId(all.tree, 'search-empty'));
    assert.ok(!byId(all.tree, 'complimentary-access'));
  });
}
