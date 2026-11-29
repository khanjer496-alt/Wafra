# Deploying the format library Worker

One Cloudflare Worker (`wafra-format-library`) and one D1 database
(`wafra-format-library`), on the same Cloudflare account as `wafra-relay`.
Nothing here touches the relay, its database or its secrets.

Run everything from the repository root, in this order.

```bash
# 0. Toolchain (format-library-server/node_modules is a symlink to server/node_modules)
npm --prefix server ci
npx --prefix server wrangler login        # or export CLOUDFLARE_API_TOKEN

# 1. Prove it builds and passes before anything is created
npm --prefix format-library-server test
npm --prefix format-library-server run typecheck
npm --prefix format-library-server run build:check

# 2. Create (or find) the database, write its id into wrangler.toml, apply schema.sql
npm --prefix format-library-server run setup

# 3. Deploy (predeploy re-checks the database id and re-applies schema.sql)
npm --prefix format-library-server run deploy

# 4. The HMAC salt, generated and piped straight in: never echoed, never in shell history as a value
openssl rand -base64 32 | (cd format-library-server && npx --no-install wrangler secret put FL_SALT)

# 5. Smoke test (replace the host with the one deploy printed)
curl -s https://wafra-format-library.<account>.workers.dev/v1/health
curl -s 'https://wafra-format-library.<account>.workers.dev/v1/patterns?m=PL'
```

## The steps by hand

If `npm run setup` cannot be used, step 2 is:

```bash
cd format-library-server
npx --no-install wrangler d1 create wafra-format-library
# paste the printed uuid into wrangler.toml as database_id (replacing REPLACE_WITH_D1_DATABASE_ID)
npx --no-install wrangler d1 execute wafra-format-library --remote --file=./schema.sql --yes
```

`scripts/d1.mjs` is a copy of `server/scripts/d1.mjs` with this database's
name. `npm run deploy` refuses to run while `database_id` is still the
placeholder. **Commit the `wrangler.toml` change**: a D1 binding is resolved
at build time, so the id has to be in the file. It is not a secret.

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
- **Cron.** Hourly (`0 * * * *`): publishes patterns whose contributors have
  aged in, then retention. Check it in the dashboard under the Worker's
  Triggers after the first deploy.
- **Logs.** Invocation logs are off and the Worker logs nothing.
- **Schema changes** after the first deploy go in a new `migrations/` file,
  additive only, applied with
  `npx --no-install wrangler d1 migrations apply wafra-format-library --remote`
  (add that to the `migrate` script when the first one exists).
- **Free plan.** 10 ms CPU per request. A publish is one 32-byte
  interpolation and one AES-GCM open of at most 4 KB; `GET /v1/patterns`
  splices stored bodies instead of parsing them.
- **The app** is not pointed at this Worker until `FORMAT_LIBRARY_URL` is set
  in a release (design doc, section 7).

## Adding attestation later

The `att` field is already accepted and ignored, so phones can start sending
it before the server checks it. When the app has a native Play Integrity or
App Attest module:

1. Add the verifier's credentials as secrets (for Play Integrity a Google
   service account JSON: `wrangler secret put PLAY_INTEGRITY_KEY`, piped from
   the file, never typed).
2. Verify `att` in `contribute()` (`src/index.ts`) before the daily budget is
   spent; bind the request hash to `tag` and `cid` so a token cannot be
   replayed for another pattern.
3. Ship it as "attested contributors skip the age gate" first, and make it
   required only once every supported app version sends it.
4. Never store the token; store at most a boolean on the vote.
