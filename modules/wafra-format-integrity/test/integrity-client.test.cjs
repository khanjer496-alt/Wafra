const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../../../src/lib/format-library-integrity.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const base = 'https://library.example.test';
const challenge = 'signed-server-enrollment-challenge';
const kid = 'a'.repeat(43);
const newKid = 'b'.repeat(43);
const body = '{"v":1,"box":"sealed-layout"}';

function setup({ platform = 'android', previousKid = null, status = () => Response.json({ registered: true }) } = {}) {
  const steps = [];
  const native = {
    async keyId() { steps.push('keyId'); return previousKid; },
    async createKey(value, previous) {
      steps.push(['createKey', value, previous]);
      return { kid: newKid, certificates: ['leaf', 'root'] };
    },
    async authorize(action, key, value) {
      steps.push(['authorize', action, key, value]);
      return { kid: key, token: 'test-token', signature: 'test-signature', body: value };
    },
    async eraseKey() { steps.push('eraseKey'); },
  };
  const transport = async (url, init) => {
    const route = new URL(url).pathname;
    assert.equal(init.redirect, 'error');
    assert.equal(init.credentials, 'omit');
    steps.push([route, JSON.parse(init.body)]);
    if (route === '/v1/key-challenge') return Response.json({ challenge });
    if (route === '/v1/key-status') return status();
    if (route === '/v1/register') return new Response(null, { status: 204 });
    throw new Error('Unexpected enrollment endpoint');
  };
  const imports = {
    'expo/fetch': { fetch: transport },
    'expo-modules-core': { requireOptionalNativeModule: () => native },
    'react-native': { Platform: { OS: platform } },
  };
  const api = {};
  new Function('require', 'exports', compiled)((name) => imports[name], api);
  const authorize = (action = 'contribute', allowed) => api.authorizeFormatLibraryRequest(base, action, body, allowed);
  return { api, authorize, native, steps };
}

test('unsupported platforms and withdrawn consent never start enrollment', async () => {
  const ios = setup({ platform: 'ios' });
  assert.equal(await ios.authorize(), null);
  assert.deepEqual(ios.steps, []);
  const optedOut = setup();
  assert.equal(await optedOut.authorize('contribute', () => false), null);
  assert.deepEqual(optedOut.steps, []);
});

test('concurrent contributions enroll once and bind exact independent mutation bodies', async () => {
  const { authorize, steps } = setup();
  const envelopes = await Promise.all([authorize(), authorize('demote')]);
  assert.deepEqual(envelopes.map((envelope) => JSON.parse(envelope)), [
    { kid: newKid, token: 'test-token', signature: 'test-signature', body },
    { kid: newKid, token: 'test-token', signature: 'test-signature', body },
  ]);
  const registration = steps.find(([kind]) => kind === '/v1/register')[1];
  assert.deepEqual(JSON.parse(registration.body), { challenge, certificates: ['leaf', 'root'] });
  assert.deepEqual(steps.filter(([kind]) => kind === 'authorize').map((step) => step[1]), ['register', 'contribute', 'demote']);
  assert.equal(steps.filter(([kind]) => kind === 'createKey').length, 1);
});

test('cold starts reuse the registered key and a missing verifier never rotates it', async () => {
  const enrolled = setup({ previousKid: kid });
  assert.equal(JSON.parse(await enrolled.authorize()).kid, kid);
  assert.deepEqual(enrolled.steps, ['keyId', ['/v1/key-status', { kid }], ['authorize', 'contribute', kid, body]]);

  const outage = setup({ previousKid: kid, status: () => new Response(null, { status: 503 }) });
  assert.equal(await outage.authorize(), null);
  assert.equal(await outage.authorize('demote'), null);
  assert.deepEqual(outage.steps, ['keyId', ['/v1/key-status', { kid }]]);
});

test('withdrawal during a status request prevents provisioning and signing', async () => {
  let allowed = true;
  const { authorize, steps } = setup({ previousKid: kid, status: () => {
    allowed = false;
    return Response.json({ registered: false });
  } });
  assert.equal(await authorize('contribute', () => allowed), null);
  assert.deepEqual(steps, ['keyId', ['/v1/key-status', { kid }]]);
});

test('erasing waits for key creation then deletes it without sending a registration', async () => {
  const { api, authorize, native, steps } = setup();
  let release;
  let started;
  const keyStarted = new Promise((resolve) => { started = resolve; });
  native.createKey = async () => {
    steps.push('key started');
    started();
    return new Promise((resolve) => { release = resolve; });
  };
  const authorization = authorize();
  await keyStarted;
  const erased = api.eraseFormatLibraryIntegrityKey();
  release({ kid: newKid, certificates: ['leaf', 'root'] });
  assert.equal(await authorization, null);
  await erased;
  assert.deepEqual(steps, ['keyId', ['/v1/key-challenge', {}], 'key started', 'eraseKey']);
});
