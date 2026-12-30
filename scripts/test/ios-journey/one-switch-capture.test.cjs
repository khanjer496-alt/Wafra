'use strict';
// iOS 27 one-switch capture: which iPhones get the Shortcut that carries its
// own Message automation, and the exact URLs setup opens for it. The rendered
// journey is in onboarding-extreme-setup.test.cjs; the signed file and its
// source graph are pinned in rebuilt-shortcut-bundles.test.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('../repair/load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');
const availability = load(path.join(root, 'src/lib/ios-setup-availability.ts'));
const protocol = load(path.join(root, 'src/lib/ios-local-capture-protocol.ts'), {}, { process: { env: {} } });
// Apple Pay has a one-switch Shortcut of its own (Wafra Apple Pay v2). Its
// setup screen is covered in apple-pay-setup-screen.test.cjs; what it shares
// with the bank-text one is covered here: the erase, the native guards and
// the release check.
const applePay = load(path.join(root, 'src/lib/ios-apple-pay-setup.ts'),
  { './ios-capture-health': load(path.join(root, 'src/lib/ios-capture-health.ts')) }, { URL });

test('one-switch capture needs iOS 27 and a binary that bundles the Shortcut', () => {
  const available = (version, bundled) => availability.iosOneSwitchCaptureAvailable(version, bundled);
  for (const version of ['27', '27.0.1', '27.2.1', 28, '31.4']) assert.equal(available(version, true), true, String(version));
  for (const version of ['16.7', '17.0', '26.6.2', '26.9', 26, '', 'x', null, undefined, {}]) {
    assert.equal(available(version, true), false, String(version));
  }
  for (const version of ['27', '27.0.1', 28]) assert.equal(available(version, false), false, 'no bundled file, no one-switch');
  assert.equal(available('27', 'yes'), false, 'only a real true counts as bundled');
});

test('a confirmed older automation keeps the older Shortcut; everyone else on iOS 27 gets one-switch', () => {
  const resolve = (input) => availability.resolveIosOneSwitchCapture({
    osVersion: '27.0.1', shortcutBundled: true, installed: false, olderAutomationConfirmed: false, ...input });
  assert.equal(resolve({}), true, 'a fresh iOS 27 setup, or an older Shortcut that never got its automation');
  assert.equal(resolve({ olderAutomationConfirmed: true }), false,
    'that personal automation still runs after the iOS 27 upgrade; adding v4 beside it would run both');
  assert.equal(resolve({ olderAutomationConfirmed: true, installed: true }), true,
    'the saved marker decides once this iPhone started one-switch');
  assert.equal(resolve({ osVersion: '26.6.2', installed: true }), false, 'a marker never enables it below iOS 27');
  assert.equal(resolve({ shortcutBundled: false, installed: true }), false, 'nor on a binary without the file');
});

test('only a saved, confirmed Message automation counts as an older setup worth keeping', () => {
  const confirmed = (record) => availability.iosSavedMessageAutomationConfirmed(
    typeof record === 'string' ? record : JSON.stringify(record));
  assert.equal(confirmed({ futureAutomationConfirmed: true }), true, 'legacy progress without a source is Message');
  assert.equal(confirmed({ futureCaptureSource: 'message', futureAutomationConfirmed: true }), true);
  assert.equal(confirmed({ futureShortcutConfirmed: true, futureShortcutVersion: 3, futureAutomationConfirmed: false }), false,
    'a Shortcut that was added or tested is not an automation');
  assert.equal(confirmed({ futureCaptureSource: 'apple-pay', futureAutomationConfirmed: true }), false,
    'an Apple Pay automation is not a Message automation');
  assert.equal(confirmed({ futureCaptureSource: 'apple-pay', futureAutomationConfirmed: true,
    parkedSources: { message: { shortcutConfirmed: true, automationConfirmed: true } } }), true,
    'a parked Message setup still has its automation in Shortcuts');
  assert.equal(confirmed({ futureCaptureSource: 'apple-pay', parkedSources: { message: null } }), false);
  for (const raw of [null, undefined, 7, '', 'not json', '[]', 'null', '"text"']) {
    assert.equal(availability.iosSavedMessageAutomationConfirmed(raw), false, `unreadable: ${JSON.stringify(raw)}`);
  }
});

test('erasing setup progress also forgets which Shortcut this iPhone was set up with', () => {
  const fs = require('node:fs');
  const onboarding = fs.readFileSync(path.join(root, 'src/lib/ios-message-onboarding.ts'), 'utf8');
  assert.ok(onboarding.includes(`'${availability.IOS_ONE_SWITCH_INSTALLED_KEY}'`), 'the marker key is the same in both modules');
  assert.match(onboarding, /removeItem\(IOS_MESSAGE_SETUP_PROGRESS_KEY\);\s*await storage\.removeItem\(IOS_ONE_SWITCH_INSTALLED_KEY\)/);
  const controller = fs.readFileSync(path.join(root, 'src/lib/ios-capture-setup.ts'), 'utf8');
  assert.ok(controller.includes("storage.getItem('wafra/ios-message-setup-progress/v1')"),
    'the controller reads the same progress record the reducer writes');
  assert.ok(onboarding.includes("'wafra/ios-message-setup-progress/v1'"));
  // Apple Pay keeps its own marker (ios-apple-pay-setup.ts); the same erase removes it.
  assert.ok(onboarding.includes(`storage.removeItem('${applePay.IOS_APPLE_PAY_ONE_SWITCH_INSTALLED_KEY}')`),
    'the Apple Pay marker key is the same in both modules');
});

test('erasing setup progress removes the progress record and both one-switch markers, and nothing else', async () => {
  const onboarding = load(path.join(root, 'src/lib/ios-message-onboarding.ts'), {
    '@react-native-async-storage/async-storage': {}, './ios-setup-journey': { futureSetupConfigured: () => false },
    './ios-history-setup': { isIosHistoryShortcutInstalled: async () => false },
  });
  const values = new Map([
    [onboarding.IOS_MESSAGE_SETUP_PROGRESS_KEY, '{}'],
    [availability.IOS_ONE_SWITCH_INSTALLED_KEY, '1'],
    [applePay.IOS_APPLE_PAY_ONE_SWITCH_INSTALLED_KEY, '1'],
    ['wafra/unrelated', 'kept'],
  ]);
  const storage = {
    async getItem(key) { return values.get(key) ?? null; },
    async setItem(key, value) { values.set(key, value); },
    async removeItem(key) { values.delete(key); },
  };
  assert.equal(await applePay.readIosApplePayOneSwitchInstalled(storage), true);
  await onboarding.clearIosMessageSetupProgress(storage);
  assert.equal([...values.keys()].join(), 'wafra/unrelated');
  assert.equal(await applePay.readIosApplePayOneSwitchInstalled(storage), false, 'Apple Pay setup starts at "add" again');
  assert.equal(await availability.readIosOneSwitchInstalled(storage), false);
});

test('the saved marker is one fixed key, tolerates a failing store on read and holds no message data', async () => {
  const values = new Map();
  const storage = {
    async getItem(key) { return values.get(key) ?? null; },
    async setItem(key, value) { values.set(key, value); },
    async removeItem(key) { values.delete(key); },
  };
  assert.equal(await availability.readIosOneSwitchInstalled(storage), false);
  await availability.markIosOneSwitchInstalled(storage);
  assert.deepEqual([...values], [['wafra/ios-one-switch-capture/v1', '1']]);
  assert.equal(await availability.readIosOneSwitchInstalled(storage), true);
  await availability.clearIosOneSwitchInstalled(storage);
  assert.equal(values.size, 0);
  assert.equal(await availability.readIosOneSwitchInstalled({ async getItem() { throw new Error('locked'); } }), false,
    'an unreadable store means "not known", never a crash in setup');
  values.set('wafra/ios-one-switch-capture/v1', 'true');
  assert.equal(await availability.readIosOneSwitchInstalled(storage), false, 'only the exact marker counts');
});

test('setup opens the Shortcut itself and runs the test by the exact bundled name', () => {
  assert.equal(availability.IOS_ONE_SWITCH_CAPTURE_SHORTCUT_NAME, 'Wafra Capture v4');
  assert.equal(availability.iosOpenShortcutUrl('Wafra Capture v4'), 'shortcuts://open-shortcut?name=Wafra%20Capture%20v4');
  assert.equal(availability.iosOpenShortcutUrl('a&b=c d'), 'shortcuts://open-shortcut?name=a%26b%3Dc%20d',
    'a name can never add a second URL parameter');
  const attempt = 'journey-capture-attempt-1';
  const v4 = new URL(protocol.iosLocalCaptureTestUrl(true, true, attempt, 'Wafra Capture v4'));
  assert.equal(v4.searchParams.get('name'), 'Wafra Capture v4');
  assert.equal(v4.searchParams.get('input'), null, 'the no-input run records the setup proof and stops');
  assert.match(v4.searchParams.get('x-success'), /^wafra:\/\/ios-setup\?shortcutResult=success&fromOnboarding=1&shortcutAttempt=journey-capture-attempt-1$/);
  assert.equal(new URL(protocol.iosLocalCaptureTestUrl(false, true, attempt)).searchParams.get('name'), 'Wafra Capture v3',
    'without a name the bundled v3 Shortcut is run, as before');
  assert.equal(new URL(protocol.iosLocalCaptureTestUrl(false, true, attempt, 'Wafra Capture v3')).searchParams.get('name'), 'Wafra Capture v3');
  for (const name of ['Wafra Capture v5', 'Wafra Capture v4&input=text', '', 'wafra capture v4']) {
    assert.throws(() => protocol.iosLocalCaptureTestUrl(false, true, attempt, name), /invalid_capture_shortcut_name/,
      `only names this binary ships are run: ${JSON.stringify(name)}`);
  }
});

test('the release check passes only for the reviewed Shortcut under its bundled name', async () => {
  const fs = require('node:fs');
  const { pathToFileURL } = require('node:url');
  const check = await import(pathToFileURL(path.join(root, 'scripts/release/check-ios-one-switch-link.mjs')).href);
  const generator = await import(pathToFileURL(path.join(root, 'scripts/build-ios-local-capture-shortcut.mjs')).href);
  const source = fs.readFileSync(path.join(root, 'src/lib/ios-setup-availability.ts'), 'utf8');
  assert.equal(`https://www.icloud.com/shortcuts/${check.oneSwitchLinkRecordId(source)}`,
    availability.IOS_ONE_SWITCH_CAPTURE_SHORTCUT_LINK, 'the check reads the link the app would open');
  assert.throws(() => check.oneSwitchLinkRecordId('no link here'), /one-switch-link-constant-not-found/);

  const bundledBytes = fs.readFileSync(path.join(root, 'modules/wafra-live-capture/ios/Resources/Wafra Capture v4.shortcut'));
  const record = (fields) => ({ recordName: 'RECORD', fields: {
    name: { value: 'Wafra Capture v4' }, signingStatus: { value: 'APPROVED' }, ...fields } });
  // What Apple's share serves: its own trigger id, its client versions, no name, a Watch type.
  const published = (change) => {
    const graph = generator.buildLocalCaptureV4Shortcut();
    graph.WFWorkflowTriggers[0].WFTriggerUUID = 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE';
    graph.WFWorkflowMinimumClientVersion = 9999;
    graph.WFWorkflowMinimumClientVersionString = '9999';
    graph.WFWorkflowTypes = [...(graph.WFWorkflowTypes ?? []), 'Watch'];
    delete graph.WFWorkflowName;
    change?.(graph);
    return graph;
  };
  const judge = (overrides = {}) => check.evaluateOneSwitchRecord({
    record: record(), graph: published(), signedBytes: bundledBytes, bundledBytes, ...overrides });

  const good = judge();
  assert.equal(good.linkValidation, 'passed');
  assert.equal(good.graphVerified, true);
  assert.equal(good.signedFileIdenticalToBundled, true);
  assert.equal(good.publishedActions, 37);
  assert.equal(good.publishedTriggers.join(), 'WFMessageTrigger');
  assert.equal(good.shareMetadataDifferences.join(),
    'WFWorkflowName,WFWorkflowMinimumClientVersion,WFWorkflowMinimumClientVersionString,WFWorkflowTypes:Watch');

  // The signed file is what iOS installs. A different one has not been read, whatever the unsigned graph says.
  const resigned = judge({ signedBytes: Buffer.from('signed again by Apple') });
  assert.equal(resigned.graphVerified, true);
  assert.equal(resigned.signedFileIdenticalToBundled, false);
  assert.equal(resigned.linkValidation, 'mismatch');
  assert.equal(judge({ signedBytes: null }).linkValidation, 'mismatch', 'no signed download, no pass');

  for (const [why, overrides] of [
    ['another name', { record: record({ name: { value: 'Wafra Capture v3' } }) }],
    ['not approved by Apple', { record: record({ signingStatus: { value: 'PENDING' } }) }],
    ['an empty record', { record: {} }],
    ['a second trigger', { graph: published((graph) => graph.WFWorkflowTriggers.push({
      WFTriggerIdentifier: 'WFWalletTransactionTrigger', WFTriggerSerializedParameters: {}, WFTriggerUUID: 'X' })) }],
    ['a trigger limited to one sender', { graph: published((graph) => {
      graph.WFWorkflowTriggers[0].WFTriggerSerializedParameters.WFMessageSender = 'someone'; }) }],
    ['no trigger', { graph: published((graph) => { delete graph.WFWorkflowTriggers; }) }],
    ['a missing action', { graph: published((graph) => { graph.WFWorkflowActions = graph.WFWorkflowActions.slice(1); }) }],
    ['an extra surface', { graph: published((graph) => graph.WFWorkflowTypes.push('MenuBar')) }],
    ['nothing decoded', { graph: null }],
  ]) {
    const verdict = judge(overrides);
    assert.equal(verdict.linkValidation, 'mismatch', why);
  }
});

test('the release check covers both one-switch Shortcuts: each link the app opens, against the file the app bundles', async () => {
  const fs = require('node:fs');
  const { pathToFileURL } = require('node:url');
  const check = await import(pathToFileURL(path.join(root, 'scripts/release/check-ios-one-switch-link.mjs')).href);
  assert.equal(check.ONE_SWITCH_SHORTCUTS.map((shortcut) => shortcut.name).join(), 'Wafra Capture v4,Wafra Apple Pay v2');
  assert.equal(check.ONE_SWITCH_SHORTCUTS[0].name, availability.IOS_ONE_SWITCH_CAPTURE_SHORTCUT_NAME);
  assert.equal(check.ONE_SWITCH_SHORTCUTS[1].name, applePay.IOS_APPLE_PAY_ONE_SWITCH_SHORTCUT_NAME);
  const links = [availability.IOS_ONE_SWITCH_CAPTURE_SHORTCUT_LINK, applePay.IOS_APPLE_PAY_ONE_SWITCH_SHORTCUT_LINK];
  assert.notEqual(links[0], links[1]);
  check.ONE_SWITCH_SHORTCUTS.forEach((shortcut, index) => {
    const appSource = fs.readFileSync(path.join(root, shortcut.linkSource), 'utf8');
    assert.equal(`https://www.icloud.com/shortcuts/${check.oneSwitchLinkRecordId(appSource, shortcut.linkConstant)}`, links[index],
      `${shortcut.name}: the check reads the link the app would open`);
    assert.equal(check.oneSwitchBundledFile(shortcut), `modules/wafra-live-capture/ios/Resources/${shortcut.name}.shortcut`);
    assert.ok(fs.statSync(path.join(root, check.oneSwitchBundledFile(shortcut))).size > 0, `${shortcut.name} is bundled`);
    assert.equal(shortcut.build().WFWorkflowName, shortcut.name, 'judged against its own generator');
  });
  const applePaySource = fs.readFileSync(path.join(root, 'src/lib/ios-apple-pay-setup.ts'), 'utf8');
  assert.throws(() => check.oneSwitchLinkRecordId(applePaySource), /one-switch-link-constant-not-found/,
    'without a name it looks for the Capture v4 constant, which this source does not have');
  assert.throws(() => check.oneSwitchLinkRecordId(applePaySource, 'IOS_APPLE_PAY_SHORTCUT_NAME'), /one-switch-link-constant-not-found/);
  for (const name of ['.*', 'IOS_APPLE_PAY_ONE_SWITCH_SHORTCUT_(LINK)', '', 'link']) {
    assert.throws(() => check.oneSwitchLinkRecordId(applePaySource, name), /one-switch-link-constant-not-found/,
      `a constant name, never a pattern: ${JSON.stringify(name)}`);
  }
});

test('the release check passes Apple Pay only for the reviewed Wafra Apple Pay v2 under its bundled name', async () => {
  const fs = require('node:fs');
  const { pathToFileURL } = require('node:url');
  const check = await import(pathToFileURL(path.join(root, 'scripts/release/check-ios-one-switch-link.mjs')).href);
  const generator = await import(pathToFileURL(path.join(root, 'scripts/build-ios-apple-pay-shortcut.mjs')).href);
  const captureGenerator = await import(pathToFileURL(path.join(root, 'scripts/build-ios-local-capture-shortcut.mjs')).href);
  const [captureShortcut, shortcut] = check.ONE_SWITCH_SHORTCUTS;
  const bundledBytes = fs.readFileSync(path.join(root, check.oneSwitchBundledFile(shortcut)));
  const captureBytes = fs.readFileSync(path.join(root, check.oneSwitchBundledFile(captureShortcut)));
  const record = (fields) => ({ recordName: 'RECORD', fields: {
    name: { value: 'Wafra Apple Pay v2' }, signingStatus: { value: 'APPROVED' }, ...fields } });
  // What Apple's share serves: its own trigger id, its client versions, no name, a Watch type.
  const published = (change) => {
    const graph = generator.buildApplePayV2Shortcut();
    graph.WFWorkflowTriggers[0].WFTriggerUUID = 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE';
    graph.WFWorkflowMinimumClientVersion = 9999;
    graph.WFWorkflowMinimumClientVersionString = '9999';
    graph.WFWorkflowTypes = [...(graph.WFWorkflowTypes ?? []), 'Watch'];
    delete graph.WFWorkflowName;
    change?.(graph);
    return graph;
  };
  const judge = (overrides = {}) => check.evaluateOneSwitchRecord({
    record: record(), graph: published(), signedBytes: bundledBytes, bundledBytes, shortcut, ...overrides });

  const good = judge();
  assert.equal(good.linkValidation, 'passed');
  assert.equal(good.graphVerified, true);
  assert.equal(good.signedFileIdenticalToBundled, true);
  assert.equal(good.bundledSha256, 'ae6780a57ef51ffd9b1a2e2e8881146afcd5d946b2d4be63920c4bef07865cfe');
  assert.equal(good.publishedActions, 6);
  assert.equal(good.publishedTriggers.join(), 'WFWalletTransactionTrigger');
  assert.equal(good.shareMetadataDifferences.join(),
    'WFWorkflowName,WFWorkflowMinimumClientVersion,WFWorkflowMinimumClientVersionString,WFWorkflowTypes:Watch');

  // The signed file is what iOS installs. A different one has not been read, whatever the unsigned graph says.
  const resigned = judge({ signedBytes: Buffer.from('signed again by Apple') });
  assert.equal(resigned.graphVerified, true);
  assert.equal(resigned.linkValidation, 'mismatch');
  assert.equal(judge({ signedBytes: null }).linkValidation, 'mismatch', 'no signed download, no pass');
  assert.equal(judge({ signedBytes: captureBytes }).linkValidation, 'mismatch', 'the other Shortcut\'s file is not this one');

  for (const [why, overrides] of [
    ['the older name', { record: record({ name: { value: 'Wafra Apple Pay v1' } }) }],
    ['not approved by Apple', { record: record({ signingStatus: { value: 'PENDING' } }) }],
    ['an empty record', { record: {} }],
    ['a second trigger', { graph: published((graph) => graph.WFWorkflowTriggers.push({
      WFTriggerIdentifier: 'WFMessageTrigger', WFTriggerSerializedParameters: {}, WFTriggerUUID: 'X' })) }],
    ['a trigger limited to chosen cards', { graph: published((graph) => {
      graph.WFWorkflowTriggers[0].WFTriggerSerializedParameters = { SelectedCards: ['Visa'] }; }) }],
    ['another kind of trigger', { graph: published((graph) => {
      graph.WFWorkflowTriggers[0].WFTriggerIdentifier = 'WFMessageTrigger'; }) }],
    ['no trigger', { graph: published((graph) => { delete graph.WFWorkflowTriggers; }) }],
    ['a missing action', { graph: published((graph) => { graph.WFWorkflowActions = graph.WFWorkflowActions.slice(1); }) }],
    ['an action that goes online', { graph: published((graph) => graph.WFWorkflowActions.push({
      WFWorkflowActionIdentifier: 'is.workflow.actions.openurl', WFWorkflowActionParameters: { WFURLActionURL: 'https://example.com' } })) }],
    ['an amount that is no longer the Wallet value', { graph: published((graph) => {
      graph.WFWorkflowActions[4].WFWorkflowActionParameters.amount = '0'; }) }],
    ['an extra surface', { graph: published((graph) => graph.WFWorkflowTypes.push('MenuBar')) }],
    ['nothing decoded', { graph: null }],
    ['the bank-text Shortcut served on this link', { graph: captureGenerator.buildLocalCaptureV4Shortcut() }],
  ]) {
    assert.equal(judge(overrides).linkValidation, 'mismatch', why);
  }

  // The two Shortcuts are not interchangeable: each is judged against its own generator and file.
  const asCapture = check.evaluateOneSwitchRecord({ record: record(), graph: published(), signedBytes: bundledBytes, bundledBytes });
  assert.equal(asCapture.installedNameMatches, false, 'without a Shortcut it is judged as Wafra Capture v4, as before');
  assert.equal(asCapture.graphVerified, false);
  assert.equal(asCapture.linkValidation, 'mismatch');
});

// The release check run against Apple's side held in memory: a record per
// link, and the two downloads each record points at. `change` edits what is
// served before the check runs. `before` lists, per kind of request, the
// answers Apple gives first: an HTTP status, or 'silence' for no answer.
const releaseCheckRun = async (change = () => {}) => {
  const fs = require('node:fs');
  const { pathToFileURL } = require('node:url');
  const check = await import(pathToFileURL(path.join(root, 'scripts/release/check-ios-one-switch-link.mjs')).href);
  const generators = {
    'Wafra Capture v4': (await import(pathToFileURL(path.join(root, 'scripts/build-ios-local-capture-shortcut.mjs')).href)).buildLocalCaptureV4Shortcut,
    'Wafra Apple Pay v2': (await import(pathToFileURL(path.join(root, 'scripts/build-ios-apple-pay-shortcut.mjs')).href)).buildApplePayV2Shortcut,
  };
  const recordIds = {
    'Wafra Capture v4': availability.IOS_ONE_SWITCH_CAPTURE_SHORTCUT_LINK.split('/').pop(),
    'Wafra Apple Pay v2': applePay.IOS_APPLE_PAY_ONE_SWITCH_SHORTCUT_LINK.split('/').pop(),
  };
  const served = new Map(Object.keys(recordIds).map((name) => [recordIds[name], {
    name, status: 'APPROVED', graph: generators[name](), host: 'cvws.icloud-content.com', down: false,
    signed: fs.readFileSync(path.join(root, `modules/wafra-live-capture/ios/Resources/${name}.shortcut`)),
    before: { record: [], signed: [], graph: [] } }]));
  change(Object.fromEntries(Object.keys(recordIds).map((name) => [name, served.get(recordIds[name])])));
  const requests = [], pauses = [];
  const fetch = async (input) => {
    const url = new URL(String(input));
    requests.push(url.href);
    const [, asset, id] = /^\/(?:shortcuts\/api\/records|(signed|graph))\/([0-9a-f]{32})$/.exec(url.pathname) ?? [];
    const entry = served.get(id);
    if (!entry || entry.down) return new Response('', { status: 404 });
    const early = entry.before[asset ?? 'record'].shift();
    if (early === 'silence') throw new TypeError('fetch failed');
    if (early !== undefined) return new Response('{"error":true,"reason":"Something went wrong."}', { status: early });
    if (asset === 'signed') return new Response(entry.signed);
    if (asset === 'graph') return new Response(JSON.stringify(entry.graph));
    if (url.hostname !== 'www.icloud.com') return new Response('', { status: 404 });
    return Response.json({ recordName: id.toUpperCase(), fields: {
      name: { value: entry.name }, signingStatus: { value: entry.status },
      signedShortcut: { value: { downloadURL: `https://${entry.host}/signed/${id}` } },
      shortcut: { value: { downloadURL: `https://${entry.host}/graph/${id}` } } } });
  };
  // The unsigned graph is a property list at Apple; here it is served as JSON.
  // The pause between two tries is recorded, not waited for.
  const report = await check.runOneSwitchLinkCheck({ fetch, wait: async (ms) => { pauses.push(ms); },
    decodePropertyList: (bytes) => JSON.parse(bytes.toString('utf8')) });
  const verdicts = Object.fromEntries(report.shortcuts.map((item) => [item.shortcut, item]));
  const recordRequests = (name) => requests.filter((url) => url.endsWith(`/api/records/${recordIds[name]}`)).length;
  return { check, recordIds, report, requests, pauses, recordRequests,
    capture: verdicts['Wafra Capture v4'], pay: verdicts['Wafra Apple Pay v2'] };
};

test('the release check fails the build unless both links serve their bundled Shortcut', async () => {
  const fs = require('node:fs');
  const script = path.join(root, 'scripts/release/check-ios-one-switch-link.mjs');
  const run = releaseCheckRun;

  const good = await run();
  const { check, recordIds } = good;
  assert.equal(good.report.linkValidation, 'passed');
  assert.equal(good.report.shortcuts.map((item) => `${item.shortcut}:${item.linkValidation}`).join(),
    'Wafra Capture v4:passed,Wafra Apple Pay v2:passed');
  assert.equal(good.requests.filter((url) => url.includes('/api/records/')).join('\n'),
    Object.values(recordIds).map((id) => `https://www.icloud.com/shortcuts/api/records/${id}`).join('\n'),
    'exactly the two records the app links to');
  assert.equal(good.requests.length, 6, 'a record, a signed file and a graph for each');

  // One link that no longer serves the bundled file fails the build, whichever it is.
  const payResigned = await run((apple) => { apple['Wafra Apple Pay v2'].signed = Buffer.from('signed again by Apple'); });
  assert.equal(payResigned.capture.linkValidation, 'passed');
  assert.equal(payResigned.pay.linkValidation, 'mismatch');
  assert.equal(payResigned.report.linkValidation, 'mismatch');
  const captureResigned = await run((apple) => { apple['Wafra Capture v4'].signed = Buffer.from('signed again by Apple'); });
  assert.equal(captureResigned.pay.linkValidation, 'passed');
  assert.equal(captureResigned.report.linkValidation, 'mismatch');
  const swapped = await run((apple) => {
    [apple['Wafra Capture v4'].signed, apple['Wafra Apple Pay v2'].signed] = [apple['Wafra Apple Pay v2'].signed, apple['Wafra Capture v4'].signed];
  });
  assert.equal(swapped.report.shortcuts.map((item) => item.linkValidation).join(), 'mismatch,mismatch', 'each link against its own file');
  const payEdited = await run((apple) => { apple['Wafra Apple Pay v2'].graph.WFWorkflowTriggers = []; });
  assert.equal(payEdited.pay.graphVerified, false);
  assert.equal(payEdited.report.linkValidation, 'mismatch');
  const payPending = await run((apple) => { apple['Wafra Apple Pay v2'].status = 'PENDING'; });
  assert.equal(payPending.report.linkValidation, 'mismatch');

  // What could not be read is not a pass either, and the other Shortcut is still checked.
  const payGone = await run((apple) => { apple['Wafra Apple Pay v2'].down = true; });
  assert.equal(payGone.capture.linkValidation, 'passed');
  assert.equal(payGone.pay.linkValidation, 'not-verified');
  assert.equal(payGone.pay.failure, 'public-record-unavailable');
  assert.equal(payGone.report.linkValidation, 'not-verified');
  const captureGone = await run((apple) => { apple['Wafra Capture v4'].down = true; });
  assert.equal(captureGone.pay.linkValidation, 'passed', 'checked even though the first one failed');
  assert.equal(captureGone.report.linkValidation, 'not-verified');
  const elsewhere = await run((apple) => { apple['Wafra Apple Pay v2'].host = 'downloads.example.com'; });
  assert.equal(elsewhere.pay.failure, 'unexpected-asset-host');
  assert.equal(elsewhere.requests.some((url) => url.includes('example.com')), false, 'nothing is fetched from another host');
  assert.equal(elsewhere.report.linkValidation, 'not-verified');
  const both = await run((apple) => { apple['Wafra Capture v4'].down = true; apple['Wafra Apple Pay v2'].status = 'PENDING'; });
  assert.equal(both.report.linkValidation, 'mismatch', 'a served file that differs outranks one that could not be fetched');

  // The verdict itself: every Shortcut, or nothing.
  const passed = { linkValidation: 'passed' }, mismatch = { linkValidation: 'mismatch' }, unread = { linkValidation: 'not-verified' };
  assert.equal(check.oneSwitchLinkVerdict([passed, passed]), 'passed');
  assert.equal(check.oneSwitchLinkVerdict([passed, mismatch]), 'mismatch');
  assert.equal(check.oneSwitchLinkVerdict([unread, passed]), 'not-verified');
  for (const partial of [[passed], [], [passed, passed, passed], [passed, undefined], null, undefined]) {
    assert.notEqual(check.oneSwitchLinkVerdict(partial), 'passed', `not a pass: ${JSON.stringify(partial)}`);
  }
  // And the command exits non-zero on anything but that pass.
  const source = fs.readFileSync(script, 'utf8');
  assert.match(source, /const report = await runOneSwitchLinkCheck\(\);\s*console\.log\(JSON\.stringify\(report, null, 2\)\);\s*if \(report\.linkValidation !== 'passed'\) process\.exitCode = 1;/);
});

test('a request Apple does not answer is made again, three times at most; what it serves is never asked for twice', async () => {
  const pay = 'Wafra Apple Pay v2', capture = 'Wafra Capture v4';
  // Apple's record API answers 5xx now and then and is fine a moment later.
  const once = await releaseCheckRun((apple) => { apple[pay].before.record = [500]; });
  assert.equal(once.report.linkValidation, 'passed');
  assert.equal(once.recordRequests(pay), 2);
  assert.equal(once.pauses.join(), '2000', 'asked again after a pause');
  assert.equal(once.pay.retries, 1, 'and the build log says so');
  assert.equal(once.capture.retries, undefined);
  const twice = await releaseCheckRun((apple) => { apple[capture].before.record = [503, 'silence']; });
  assert.equal(twice.report.linkValidation, 'passed', 'a 5xx, then no answer at all, then the record');
  assert.equal(twice.recordRequests(capture), 3);
  assert.equal(twice.pauses.join(), '2000,5000');
  assert.equal(twice.capture.retries, 2);
  const busy = await releaseCheckRun((apple) => { apple[pay].before.record = [429]; });
  assert.equal(busy.report.linkValidation, 'passed');
  assert.equal(busy.recordRequests(pay), 2);

  // Three bad answers are the end of it: not a pass, and no fourth request.
  const down = await releaseCheckRun((apple) => { apple[pay].before.record = [500, 500, 500, 500]; });
  assert.equal(down.recordRequests(pay), 3);
  assert.equal(down.pay.linkValidation, 'not-verified');
  assert.equal(down.pay.failure, 'public-record-unavailable');
  assert.equal(down.pay.recordHttpStatus, 500);
  assert.equal(down.pay.retries, 2);
  assert.equal(down.capture.linkValidation, 'passed');
  assert.equal(down.report.linkValidation, 'not-verified');
  const silent = await releaseCheckRun((apple) => { apple[pay].before.record = ['silence', 'silence', 'silence', 'silence']; });
  assert.equal(silent.recordRequests(pay), 3);
  assert.equal(silent.pay.linkValidation, 'not-verified');
  assert.equal(silent.pay.failure, 'fetch-or-validation-failed');
  assert.equal(silent.report.linkValidation, 'not-verified');

  // The two downloads are read the same way.
  const assets = await releaseCheckRun((apple) => { apple[pay].before.signed = [502]; apple[pay].before.graph = ['silence']; });
  assert.equal(assets.report.linkValidation, 'passed');
  assert.equal(assets.requests.length, 8, 'six reads and two repeats');
  assert.equal(assets.pay.retries, 2);
  const assetDown = await releaseCheckRun((apple) => { apple[pay].before.signed = [500, 500, 500, 500]; });
  assert.equal(assetDown.pay.failure, 'asset-download-failed');
  assert.equal(assetDown.report.linkValidation, 'not-verified');

  // An answer is an answer. A record that is gone, or a file that differs, is not asked for again.
  const gone = await releaseCheckRun((apple) => { apple[pay].down = true; });
  assert.equal(gone.recordRequests(pay), 1);
  assert.equal(gone.pauses.length, 0);
  assert.equal(gone.pay.retries, undefined);
  const resigned = await releaseCheckRun((apple) => { apple[pay].signed = Buffer.from('signed again by Apple'); });
  assert.equal(resigned.report.linkValidation, 'mismatch');
  assert.equal(resigned.requests.length, 6);
  assert.equal(resigned.pauses.length, 0);
  // And asking again never turns a file that differs into a pass.
  const lateMismatch = await releaseCheckRun((apple) => {
    apple[pay].before.record = [500];
    apple[pay].signed = Buffer.from('signed again by Apple');
  });
  assert.equal(lateMismatch.pay.linkValidation, 'mismatch');
  assert.equal(lateMismatch.report.linkValidation, 'mismatch');
});

test('the release check does its work when run through a linked path, instead of exiting quietly', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const { pathToFileURL } = require('node:url');
  const script = path.join(root, 'scripts/release/check-ios-one-switch-link.mjs');
  const check = await import(pathToFileURL(script).href);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-link-check-'));
  try {
    const link = path.join(dir, 'check.mjs');
    fs.symlinkSync(script, link);
    assert.equal(check.isMainModule(pathToFileURL(script).href, link), true, 'the same file by another path');
    assert.equal(check.isMainModule(pathToFileURL(script).href, script), true);
    assert.equal(check.isMainModule(pathToFileURL(script).href, path.join(root, 'scripts/build-ios-local-capture-shortcut.mjs')), false,
      'imported by another script, it only exports');
    assert.equal(check.isMainModule(pathToFileURL(script).href, undefined), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the link route cannot be switched on without the release check in every job that ships it', () => {
  const fs = require('node:fs');
  // A step that runs it, not a mention in a comment: once per job that
  // builds a binary (two in the TestFlight workflow) and once before an
  // over-the-air update is published, since the links live in JavaScript.
  const steps = file => (fs.readFileSync(path.join(root, '.github/workflows', file), 'utf8')
    .match(/^\s*(?:- )?run: node scripts\/release\/check-ios-one-switch-link\.mjs\s*$/gm) || []).length;
  const wired = steps('ios-testflight.yml') === 2 && steps('ota-update.yml') === 1;
  assert.equal(typeof availability.IOS_ONE_SWITCH_LINK_FIRST, 'boolean');
  assert.ok(!availability.IOS_ONE_SWITCH_LINK_FIRST || wired,
    'a build or update that opens the link first must prove the link still serves the bundled Shortcut');
});

test('every native function that hands out a bundled Shortcut file checks for iOS 16 first', () => {
  // The resource bundle is marked iOS 16+, and the module also builds for
  // older systems. The host tests compile against stubs and cannot see this;
  // the first iPhone build of the one-switch function failed on exactly it.
  const fs = require('node:fs');
  const swift = fs.readFileSync(path.join(root, 'modules/wafra-live-capture/ios/WafraLiveCaptureModule.swift'), 'utf8');
  const blocks = swift.split(/\n    (?=AsyncFunction\(|Function\(|Constant\(|OnCreate|Events\()/);
  const users = blocks.filter(block => block.includes('WafraLiveCaptureResources.'));
  assert.ok(users.length >= 4, 'the Shortcut-file functions were found');
  for (const block of users) {
    const name = /^(?:Async)?Function\("([^"]+)"\)/.exec(block)?.[1] ?? block.slice(0, 40);
    const guard = block.indexOf('#available(iOS 16.0, *)');
    assert.ok(guard !== -1 && guard < block.indexOf('WafraLiveCaptureResources.'), `${name} guards before it touches the bundle`);
  }
  assert.ok(users.some(block => block.startsWith('AsyncFunction("getOneSwitchMessageShortcutURL")')));
  // A one-switch file is handed out only where its trigger works: the iOS 27
  // check sits between the iOS 16 guard and the bundle, for both Shortcuts.
  for (const [name, resource] of [['getOneSwitchMessageShortcutURL', 'Wafra Capture v4'], ['getOneSwitchApplePayShortcutURL', 'Wafra Apple Pay v2']]) {
    const block = users.find(candidate => candidate.startsWith(`AsyncFunction("${name}")`));
    assert.ok(block, `${name} hands out a bundled file`);
    const version = block.indexOf('operatingSystemVersion.majorVersion >= 27');
    assert.ok(version > block.indexOf('#available(iOS 16.0, *)') && version < block.indexOf('WafraLiveCaptureResources.'),
      `${name} refuses below iOS 27 before it touches the bundle`);
    assert.equal([...block.matchAll(/forResource: "([^"]+)"/g)].map(match => match[1]).join(), resource, `${name} names only its own file`);
  }
});

test('each answer about the bank maps to exactly one capture setup', () => {
  const route = (answer, applePay, notification) => availability.iosCaptureRouteForAnswer(answer, { applePay, notification });
  for (const applePay of [true, false]) for (const notification of [true, false]) {
    assert.equal(route('sms', applePay, notification), 'message', 'a bank that texts is read from its texts, always');
  }
  assert.equal(route('notifications', true, true), 'notification', 'the bank app automation where this iPhone has one');
  assert.equal(route('notifications', false, true), 'notification');
  assert.equal(route('notifications', true, false), 'apple-pay', 'otherwise Apple Pay taps');
  assert.equal(route('notifications', false, false), 'statement', 'otherwise statements: nothing automatic can read that bank');
  assert.equal(route('unsure', true, true), 'apple-pay', 'no alert or not sure: Apple Pay needs nothing from the bank');
  assert.equal(route('unsure', true, false), 'apple-pay');
  assert.equal(route('unsure', false, true), 'message', 'not sure may still be a bank that texts');
  assert.equal(route('unsure', false, false), 'message');
});
