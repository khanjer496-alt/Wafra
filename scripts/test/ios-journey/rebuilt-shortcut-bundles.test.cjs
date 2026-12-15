'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '../../..');
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const candidates = [
  { name: 'Wafra Capture v3', generator: 'scripts/build-ios-local-capture-shortcut.mjs',
    build: 'buildLocalCaptureV3Shortcut', verify: 'verifyLocalCaptureV3ShortcutGraph', actions: 37,
    graphHash: '6f4b452223de37c2e7858c99d4a19b4b0155c19b5172ca2341ea43863682e655',
    bytes: 25672, signedHash: 'e3d04e986a0d14a1ffd510c6ad6257fbe907496cd7c160716ddf0ba5c45a1f76' },
  // iOS 27 one-switch capture: v3's actions plus the Message trigger inside
  // the Shortcut. Signed by Apple through an iCloud link made on an iOS 27
  // iPhone, because `shortcuts sign` on macOS 26 drops WFWorkflowTriggers.
  { name: 'Wafra Capture v4', generator: 'scripts/build-ios-local-capture-shortcut.mjs',
    build: 'buildLocalCaptureV4Shortcut', verify: 'verifyLocalCaptureV4ShortcutGraph', actions: 37,
    graphHash: '2b48761971afc4ea8d41a211d050bb0f0a10fdd3c210426ee5aa216777271aa1',
    bytes: 24288, signedHash: '1e808b2ef3a83c77364db338c9f30d00d224d8c1bf954b46f07df0154d1457ee' },
  // iOS 27 one-switch Apple Pay: v1's actions plus the Wallet trigger inside
  // the Shortcut. Signed by Apple the same way as Capture v4 (v1's own file is
  // pinned in apple-pay-bundle.test.cjs).
  { name: 'Wafra Apple Pay v2', generator: 'scripts/build-ios-apple-pay-shortcut.mjs',
    build: 'buildApplePayV2Shortcut', verify: 'verifyApplePayV2ShortcutGraph', actions: 6,
    graphHash: '8693e4b2855be1960bfb7353c1e6885f520060be4b7e54ac4f6d625d1d0e1566',
    bytes: 22708, signedHash: 'ae6780a57ef51ffd9b1a2e2e8881146afcd5d946b2d4be63920c4bef07865cfe' },
  { name: 'Wafra History v8', generator: 'scripts/build-ios-paged-history-shortcut.mjs',
    build: 'buildRecoveryHistoryShortcut', verify: 'verifyRecoveryHistoryShortcut', actions: 207,
    graphHash: 'eb959ecfd89e22820647fe81ed584b4d26a16d0df395dc5be4e38dfd0d2cb63e',
    bytes: 47954, signedHash: '48474dc34cdc337718638320e06675b65a11fdc6ea09aefab05c0f6b82c50fd0' },
];

for (const candidate of candidates) {
  test(`${candidate.name} bundles the exact signed candidate with its verified source graph`, async () => {
    const generator = await import(pathToFileURL(path.join(root, candidate.generator)));
    const graph = generator[candidate.build]();
    assert.equal(generator[candidate.verify](graph), true);
    assert.equal(graph.WFWorkflowName, candidate.name);
    assert.equal(graph.WFWorkflowActions.length, candidate.actions);
    assert.equal(hash(Buffer.from(JSON.stringify(graph, null, 2) + '\n')), candidate.graphHash,
      'Changing the source graph requires reviewing and signing a matching new asset');
    const bytes = fs.readFileSync(path.join(root, `modules/wafra-live-capture/ios/Resources/${candidate.name}.shortcut`));
    assert.equal(bytes.length, candidate.bytes);
    assert.equal(bytes.subarray(0, 4).toString(), 'AEA1');
    assert.equal(hash(bytes), candidate.signedHash);
  });
}

test('Wafra Capture v4 is v3 plus exactly one unfiltered Message trigger', async () => {
  const generator = await import(pathToFileURL(path.join(root, 'scripts/build-ios-local-capture-shortcut.mjs')));
  const v3 = generator.buildLocalCaptureV3Shortcut();
  const v4 = generator.buildLocalCaptureV4Shortcut();
  assert.deepEqual(v4.WFWorkflowActions, v3.WFWorkflowActions, 'the device-proven v3 actions are unchanged');
  assert.equal(v3.WFWorkflowTriggers, undefined, 'v3 stays a plain Shortcut for iOS 17-26');
  assert.equal(v4.WFWorkflowTriggers.length, 1);
  const [trigger] = v4.WFWorkflowTriggers;
  assert.equal(trigger.WFTriggerIdentifier, 'WFMessageTrigger');
  assert.deepEqual(trigger.WFTriggerSerializedParameters.WFMessageConditions.Value.WFActionParameterFilterTemplates,
    [{ Operator: 1, Property: 'Message', Removable: false, Values: { Text: ' ' } }],
    'any message containing a space, with no Sender and no keyword');
  // Apple rewrites the trigger UUID on the phone; everything else is fixed.
  assert.equal(generator.verifyLocalCaptureV4ShortcutGraph({ ...v4,
    WFWorkflowTriggers: [{ ...trigger, WFTriggerUUID: 'F6B40848-0000-4000-8000-000000000000' }] }), true);
  for (const triggers of [
    [],
    [trigger, { WFTriggerIdentifier: 'WFWalletTransactionTrigger', WFTriggerSerializedParameters: {}, WFTriggerUUID: 'x' }],
    [{ ...trigger, WFTriggerSerializedParameters: { WFMessageConditions: { ...trigger.WFTriggerSerializedParameters.WFMessageConditions,
      Value: { ...trigger.WFTriggerSerializedParameters.WFMessageConditions.Value,
        WFActionParameterFilterTemplates: [{ Operator: 1, Property: 'Message', Removable: false, Values: { Text: 'AED' } }] } } } }],
  ]) {
    assert.throws(() => generator.verifyLocalCaptureV4ShortcutGraph({ ...v4, WFWorkflowTriggers: triggers }),
      /automation trigger changed/);
  }
  const actions = v4.WFWorkflowActions.slice(0, -1);
  assert.throws(() => generator.verifyLocalCaptureV4ShortcutGraph({ ...v4, WFWorkflowActions: actions }), /semantic graph/);
});

test('the local module packages both trusted Shortcut assets with its existing resource bundle', () => {
  const podspec = fs.readFileSync(path.join(root, 'modules/wafra-live-capture/ios/WafraLiveCapture.podspec'), 'utf8');
  assert.match(podspec, /s\.resource_bundles\s*=\s*\{\s*['"]WafraLiveCaptureResources['"]\s*=>\s*\[['"]Resources\/\*\*\/\*['"]\]/);
});
