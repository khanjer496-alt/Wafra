#!/usr/bin/env node
// Do Apple's public links for the one-switch Shortcuts still serve the files
// this binary bundles? Two links are checked, each against its own file:
//
//   Wafra Capture v4    IOS_ONE_SWITCH_CAPTURE_SHORTCUT_LINK    (src/lib/ios-setup-availability.ts)
//   Wafra Apple Pay v2  IOS_APPLE_PAY_ONE_SWITCH_SHORTCUT_LINK  (src/lib/ios-apple-pay-setup.ts)
//
// Run it before turning IOS_ONE_SWITCH_LINK_FIRST on in
// src/lib/ios-setup-availability.ts, and before every release while it is on.
//
// Public, read-only downloads. Never executes or installs a Shortcut, and
// sends nothing but the record ids that are already in the source.
//
//   node scripts/release/check-ios-one-switch-link.mjs
//
// Exit 0 only when BOTH records pass the same rule: the record carries the
// bundled name, Apple's signing status is APPROVED, the signed file it serves
// (the one iOS installs) is, byte for byte, the bundled file, and the
// published graph is the reviewed one: the exact Capture v3 actions plus one
// unfiltered Message trigger, or the exact Apple Pay v1 actions plus one
// any-card Wallet trigger.
//
// If Apple ever signs a record again the bytes change and this fails, on
// purpose: unpack the new signed file, compare it with the generator, bundle
// it, and only then let the check pass again.
//
// A request Apple does not answer (a 5xx, a 429, no response) is made again,
// three times in all. Anything it does serve is judged as served.
import { readFileSync, realpathSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildLocalCaptureV4Shortcut,
  verifyLocalCaptureV4ShortcutGraph,
  IOS_LOCAL_CAPTURE_V4_SHORTCUT_NAME,
} from '../build-ios-local-capture-shortcut.mjs';
import {
  buildApplePayV2Shortcut,
  verifyApplePayV2ShortcutGraph,
  IOS_APPLE_PAY_V2_SHORTCUT_NAME,
} from '../build-ios-apple-pay-shortcut.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const MAX_BYTES = 2_000_000;
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

const CAPTURE_LINK_CONSTANT = 'IOS_ONE_SWITCH_CAPTURE_SHORTCUT_LINK';

/**
 * Every one-switch Shortcut the app links to: the name Apple's record must
 * carry (also the bundled file's name), the app source and constant that hold
 * the link, and the generator that says what the graph must be.
 */
export const ONE_SWITCH_SHORTCUTS = Object.freeze([
  Object.freeze({
    name: IOS_LOCAL_CAPTURE_V4_SHORTCUT_NAME,
    linkSource: 'src/lib/ios-setup-availability.ts',
    linkConstant: CAPTURE_LINK_CONSTANT,
    build: buildLocalCaptureV4Shortcut,
    verify: verifyLocalCaptureV4ShortcutGraph,
  }),
  Object.freeze({
    name: IOS_APPLE_PAY_V2_SHORTCUT_NAME,
    linkSource: 'src/lib/ios-apple-pay-setup.ts',
    linkConstant: 'IOS_APPLE_PAY_ONE_SWITCH_SHORTCUT_LINK',
    build: buildApplePayV2Shortcut,
    verify: verifyApplePayV2ShortcutGraph,
  }),
]);

/** Where the binary keeps the signed file of a one-switch Shortcut. */
export const oneSwitchBundledFile = (shortcut) =>
  `modules/wafra-live-capture/ios/Resources/${shortcut.name}.shortcut`;

/**
 * The record id of a link the app would open: one source of truth, the app's
 * own constant. Without a constant name it reads the Capture v4 link.
 */
export const oneSwitchLinkRecordId = (appSource, constantName = CAPTURE_LINK_CONSTANT) => {
  if (!/^[A-Z][A-Z0-9_]*$/.test(String(constantName))) throw new Error('one-switch-link-constant-not-found');
  const match = new RegExp(`${constantName} = 'https:\\/\\/www\\.icloud\\.com\\/shortcuts\\/([0-9a-f]{32})'`)
    .exec(String(appSource));
  if (!match) throw new Error('one-switch-link-constant-not-found');
  return match[1];
};

// Fields Apple's share adds or rewrites. None changes an action, a parameter,
// the dataflow or the trigger.
const SHARE_METADATA_KEYS = [
  'WFWorkflowName', 'WFWorkflowMinimumClientVersion', 'WFWorkflowMinimumClientVersionString',
  'WFWorkflowClientVersion', 'WFQuickActionSurfaces',
];

/**
 * Judges what one link serves. Pure: the caller does the downloads.
 * `graph` is the record's unsigned property list, decoded. `shortcut` is the
 * entry of ONE_SWITCH_SHORTCUTS being judged; without one it is Capture v4.
 */
export const evaluateOneSwitchRecord = ({ record, graph, signedBytes, bundledBytes, shortcut = ONE_SWITCH_SHORTCUTS[0] }) => {
  const expected = shortcut.build();
  const item = {
    recordName: record?.recordName ?? null,
    installedName: record?.fields?.name?.value ?? null,
    signingStatus: record?.fields?.signingStatus?.value ?? null,
    bundledSha256: sha256(bundledBytes),
    signedSha256: signedBytes ? sha256(signedBytes) : null,
  };
  item.installedNameMatches = item.installedName === shortcut.name;
  // The signed file is what iOS installs, and the bundled copy is the one
  // that was unpacked and compared with the generator. Anything else is unread.
  item.signedFileIdenticalToBundled = item.signedSha256 === item.bundledSha256;
  item.publishedActions = Array.isArray(graph?.WFWorkflowActions) ? graph.WFWorkflowActions.length : null;
  item.publishedTriggers = Array.isArray(graph?.WFWorkflowTriggers)
    ? graph.WFWorkflowTriggers.map((trigger) => trigger?.WFTriggerIdentifier ?? null) : null;
  item.actionsIdentical = isDeepStrictEqual(graph?.WFWorkflowActions, expected.WFWorkflowActions);
  const normalized = graph && typeof graph === 'object' ? structuredClone(graph) : graph;
  item.shareMetadataDifferences = [];
  if (normalized && typeof normalized === 'object' && !Array.isArray(normalized)) {
    for (const key of SHARE_METADATA_KEYS) {
      if (!isDeepStrictEqual(normalized[key], expected[key])) {
        item.shareMetadataDifferences.push(key);
        if (Object.hasOwn(expected, key)) normalized[key] = expected[key]; else delete normalized[key];
      }
    }
    // Public records historically add Watch. No other new type is accepted.
    if (Array.isArray(normalized.WFWorkflowTypes) && normalized.WFWorkflowTypes.includes('Watch')
      && !expected.WFWorkflowTypes?.includes('Watch')) {
      normalized.WFWorkflowTypes = normalized.WFWorkflowTypes.filter((type) => type !== 'Watch');
      item.shareMetadataDifferences.push('WFWorkflowTypes:Watch');
    }
  }
  try {
    shortcut.verify(normalized);
    item.graphVerified = true;
  } catch (error) {
    item.graphVerified = false;
    item.graphFailure = String(error?.message ?? error).slice(0, 200);
    if (normalized && typeof normalized === 'object') {
      item.differentTopLevelKeys = [...new Set([...Object.keys(normalized), ...Object.keys(expected)])]
        .filter((key) => key !== 'WFWorkflowTriggers' && !isDeepStrictEqual(normalized[key], expected[key]));
    }
  }
  item.linkValidation = item.installedNameMatches && item.signingStatus === 'APPROVED' &&
    item.signedFileIdenticalToBundled && item.graphVerified ? 'passed' : 'mismatch';
  return item;
};

/**
 * One verdict for the build: 'passed' only when every Shortcut passed. A
 * served file that differs outranks one that could not be fetched.
 */
export const oneSwitchLinkVerdict = (items) => {
  if (!Array.isArray(items) || items.length !== ONE_SWITCH_SHORTCUTS.length) return 'not-verified';
  if (items.every((item) => item?.linkValidation === 'passed')) return 'passed';
  return items.some((item) => item?.linkValidation === 'mismatch') ? 'mismatch' : 'not-verified';
};

const allowedHost = (url) => url.protocol === 'https:'
  && (url.hostname.endsWith('.icloud-content.com') || url.hostname.endsWith('.apple.com') || url.hostname.endsWith('.icloud.com'));

// Apple's record API fails now and then with a 5xx ("Something went wrong")
// and answers a moment later: on 2026-12-05 about one request in four did,
// for either record. A read that got such an answer, or none, is asked for
// again after a pause, three times in all. What is served is judged as
// served: a file or graph that differs is never asked for twice, and a read
// that keeps failing ends as 'not-verified'.
const RETRY_PAUSES_MS = [2000, 5000];
const unanswered = (status) => status === 429 || status >= 500;

const fetchRetrying = async (io, url, tries) => {
  for (let attempt = 0; ; attempt += 1) {
    let response = null;
    let failure = null;
    try {
      response = await io.fetch(url, { signal: AbortSignal.timeout(30000) });
    } catch (error) {
      failure = error;
    }
    if (response && !unanswered(response.status)) return response;
    if (attempt === RETRY_PAUSES_MS.length) {
      if (response) return response;
      throw failure;
    }
    await response?.body?.cancel()?.catch(() => {});
    tries.retries += 1;
    await io.wait(RETRY_PAUSES_MS[attempt]);
  }
};

const download = async (io, tries, assetUrl, missing) => {
  if (typeof assetUrl !== 'string') throw new Error(missing);
  const url = new URL(assetUrl);
  if (!allowedHost(url)) throw new Error('unexpected-asset-host');
  const response = await fetchRetrying(io, url, tries);
  if (!response.ok) throw new Error('asset-download-failed');
  if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) throw new Error('asset-too-large');
  const reader = response.body.getReader();
  const chunks = []; let size = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size > MAX_BYTES) { await reader.cancel(); throw new Error('asset-too-large'); }
    chunks.push(chunk.value);
  }
  return Buffer.concat(chunks);
};

const decodePropertyList = (bytes) => {
  const decoder = 'import sys,plistlib,json\nx=plistlib.loads(sys.stdin.buffer.read())\nprint(json.dumps(x))\n';
  const python = process.platform === 'darwin' ? '/usr/bin/python3' : 'python3';
  const decoded = spawnSync(python, ['-I', '-c', decoder], { input: bytes, encoding: 'utf8', maxBuffer: 4_000_000 });
  if (decoded.status !== 0) throw new Error('unsigned-plist-decode-failed');
  return JSON.parse(decoded.stdout);
};

const KNOWN_FAILURES = new Set(['one-switch-link-constant-not-found', 'public-record-unavailable', 'signed-download-missing',
  'unsigned-graph-download-missing', 'unexpected-asset-host', 'asset-download-failed', 'asset-too-large',
  'unsigned-plist-decode-failed']);

/** Downloads and judges one Shortcut. Never throws: whatever could not be read is 'not-verified'. */
const checkOneSwitchShortcut = async (shortcut, io) => {
  const item = { shortcut: shortcut.name };
  const tries = { retries: 0 };
  try {
    item.publicId = oneSwitchLinkRecordId(io.readFile(resolve(root, shortcut.linkSource), 'utf8'), shortcut.linkConstant);
    const bundledBytes = io.readFile(resolve(root, oneSwitchBundledFile(shortcut)));
    const response = await fetchRetrying(io, `https://www.icloud.com/shortcuts/api/records/${item.publicId}`, tries);
    item.recordHttpStatus = response.status;
    if (!response.ok) throw new Error('public-record-unavailable');
    const record = await response.json();
    const signedBytes = await download(io, tries, record.fields?.signedShortcut?.value?.downloadURL, 'signed-download-missing');
    const graph = io.decodePropertyList(
      await download(io, tries, record.fields?.shortcut?.value?.downloadURL, 'unsigned-graph-download-missing'));
    Object.assign(item, evaluateOneSwitchRecord({ record, graph, signedBytes, bundledBytes, shortcut }));
  } catch (error) {
    item.linkValidation = 'not-verified';
    item.failure = KNOWN_FAILURES.has(error?.message) ? error.message : 'fetch-or-validation-failed';
  }
  // How often Apple had to be asked again, so a run of bad answers shows in the build log.
  if (tries.retries > 0) item.retries = tries.retries;
  return item;
};

/**
 * The whole check: every one-switch Shortcut, one after the other, and one
 * verdict for the build. `io` replaces the network, the pause between tries,
 * the file reads and the property-list decoder in tests; the release run
 * passes nothing.
 */
export const runOneSwitchLinkCheck = async (io = {}) => {
  const use = {
    fetch: (...args) => fetch(...args),
    wait: (ms) => new Promise((done) => { setTimeout(done, ms); }),
    readFile: readFileSync,
    decodePropertyList,
    ...io,
  };
  const report = {
    checkedAt: new Date().toISOString(),
    scope: 'public artifact equality only, not the hand-over from Wafra to Shortcuts and not automation execution',
    shortcuts: [],
  };
  for (const shortcut of ONE_SWITCH_SHORTCUTS) report.shortcuts.push(await checkOneSwitchShortcut(shortcut, use));
  report.linkValidation = oneSwitchLinkVerdict(report.shortcuts);
  return report;
};

// Compared as real paths: run through a symlinked checkout, a plain URL
// comparison is false, and a check that silently does nothing would exit 0.
const realPath = (path) => { try { return realpathSync(path); } catch { return resolve(path); } };
export const isMainModule = (moduleUrl, invokedPath) => Boolean(invokedPath) &&
  realPath(fileURLToPath(moduleUrl)) === realPath(resolve(invokedPath));
const isMain = isMainModule(import.meta.url, process.argv[1]);

if (isMain) {
  const report = await runOneSwitchLinkCheck();
  console.log(JSON.stringify(report, null, 2));
  if (report.linkValidation !== 'passed') process.exitCode = 1;
}
