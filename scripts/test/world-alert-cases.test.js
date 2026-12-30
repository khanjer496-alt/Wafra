// Bank messages with one trap each, read through the app's own Android and iPhone import paths
// (fixtures/world-alert-cases.json). Every row pins what the person would see on each phone: `android`,
// `iphone` (a text imported from the message History, without its sender) and `live` (the same text, or a
// notice of a chosen app, as the iPhone hands it over when it arrives), the last two only where they differ:
//
//   "added debit 550 JPY | FamilyMart | 1234"   added by itself: side, amount in minor units, shop, card, own move
//   "asks debit 7500 USD"                        waits in Review
//   "asks which way 7500 USD"                    waits in Review, and the app does not know the side
//   "nothing"                                    the app stays silent
//
// The texts are written from knowledge of how banks write; every name, number and shop is invented.
// Groups marked `never` hold messages that must not be added by either phone, whatever else changes.
//
// After an intended change, `node scripts/test/world-alert-cases.test.js --write` rewrites the outcomes.
// Read the resulting diff row by row: it is the list of what people will see differently.
const fs = require('fs');
const path = require('path');
const { evaluate, told } = require('../parser-global-eval/world/run.cjs');

const FILE = path.join(__dirname, 'fixtures', 'world-alert-cases.json');
const { groups } = JSON.parse(fs.readFileSync(FILE, 'utf8'));

let pass = 0;
let fail = 0;
function ok(name, condition, detail) {
  if (condition) { pass += 1; console.log(`✓ ${name}`); }
  else { fail += 1; console.log(`✗ ${name}`, detail === undefined ? '' : JSON.stringify(detail, null, 1)); }
}

const asRow = (row, id) => ({
  id, market: row.market, ledger: row.ledger, body: row.body, expect: { tx: false },
  ...(row.app
    // Without a package the app is known by its name alone, as most banks' apps are.
    ? { channel: 'push', app: row.app, sender: '', title: row.title ?? '', ...(row.pkg ? { pkg: row.pkg, sourceClass: 'trusted-bank' } : {}) }
    : { channel: 'sms', sender: row.sender ?? '' }),
});

(async () => {
  const flat = groups.flatMap((group, g) => group.rows.map((row, r) => ({ group, row, id: `case-${g}-${r}` })));
  const seen = new Map(flat.map(({ id }) => [id, {}]));
  for (const { row, phone, kind, got } of await evaluate(flat.map(({ row, id }) => asRow(row, id)))) {
    seen.get(row.id)[phone] = told({ kind, got });
  }

  if (process.argv.includes('--write')) {
    for (const { row, id } of flat) {
      const now = seen.get(id);
      row.android = now.android;
      for (const phone of ['iphone', 'live']) if (now[phone] === undefined || now[phone] === now.android) delete row[phone]; else row[phone] = now[phone];
    }
    fs.writeFileSync(FILE, `${JSON.stringify({ groups }, null, 1)}\n`);
    console.log(`wrote ${flat.length} outcomes to ${path.relative(process.cwd(), FILE)}`);
    return;
  }

  const bodies = flat.map(({ row }) => [row.market, row.ledger, row.app ? `@${row.app}` : row.sender, row.title ?? '', row.body].join('|'));
  ok(`no case is listed twice (${flat.length} rows, ${groups.length} groups)`, new Set(bodies).size === bodies.length,
    bodies.filter((body, i) => bodies.indexOf(body) !== i));

  for (const group of groups) {
    const changed = [];
    const added = [];
    for (const { row, id } of flat.filter((entry) => entry.group === group)) {
      const now = seen.get(id);
      for (const phone of ['android', 'iphone', 'live']) {
        // A notification is in no message History, and Google's and Samsung's wallets are on no iPhone.
        if (now[phone] === undefined) continue;
        const pinned = row[phone] ?? row.android;
        if (now[phone] !== pinned) changed.push({ phone, market: row.market, body: row.body, pinned, now: now[phone] });
        if (group.never && now[phone].startsWith('added')) added.push({ phone, market: row.market, body: row.body, now: now[phone] });
      }
    }
    ok(`${group.name} (${group.rows.length})`, changed.length === 0, changed);
    if (group.never) ok(`${group.name}: none is added`, added.length === 0, added);
  }

  console.log(`\nworld-alert-cases: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((error) => { console.error(error); process.exit(1); });
