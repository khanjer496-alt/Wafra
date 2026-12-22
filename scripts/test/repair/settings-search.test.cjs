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
    assert.ok(byId(tree, 'product-activity'));
    assert.equal(walk(tree).filter(node => node.props?.accessibilityRole === 'switch').length, 2);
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

  test(`${language}: Superwall is searchable separately from anonymous counts and hidden on web`, () => {
    const { tree, h } = search({ language, platform: 'ios', largeText: true, state: { privateMode: false } })('superwall');
    const row = byId(tree, 'product-activity');
    const copy = h.deps['@/lib/settings-copy'].settingsCopy(language);
    assert.ok(text(row).includes(copy.productActivitySummary));
    assert.ok(!text(row).includes(copy.productActivityDetail));
    assert.ok(!byId(tree, 'usage-counts'));
    const details = walk(row).find(node => node.props?.accessibilityRole === 'button');
    details.props.onPress();
    assert.equal(h.events.length, 1);
    assert.equal(h.events[0][2], true, 'reading the disclosure does not request consent');
    const web = search({ language, platform: 'web' })('superwall');
    assert.ok(byId(web.tree, 'search-empty'));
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

function activitySettings(options, save) {
  const h = createWorkflowHarness(options);
  h.deps['@/lib/store'].useStore().setShareProductActivity = save;
  const tree = h.renderScreen('settings');
  const row = byId(tree, 'product-activity');
  const toggle = walk(row).find(node => node.props?.accessibilityRole === 'switch');
  return { h, tree, toggle: toggle.props, copy: h.deps['@/lib/settings-copy'].settingsCopy(options.language) };
}

for (const platform of ['android', 'ios']) for (const language of ['en', 'ar']) {
  test(`${platform}/${language}: app activity requires confirmation and turns off immediately`, () => {
    const options = { platform, language, state: { privateMode: false, shareUsageCounts: true } };
    const writes = [];
    const save = async enabled => { writes.push(enabled); };
    const { h, toggle, copy } = activitySettings(options, save);
    assert.equal(toggle.accessibilityLabel, copy.productActivity);
    assert.equal(toggle.accessibilityState.checked, false);
    toggle.onPress();
    const [[event, slot, pending]] = h.events;
    assert.equal(event, 'state');
    assert.equal(pending.question, copy.productActivityQuestion);
    assert.equal(pending.confirmLabel, copy.productActivityAllow);
    assert.equal(pending.body, copy.productActivityDetail);
    assert.match(pending.body, /Superwall.*SDK/);
    assert.match(pending.body, language === 'ar' ? /معاملاتك البنكية/ : /account transactions/);
    const sheet = activitySettings({ ...options, states: { [slot]: pending } }, save);
    const dialog = walk(sheet.tree).find(node => node.props?.name === 'ConfirmSheet');
    dialog.props.onClose();
    assert.deepEqual(sheet.h.events, [['state', slot, null]]);
    assert.deepEqual(writes, [], 'dismissing the sheet gives no consent');
    toggle.onPress();
    h.events.at(-1)[2].onConfirm();
    assert.deepEqual(writes, [true]);
    const enabled = activitySettings({ ...options, state: { shareUsageCounts: false, shareProductActivity: true, privateMode: false } }, save);
    assert.equal(enabled.toggle.accessibilityState.checked, true);
    enabled.toggle.onPress();
    assert.deepEqual(writes, [true, false]);
    assert.deepEqual(enabled.h.events, []);
  });
}

test('Private Mode disables app activity and blocks consent from an already open sheet', () => {
  const save = () => assert.fail('must not save in Private Mode');
  const paused = activitySettings({ platform: 'android', state: { privateMode: true, shareProductActivity: true } }, save);
  assert.equal(paused.toggle.accessibilityState.checked, false);
  assert.equal(paused.toggle.accessibilityState.disabled, true);
  paused.toggle.onPress();
  assert.deepEqual(paused.h.events, []);
  const { h, toggle } = activitySettings({ platform: 'ios', state: { privateMode: false } }, save);
  toggle.onPress();
  h.state.privateMode = true;
  h.events.at(-1)[2].onConfirm();
});

test('a failed activity preference write alerts the user without changing the saved value', async () => {
  for (const initial of [true, false]) {
    const { h, toggle, copy } = activitySettings({ platform: 'ios', language: 'en', state: { privateMode: false, shareProductActivity: initial } },
      async () => { throw new Error('storage unavailable'); });
    const alerts = [];
    h.deps['react-native'].Alert.alert = (...args) => alerts.push(args);
    toggle.onPress();
    if (!initial) h.events.at(-1)[2].onConfirm();
    await Promise.resolve();
    assert.deepEqual(alerts, [[copy.productActivity, initial ? copy.productActivitySaveFailed : h.deps['@/lib/i18n'].t('privacyPreferenceFailed')]]);
    assert.equal(h.state.shareProductActivity, initial);
  }
});
