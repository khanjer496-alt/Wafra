// "A report arrived" mails to the owner, through the real Worker and a real
// SQLite database built from schema.sql plus every migration (D1 IS SQLite).
//
// What has to hold: the mail names the report and never quotes it, it cannot
// slow down or fail the report, and a flood of reports stays a trickle of mail.
const fs = require('node:fs');
const path = require('node:path');
const { webcrypto } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

globalThis.crypto ??= webcrypto;
const worker = require('../.test-build/worker.cjs').default;

// The hourly few are counted per clock hour. A fixed clock keeps a run that
// starts at 10:59:59 from spanning two of them.
const realNow = Date.now;
const HOUR_MS = 3_600_000;
const midHour = Math.floor(realNow() / HOUR_MS) * HOUR_MS + HOUR_MS / 2;
let clock = midHour;
Date.now = () => clock;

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

const serverRoot = path.join(__dirname, '..');

function makeDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(path.join(serverRoot, 'schema.sql'), 'utf8'));
  const migrations = path.join(serverRoot, 'migrations');
  for (const name of fs.readdirSync(migrations).filter((file) => file.endsWith('.sql')).sort()) {
    db.exec(fs.readFileSync(path.join(migrations, name), 'utf8'));
  }
  // `failOn` makes D1 throw for statements that contain this text.
  const seam = { failOn: null };
  const run = (sql, action) => {
    if (seam.failOn && sql.includes(seam.failOn)) throw new Error('D1 is unavailable');
    return action();
  };
  const statement = (sql, params = []) => ({
    bind: (...values) => statement(sql, values),
    first: async () => run(sql, () => db.prepare(sql).get(...params) ?? null),
    all: async () => run(sql, () => ({ results: db.prepare(sql).all(...params) })),
    run: async () => run(sql, () => {
      const result = db.prepare(sql).run(...params);
      return { success: true, meta: { changes: Number(result.changes) } };
    }),
  });
  return { handle: db, seam, prepare: (sql) => statement(sql), batch: async () => [] };
}

const MESSAGE = 'My salary from ACME LLC shows twice, 12,345.67 on card 4242.';
const report = (over = {}) => ({
  schema: 1, text: MESSAGE, appVersion: '1.0.8', platform: 'android', locale: 'en-AE',
  aiReviewConsent: false, diagnostic: { reportSchema: 1, topic: 'broken' }, ...over,
});

/** A Worker with an owner mailbox. `send` may be replaced to fail or to hang. */
function setup(over = {}) {
  const mail = [];
  const env = {
    DB: makeDb(),
    REPORT_EMAIL: 'owner@example.test',
    REPORT_FROM_EMAIL: 'reports@example.test',
    DIAGNOSTIC_EMAIL: { send: async (message) => { mail.push(message); return { messageId: 'm' }; } },
    ...over,
  };
  const pending = [];
  const ctx = { waitUntil: (promise) => pending.push(promise) };
  const send = async (body = report()) => {
    const res = await worker.fetch(new Request('https://relay.test/v1/feedback', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    }), env, ctx);
    return { status: res.status, ...(await res.json()) };
  };
  return {
    env, mail, pending, send,
    settled: () => Promise.all(pending.splice(0)),
    cron: () => worker.scheduled({ scheduledTime: clock, cron: '*/30 * * * *' }, env),
    waiting: () => env.DB.handle.prepare(
      "SELECT window_start, request_count FROM feedback_limits WHERE id = 'notice-held'").get() ?? null,
    /** As if the reports that are waiting had arrived this much earlier. */
    age: (seconds) => {
      env.DB.handle.prepare('UPDATE feedback SET created_at = created_at - ?').run(seconds);
      env.DB.handle.prepare(
        "UPDATE feedback_limits SET window_start = window_start - ? WHERE id = 'notice-held'").run(seconds);
    },
    stored: () => env.DB.handle.prepare('SELECT COUNT(*) AS n FROM feedback').get().n,
  };
}
const words = (message) => `${message.subject}\n${message.text}`;
const nextHour = () => { clock += HOUR_MS; };

(async () => {
  /* ─────────────────────────── one report ─────────────────────────── */
  {
    const w = setup();
    const sent = await w.send();
    await w.settled();
    ok('one report sends one mail', sent.status === 202 && w.mail.length === 1, `${w.mail.length} mails`);
    const message = w.mail[0] ?? { subject: '', text: '' };
    ok('it goes to the configured mailbox from the configured sender',
      message.to === 'owner@example.test' && message.from === 'reports@example.test');
    ok('it carries the reference, the platform and the app version',
      message.text.includes(sent.id) && /Android/.test(message.text) && message.text.includes('1.0.8') &&
        message.subject.includes(sent.id.slice(0, 8)), words(message));
    ok('it never carries the message, the language or the diagnostic',
      !/salary|ACME|12,345|4242|en-AE|broken|reportSchema/i.test(JSON.stringify(message)) &&
        message.attachments === undefined, JSON.stringify(message));
    ok('it says when the report is deleted', /14 days/.test(message.text));
  }

  /* ───────────────────────── nothing configured ───────────────────────── */
  for (const missing of ['DIAGNOSTIC_EMAIL', 'REPORT_EMAIL', 'REPORT_FROM_EMAIL']) {
    const w = setup({ [missing]: undefined });
    const sent = await w.send();
    await w.settled();
    await w.cron();
    ok(`without ${missing} the report is stored and no mail is tried`,
      sent.status === 202 && w.stored() === 1 && w.mail.length === 0 && w.waiting() === null);
  }

  /* ───────────────── the report never waits for the mail ───────────────── */
  {
    const w = setup({ DIAGNOSTIC_EMAIL: { send: () => new Promise(() => {}) } });
    const sent = await w.send();
    ok('a mail service that never answers does not hold the report', sent.status === 202 && w.pending.length === 1);
  }
  {
    const w = setup({ DIAGNOSTIC_EMAIL: { send: async () => { throw new Error('mail is down'); } } });
    const sent = await w.send();
    let unhandled = null;
    await w.settled().catch((error) => { unhandled = error; });
    ok('a mail service that fails does not fail the report',
      sent.status === 202 && w.stored() === 1 && unhandled === null);
    ok('a report whose mail failed waits for the summary', w.waiting()?.request_count === 1);
  }
  {
    const w = setup();
    w.env.DB.seam.failOn = "'notice";
    const sent = await w.send();
    let unhandled = null;
    await w.settled().catch((error) => { unhandled = error; });
    ok('a database error while counting mail does not fail the report', sent.status === 202 && unhandled === null);
  }

  /* ─────────────────────────────── a flood ─────────────────────────────── */
  {
    const w = setup();
    const ids = [];
    for (let i = 0; i < 60; i += 1) ids.push((await w.send()).id);
    await w.settled();
    const separate = w.mail.length;
    ok('a flood of reports sends only a few separate mails', separate >= 1 && separate <= 5, `${separate} mails`);
    ok('the rest are counted', w.waiting()?.request_count === 60 - separate, JSON.stringify(w.waiting()));

    await w.cron();
    ok('the summary waits for the hour to pass', w.mail.length === separate);

    // The clock hour turns over while a summary is waiting.
    nextHour();
    const late = await w.send();
    await w.settled();
    ok('a report that arrives while a summary is waiting joins it',
      w.mail.length === separate && w.waiting()?.request_count === 61 - separate);

    w.age(HOUR_MS / 1000 + 60);
    // Two overlapping runs must not both send it.
    await Promise.all([w.cron(), w.cron()]);
    const summary = w.mail[separate] ?? { subject: '', text: '' };
    const listed = [...ids, late.id].filter((id) => summary.text.includes(id));
    ok('then one summary goes out', w.mail.length === separate + 1 && w.waiting() === null, `${w.mail.length} mails`);
    ok('the summary says how many there were', new RegExp(`\\b${61 - separate} reports\\b`).test(words(summary)), words(summary));
    ok('the summary names some of them and counts the others',
      listed.length === 20 && summary.text.includes(`and ${61 - separate - 20} more`), `${listed.length} listed`);
    ok('the summary never carries a message either', !/salary|ACME|12,345|4242|en-AE/i.test(JSON.stringify(summary)));

    await w.cron();
    ok('a summary is sent once', w.mail.length === separate + 1);

    const after = await w.send();
    await w.settled();
    ok('after the summary a report gets its own mail again',
      w.mail.length === separate + 2 && w.mail.at(-1).text.includes(after.id));
  }

  /* ─────────────────────── a summary that cannot go ─────────────────────── */
  {
    let down = true;
    const mail = [];
    const w = setup({ DIAGNOSTIC_EMAIL: { send: async (message) => { if (down) throw new Error('mail is down'); mail.push(message); return { messageId: 'm' }; } } });
    const sent = await w.send();
    await w.settled();
    w.age(HOUR_MS / 1000 + 60);
    const before = w.waiting();
    let threw = null;
    await w.cron().catch((error) => { threw = error; });
    ok('a summary that fails stays for the next run and does not stop the job',
      threw === null && JSON.stringify(w.waiting()) === JSON.stringify(before) && before?.request_count === 1);
    down = false;
    await w.cron();
    ok('and is sent by the next one', mail.length === 1 && mail[0].text.includes(sent.id) && w.waiting() === null);
    ok('one waiting report is not called "1 reports"', !/\b1 reports\b/.test(words(mail[0] ?? { subject: '', text: '' })));
  }

  /* ─────────────────────── the tester diagnostic copy ─────────────────────── */
  {
    const w = setup();
    const tester = report({ text: 'Android tester diagnostics.', diagnostic: { rows: 3 } });
    await w.send(tester);
    await w.settled();
    ok('a tester diagnostic keeps its one mail with the attachment',
      w.mail.length === 1 && w.mail[0].attachments?.length === 1);
    for (let i = 0; i < 20; i += 1) await w.send(tester);
    await w.settled();
    ok('tester diagnostics share the same few mails an hour', w.mail.length <= 5, `${w.mail.length} mails`);
    ok('and the rest wait for the same summary', w.waiting()?.request_count === 21 - w.mail.length);
  }

  /* ─────────────────────── nothing a sender can plant ─────────────────────── */
  {
    const w = setup();
    await w.send(report({ appVersion: 'login.example.com' }));
    await w.settled();
    ok('a "version" that is not a version number is not repeated',
      w.mail.length === 1 && !/example\.com/.test(words(w.mail[0])), words(w.mail[0] ?? { subject: '', text: '' }));
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
