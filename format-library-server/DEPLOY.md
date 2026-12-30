# Deploying the format library Worker

One Cloudflare Worker (`wafra-format-library`) on the same Cloudflare account
as `wafra-relay`, bound to one D1 database. Pick the database first:

- **Option (a): share the relay's existing `wafra` database.** Works today,
  when the account has no free D1 slot. Every table and index this Worker uses
  is `fl_`-prefixed, and `schema.sql` contains only `CREATE TABLE IF NOT
  EXISTS fl_...` and `CREATE INDEX IF NOT EXISTS fl_...` (test/schema.test.cjs
  and `scripts/d1.mjs` both refuse anything else), so applying it drops,
  alters and writes nothing the relay owns. Rules: **this Worker never
  applies `server/schema.sql` or the relay's migrations, and the relay never
  applies this `schema.sql`.** Both Workers then share one database's size
  and request limits, and a relay database restore also rewinds the library.
- **Option (b): its own `wafra-format-library` database**, once a D1 slot is
  free (delete an unused database) or the account is on Workers Paid. Fully
  separate from the relay; this is the cleaner end state.

The Worker configuration selects the existing `wafra` database.

Run everything from the repository root, in this order.

```bash
# 0. Toolchain
npm --prefix format-library-server ci
npx --prefix format-library-server wrangler login        # or export CLOUDFLARE_API_TOKEN

# 1. Prove it builds and passes before anything is touched
npm --prefix format-library-server test
npm --prefix format-library-server run typecheck
npm --prefix format-library-server run build:check
```

### 2a. Option (a): bind the relay's database

Edit `format-library-server/wrangler.toml` under `[[d1_databases]]`:

```toml
database_name = "wafra"
database_id = "e0fcaf90-5eb3-4e5f-9b31-c4ed59803154"   # the same id as server/wrangler.toml
```

Then apply only this Worker's prefixed tables:

```bash
npm --prefix format-library-server run migrate
# = node scripts/d1.mjs migrate: checks the id, re-checks schema.sql is fl_-only CREATE IF NOT EXISTS,
#   then: wrangler d1 execute wafra --remote --file=./schema.sql --yes
```

With the name set to `wafra`, `npm run setup` also works and **never creates
a database**: it only looks the existing one up and writes its id (and stops
if it cannot see it).

### 2b. Option (b): a database of its own

Keep `database_name = "wafra-format-library"` and run:

```bash
npm --prefix format-library-server run setup
# finds or creates wafra-format-library, writes its id into wrangler.toml, applies schema.sql
```

By hand instead:

```bash
cd format-library-server
npx --no-install wrangler d1 create wafra-format-library
# paste the printed uuid into wrangler.toml as database_id (replacing REPLACE_WITH_D1_DATABASE_ID)
npx --no-install wrangler d1 execute wafra-format-library --remote --file=./schema.sql --yes
```

Moving from (a) to (b) later means a new database and an empty library (the
pending votes and published patterns stay in `wafra`'s `fl_` tables, which
can then be dropped by hand once nothing binds them).

### 3. Deploy, then the secret

```bash
# predeploy re-checks the database id and re-applies schema.sql (idempotent)
npm --prefix format-library-server run deploy

# The HMAC salt, generated and piped straight in: never echoed, never in shell history as a value
openssl rand -base64 32 | (cd format-library-server && npx --no-install wrangler secret put FL_SALT)

# Smoke test (replace the host with the one deploy printed)
curl -s https://wafra-format-library.<account>.workers.dev/v1/health
curl -s 'https://wafra-format-library.<account>.workers.dev/v1/patterns?m=PL'
```

`npm run deploy` refuses to run while `database_id` is still the
placeholder. **Commit the `wrangler.toml` change** for whichever option you
chose: a D1 binding is resolved at build time, so the id has to be in the
file. It is not a secret.

The secret goes in after the first deploy because `wrangler secret put` on a
Worker that does not exist yet asks a question, and a piped stdin cannot
answer it. Between steps 3 and 4, `POST /v1/contribute` and
`POST /v1/demote` answer 503 and `GET /v1/patterns` works; that is the
intended degraded state. `wrangler secret put` deploys the secret at once, no
second deploy needed. Set it once: rotating it makes every contributor
look new (the 72-hour age restarts) and splits pending votes.

## Notes

- **Rate limiters.** `namespace_id` 26112901 (fetch, 60/60 s per IP) and
  26112902 (contribute and demote, 30/60 s per IP) must be unused elsewhere
  in the account; the relay uses 26091701..26091703.
- **Retention.** The library Durable Object schedules hourly maintenance once
  a verified registration occurs. It runs publication and expiry for the
  library tables.
- **Logs.** Invocation logs are off and the Worker logs nothing.
- **Schema changes** after the first deploy: additive only, `fl_`-prefixed,
  and as `CREATE ... IF NOT EXISTS` in `schema.sql` where possible. A column
  added to an existing table needs a separate `ALTER TABLE fl_...` file run
  by hand (never through `schema.sql`, which must stay create-only); with
  option (a), never through the relay's migrations directory.
- **Free plan.** 10 ms CPU per request. A publish is one 32-byte
  interpolation and one AES-GCM open of at most 4 KB; `GET /v1/patterns`
  splices stored bodies instead of parsing them.
- **The app** is not pointed at this Worker until `FORMAT_LIBRARY_URL` is set
  in a release (design doc, section 7).

## Play Integrity readiness

Set `PLAY_INTEGRITY_SIGNERS` to Wafra's Play app-signing certificate SHA-256
digest. Set `PLAY_INTEGRITY_SERVICE_ACCOUNT` with the protected JSON for a
dedicated service account in the linked project using
`wrangler secret put PLAY_INTEGRITY_SERVICE_ACCOUNT`. The verifier needs no
Play publishing permissions. Writes return 503 until the signer, verifier
account and `FL_SALT` are present.

Choose `bundle=true` and `format_library=true` for the Android build sent to
Play internal testing. Install the bundle through Play and enable message
pattern sharing in Settings. The normal build leaves the library URL unset.

The cohort starts empty. After witnessing enrollment on a physically
distinct test phone, assign its keyed fingerprint a slot in
`fl_reviewed_devices`. Reuse that slot when its key changes. The app uses no
SIM, advertising ID, IMEI, or device serial for counting phones. The
9-to-10 test requires identical valid shares that pass the existing age
and network checks.
