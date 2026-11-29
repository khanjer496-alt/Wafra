// This Worker may share the relay's D1 database (DEPLOY.md, option a). These
// checks keep that safe: schema.sql only creates fl_-prefixed tables and
// indexes, nothing it names exists in the relay's schema, every query in the
// Worker touches only fl_ tables, and the config still names both options.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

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

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const strip = (sql) => sql.replace(/--[^\n]*/g, '');
const schema = strip(read('schema.sql'));
const statements = schema.split(';').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean);

ok('schema.sql has statements', statements.length >= 4);
ok('every statement is CREATE TABLE/INDEX IF NOT EXISTS fl_...', statements.every((s) =>
  /^CREATE TABLE IF NOT EXISTS fl_\w+ \(/.test(s) || /^CREATE INDEX IF NOT EXISTS fl_\w+ ON fl_\w+ \(/.test(s)),
statements.find((s) => !/^CREATE (TABLE|INDEX) IF NOT EXISTS fl_/.test(s)));
ok('nothing drops, alters, writes or changes settings',
  !/\b(DROP|ALTER|DELETE|INSERT|UPDATE|REPLACE|PRAGMA|ATTACH|VACUUM|TRIGGER|VIEW)\b/i.test(schema));
const check = spawnSync(process.execPath, [path.join(root, 'scripts/d1.mjs'), 'schema-check'], { encoding: 'utf8' });
ok('scripts/d1.mjs accepts this schema (its own guard)', check.status === 0, check.stderr);

const ours = new Set([...schema.matchAll(/CREATE (?:TABLE|INDEX) IF NOT EXISTS (\w+)/g)].map((m) => m[1]));
const relayDir = path.join(root, '..', 'server');
const relaySql = [path.join(relayDir, 'schema.sql'),
  ...fs.readdirSync(path.join(relayDir, 'migrations')).filter((f) => f.endsWith('.sql')).map((f) => path.join(relayDir, 'migrations', f))]
  .map((f) => strip(fs.readFileSync(f, 'utf8'))).join('\n');
const relay = new Set([...relaySql.matchAll(/CREATE (?:UNIQUE )?(?:TABLE|INDEX)(?: IF NOT EXISTS)? (\w+)/gi)].map((m) => m[1]));
ok('the relay schema was read', relay.size > 5);
ok('no table or index name collides with the relay', [...ours].every((name) => !relay.has(name)));
ok('the relay has no fl_ names of its own', [...relay].every((name) => !name.startsWith('fl_')));

const src = [read('src/index.ts'), read('src/integrity-routes.ts')].join('\n');
const referenced = [...src.matchAll(/\b(?:FROM|JOIN|INTO|UPDATE)\s+(?!SET\b)(\w+)/g)].map((m) => m[1]);
ok('every table the Worker queries is fl_-prefixed', referenced.length > 10 && referenced.every((t) => t.startsWith('fl_')),
  referenced.filter((t) => !t.startsWith('fl_')).join(','));

const toml = read('wrangler.toml');
const relayToml = fs.readFileSync(path.join(relayDir, 'wrangler.toml'), 'utf8');
const relayDatabaseId = /^database_id = "([^"]+)"$/m.exec(relayToml)?.[1];
ok('the library binds the existing wafra D1 database', /^database_name = "wafra"$/m.test(toml) &&
  /^database_id = "([^"]+)"$/m.exec(toml)?.[1] === relayDatabaseId && Boolean(relayDatabaseId));
ok('the config comment names both database options', /option \(a\)/i.test(toml) && /option \(b\)/i.test(toml) &&
  toml.includes('e0fcaf90-5eb3-4e5f-9b31-c4ed59803154'));
for (const name of ['YOUNG_CONTRIBUTOR_DAYS = "7"', 'DIVERSE_NETWORKS = "3"', 'LOW_TRUST_EXTRA = "2"', 'MIN_CONTRIBUTOR_AGE_HOURS = "72"']) {
  ok(`wrangler.toml sets ${name}`, toml.includes(name));
}
const ids = [...toml.matchAll(/namespace_id = "(\d+)"/g)].map((m) => m[1]);
ok('rate limiter namespaces do not collide with the relay', ids.length === 2 && ids.every((id) => !relayToml.includes(`"${id}"`)));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
