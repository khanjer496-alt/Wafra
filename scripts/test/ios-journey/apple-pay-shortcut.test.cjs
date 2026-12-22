'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const api = import('../../build-ios-apple-pay-shortcut.mjs');
const setupId = 'app.wafra.ios.RecordWafraApplePaySetupProofIntent';
const captureId = 'app.wafra.ios.CaptureWafraApplePayIntent';

// Model only graph control flow and Apple's metadata-backed properties.
// A real Transaction trigger passing its object through Run Shortcut remains
// a physical-device test; this interpreter cannot qualify that handoff.
function trace(graph, input) {
  const effects = []; let active = true;
  const read = token => {
    assert.equal(token.WFSerializationType, 'WFTextTokenString');
    assert.equal(token.Value.string, '\ufffc');
    assert.deepEqual(Object.keys(token.Value.attachmentsByRange), ['{0, 1}']);
    const value = token.Value.attachmentsByRange['{0, 1}'];
    assert.equal(value.Type, 'ExtensionInput');
    assert.deepEqual(value.Aggrandizements[0], {
      Type: 'WFCoercionVariableAggrandizement', CoercionItemClass: 'WFWalletTransactionContentItem',
    });
    assert.equal(value.Aggrandizements.length, 2, 'no string/number conversion of the currency amount');
    const property = value.Aggrandizements[1];
    assert.equal(property.Type, 'WFPropertyVariableAggrandizement');
    if (input?.kind !== 'wallet-transaction') throw new Error('cannot coerce input to Wallet Transaction');
    return property.PropertyName === 'Amount' ? input.amount
      : property.PropertyName === 'Merchant' ? input.merchant
        : property.PropertyName === 'Card or Pass' ? input.cardOrPass : assert.fail('unapproved property');
  };
  for (const action of graph.WFWorkflowActions) {
    const p = action.WFWorkflowActionParameters, id = action.WFWorkflowActionIdentifier;
    if (id === 'is.workflow.actions.conditional') {
      if (p.WFControlFlowMode === 2) { active = true; continue; }
      assert.equal(p.WFCondition, 101);
      assert.deepEqual(p.WFInput, { Type: 'Variable', Variable: {
        Value: { Type: 'ExtensionInput' }, WFSerializationType: 'WFTextTokenAttachment',
      } });
      active = input == null || input === '' || (Array.isArray(input) && input.length === 0);
    } else if (active) {
      if (id === setupId) {
        assert.deepEqual(Object.keys(p).sort(), ['AppIntentDescriptor', 'UUID']);
        effects.push({ action: 'setup-proof' });
      } else if (id === captureId) {
        // Keys a v1 copy without the binding omits stay absent, not empty.
        const effect = { action: 'capture', amount: read(p.amount), merchant: read(p.merchant) };
        if (p.cardOrPass) effect.cardOrPass = read(p.cardOrPass);
        effects.push(effect);
      }
      else if (id === 'is.workflow.actions.exit') { effects.push({ action: 'stop' }); break; }
      else assert.fail(`unapproved action ${id}`);
    }
  }
  return effects;
}

test('manual no-input checks record proof without money or a Wallet lookup', async () => {
  const a = await api, graph = a.buildApplePayShortcut();
  for (const empty of [undefined, null, '', []]) assert.deepEqual(trace(graph, empty),
    [{ action: 'setup-proof' }, { action: 'stop' }]);
});

test('Wallet amount is passed as a typed currency object without decimal conversion or locale-dependent type labels', async () => {
  const a = await api, graph = a.buildApplePayShortcut();
  for (const [merchant, currency, decimal] of [
    ['Shop', 'USD', '10.50'], ['متجر', 'KWD', '0.001'], ['Café', 'JPY', '1250'],
  ]) {
    const amount = { currencyCode: currency, decimal };
    const effects = trace(graph, { kind: 'wallet-transaction', amount, merchant, cardOrPass: 'Visa' });
    assert.deepEqual(effects, [{ action: 'capture', amount, merchant, cardOrPass: 'Visa' }, { action: 'stop' }]);
    assert.equal(effects[0].amount, amount, 'preserve the typed object, not a formatted/stringified monetary value');
  }
  assert.doesNotMatch(JSON.stringify(graph), /getitemtype|WFConditionalActionString|formatnumber|calculate|WFNumberContentItem|WFStringContentItem/);
});

test('missing amount or merchant remains absent and foreign input is not treated as a transaction', async () => {
  const a = await api, graph = a.buildApplePayShortcut();
  assert.deepEqual(trace(graph, { kind: 'wallet-transaction' }),
    [{ action: 'capture', amount: undefined, merchant: undefined, cardOrPass: undefined }, { action: 'stop' }]);
  for (const input of ['10 USD', { amount: 10 }, 'WAFRA_SETUP_CHECK_V1'])
    assert.throws(() => trace(graph, input), /cannot coerce/);
});

test('Card or Pass is bound only to the optional observe-only parameter, after Amount and Merchant', async () => {
  const a = await api, graph = a.buildApplePayShortcut();
  const p = graph.WFWorkflowActions[4].WFWorkflowActionParameters;
  const names = ['amount', 'merchant', 'cardOrPass'].map(key =>
    p[key].Value.attachmentsByRange['{0, 1}'].Aggrandizements[1].PropertyName);
  assert.deepEqual(names, ['Amount', 'Merchant', 'Card or Pass']);
  // The card text reaches only the native capture action; no other action reads Shortcut Input.
  assert.equal((JSON.stringify(graph).match(/Card or Pass/g) ?? []).length, 1);
  // A v1 copy installed before the binding (no cardOrPass key) still captures amount and merchant.
  const legacy = a.buildApplePayShortcut();
  delete legacy.WFWorkflowActions[4].WFWorkflowActionParameters.cardOrPass;
  assert.throws(() => a.verifyApplePayShortcutGraph(legacy), /dataflow changed/);
  const amount = { currencyCode: 'AED', decimal: '12.00' };
  assert.deepEqual(trace(legacy, { kind: 'wallet-transaction', amount, merchant: 'Shop', cardOrPass: 'Visa' }),
    [{ action: 'capture', amount, merchant: 'Shop' }, { action: 'stop' }]);
});

test('metadata pins exact native intents and allowed properties without card number, date, status or financial identifiers', async () => {
  const a = await api, graph = a.buildApplePayShortcut();
  assert.equal(a.IOS_APPLE_PAY_SHORTCUT_NAME, 'Wafra Apple Pay v1');
  assert.equal(graph.WFWorkflowName, a.IOS_APPLE_PAY_SHORTCUT_NAME);
  assert.equal(graph.WFWorkflowActions.length, 6);
  assert.equal(a.verifyApplePayShortcutGraph(graph), true);
  assert.deepEqual(graph.WFWorkflowInputContentItemClasses, ['WFWalletTransactionContentItem']);
  assert.equal(graph.WFWorkflowHasOutputFallback, false);
  assert.deepEqual(graph.WFWorkflowOutputContentItemClasses, []);
  assert.deepEqual(graph.WFWorkflowImportQuestions, []);
  assert.deepEqual(graph.WFWorkflowTypes, ['WFWorkflowTypeShowInSearch']);
  const ids = graph.WFWorkflowActions.map(a => a.WFWorkflowActionParameters.UUID);
  assert.equal(new Set(ids).size, ids.length);
  const branch = graph.WFWorkflowActions.filter(a => a.WFWorkflowActionIdentifier === 'is.workflow.actions.conditional');
  assert.equal(branch.length, 2);
  assert.equal(branch[0].WFWorkflowActionParameters.GroupingIdentifier, branch[1].WFWorkflowActionParameters.GroupingIdentifier);
  assert.deepEqual(branch.map(a => a.WFWorkflowActionParameters.WFControlFlowMode), [0, 2]);
  for (const [index, name] of [[1, 'RecordWafraApplePaySetupProofIntent'], [4, 'CaptureWafraApplePayIntent']]) {
    assert.deepEqual(graph.WFWorkflowActions[index].WFWorkflowActionParameters.AppIntentDescriptor, {
      TeamIdentifier: 'UV7YN4GQ66', BundleIdentifier: 'app.wafra.ios', Name: 'Wafra', AppIntentIdentifier: name,
    });
  }
  assert.deepEqual(Object.keys(graph.WFWorkflowActions[4].WFWorkflowActionParameters).sort(), ['AppIntentDescriptor', 'UUID', 'amount', 'cardOrPass', 'merchant']);
  const json = JSON.stringify(graph);
  assert.doesNotMatch(json, /https?:|downloadurl|clipboard|savefile|sendmessage|sendemail|notification|MobileSMS|WalletTransactionTrigger|Card Number|Payment Method|Currency Code|Currency Amount|"PropertyName":"(?:Date|Status|Identifier)"/i);
});

test('verification rejects altered native targets, scalar bindings, control flow and hidden external actions', async () => {
  const a = await api;
  for (const mutate of [
    graph => { graph.WFWorkflowActions[1].WFWorkflowActionIdentifier = captureId; },
    graph => { graph.WFWorkflowActions[4].WFWorkflowActionParameters.amount = '0'; },
    graph => { graph.WFWorkflowActions[4].WFWorkflowActionParameters.cardOrPass.Value.attachmentsByRange['{0, 1}'].Aggrandizements[1].PropertyName = 'Name'; },
    graph => { delete graph.WFWorkflowActions[4].WFWorkflowActionParameters.cardOrPass; },
    graph => { graph.WFWorkflowActions[4].WFWorkflowActionParameters.AppIntentDescriptor.BundleIdentifier = 'other.app'; },
    graph => { graph.WFWorkflowActions[0].WFWorkflowActionParameters.WFCondition = 100; },
    graph => { graph.WFWorkflowActions.push({ WFWorkflowActionIdentifier: 'is.workflow.actions.openurl', WFWorkflowActionParameters: { WFURLActionURL: 'https://example.com' } }); },
  ]) {
    const graph = a.buildApplePayShortcut(); mutate(graph);
    assert.throws(() => a.verifyApplePayShortcutGraph(graph));
  }
  for (const input of [null, [], {}, { WFWorkflowActions: [] }]) assert.throws(() => a.verifyApplePayShortcutGraph(input));
});

// iOS 27 one-switch graph. The signed v2 file Apple serves for this graph is
// bundled: its bytes are pinned in rebuilt-shortcut-bundles.test.cjs, and the
// release check (one-switch-capture.test.cjs) compares Apple's published copy
// with this generator.
test('Wafra Apple Pay v2 is v1 plus exactly one any-card Wallet trigger', async () => {
  const { buildApplePayShortcut, buildApplePayV2Shortcut, verifyApplePayV2ShortcutGraph, IOS_APPLE_PAY_V2_SHORTCUT_NAME } = await api;
  const v1 = buildApplePayShortcut();
  const v2 = buildApplePayV2Shortcut();
  assert.equal(IOS_APPLE_PAY_V2_SHORTCUT_NAME, 'Wafra Apple Pay v2');
  assert.equal(v2.WFWorkflowName, 'Wafra Apple Pay v2');
  assert.deepEqual(v2.WFWorkflowActions, v1.WFWorkflowActions, 'the device-run v1 actions are unchanged');
  assert.equal(v1.WFWorkflowTriggers, undefined, 'v1 stays a plain Shortcut for iOS 17-26');
  assert.deepEqual(v2.WFWorkflowTriggers.map(({ WFTriggerUUID: _uuid, ...rest }) => rest),
    [{ WFTriggerIdentifier: 'WFWalletTransactionTrigger', WFTriggerSerializedParameters: {} }],
    'empty parameters are "When Any Card is tapped"');
  const [trigger] = v2.WFWorkflowTriggers;
  // Apple rewrites the trigger UUID on the phone; everything else is fixed.
  assert.equal(verifyApplePayV2ShortcutGraph({ ...v2, WFWorkflowTriggers: [{ ...trigger, WFTriggerUUID: '19BBBA7A-4110-46E3-844D-D7A107EEB6BA' }] }), true);
  for (const triggers of [
    [],
    [trigger, { WFTriggerIdentifier: 'WFMessageTrigger', WFTriggerSerializedParameters: {}, WFTriggerUUID: 'x' }],
    [{ ...trigger, WFTriggerSerializedParameters: { SelectedCards: ['Visa'] } }],
  ]) {
    assert.throws(() => verifyApplePayV2ShortcutGraph({ ...v2, WFWorkflowTriggers: triggers }), /automation trigger changed/);
  }
  assert.throws(() => verifyApplePayV2ShortcutGraph({ ...v2, WFWorkflowName: 'Wafra Apple Pay v1' }), /name changed/);
  assert.throws(() => verifyApplePayV2ShortcutGraph({ ...v2, WFWorkflowActions: v2.WFWorkflowActions.slice(0, -1) }),
    /metadata, semantic graph or dataflow changed/);
});

test('the app, the generator, the native bridge and the bundled files agree on both Apple Pay Shortcut names', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { createHash } = require('node:crypto');
  const load = require('../repair/load-typescript.cjs');
  const root = path.resolve(__dirname, '../../..');
  const a = await api;
  // The app runs the check, and accepts the file, by these exact names.
  const app = load(path.join(root, 'src/lib/ios-apple-pay-setup.ts'),
    { './ios-capture-health': load(path.join(root, 'src/lib/ios-capture-health.ts')) }, { URL });
  assert.equal(app.IOS_APPLE_PAY_SHORTCUT_NAME, a.IOS_APPLE_PAY_SHORTCUT_NAME);
  assert.equal(app.IOS_APPLE_PAY_ONE_SWITCH_SHORTCUT_NAME, a.IOS_APPLE_PAY_V2_SHORTCUT_NAME);
  assert.equal(a.buildApplePayShortcut().WFWorkflowName, a.IOS_APPLE_PAY_SHORTCUT_NAME);
  assert.equal(a.buildApplePayV2Shortcut().WFWorkflowName, a.IOS_APPLE_PAY_V2_SHORTCUT_NAME);

  const swift = fs.readFileSync(path.join(root, 'modules/wafra-live-capture/ios/WafraLiveCaptureModule.swift'), 'utf8');
  const bridge = name => swift.split(/\n    (?=AsyncFunction\()/).find(block => block.startsWith(`AsyncFunction("${name}")`));
  const files = [];
  for (const [fn, name] of [['getApplePayShortcutURL', a.IOS_APPLE_PAY_SHORTCUT_NAME], ['getOneSwitchApplePayShortcutURL', a.IOS_APPLE_PAY_V2_SHORTCUT_NAME]]) {
    const block = bridge(fn);
    assert.ok(block, `${fn} is exposed`);
    assert.equal([...block.matchAll(/forResource: "([^"]+)", withExtension: "([^"]+)"/g)].map(match => `${match[1]}.${match[2]}`).join(),
      `${name}.shortcut`, `${fn} hands out only its own bundled file`);
    assert.match(block, /url\.isFileURL/);
    assert.match(block, /throw WafraLiveCaptureBridgeError\.applePayShortcutUnavailable/);
    assert.doesNotMatch(block, /WafraLiveCaptureStore\./, 'a Shortcut file lookup never touches the protected queue');
    const bytes = fs.readFileSync(path.join(root, `modules/wafra-live-capture/ios/Resources/${name}.shortcut`));
    assert.equal(bytes.subarray(0, 4).toString(), 'AEA1', `${name} is a signed Shortcut file`);
    assert.equal(app.isBundledApplePayShortcutUri(`file:///var/containers/Wafra.app/WafraLiveCaptureResources.bundle/${encodeURIComponent(name)}.shortcut`, name), true);
    files.push(createHash('sha256').update(bytes).digest('hex'));
  }
  assert.notEqual(files[0], files[1], 'two different signed files');
  // Only the one-switch file is limited to iOS 27; v1 stays for iOS 17 and later.
  assert.match(bridge('getOneSwitchApplePayShortcutURL'), /operatingSystemVersion\.majorVersion >= 27/);
  assert.doesNotMatch(bridge('getApplePayShortcutURL'), /majorVersion/);
});
