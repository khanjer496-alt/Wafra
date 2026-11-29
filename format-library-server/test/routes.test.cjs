// Every route through the real Worker (worker.fetch / worker.scheduled),
// against a real SQLite database built from schema.sql (D1 IS SQLite) and a
// stub Cloudflare rate limiter. The clock is Date.now, moved by the test.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const fixtures = require('./fixtures.json');
const { seal, sealText, hex } = require('./seal.cjs');

const { createHmac } = require('node:crypto');
const { createWorker } = require('../.test-build/worker.cjs');
const goodSignature = 'signature_ok';
let revocationsAvailable = true;
const worker = createWorker({
  verifyKeySignature: async (_spki, _message, signature) => signature === goodSignature,
  verifyPlayIntegrity: async (_env, token) => !token.startsWith('rejected'),
  verifyKeyAttestation: async (_, certificates, _challenge, kid) =>
    certificates[0] === kid ? { spki: 'test-public-key', serials: [], validUntil: Math.floor(clock / 1000) + 365 * 86400 } : null,
  keySerialsAreValid: async () => revocationsAvailable,
});

let passed = 0;
let failed = 0;
function ok(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`✓ ${name}`);
  } else {
    failed += 1;
    console.log(`✗ ${name}${detail ? ` · ${detail}` : ''}`);
  }
}

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
let clock = Date.UTC(2026, 10, 29, 12, 0, 0);
Date.now = () => clock;
const advance = (ms) => { clock += ms; };

function makeDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8'));
  const statement = (sql, params = []) => ({
    bind: (...values) => statement(sql, values),
    first: async () => db.prepare(sql).get(...params) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...params) }),
    run: async () => {
      const result = db.prepare(sql).run(...params);
      return { success: true, meta: { changes: Number(result.changes) } };
    },
  });
  return {
    handle: db,
    prepare: (sql) => statement(sql),
    batch: async (statements) => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const results = [];
        for (const s of statements) results.push(await s.run());
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

function limiter() {
  const state = { keys: [], refuse: false, throws: false };
  return {
    state,
    limit: async ({ key }) => {
      state.keys.push(key);
      if (state.throws) throw new Error('limiter down');
      return { success: !state.refuse };
    },
  };
}

function makeEnv(overrides = {}) {
  return {
    DB: makeDb(),
    FL_SALT: 'test-salt-not-a-secret',
    PLAY_INTEGRITY_SERVICE_ACCOUNT: 'test-credentials',
    PLAY_INTEGRITY_SIGNERS: 'test-signer',
    FETCH_RATE_LIMITER: limiter(),
    CONTRIBUTE_RATE_LIMITER: limiter(),
    MIN_CONTRIBUTOR_AGE_HOURS: '72',
    MIN_NETWORKS: '2',
    REVOKE_DEMOTERS: '2',
    DAILY_LIMIT: '20',
    // Most cases test one gate at a time with exactly N contributors, so the
    // trust margin is off by default here; the trust-threshold block below
    // runs with the production values (7 days, 3 networks, +2).
    LOW_TRUST_EXTRA: '0',
    ...overrides,
  };
}

async function call(env, method, pathname, { body, ip = '198.51.100.7', asn = 64500, raw } = {}) {
  const init = { method, headers: { 'cf-connecting-ip': ip } };
  if (raw !== undefined) init.body = raw;
  else if (body !== undefined) init.body = JSON.stringify(body);
  if (init.body !== undefined) init.headers['content-type'] = 'application/json';
  const req = new Request(`https://library.test${pathname}`, init);
  if (asn !== null) Object.defineProperty(req, 'cf', { value: { asn } });
  const res = await worker.fetch(req, env);
  let data = null;
  const text = await res.text();
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

let cidCounter = 0;
const newCid = () => (++cidCounter).toString(16).padStart(32, '0');
let tokenCounter = 0;
const kidOf = (cid) => cid.padStart(43, 'A');
const chOf = (env, kid) => createHmac('sha256', env.FL_SALT ?? '').update('key\u0000' + kid).digest('hex');
const envelope = (body, kid, overrides) =>
  ({ kid, token: 'test-token-' + (++tokenCounter).toString().padStart(15, '0'), signature: goodSignature, body: JSON.stringify(body), ...overrides });
function ensureTestKey(env, cid) {
  const kid = kidOf(cid);
  const ch = chOf(env, kid);
  env.DB.handle.prepare('INSERT OR IGNORE INTO fl_attested_keys VALUES (?, ?, ?, ?, ?, ?)').run(
    ch, 'test-public-key', '[]', ch, Math.floor(clock / 1000) + 365 * 86400, Math.floor(clock / 1000));
  return kid;
}
const contribute = (env, c, cid, ip) => call(env, 'POST', '/v1/contribute', { body: envelope(c, ensureTestKey(env, cid)), ip });
const demote = (env, tag, cid, reason = 'balance') => call(env, 'POST', '/v1/demote',
  { body: envelope({ v: 1, tag, reason }, ensureTestKey(env, cid)) });
const cron = (env) => worker.scheduled({ cron: '0 * * * *', scheduledTime: clock }, env, { waitUntil() {} });
const statusOf = (env, tag) => env.DB.handle.prepare('SELECT status FROM fl_patterns WHERE tag = ?').get(tag)?.status ?? null;
const count = (env, table) => Number(env.DB.handle.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n);
/** Back-date every contributor so they are past the 72-hour age gate. */
const ageAll = (env) => env.DB.handle.prepare('UPDATE fl_contributors SET first_seen = first_seen - 73 * 3600').run();
const ips = ['10.1.0.1', '10.2.0.1', '10.3.0.1', '10.4.0.1', '10.5.0.1', '10.6.0.1'];
const bodyOf = (fixture) => { const { id, ...p } = fixture.pattern; return JSON.stringify(p); };
const fetchPatterns = (env, query) => call(env, 'GET', `/v1/patterns?${query}`);

/** Pre-age N contributors (one request each on a throwaway pattern, then 73 h). */
async function seasonedCids(env, n) {
  const cids = Array.from({ length: n }, newCid);
  const { id, ...junk } = fixtures.debit.pattern;
  const warm = seal({ ...junk, s: 'f'.repeat(64) }, 1);
  for (const cid of cids) await contribute(env, warm, cid, '192.0.2.1');
  ageAll(env);
  return cids;
}

(async () => {
  /* ── health, routing ──────────────────────────────────────────────── */
  {
    const env = makeEnv();
    const health = await call(env, 'GET', '/v1/health');
    ok('GET /v1/health is {ok:true}', health.status === 200 && health.data.ok === true);
    ok('unknown route is a generic 404', (await call(env, 'GET', '/v1/nope')).status === 404);
    ok('wrong method is 404', (await call(env, 'GET', '/v1/contribute')).status === 404);
    const plain = await worker.fetch(new Request('http://library.test/v1/health'), env);
    ok('plain http is refused', plain.status === 400);
  }

  {
    const env = makeEnv();
    const kid = kidOf(newCid());
    const challenge = (await call(env, 'POST', '/v1/key-challenge')).data.challenge;
    const status = () => call(env, 'POST', '/v1/key-status', { body: { kid } });
    const register = (nonce, overrides) => call(env, 'POST', '/v1/register',
      { body: envelope({ challenge: nonce, certificates: [kid, 'root'] }, kid, overrides) });
    ok('unregistered key is unknown', (await status()).data.registered === false);
    ok('challenge is bounded for Android KeyMint', typeof challenge === 'string' && challenge.length <= 128);
    ok('modified challenge is refused', (await register(challenge.replace(/.$/, 'g'))).status === 401);
    ok('unproven signature is refused', (await register(challenge, { signature: 'invalid-signature' })).status === 401);
    ok('unrecognized Play request is refused', (await register(challenge, { token: 'rejected-integrity-test-token' })).status === 401);
    ok('registration is accepted with a fresh challenge and both proofs', (await register(challenge)).status === 200);
    ok('registration stores the certified key', (await status()).data.registered === true);
    const request = envelope(fixtures.debit.contributions[0], kid);
    const submit = (body) => call(env, 'POST', '/v1/contribute', { body });
    ok('enrolled key may submit a signed contribution', (await submit(request)).status === 200);
    ok('token replay is rejected even with signature', (await submit(request)).status === 401);
    ok('rejects an unknown key', (await submit(envelope(fixtures.debit.contributions[0], kidOf(newCid())))).status === 401);
    ok('the accepted token is stored only as a digest', !JSON.stringify(
      env.DB.handle.prepare('SELECT * FROM fl_used_integrity_tokens').all()).includes(request.token));
  }

  {
    const env = makeEnv();
    const { id, ...pattern } = fixtures.debit.pattern;
    const cids = await seasonedCids(env, 12);
    const physicalSlot = env.DB.handle.prepare('INSERT INTO fl_reviewed_devices VALUES (?, ?)');
    for (let index = 0; index < cids.length; index++) {
      await contribute(env, seal(pattern, index + 1), cids[index], ips[index % ips.length]);
      if (index < 9) physicalSlot.run(String(index), chOf(env, kidOf(cids[index])));
    }
    const get = async () => (await fetchPatterns(env, 'm=' + pattern.m)).data.patterns.find((item) => item.id === id);
    ok('12 eligible keys with only 9 reviewed phones serve hv=9', (await get())?.n === 12 && (await get())?.hv === 9);
    physicalSlot.run('9', chOf(env, kidOf(cids[9])));
    ok('the tenth separately verified phone serves hv=10 without adding another key', (await get())?.hv === 10);
    revocationsAvailable = false;
    ok('unavailable revocation checks suppress automatic approval', (await get())?.hv === 0);
    revocationsAvailable = true;
    env.DB.handle.prepare('UPDATE fl_attested_keys SET valid_until=0 WHERE ch=?').run(chOf(env, kidOf(cids[9])));
    ok('an expired key drops the trusted count back to 9', (await get())?.hv === 9);
  }

  /* ── validation ───────────────────────────────────────────────────── */
  {
    const env = makeEnv();
    const good = fixtures.debit.contributions[0];
    const kid = kidOf(newCid());
    const bad = [
      ['missing key', (() => { const { y, ...rest } = good; return rest; })()],
      ['unknown key', { ...good, extra: 1 }],
      ['v=2', { ...good, v: 2 }],
      ['uppercase tag', { ...good, tag: good.tag.toUpperCase() }],
      ['short stag', { ...good, stag: good.stag.slice(2) }],
      ['market AE', { ...good, m: 'AE' }],
      ['market SA', { ...good, m: 'SA' }],
      ['lowercase market', { ...good, m: 'pl' }],
      ['direction', { ...good, d: 'both' }],
      ['proof kind', { ...good, k: 'guess' }],
      ['x=0', { ...good, x: 0 }],
      ['x=256', { ...good, x: 256 }],
      ['x=1.5', { ...good, x: 1.5 }],
      ['x as string', { ...good, x: '7' }],
      ['y 31 bytes', { ...good, y: good.y.slice(2) }],
      ['odd box', { ...good, box: `${good.box}0` }],
      ['box under 28 bytes', { ...good, box: 'ab'.repeat(27) }],
      ['box over 4096 bytes', { ...good, box: 'ab'.repeat(4097) }],
      ['uppercase box', { ...good, box: good.box.toUpperCase() }],
      ['legacy cid', { ...good, cid: newCid() }],
      ['att not a string', { ...good, att: 5 }],
      ['att over 4096', { ...good, att: 'a'.repeat(4097) }],
    ];
    for (const [name, body] of bad) {
      const res = await call(env, 'POST', '/v1/contribute', { body: envelope(body, kid) });
      ok(`contribute 400: ${name}`, res.status === 400 && res.data.error === 'bad_request', `${res.status}`);
    }
    for (const [name, raw] of [['not JSON', '{'], ['array', '[]'], ['null', 'null'], ['empty', '']]) {
      ok(`contribute 400: ${name}`, (await call(env, 'POST', '/v1/contribute', { raw })).status === 400);
    }
    const huge = await call(env, 'POST', '/v1/contribute', { raw: JSON.stringify({ ...good, att: 'a'.repeat(50000) }) });
    ok('a body over 48 KiB is 413', huge.status === 413);
    ok('nothing was written by any rejected request', count(env, 'fl_patterns') === 0 && count(env, 'fl_contributors') === 0);
    const old = await call(env, 'POST', '/v1/contribute', { body: { ...good, cid: newCid(), att: 'opaque-attestation' } });
    ok('legacy payloads are refused before any vote', old.status === 400 && count(env, 'fl_votes') === 0);
    for (const [name, body] of [
      ['unknown key', { v: 1, tag: good.tag, reason: 'balance', x: 1 }],
      ['reason', { v: 1, tag: good.tag, reason: 'spam' }],
      ['tag', { v: 1, tag: 'x', reason: 'balance' }],
      ['v', { v: 0, tag: good.tag, reason: 'balance' }],
    ]) ok(`demote 400: ${name}`, (await call(env, 'POST', '/v1/demote', { body: envelope(body, kid) })).status === 400);

    for (const [name, query] of [['no m', 'p=cb'], ['m AE', 'm=AE'], ['m lowercase', 'm=pl'], ['bad prefix', 'm=PL&p=cbz'],
      ['uppercase prefix', 'm=PL&p=CB'], ['empty p', 'm=PL&p='], ['65 prefixes', `m=PL&p=${Array(65).fill('ab').join(',')}`],
      ['unknown param', 'm=PL&q=1'], ['duplicate m', 'm=PL&m=DE']]) {
      ok(`patterns 400: ${name}`, (await fetchPatterns(env, query)).status === 400);
    }
    ok('64 prefixes are fine', (await fetchPatterns(env, `m=PL&p=${Array(64).fill('ab').join(',')}`)).status === 200);
  }

  /* ── FL_SALT and the rate limiters ────────────────────────────────── */
  {
    const env = makeEnv({ FL_SALT: undefined });
    const c = await contribute(env, fixtures.debit.contributions[0], newCid(), ips[0]);
    ok('contribute is 503 without FL_SALT', c.status === 503 && c.data.error === 'unavailable');
    ok('demote is 503 without FL_SALT', (await demote(env, fixtures.debit.contributions[0].tag, newCid())).status === 503);
    ok('patterns still work without FL_SALT', (await fetchPatterns(env, 'm=PL')).status === 200);
    ok('nothing stored without FL_SALT', count(env, 'fl_patterns') === 0 && count(env, 'fl_contributors') === 0);
  }
  {
    const env = makeEnv();
    env.CONTRIBUTE_RATE_LIMITER.state.refuse = true;
    const c = await contribute(env, fixtures.debit.contributions[0], newCid(), '203.0.113.9');
    ok('contribute is 429 when the limiter refuses', c.status === 429 && c.data.error === 'rate_limited');
    ok('demote shares the contribute limiter', (await demote(env, fixtures.debit.contributions[0].tag, newCid())).status === 429);
    ok('limiter key is scope and CF-Connecting-IP', env.CONTRIBUTE_RATE_LIMITER.state.keys[0] === 'contribute:203.0.113.9');
    ok('a refused request touches no table', count(env, 'fl_patterns') === 0 && count(env, 'fl_contributors') === 0);
    env.FETCH_RATE_LIMITER.state.refuse = true;
    ok('patterns is 429 when its limiter refuses', (await fetchPatterns(env, 'm=PL')).status === 429);
    ok('fetch limiter key is per IP', env.FETCH_RATE_LIMITER.state.keys[0] === 'fetch:198.51.100.7');
    env.FETCH_RATE_LIMITER.state.refuse = false;
    env.FETCH_RATE_LIMITER.state.throws = true;
    ok('a limiter that throws fails closed', (await fetchPatterns(env, 'm=PL')).status === 429);
    ok('health is not rate limited', (await call(env, 'GET', '/v1/health')).status === 200);
  }

  /* ── daily budget ─────────────────────────────────────────────────── */
  {
    const env = makeEnv({ DAILY_LIMIT: '2' });
    const cid = newCid();
    const [a, b, c] = fixtures.credit.contributions;
    ok('first contribution of the day', (await contribute(env, a, cid, ips[0])).status === 200);
    ok('second contribution of the day', (await contribute(env, fixtures.debit.contributions[0], cid, ips[0])).status === 200);
    const third = await contribute(env, b, cid, ips[0]);
    ok('third contribution of the day is 429', third.status === 429 && third.data.error === 'rate_limited');
    ok('demotions have their own budget', (await demote(env, a.tag, cid)).data.status === 'pending');
    ok('second demotion of the day', (await demote(env, fixtures.debit.contributions[0].tag, cid)).status === 200);
    ok('third demotion of the day is 429', (await demote(env, a.tag, cid)).status === 429);
    ok('another contributor is unaffected', (await contribute(env, c, newCid(), ips[1])).status === 200);
    advance(DAY);
    ok('the budget resets on the next UTC day', (await contribute(env, b, cid, ips[0])).status === 200);
    ok('and the demotion budget too', (await demote(env, a.tag, cid)).status === 200);
  }

  /* ── the first contribution does not fix the box ─────────────────── */
  {
    const env = makeEnv();
    const debit = fixtures.debit;
    const real = debit.contributions;
    const junk = { ...real[0], box: fixtures.credit.contributions[0].box };
    const cids = await seasonedCids(env, 7);
    ok('a junk box sent first is accepted, not 409', (await contribute(env, junk, cids[0], ips[0])).data.status === 'pending');
    for (const [name, change] of [['stag', { stag: '0'.repeat(64) }], ['s', { s: '1'.repeat(64) }], ['m', { m: 'DE' }], ['d', { d: 'credit' }]]) {
      const res = await contribute(env, { ...real[1], ...change }, newCid(), ips[1]);
      ok(`a contribution whose ${name} differs is accepted into its own group`, res.status === 200 && res.data.status === 'pending');
    }
    // Four aged sybils on two networks behind the junk box: the biggest group,
    // and it never opens. The honest group must still be tried and publish.
    for (let i = 1; i < 4; i++) await contribute(env, { ...junk, x: 100 + i }, cids[i], ips[i % 2]);
    ok('the junk group alone never publishes', statusOf(env, debit.pattern.id) === 'pending');
    for (let i = 0; i < 2; i++) await contribute(env, real[i], cids[4 + i], ips[2 + i]);
    ok('two honest shares behind a junk first box: pending', statusOf(env, debit.pattern.id) === 'pending');
    const res = await contribute(env, real[2], cids[6], ips[4]);
    ok('the third honest share publishes despite the junk box', res.data.status === 'published');
    const row = env.DB.handle.prepare('SELECT box, body, stag, d FROM fl_patterns WHERE tag = ?').get(debit.pattern.id);
    ok('the row keeps the group that published', row.box === real[0].box && row.body === bodyOf(debit) &&
      row.stag === real[0].stag && row.d === 'debit');
  }
  {
    // A forged direction under the real tag is a separate group, not a conflict.
    const env = makeEnv();
    const real = fixtures.debit.contributions;
    const cids = await seasonedCids(env, 4);
    await contribute(env, { ...real[0], d: 'credit' }, cids[0], ips[0]);
    for (let i = 0; i < 3; i++) await contribute(env, real[i], cids[1 + i], ips[i]);
    ok('an aged forged direction on the same tag does not conflict it', statusOf(env, fixtures.debit.pattern.id) === 'published');
  }

  /* ── age gate, network gate, publication ──────────────────────────── */
  {
    const env = makeEnv();
    const debit = fixtures.debit;
    for (let i = 0; i < 3; i++) {
      const res = await contribute(env, debit.contributions[i], newCid(), ips[i % 2]);
      ok(`young debit contributor ${i + 1} leaves it pending`, res.data.status === 'pending');
    }
    await cron(env);
    ok('cron does not publish while contributors are younger than 72 h', statusOf(env, debit.contributions[0].tag) === 'pending');
    advance(71 * HOUR);
    await cron(env);
    ok('still pending at 71 h', statusOf(env, debit.contributions[0].tag) === 'pending');
    advance(1 * HOUR);
    await cron(env);
    ok('the cron after 72 h publishes it', statusOf(env, debit.contributions[0].tag) === 'published');
    const res = await fetchPatterns(env, 'm=PL');
    ok('GET serves it without caching server approvals', res.headers.get('cache-control') === 'no-store');
    ok('the served pattern is the fixture fields and both counts',
      res.status === 200 && JSON.stringify(res.data.patterns) === JSON.stringify([{ id: debit.pattern.id, ...JSON.parse(bodyOf(debit)), n: 3, hv: 0 }]),
      JSON.stringify(res.data).slice(0, 200));
    ok('the stored body is the canonical text', env.DB.handle.prepare('SELECT body FROM fl_patterns').get().body === bodyOf(debit));
    ok('the revoked list is empty', Array.isArray(res.data.revoked) && res.data.revoked.length === 0);
    const late = await contribute(env, debit.contributions[3], newCid(), ips[2]);
    ok('a later contribution to a published pattern reports published', late.data.status === 'published');
    ok('and stores its share, checked against the opened polynomial', count(env, 'fl_votes') === 4 &&
      env.DB.handle.prepare('SELECT ok FROM fl_votes ORDER BY created_at DESC, ch DESC').get().ok === 1);
    ok('n does not count it while its contributor is young', (await fetchPatterns(env, 'm=PL')).data.patterns[0].n === 3);
    // A forged share at a fresh x, same claim: on the polynomial or not counted.
    await contribute(env, { ...debit.contributions[0], x: 77, y: 'ab'.repeat(32) }, newCid(), ips[3]);
    advance(73 * HOUR);
    await cron(env);
    ok('n grows to 4 once the honest late contributor ages in', (await fetchPatterns(env, 'm=PL')).data.patterns[0].n === 4);
    ok('the forged late share is marked bad and never counted',
      Number(env.DB.handle.prepare('SELECT COUNT(*) AS n FROM fl_votes WHERE ok = 0').get().n) === 1);
  }
  {
    const env = makeEnv();
    const debit = fixtures.debit;
    const cids = [newCid(), newCid(), newCid(), newCid()];
    // Three phones in one IPv4 /16, then the same /32 in IPv6 spellings.
    await contribute(env, debit.contributions[0], cids[0], '10.9.1.1');
    await contribute(env, debit.contributions[1], cids[1], '10.9.200.3');
    await contribute(env, debit.contributions[2], cids[2], '10.9.7.7');
    ageAll(env);
    await cron(env);
    ok('three aged contributors on one network do not publish', statusOf(env, debit.contributions[0].tag) === 'pending');
    await contribute(env, debit.contributions[3], cids[3], '10.10.0.1');
    ok('a young contributor on a second network does not count yet', statusOf(env, debit.contributions[0].tag) === 'pending');
    ageAll(env);
    await cron(env);
    ok('once it ages, the second network publishes it', statusOf(env, debit.contributions[0].tag) === 'published');
  }
  {
    const env = makeEnv();
    const debit = fixtures.debit;
    await contribute(env, debit.contributions[0], newCid(), '2001:db8::1');
    await contribute(env, debit.contributions[1], newCid(), '2001:0db8:ffff::2');
    await contribute(env, debit.contributions[2], newCid(), '2001:DB8:0:0:0:0:0:3');
    ageAll(env);
    await cron(env);
    ok('IPv6 addresses in one /32 are one network', statusOf(env, debit.contributions[0].tag) === 'pending');
    ok('three IPv6 votes stored one network hash', Number(env.DB.handle.prepare('SELECT COUNT(DISTINCT net) AS n FROM fl_votes').get().n) === 1);
  }
  {
    const env = makeEnv();
    const debit = fixtures.debit;
    await contribute(env, debit.contributions[0], newCid(), '::ffff:10.20.1.1');
    await contribute(env, debit.contributions[1], newCid(), '10.20.9.9');
    ok('an IPv4-mapped IPv6 address is its IPv4 /16',
      Number(env.DB.handle.prepare('SELECT COUNT(DISTINCT net) AS n FROM fl_votes').get().n) === 1);
  }
  {
    const env = makeEnv();
    const debit = fixtures.debit;
    const cids = await seasonedCids(env, 3);
    ok('first aged debit share: pending', (await contribute(env, debit.contributions[0], cids[0], ips[0])).data.status === 'pending');
    ok('second aged debit share: pending', (await contribute(env, debit.contributions[1], cids[1], ips[1])).data.status === 'pending');
    ok('the third distinct aged contributor publishes on its own request',
      (await contribute(env, debit.contributions[2], cids[2], ips[2])).data.status === 'published');
  }
  {
    const env = makeEnv();
    const debit = fixtures.debit;
    const cids = await seasonedCids(env, 3);
    await contribute(env, debit.contributions[0], cids[0], ips[0]);
    await contribute(env, debit.contributions[1], cids[1], ips[1]);
    // Two contributors at the same share point are one point.
    const res = await contribute(env, debit.contributions[1], cids[2], ips[2]);
    ok('a third contributor at an already-used x does not publish', res.data.status === 'pending');
    const again = await contribute(env, debit.contributions[2], cids[2], ips[2]);
    ok("a contributor's first share stands (a second one is ignored)", again.data.status === 'pending' &&
      Number(env.DB.handle.prepare('SELECT COUNT(*) AS n FROM fl_votes WHERE tag = ?').get(debit.pattern.id).n) === 3);
  }
  {
    const env = makeEnv();
    const credit = fixtures.credit;
    const cids = await seasonedCids(env, 5);
    for (let i = 0; i < 4; i++) {
      const res = await contribute(env, credit.contributions[i], cids[i], ips[i]);
      ok(`credit share ${i + 1} of 5: pending`, res.data.status === 'pending');
    }
    ok('the fifth credit contributor publishes it',
      (await contribute(env, credit.contributions[4], cids[4], ips[4])).data.status === 'published');
    const res = await fetchPatterns(env, 'm=PL');
    ok('the credit pattern is served as the fixture', JSON.stringify(res.data.patterns[0]) === JSON.stringify({ id: credit.pattern.id, ...JSON.parse(bodyOf(credit)), n: 5, hv: 0 }));
  }
  {
    // A box that opens to something that is not this tag's pattern.
    const env = makeEnv();
    const text = '{"v":1,"note":"not a pattern"}';
    const tag = hex(text);
    const cids = await seasonedCids(env, 3);
    let last;
    for (let i = 0; i < 3; i++) {
      const { y, box } = sealText(text, tag, 3, i + 1);
      last = await contribute(env, { v: 1, tag, stag: '2'.repeat(64), s: '3'.repeat(64), m: 'PL', d: 'debit', k: 'taught', x: i + 1, y, box },
        cids[i], ips[i]);
    }
    ok('a box that opens to invalid content never publishes', last.data.status === 'pending' && statusOf(env, tag) === 'pending');
    ok('and nothing is stored as its body', env.DB.handle.prepare('SELECT body FROM fl_patterns WHERE tag = ?').get(tag).body === null);
    ok('its provably bogus votes are deleted', Number(env.DB.handle.prepare('SELECT COUNT(*) AS n FROM fl_votes WHERE tag = ?').get(tag).n) === 0);
  }
  {
    // The same bogus group under the real debit tag cannot block the honest one.
    const env = makeEnv();
    const debit = fixtures.debit;
    const text = '{"v":1,"note":"not a pattern"}';
    const cids = await seasonedCids(env, 6);
    for (let i = 0; i < 3; i++) {
      const { y, box } = sealText(text, debit.pattern.id, 3, i + 1);
      await contribute(env, { ...debit.contributions[0], x: i + 1, y, box }, cids[i], ips[i]);
    }
    for (let i = 0; i < 3; i++) await contribute(env, debit.contributions[i], cids[3 + i], ips[i]);
    ok('an honest group publishes after a bogus group under its tag', statusOf(env, debit.pattern.id) === 'published');
  }

  /* ── trust threshold (production values: 7 days, 3 networks, +2) ─── */
  {
    // Debit, all contributors 3 days old (young), 3 networks: needs 5.
    const env = makeEnv({ LOW_TRUST_EXTRA: '2' });
    const { id, ...base } = fixtures.debit.pattern;
    const cids = await seasonedCids(env, 5);
    const results = [];
    for (let i = 0; i < 5; i++) results.push((await contribute(env, seal(base, i + 1), cids[i], ips[i % 3])).data.status);
    ok('young-only debit: 3 and 4 contributors stay pending', results.slice(0, 4).every((r) => r === 'pending'));
    ok('young-only debit publishes at N + 2 = 5', results[4] === 'published');
    ok('and serves n = 5', (await fetchPatterns(env, 'm=PL')).data.patterns[0].n === 5);
  }
  {
    // Debit, all old (8 days) but only 2 networks: needs 5.
    const env = makeEnv({ LOW_TRUST_EXTRA: '2' });
    const { id, ...base } = fixtures.debit.pattern;
    const cids = await seasonedCids(env, 5);
    env.DB.handle.prepare('UPDATE fl_contributors SET first_seen = first_seen - 8 * 86400').run();
    const results = [];
    for (let i = 0; i < 5; i++) results.push((await contribute(env, seal(base, i + 1), cids[i], ips[i % 2])).data.status);
    ok('few-network debit (2 < 3): 4 contributors stay pending', results[3] === 'pending');
    ok('few-network debit publishes at 5', results[4] === 'published');
  }
  {
    // Debit, one contributor 8 days old and 3 networks: N = 3 is enough.
    const env = makeEnv({ LOW_TRUST_EXTRA: '2' });
    const debit = fixtures.debit;
    const cids = await seasonedCids(env, 3);
    env.DB.handle.prepare('UPDATE fl_contributors SET first_seen = first_seen - 8 * 86400 WHERE ch = (SELECT MIN(ch) FROM fl_contributors)').run();
    let last;
    for (let i = 0; i < 3; i++) last = await contribute(env, debit.contributions[i], cids[i], ips[i]);
    ok('old enough and diverse: debit publishes at N = 3', last.data.status === 'published');
  }
  {
    // Young-only debit with 3 contributors on 3 networks: pending until one
    // contributor turns 7 days old, then the cron publishes it.
    const env = makeEnv({ LOW_TRUST_EXTRA: '2' });
    const debit = fixtures.debit;
    const cids = await seasonedCids(env, 3);
    for (let i = 0; i < 3; i++) await contribute(env, debit.contributions[i], cids[i], ips[i]);
    ok('young-only with N contributors: pending', statusOf(env, debit.pattern.id) === 'pending');
    advance(3 * DAY);
    await cron(env);
    ok('still pending at 6 days', statusOf(env, debit.pattern.id) === 'pending');
    advance(1 * DAY + HOUR);
    await cron(env);
    ok('the cron publishes it once the contributors are past 7 days', statusOf(env, debit.pattern.id) === 'published');
  }
  {
    // Credit, young-only: needs 7; the open itself still uses 5 shares.
    const env = makeEnv({ LOW_TRUST_EXTRA: '2' });
    const { id, ...base } = fixtures.credit.pattern;
    const cids = await seasonedCids(env, 7);
    const results = [];
    for (let i = 0; i < 7; i++) results.push((await contribute(env, seal(base, i + 1), cids[i], ips[i % 3])).data.status);
    ok('young-only credit: 5 and 6 contributors stay pending', results[4] === 'pending' && results[5] === 'pending');
    ok('young-only credit publishes at N + 2 = 7', results[6] === 'published');
  }
  {
    // Bogus shares cannot fill the trust margin: they are off the polynomial.
    const env = makeEnv({ LOW_TRUST_EXTRA: '2' });
    const debit = fixtures.debit;
    const cids = await seasonedCids(env, 5);
    for (let i = 0; i < 3; i++) await contribute(env, debit.contributions[i], cids[i], ips[i]);
    for (let i = 3; i < 5; i++) await contribute(env, { ...debit.contributions[0], x: 200 + i, y: `${i}`.repeat(64) }, cids[i], ips[i % 3]);
    ok('3 honest + 2 bogus young shares do not publish', statusOf(env, debit.pattern.id) === 'pending');
  }

  /* ── direction conflict ───────────────────────────────────────────── */
  {
    const env = makeEnv();
    const debit = fixtures.debit;
    const flipped = fixtures.flippedDebit;
    const cids = await seasonedCids(env, 3);
    for (let i = 0; i < 3; i++) await contribute(env, debit.contributions[i], cids[i], ips[i]);
    ok('debit published before the flip arrives', statusOf(env, debit.pattern.id) === 'published');
    const res = await contribute(env, flipped.contributions[0], newCid(), ips[3]);
    ok('a single unaged flipped contribution does not conflict the published layout',
      res.data.status === 'pending' && statusOf(env, debit.pattern.id) === 'published');
    await cron(env);
    ok('nor does the next cron while it is young', statusOf(env, debit.pattern.id) === 'published');
    advance(72 * HOUR);
    await cron(env);
    ok('once its contributor is past the age gate, the cron marks the flipped row conflict',
      statusOf(env, flipped.pattern.id) === 'conflict');
    ok('and revokes the published debit row', statusOf(env, debit.pattern.id) === 'conflict');
    const get = await fetchPatterns(env, 'm=PL');
    ok('GET no longer serves it', get.data.patterns.length === 0);
    ok('GET lists both tags as revoked',
      get.data.revoked.includes(debit.pattern.id) && get.data.revoked.includes(flipped.pattern.id) && get.data.revoked.length === 2);
    const more = await contribute(env, debit.contributions[3], newCid(), ips[4]);
    ok('a further debit contribution stays conflict', more.data.status === 'conflict');
    for (let i = 1; i < 5; i++) await contribute(env, flipped.contributions[i], newCid(), ips[i]);
    ageAll(env);
    await cron(env);
    ok('the flipped pattern never publishes, even with five aged shares', statusOf(env, flipped.pattern.id) === 'conflict');
  }
  {
    const env = makeEnv();
    const debit = fixtures.debit;
    const cids = await seasonedCids(env, 4);
    for (let i = 0; i < 3; i++) await contribute(env, debit.contributions[i], cids[i], ips[i]);
    const res = await contribute(env, fixtures.flippedDebit.contributions[0], cids[3], ips[3]);
    ok('an aged flipped contributor conflicts a published layout on its own request',
      res.data.status === 'conflict' && statusOf(env, debit.pattern.id) === 'conflict');
  }
  {
    const env = makeEnv();
    await contribute(env, fixtures.flippedDebit.contributions[0], newCid(), ips[0]);
    const res = await contribute(env, fixtures.debit.contributions[0], newCid(), ips[1]);
    ok('two young opposite claims leave both pending', res.data.status === 'pending' &&
      statusOf(env, fixtures.flippedDebit.pattern.id) === 'pending');
    ageAll(env);
    await cron(env);
    ok('conflict is symmetric once both sides are aged', statusOf(env, fixtures.flippedDebit.pattern.id) === 'conflict' &&
      statusOf(env, fixtures.debit.pattern.id) === 'conflict');
  }
  {
    // A young forged claim on another tag cannot ride on the real layout's aged votes.
    const env = makeEnv();
    const debit = fixtures.debit;
    const cids = await seasonedCids(env, 2);
    for (let i = 0; i < 2; i++) await contribute(env, debit.contributions[i], cids[i], ips[i]);
    await contribute(env, { ...fixtures.credit.contributions[0], stag: debit.contributions[0].stag }, newCid(), ips[2]);
    await cron(env);
    ok('a young forged opposite claim conflicts nothing', statusOf(env, debit.pattern.id) === 'pending' &&
      statusOf(env, fixtures.credit.pattern.id) === 'pending');
  }

  /* ── demotions ────────────────────────────────────────────────────── */
  {
    const env = makeEnv();
    const debit = fixtures.debit;
    const cids = await seasonedCids(env, 3);
    for (let i = 0; i < 3; i++) await contribute(env, debit.contributions[i], cids[i], ips[i]);
    const tag = debit.pattern.id;
    const unknown = await demote(env, 'e'.repeat(64), newCid());
    ok('demote of an unknown tag answers like a pending one', unknown.status === 200 && JSON.stringify(unknown.data) === '{"status":"pending"}');
    ok('and stores no demotion for it', count(env, 'fl_demotions') === 0);
    const a = newCid();
    ok('one demoter leaves it published', (await demote(env, tag, a)).data.status === 'published');
    ok('the same demoter twice is still one', (await demote(env, tag, a, 'correction')).data.status === 'published');
    ok('a second distinct demoter revokes it', (await demote(env, tag, newCid(), 'correction')).data.status === 'revoked');
    const get = await fetchPatterns(env, 'm=PL');
    ok('GET moves it to revoked', get.data.patterns.length === 0 && JSON.stringify(get.data.revoked) === JSON.stringify([tag]));
    ok('a contribution after revocation reports revoked', (await contribute(env, debit.contributions[3], newCid(), ips[3])).data.status === 'revoked');
    advance(91 * DAY);
    const old = await fetchPatterns(env, 'm=PL');
    ok('a revocation older than 90 days drops off the revoked list', old.data.revoked.length === 0);
  }
  {
    const env = makeEnv();
    const credit = fixtures.credit;
    const cids = await seasonedCids(env, 5);
    for (let i = 0; i < 4; i++) await contribute(env, credit.contributions[i], cids[i], ips[i]);
    await demote(env, credit.pattern.id, newCid());
    await demote(env, credit.pattern.id, newCid());
    ok('two demoters revoke a pending pattern', statusOf(env, credit.pattern.id) === 'revoked');
    ok('which then never publishes', (await contribute(env, credit.contributions[4], cids[4], ips[4])).data.status === 'revoked');
  }

  /* ── prefix and market filtering ──────────────────────────────────── */
  {
    const env = makeEnv();
    const { id, ...base } = fixtures.debit.pattern;
    const other = { ...base, s: `3f${'0'.repeat(62)}` };
    const german = { ...base, m: 'DE', c: 'EUR', s: `3f${'1'.repeat(62)}` };
    const cids = await seasonedCids(env, 3);
    for (const p of [base, other, german]) {
      for (let i = 0; i < 3; i++) await contribute(env, seal(p, i + 10), cids[i], ips[i]);
    }
    ok('three patterns published', Number(env.DB.handle.prepare("SELECT COUNT(*) AS n FROM fl_patterns WHERE status = 'published'").get().n) === 3);
    const ids = async (query) => (await fetchPatterns(env, query)).data.patterns.map((p) => p.s.slice(0, 2)).sort().join(',');
    ok('no p: every published pattern of the market', (await ids('m=PL')) === '3f,cb');
    ok('p=cb: only the cb bucket', (await ids('m=PL&p=cb')) === 'cb');
    ok('p=3f: only the 3f bucket of this market', (await ids('m=PL&p=3f')) === '3f');
    ok('p=cb,3f,cb: both, once each', (await ids('m=PL&p=cb,3f,cb')) === '3f,cb');
    ok('p=00: nothing', (await ids('m=PL&p=00')) === '');
    ok('another market sees only its own', (await ids('m=DE')) === '3f');
    ok('a market with nothing is empty', (await ids('m=FR')) === '');
    await demote(env, seal(other, 1).tag, newCid());
    await demote(env, seal(other, 1).tag, newCid());
    const filtered = await fetchPatterns(env, 'm=PL&p=cb');
    ok('the revoked list honours the prefix filter', filtered.data.revoked.length === 0);
    ok('and lists the revoked tag in its own bucket', (await fetchPatterns(env, 'm=PL&p=3f')).data.revoked[0] === seal(other, 1).tag);
  }

  /* ── retention ────────────────────────────────────────────────────── */
  {
    const env = makeEnv();
    const debit = fixtures.debit;
    const credit = fixtures.credit;
    const cids = await seasonedCids(env, 3);
    for (let i = 0; i < 3; i++) await contribute(env, debit.contributions[i], cids[i], ips[i]);
    await contribute(env, credit.contributions[0], newCid(), ips[0]);
    await contribute(env, fixtures.flippedDebit.contributions[0], newCid(), ips[1]);
    ageAll(env);
    await cron(env);
    ok('setup: debit and flipped now conflict, credit pending', statusOf(env, debit.pattern.id) === 'conflict' &&
      statusOf(env, credit.pattern.id) === 'pending');
    const { id, ...base } = debit.pattern;
    const kept = { ...base, s: `aa${'0'.repeat(62)}` };
    for (let i = 0; i < 3; i++) await contribute(env, seal(kept, i + 1), cids[i], ips[i]);
    ok('setup: an unrelated pattern is published', statusOf(env, seal(kept, 1).tag) === 'published');
    advance(29 * DAY);
    await cron(env);
    ok('nothing is deleted at 29 days', count(env, 'fl_patterns') === 5);
    advance(2 * DAY);
    await cron(env);
    ok('a pending pattern older than 30 days is deleted', statusOf(env, credit.pattern.id) === null);
    ok('conflict patterns older than 30 days are deleted', statusOf(env, debit.pattern.id) === null &&
      statusOf(env, fixtures.flippedDebit.pattern.id) === null);
    ok('the published pattern is kept', statusOf(env, seal(kept, 1).tag) === 'published');
    ok('with the deleted patterns go their votes', Number(env.DB.handle.prepare(
      'SELECT COUNT(*) AS n FROM fl_votes WHERE tag NOT IN (SELECT tag FROM fl_patterns)').get().n) === 0);
    const before = count(env, 'fl_contributors');
    advance(60 * DAY);
    const fresh = newCid();
    await contribute(env, credit.contributions[1], fresh, ips[2]);
    await cron(env);
    ok('contributors silent for 90 days are deleted, active ones kept', before > 1 && count(env, 'fl_contributors') === 1);
  }
  {
    const env = makeEnv();
    const credit = fixtures.credit;
    await contribute(env, credit.contributions[0], newCid(), ips[0]);
    await demote(env, credit.pattern.id, newCid());
    advance(31 * DAY);
    await cron(env);
    ok('demotions of a deleted pattern are deleted with it', count(env, 'fl_demotions') === 0 && count(env, 'fl_patterns') === 0);
  }

  /* ── what is never stored ─────────────────────────────────────────── */
  {
    const env = makeEnv();
    const cid = 'abcdef0123456789abcdef0123456789';
    await contribute(env, fixtures.debit.contributions[0], cid, '203.0.113.77');
    await demote(env, fixtures.debit.pattern.id, cid);
    const dump = JSON.stringify(['fl_contributors', 'fl_patterns', 'fl_votes', 'fl_demotions']
      .map((t) => env.DB.handle.prepare(`SELECT * FROM ${t}`).all()));
    ok('no table holds the IP address or its /16', !dump.includes('203.0.113') && !dump.includes('203.0'));
    ok('no table holds the install id', !dump.includes(cid));
    ok('the ASN is stored only as an HMAC', !dump.includes('64500'));
    const vote = env.DB.handle.prepare('SELECT net, asn FROM fl_votes').get();
    ok('network and ASN are 64-hex HMACs', /^[a-f0-9]{64}$/.test(vote.net) && /^[a-f0-9]{64}$/.test(vote.asn));
    const noAsn = makeEnv();
    await call(noAsn, 'POST', '/v1/contribute', { body: envelope(fixtures.debit.contributions[0], ensureTestKey(noAsn, cid)), asn: null });
    ok('no cf.asn stores a NULL asn', noAsn.DB.handle.prepare('SELECT asn FROM fl_votes').get().asn === null);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
