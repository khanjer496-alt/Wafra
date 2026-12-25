'use strict';
// "Alert me on every charge" as Settings draws it: on only when the shared
// switch says the alert can arrive, with the phone's refusal in plain words.
// The switch itself is covered by payment-alert-switch.test.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createWorkflowHarness, walk, text } = require('../workflows/workflow-harness.cjs');

/** Settings with the alert switch in one state; Android with a working bank source. */
function settings({ platform, language = 'en', alerts, states = {} }) {
  const h = createWorkflowHarness({ platform, language, states });
  const asked = [];
  h.deps['@/hooks/use-payment-alert-switch'] = {
    usePaymentAlertSwitch: () => ({ available: true, value: false, busy: false, reason: null,
      setEnabled: async (enabled) => { asked.push(enabled); }, ...alerts }),
  };
  if (platform === 'android') {
    h.deps['../../modules/sms-reader'] = { __esModule: true, default: { setInstantAlerts() {}, getInstantAlerts: () => true } };
    // Incoming texts are allowed; that step comes before the switch.
    h.deps['@/lib/auto-import'].requestSmsDeliveryPermission = async () => true;
  }
  const tree = h.renderScreen('settings');
  const t = h.deps['@/lib/i18n'].t;
  const toggle = walk(tree).find((node) => node.props?.accessibilityRole === 'switch' && node.props.accessibilityLabel === t('alertEveryCharge'));
  return { toggle, asked, t, shows: (line) => text(tree).includes(line) };
}
/** The state slot that holds "this phone may read bank texts", found by what it changes on screen. */
function smsReadySlot() {
  for (let slot = 0; slot < 80; slot += 1) {
    try {
      const row = settings({ platform: 'android', states: { [slot]: true } });
      if (row.toggle && !row.shows(row.t('instantAlertsNeedBankSource'))) return slot;
    } catch { /* That slot holds something else. */ }
  }
  assert.fail('no state makes the bank source ready');
}

for (const language of ['en', 'ar']) for (const platform of ['ios', 'android']) {
  test(`${platform}/${language}: the alert row is on only when alerts can arrive, and says when the phone holds them back`, () => {
    const states = platform === 'android' ? { [smsReadySlot()]: true } : {};
    const on = settings({ platform, language, states, alerts: { value: true } });
    assert.equal(on.toggle.props.accessibilityState.checked, true);
    assert.ok(on.shows(on.t('instantAlertsOn')));
    const notNow = settings({ platform, language, states, alerts: { value: false } });
    assert.equal(notNow.toggle.props.accessibilityState.checked, false);
    assert.ok(notNow.shows(notNow.t('instantAlertsOff')) && !notNow.shows(notNow.t('instantAlertsOn')));
    const reason = notNow.t('paymentAlertsOffInPhone');
    const refused = settings({ platform, language, states, alerts: { value: false, reason } });
    assert.equal(refused.toggle.props.accessibilityState.checked, false);
    assert.ok(refused.shows(reason) && !refused.shows(refused.t('instantAlertsOff')));
  });
}

test('turning the row on or off goes through the shared switch', async () => {
  for (const platform of ['ios', 'android']) for (const value of [false, true]) {
    const states = platform === 'android' ? { [smsReadySlot()]: true } : {};
    const row = settings({ platform, states, alerts: { value } });
    row.toggle.props.onPress();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(row.asked, [!value], `${platform}, from ${value ? 'on' : 'off'}`);
  }
});

test('an iPhone whose switch is not known yet shows no alert row', () => {
  assert.equal(settings({ platform: 'ios', alerts: { available: false } }).toggle, undefined);
});
