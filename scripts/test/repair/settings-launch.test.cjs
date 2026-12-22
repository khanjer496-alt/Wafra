'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createWorkflowHarness, walk, text } = require('../workflows/workflow-harness.cjs');

for (const platform of ['ios', 'android']) for (const language of ['en', 'ar']) {
  test(`${platform}/${language}: there is no logo switch and locked-widget privacy starts on`, () => {
    const h = createWorkflowHarness({ platform, language, state: { privateMode: false } });
    const changes = [];
    h.deps['@/lib/store'].useStore().setPrivacyPreferences = async patch => changes.push(JSON.parse(JSON.stringify(patch)));
    const tree = h.renderScreen('settings');
    const row = id => walk(tree).find(node => node.props?.testID === id);
    const logo = row('settings-online-logos');
    const widgets = row('settings-hide-widget-amounts');
    const widgetSwitch = walk(widgets).find(node => node.props?.accessibilityRole === 'switch');
    assert.equal(widgetSwitch.props.accessibilityState.checked, true);
    assert.equal(logo, undefined, 'logos are on by default: no online-logo switch on either platform');
    assert.deepEqual(changes, [], 'reading Settings changes no privacy setting');
    widgetSwitch.props.onPress();
    assert.deepEqual(changes, [{ hideWidgetAmountsWhenLocked: false }]);
  });
}

for (const platform of ['ios', 'android']) for (const language of ['en', 'ar']) {
  test(`${platform}/${language}: reading a Settings explanation never flips its switch`, () => {
    const options = { platform, language, state: { privateMode: false, shareAlertFormatsV1: false, bestEffortAutoPost: true } };
    const h = createWorkflowHarness(options);
    const copy = h.deps['@/lib/settings-copy'].settingsCopy(language);
    const writes = [];
    const store = h.deps['@/lib/store'].useStore();
    store.setShareAlertFormats = async value => { writes.push(['share', value]); };
    store.setBestEffortAutoPost = async value => { writes.push(['auto', value]); };
    store.setShareUsageCounts = async value => { writes.push(['usage', value]); };
    store.setPrivacyPreferences = async patch => { writes.push(['widget', patch.hideWidgetAmountsWhenLocked]); };
    const t = h.deps['@/lib/i18n'].t;
    const tree = h.renderScreen('settings');
    const details = [
      [copy.autoAdd, copy.autoAddSummary, t('autoAddedSettingBody')],
      [copy.shareFormats, copy.shareFormatsSummary, copy.shareFormatsDetail],
      [t('usageCountsSettingTitle'), copy.usageSummary, t('usageCountsSettingBody')],
      [copy.widgetPrivacy, copy.widgetPrivacySummary, t('hideLockedWidgetAmountsDetail')],
    ];
    for (const [title, summary, body] of details) {
      const button = walk(tree).find(n => n.props?.accessibilityRole === 'button' && text(n).includes(summary));
      assert.ok(button && text(button).includes(title));
      assert.equal(button.props.accessibilityState.expanded, false);
      assert.ok(!text(tree).includes(body));
      button.props.onPress();
      const [kind, slot, open] = h.events.at(-1);
      assert.equal(kind, 'state');
      assert.equal(open, true);
      const next = createWorkflowHarness({ ...options, states: { [slot]: open } }).renderScreen('settings');
      assert.ok(text(next).includes(body));
      assert.deepEqual(writes, []);
    }
    for (const [title] of details) {
      const toggle = walk(tree).find(n => n.props?.accessibilityRole === 'switch' && n.props.accessibilityLabel === title);
      toggle.props.onPress();
    }
    assert.deepEqual(writes, [['auto', false], ['share', true], ['usage', false], ['widget', false]]);
  });

  test(`${platform}/${language}: privacy is built in, with no Private Mode toggle`, () => {
    const h = createWorkflowHarness({ platform, language, state: { privateMode: false } });
    const tree = h.renderScreen('settings');
    const t = h.deps['@/lib/i18n'].t;
    const toggles = walk(tree).filter(node => node.props?.accessibilityRole === 'switch');
    assert.ok(!toggles.some(node => node.props.accessibilityLabel === t('privateMode')));
    assert.ok(walk(tree).some(node => node.props?.onPress && node.props.accessibilityLabel?.startsWith(t('messagesPrivacy'))));
    assert.deepEqual(h.events, [], 'reading Settings never changes saved privacy choices');
  });
  test(`${platform}/${language}: capture recovery has an actual scroll target`, () => {
    const h = createWorkflowHarness({ platform, language, params: { section: 'imports' } });
    const tree = h.renderScreen('settings');
    // Design language E: the Capture group sits inside the sheet, under the
    // band, so the target is the band's measured end plus the group's offset.
    const scaffold = walk(tree).find(node => node.type === 'BandScaffold');
    const band = walk(tree).find(node => node.props?.testID === 'settings-band-body');
    const target = walk(tree).find(node => node.props?.testID === 'settings-imports');
    assert.ok(scaffold.props.scrollRef, 'the source screen can scroll its real scaffold');
    assert.equal(typeof band?.props?.onLayout, 'function');
    assert.equal(typeof target?.props?.onLayout, 'function');
    assert.equal(typeof scaffold.props.scrollProps.onContentSizeChange, 'function');
    assert.deepEqual(h.events, [], 'opening recovery must not change capture');
    const offsets = [];
    scaffold.props.scrollRef.current = { scrollTo: value => offsets.push(value) };
    target.props.onLayout({ nativeEvent: { layout: { y: 16 } } });
    assert.equal(offsets.length, 0, 'wait until the band has been measured');
    band.props.onLayout({ nativeEvent: { layout: { y: 60, height: 200 } } });
    assert.equal(offsets.length, 0, 'wait until content is large enough to reach the target');
    scaffold.props.scrollProps.onContentSizeChange(390, 1800);
    assert.equal(offsets.length, 1);
    const expected = h.deps['@/lib/settings-layout'].settingsSectionScrollY(260, 16);
    assert.equal(offsets[0].y, expected);
    assert.ok(offsets[0].y > 260, 'lands below the band, at the sheet');
    scaffold.props.scrollProps.onContentSizeChange(390, 1850);
    assert.equal(offsets.length, 1, 'later layout changes must not pull users back');
  });
}

test('legacy local-only preference remains until an explicit confirmation', async () => {
  const h = createWorkflowHarness({ params: { section: 'privacy' }, state: { privateMode: true } });
  const tree = h.renderScreen('settings');
  const t = h.deps['@/lib/i18n'].t;
  assert.ok(text(tree).includes(t('privacyLegacyTitle')));
  assert.ok(text(tree).includes(h.deps['@/lib/settings-copy'].settingsCopy('en').sharingPaused));
  const usage = walk(tree).find(node => node.props?.testID === 'settings-usage-counts');
  assert.ok(text(usage).includes(t('usageCountsPrivateModeNote')));
  const toggle = walk(usage).find(node => node.props?.accessibilityRole === 'switch');
  assert.equal(toggle.props.accessibilityState.disabled, true);
  assert.equal(toggle.props.accessibilityState.checked, false);
  assert.deepEqual(h.events, []);
  const button = walk(tree).find(node => node.props?.onPress && node.props.accessibilityLabel === t('privacyLegacyReview'));
  assert.ok(button);
  button.props.onPress();
  assert.ok(!h.events.some(event => event[0] === 'setPrivateMode'));
  const confirmation = h.events.find(event => event[0] === 'state' && event[2]?.onConfirm)?.[2];
  assert.ok(confirmation);
  assert.equal(confirmation.body, t('privacyResumeBody'));
  confirmation.onConfirm();
  await Promise.resolve();
  assert.deepEqual(h.events.filter(event => event[0] === 'setPrivateMode'), [['setPrivateMode', false]]);
  assert.ok(!h.events.some(event => event[0] === 'unpairDevice'), 'resuming does not change existing relay enrollment');
});
