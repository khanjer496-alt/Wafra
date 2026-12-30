'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { createFingerprintAsync } = require('@expo/fingerprint');
const YAML = require('yaml');

const ROOT = path.resolve(__dirname, '../../..');
const GENERATOR = path.join(ROOT, 'scripts/generate-ios-background-parser.cjs');
const RESOURCE = 'modules/wafra-live-capture/ios/Resources/WafraBackgroundParser.js';
const META = 'modules/wafra-live-capture/ios/Resources/WafraBackgroundParser.meta.json';
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const generator = () => {
  assert.ok(fs.existsSync(GENERATOR), 'the shipping direct-source generator must exist');
  return require(GENERATOR);
};

function fixture(t, adapter = `import { PARSER_VERSION } from '@/lib/sms-parser';
import { CURRENCY_MINOR_UNITS } from './currency-metadata';
import { COUNTRY_CODES } from './country';
import type { UnavailableNodeType } from 'node:fs';
export function parseIosBackgroundAlert(input: unknown) {
  return {v:1, parserVersion:PARSER_VERSION, route:'ignore', provenance:null,
    notification:null, fixture:[input, CURRENCY_MINOR_UNITS.JOD, COUNTRY_CODES[0]]};
}`) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-native-generator-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (name, value) => {
    const target = path.join(root, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, value);
  };
  write('package.json', '{"name":"wafra-parser-generator-fixture","version":"1.0.0"}');
  write('src/lib/ios-background-alert-parser.ts', adapter);
  write('src/lib/sms-parser.ts', 'export const PARSER_VERSION = 67;');
  write('src/lib/currency-metadata.ts', 'export const CURRENCY_MINOR_UNITS = {AED:2,JPY:0,JOD:3,CLF:4} as const;');
  write('src/lib/country.ts', "export const COUNTRY_CODES = ['JO','AE','JP'];");
  return { root, write };
}

test('shipping generation compiles normal TypeScript, erases type-only externals and produces deterministic bounded resources', (t) => {
  const { root } = fixture(t);
  const first = generator().buildParserResources(root);
  const second = generator().buildParserResources(root);
  assert.equal(first.bundle, second.bundle);
  assert.deepEqual(first.metadata, second.metadata);
  assert.equal(first.metadata.v, 1);
  assert.equal(first.metadata.moduleCount, 4);
  assert.equal(first.metadata.parserVersion, 67);
  assert.equal(first.metadata.bundleSha256, sha256(first.bundle));
  assert.deepEqual(first.metadata.currencies, { AED: 2, JOD: 3, JPY: 0 });
  assert.deepEqual(first.metadata.countries, ['AE', 'JO', 'JP', 'ZZ']);
  assert.match(first.foregroundSource, new RegExp(first.metadata.sourceHash));
  const context = vm.createContext({});
  vm.runInContext(first.bundle, context, { timeout: 1000 });
  assert.equal(typeof context.wafraNativeAlertParse, 'function');
  const result = JSON.parse(context.wafraNativeAlertParse('{"body":"synthetic"}'));
  assert.equal(result.route, 'ignore');
  assert.deepEqual(result.fixture, [{ body: 'synthetic' }, 3, 'JO']);
  assert.equal(context.process, undefined);
  assert.equal(context.require, undefined);
});

test('runtime externals, stubs, storage, outside-source paths and dynamic loaders are rejected instead of shimmed', (t) => {
  const { root, write } = fixture(t);
  for (const specifier of ['node:fs', 'react-native', 'expo-secure-store', './parser.stub', './storage', '../../scripts/test/build/parser']) {
    write('src/lib/ios-background-alert-parser.ts', `import { thing } from '${specifier}'; export const parseIosBackgroundAlert = () => thing;`);
    assert.throws(() => generator().buildParserResources(root), /forbidden|pure|source|external|stub|storage/i, specifier);
  }
  for (const expression of ["require(name)", "import('./country')", 'fetch("https://example.invalid")', 'process.env.SECRET', 'eval("1")']) {
    write('src/lib/ios-background-alert-parser.ts', `export const parseIosBackgroundAlert = () => ${expression};`);
    assert.throws(() => generator().buildParserResources(root), /forbidden|dynamic|host|external/i, expression);
  }
});

test('reviewed dormant FX exports have no host bindings and cannot execute at module admission', (t) => {
  const { root, write } = fixture(t);
  write('src/lib/currency-metadata.ts', `export const CURRENCY_MINOR_UNITS = {AED:2,JPY:0,JOD:3};
export async function fetchUnusedRate() { return fetch('https://example.invalid'); }`);
  const output = generator().buildParserResources(root);
  const context = vm.createContext({});
  vm.runInContext(output.bundle, context, { timeout: 1000 });
  assert.equal(context.fetch, undefined);
  assert.equal(context.setTimeout, undefined);
  assert.equal(JSON.parse(context.wafraNativeAlertParse('{}')).route, 'ignore');
  write('src/lib/currency-metadata.ts', `export const CURRENCY_MINOR_UNITS = {AED:2};
export function fetchUnusedRate() { return fetch('https://example.invalid'); }
fetchUnusedRate();`);
  assert.throws(() => generator().buildParserResources(root), /forbidden.*top-level/i);
  write('src/lib/currency-metadata.ts', `export const CURRENCY_MINOR_UNITS = {AED:2};
fetch('https://example.invalid');`);
  assert.throws(() => generator().buildParserResources(root), /forbidden.*host/i);
});

test('cross-module top-level execution cannot invoke a dormant network export during bundle admission', (t) => {
  const { root, write } = fixture(t);
  const source = fs.readFileSync(path.join(root, 'src/lib/ios-background-alert-parser.ts'), 'utf8');
  write('src/lib/ios-background-alert-parser.ts', `import './admission';\n${source}`);
  write('src/lib/admission.ts', `import { fetchUnusedRate } from './currency-metadata'; fetchUnusedRate();`);
  write('src/lib/currency-metadata.ts', `export const CURRENCY_MINOR_UNITS = {AED:2,JPY:0,JOD:3};
export async function fetchUnusedRate() { return fetch('https://example.invalid'); }`);
  assert.throws(() => generator().buildParserResources(root), /host|admission|fetch is not defined/i);
});

test('a top-level local alias cannot invoke an imported async network function', (t) => {
  const { root, write } = fixture(t);
  const source = fs.readFileSync(path.join(root, 'src/lib/ios-background-alert-parser.ts'), 'utf8');
  write('src/lib/ios-background-alert-parser.ts', `import './admission';\n${source}`);
  write('src/lib/admission.ts', `import { fetchUnusedRate } from './currency-metadata';
const alias = fetchUnusedRate; alias();`);
  write('src/lib/currency-metadata.ts', `export const CURRENCY_MINOR_UNITS = {AED:2,JPY:0,JOD:3};
export async function fetchUnusedRate() { return fetch('https://example.invalid'); }`);
  // Exit immediately if generation accepts the module. This exposes acceptance
  // directly without allowing the existing bug's rejected Promise to fail an
  // unrelated test after this test has already ended.
  const result = spawnSync(process.execPath, ['-e', `
try { require(process.argv[1]).buildParserResources(process.argv[2]); process.stdout.write('accepted'); process.exit(0); }
catch (error) { process.stderr.write(error.message); process.exit(2); }
`, GENERATOR, root], { encoding: 'utf8' });
  assert.notEqual(result.status, 0, 'async host-function aliases must fail before bundle admission');
  assert.match(result.stderr, /forbidden.*host.*admission/i);
});

for (const [name, body] of [
  ['assigned alias', 'let alias; alias = fetchUnusedRate; alias();'],
  ['object member', 'const handlers = {run: fetchUnusedRate}; handlers.run();'],
  ['destructured array', 'const [alias] = [fetchUnusedRate]; alias();'],
  ['bound function', 'const alias = fetchUnusedRate.bind(null); alias();'],
  ['helper callback', 'function invoke(fn) {fn();} invoke(fetchUnusedRate);'],
  ['array callback', '[1].forEach(fetchUnusedRate);'],
  ['function factory', 'function factory() {return fetchUnusedRate;} const alias = factory(); alias();'],
  ['shadowed factory', 'function factory() {return fetchUnusedRate;} function unused() {function factory() {return null;}} const alias = factory(); alias();'],
]) test(`top-level ${name} cannot indirectly execute a dormant async host function`, (t) => {
  const { root, write } = fixture(t);
  const source = fs.readFileSync(path.join(root, 'src/lib/ios-background-alert-parser.ts'), 'utf8');
  write('src/lib/ios-background-alert-parser.ts', `import './admission';\n${source}`);
  write('src/lib/admission.ts', `import { fetchUnusedRate } from './currency-metadata';\n${body}`);
  write('src/lib/currency-metadata.ts', `export const CURRENCY_MINOR_UNITS = {AED:2,JPY:0,JOD:3};
export async function fetchUnusedRate() { return fetch('https://example.invalid'); }`);
  const result = spawnSync(process.execPath, ['-e', `
try { require(process.argv[1]).buildParserResources(process.argv[2]); process.stdout.write('accepted'); process.exit(0); }
catch (error) { process.stderr.write(error.message); process.exit(2); }
`, GENERATOR, root], { encoding: 'utf8' });
  assert.notEqual(result.status, 0, `${name} must fail before bundle admission`);
  assert.match(result.stderr, /forbidden.*host.*admission/i);
});

test('module and UTF-8 bundle limits fail before emitting partial resources', (t) => {
  const { root, write } = fixture(t);
  write('src/lib/ios-background-alert-parser.ts', "export { parseIosBackgroundAlert } from './part0';");
  for (let index = 0; index < 97; index++) {
    write(`src/lib/part${index}.ts`, index === 96
      ? 'export const parseIosBackgroundAlert = () => null;'
      : `export { parseIosBackgroundAlert } from './part${index + 1}';`);
  }
  assert.throws(() => generator().buildParserResources(root), /96|module.*limit/i);
  write('src/lib/ios-background-alert-parser.ts', `export const parseIosBackgroundAlert = () => '${'x'.repeat(6 * 1024 * 1024)}';`);
  assert.throws(() => generator().buildParserResources(root), /6 MiB|bundle.*limit/i);
  assert.equal(fs.existsSync(path.join(root, RESOURCE)), false);
});

test('the phone accepts every bundle the generator may write', () => {
  const swift = fs.readFileSync(path.join(__dirname, '../../../modules/wafra-live-capture/ios/WafraBackgroundAlertParser.swift'), 'utf8');
  const limit = (source, pattern) => source.match(pattern)?.[1];
  const written = fs.readFileSync(GENERATOR, 'utf8');
  assert.equal(limit(swift, /urls\.script, limit: (\d+) \* 1024 \* 1024/), '6');
  assert.equal(limit(written, /MAX_BUNDLE_BYTES = (\d+) \* 1024 \* 1024/), '6');
  assert.equal(limit(swift, /"moduleCount"\]\), \(1\.\.\.(\d+)\)/), limit(written, /MAX_MODULES = (\d+)/));
});

test('freshness detects source, bundle, metadata and foreground-hash drift without rewriting any file', (t) => {
  const { root, write } = fixture(t);
  const { generateParserResources } = generator();
  generateParserResources(root);
  assert.doesNotThrow(() => generateParserResources(root, { check: true }));
  for (const file of [RESOURCE, META, 'src/lib/ios-background-parser-source.generated.ts']) {
    const before = fs.readFileSync(path.join(root, file), 'utf8');
    write(file, before + '\n');
    assert.throws(() => generateParserResources(root, { check: true }), /stale|fresh/i);
    assert.equal(fs.readFileSync(path.join(root, file), 'utf8'), before + '\n');
    write(file, before);
  }
  write('src/lib/sms-parser.ts', 'export const PARSER_VERSION = 68;');
  assert.throws(() => generateParserResources(root, { check: true }), /stale|fresh/i);
});

test('artifact verification requires exact packaged resource bytes, metadata, parser version and source hash', (t) => {
  const { root, write } = fixture(t);
  const { generateParserResources, verifyResourceDirectory } = generator();
  const expected = generateParserResources(root);
  const directory = path.join(root, 'packaged/WafraLiveCaptureResources.bundle');
  write('packaged/WafraLiveCaptureResources.bundle/WafraBackgroundParser.js', expected.bundle);
  write('packaged/WafraLiveCaptureResources.bundle/WafraBackgroundParser.meta.json', `${JSON.stringify(expected.metadata, null, 2)}\n`);
  assert.deepEqual(verifyResourceDirectory(directory, root), expected.metadata);
  write('packaged/WafraLiveCaptureResources.bundle/WafraBackgroundParser.js', expected.bundle + '\n');
  assert.throws(() => verifyResourceDirectory(directory, root), /packaged.*resource\/hash\/version/i);
  write('packaged/WafraLiveCaptureResources.bundle/WafraBackgroundParser.js', expected.bundle);
  write('packaged/WafraLiveCaptureResources.bundle/WafraBackgroundParser.meta.json', `${JSON.stringify({ ...expected.metadata, parserVersion: 1 }, null, 2)}\n`);
  assert.throws(() => verifyResourceDirectory(directory, root), /packaged.*resource\/hash\/version/i);
});

test('actual generated shipping resource preserves domestic, foreign and zero/three-decimal principals and refuses personal text', () => {
  const output = generator().generateParserResources(ROOT, { check: true });
  const context = vm.createContext({});
  vm.runInContext(output.bundle, context, { timeout: 2000 });
  const parse = (body, sender = 'ENBD') => JSON.parse(context.wafraNativeAlertParse(JSON.stringify({
    v: 1, context: { v: 1, country: 'AE', parserMarket: 'AE', ledgerMoney: { currency: 'AED', exponent: 2 },
      sourceHash: output.metadata.sourceHash }, sender, body, observedAt: Date.parse('2026-10-13T12:00:00Z'),
  })));
  for (const [currency, literal, minorUnits, exponent] of [
    ['AED', '187.50', '18750', 2], ['USD', '24.86', '2486', 2],
    ['JOD', '24.501', '24501', 3], ['JPY', '2400', '2400', 0],
  ]) {
    const result = parse(`Purchase of ${currency} ${literal} with Debit Card ending 1234 at SAMPLE STORE.`);
    assert.deepEqual(result.notification.amount, { currency, minorUnits, exponent });
  }
  const review = parse('Chase Bank alert: Your card ending 4421 was charged USD 24.86 at NORTH STAR MARKET.', 'CHASE');
  assert.equal(review.route, 'review');
  assert.deepEqual(review.notification.amount, { currency: 'USD', minorUnits: '2486', exponent: 2 });
  assert.equal(parse('Hi Ann, I have just spent USD 50.00 at Example Market.', '+12025550190').notification, null);
});

test('the actual OTA checker refuses stale parser sources and leaves packaged bytes unchanged', (t) => {
  const { root, write } = fixture(t);
  for (const file of ['scripts/check-update-config.mjs', 'scripts/generate-ios-background-parser.cjs', 'app.json', 'eas.json', 'package.json']) {
    write(file, fs.readFileSync(path.join(ROOT, file), 'utf8'));
  }
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(root, 'node_modules'), 'dir');
  generator().generateParserResources(root);
  const run = () => spawnSync(process.execPath, [path.join(root, 'scripts/check-update-config.mjs')], { encoding: 'utf8' });
  assert.equal(run().status, 0);
  const before = fs.readFileSync(path.join(root, RESOURCE), 'utf8');
  write('src/lib/sms-parser.ts', 'export const PARSER_VERSION = 68;');
  const stale = run();
  assert.notEqual(stale.status, 0);
  assert.match(stale.stderr, /native parser resources are stale/i);
  assert.equal(fs.readFileSync(path.join(root, RESOURCE), 'utf8'), before);
});

test('the installed Expo fingerprint hashes both resources and changes after only parser source changes', async (t) => {
  const { root, write } = fixture(t);
  generator().generateParserResources(root);
  const config = path.join(ROOT, 'fingerprint.config.js');
  assert.ok(fs.existsSync(config), 'explicit native parser fingerprint sources are required');
  write('fingerprint.config.js', fs.readFileSync(config, 'utf8'));
  // The config also names the localised Info.plist strings; a listed file must exist to be hashed.
  write('locales/ar.json', fs.readFileSync(path.join(ROOT, 'locales/ar.json'), 'utf8'));
  const before = await createFingerprintAsync(root, { platforms: ['ios'], silent: true });
  for (const filePath of [RESOURCE, META]) {
    const source = before.sources.find((item) => item.type === 'file' && item.filePath === filePath);
    assert.ok(source?.hash, `${filePath} must participate in the actual Expo fingerprint`);
  }
  const oldMetadata = JSON.parse(fs.readFileSync(path.join(root, META), 'utf8'));
  write('src/lib/sms-parser.ts', 'export const PARSER_VERSION = 68;');
  generator().generateParserResources(root);
  const after = await createFingerprintAsync(root, { platforms: ['ios'], silent: true });
  assert.notEqual(after.hash, before.hash);
  const newMetadata = JSON.parse(fs.readFileSync(path.join(root, META), 'utf8'));
  assert.notEqual(newMetadata.sourceHash, oldMetadata.sourceHash);
  assert.notEqual(newMetadata.bundleSha256, oldMetadata.bundleSha256);
});

test('the actual iOS project fingerprint retains resource hashes when autolinking deduplicates their containing folder', async () => {
  const fingerprint = await createFingerprintAsync(ROOT, { platforms: ['ios'], silent: true, debug: true });
  const findPath = (info, file) => {
    if (!info) return null;
    if (info.path === file) return info;
    for (const child of info.children || []) {
      const found = findPath(child, file);
      if (found) return found;
    }
    return null;
  };
  for (const file of [RESOURCE, META]) {
    const source = fingerprint.sources.find((item) => item.reasons.includes('wafraIosBackgroundParser') &&
      findPath(item.debugInfo, file));
    assert.ok(source?.hash, `${file} must remain part of the actual native fingerprint`);
    const hashedFile = findPath(source.debugInfo, file);
    const expected = crypto.createHash('sha1').update(fs.readFileSync(path.join(ROOT, file))).digest('hex');
    assert.equal(hashedFile.hash, expected, `${file} exact bytes must participate`);
  }
});

// A command that runs the generator WITHOUT --check/--verify-resource-directory. Shell separators
// (; & |) end a command, so `generate && generate --check` on ONE line is still a regeneration.
const WRITE_MODE = /generate-ios-background-parser\.cjs(?![^\n;&|]*--(?:check|verify-resource-directory))/;
const GENERATOR_MENTION = /generate-ios-background-parser\.cjs(?<rest>[^\n;&|]*)/g;
const IOS_BUILD = /expo prebuild --platform ios|eas(?:-cli@[\w.]+)? build --platform ios|args=\(build --platform ios/;
// A step that produces a signed store artifact. Every job with one must check the bundle first.
const SIGNED_BUILD = /eas(?:-cli@[\w.]+)? build --platform ios|args=\(build --platform ios/;
const CHECK_ONLY = /^node scripts\/generate-ios-background-parser\.cjs --check\s*$/;

function writeModeLines(text) {
  const offenders = [];
  for (const line of text.split('\n')) {
    if (/^\s*#/.test(line)) continue; // comments may name the command
    if (/^\s*-\s*'?scripts\//.test(line)) continue; // `paths:` filters name the file, they do not run it
    for (const match of line.matchAll(GENERATOR_MENTION)) {
      if (!/--check|--verify-resource-directory/.test(match.groups.rest)) offenders.push(line.trim());
    }
  }
  return offenders;
}

test('the write-mode detectors catch regenerate-then-check on one line and accept read-only commands', () => {
  const generator = 'node scripts/generate-ios-background-parser.cjs';
  for (const red of [
    `${generator} && ${generator} --check`,
    `${generator} ; ${generator} --check`,
    `${generator}; ${generator} --check`,
    `${generator} || ${generator} --check`,
    `${generator} | tee out && ${generator} --check`,
    `${generator}\n${generator} --check`,
    `${generator}`,
  ]) {
    assert.match(red, WRITE_MODE, `must be flagged: ${JSON.stringify(red)}`);
    assert.notDeepEqual(writeModeLines(red), [], `must be flagged by the line scan: ${JSON.stringify(red)}`);
  }
  for (const green of [
    `${generator} --check`,
    `${generator} --check && npm test`,
    `${generator} --verify-resource-directory "$APP/WafraLiveCaptureResources.bundle"`,
    `${generator} --check; echo done`,
  ]) {
    assert.doesNotMatch(green, WRITE_MODE, `must be accepted: ${JSON.stringify(green)}`);
    assert.deepEqual(writeModeLines(green), [], `must be accepted by the line scan: ${JSON.stringify(green)}`);
  }
  // Comments and paths filters are not commands.
  assert.deepEqual(writeModeLines(`# run ${generator}\n  - 'scripts/generate-ios-background-parser.cjs'`), []);
});

test('the workflow jobs that ship an iOS build only CHECK the committed parser bundle first, and release builds still verify the packaged resources', () => {
  const workflowDir = path.join(ROOT, '.github/workflows');
  const jobs = new Map();
  for (const file of fs.readdirSync(workflowDir).filter((name) => /\.ya?ml$/.test(name))) {
    const workflow = YAML.parse(fs.readFileSync(path.join(workflowDir, file), 'utf8'));
    for (const [name, job] of Object.entries(workflow.jobs ?? {})) jobs.set(`${file}:${name}`, job.steps ?? []);
  }
  const mustCheckFirst = (id, steps) => {
    const build = steps.findIndex((step) => IOS_BUILD.test(step.run || ''));
    const checkOnly = steps.findIndex((step) => CHECK_ONLY.test(step.run || ''));
    assert.ok(build >= 0, `${id} builds iOS`);
    assert.ok(checkOnly >= 0 && checkOnly < build, `${id}: must run the read-only --check before it builds`);
  };
  // Never a regeneration, in any workflow job: a stale committed bundle would be replaced and could not fail.
  for (const [id, steps] of jobs) {
    assert.equal(steps.findIndex((step) => WRITE_MODE.test(step.run || '')), -1, `${id}: must not regenerate the parser`);
  }
  // Not vacuous: CI, the store-signed and local release builds, the fast public TestFlight simulator
  // preflight, and the feature-beta candidate build are all named.
  for (const id of ['ci.yml:native-ios', 'ios-testflight.yml:build', 'ios-testflight.yml:local-build',
    'ios-fast-public-testflight.yml:mobai', 'ios-beta-candidate-build.yml:build']) {
    assert.ok(jobs.has(id), `${id} exists`);
    mustCheckFirst(id, jobs.get(id));
  }
  // ...and no other job may produce a signed iOS artifact without the check.
  for (const [id, steps] of jobs) {
    if (steps.some((step) => SIGNED_BUILD.test(step.run || ''))) mustCheckFirst(id, steps);
  }
  const ci = jobs.get('ci.yml:check');
  assert.ok(ci.some((step) => CHECK_ONLY.test(step.run || '')), 'ci.yml check: read-only --check');
  const verify = jobs.get('ios-testflight.yml:local-build').find((step) => step.name === 'Verify the actual signed IPA and App Intent resources').run;
  assert.match(verify, /generate-ios-background-parser\.cjs --verify-resource-directory/);
});

test('no workflow, package script or EAS config runs the parser generator in write mode', () => {
  const offenders = [];
  const workflowDir = path.join(ROOT, '.github/workflows');
  const sources = fs.readdirSync(workflowDir).filter((file) => /\.ya?ml$/.test(file))
    .map((file) => [`.github/workflows/${file}`, fs.readFileSync(path.join(workflowDir, file), 'utf8')]);
  sources.push(['package.json', fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')]);
  sources.push(['eas.json', fs.readFileSync(path.join(ROOT, 'eas.json'), 'utf8')]);
  for (const [file, text] of sources) for (const line of writeModeLines(text)) offenders.push(`${file}: ${line}`);
  assert.deepEqual(offenders, [], 'only --check and --verify-resource-directory may run in automation');
  // EAS build hooks would run the generator inside the cloud build; none exist.
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  for (const hook of ['eas-build-pre-install', 'eas-build-post-install', 'eas-build-on-success', 'eas-build-on-error', 'eas-build-on-complete', 'postinstall']) {
    if (pkg.scripts?.[hook]) assert.doesNotMatch(pkg.scripts[hook], /generate-ios-background-parser/, `${hook} must not run the generator`);
  }
});

test('macOS CI runs the actual context and JavaScriptCore suites and watches their sources', () => {
  const workflow = YAML.parse(fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8'));
  const nativeCommands = workflow.jobs['native-ios'].steps.map(step => step.run || '').join('\n');
  for (const suite of ['native-parser-context', 'native-background-alert-parser']) {
    assert.ok(nativeCommands.includes(`bash scripts/test/${suite}.sh`), `${suite} must run on Apple CI`);
    const filterStep = Object.values(workflow.jobs).flatMap(job => job.steps || []).find(step => step.with?.filters);
    const paths = YAML.parse(filterStep.with.filters).ios;
    assert.ok(paths.includes(`scripts/test/${suite}.*`), `${suite} test edits must trigger native CI`);
  }
});

test('OTA configuration checks call the read-only resource freshness gate', () => {
  const checker = fs.readFileSync(path.join(ROOT, 'scripts/check-update-config.mjs'), 'utf8');
  assert.match(checker, /generate-ios-background-parser\.cjs/);
  assert.match(checker, /--check/);
  if (fs.existsSync(path.join(ROOT, RESOURCE))) {
    const result = spawnSync(process.execPath, [GENERATOR, '--check'], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  }
});
