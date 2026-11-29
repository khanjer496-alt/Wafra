# Wafra shared format library

A Cloudflare Worker (`wafra-format-library`) with its own D1 database. It is
the server half of the shared format library in
`docs/design/shared-format-library.md`; the phone half is
`src/lib/format-library.ts`. It shares nothing with the relay in `server/`:
different Worker, different database, different secret.

Phones send **sealed, empty layouts** of bank SMS ("patterns"): fixed bank
wording as digests, every figure, date, name and payee as a typed slot. The
Worker can open a pattern only once enough independent phones sent the
identical one, and publishes it only after that. `test/open.test.cjs` opens
the client's own fixtures to keep the two halves interoperable.

## Routes

| Route | Body / query | Answer |
| --- | --- | --- |
| `GET /v1/health` | | `{ok: true}` |
| `POST /v1/contribute` | `{v:1, tag, stag, s, m, d, k, x, y, box, cid, att?}` | `{status: pending\|published\|revoked\|conflict}` |
| `POST /v1/demote` | `{v:1, tag, cid, reason: balance\|correction}` | `{status}` (`pending` for a tag it has never seen, too) |
| `GET /v1/patterns?m=PL[&p=ab,3f]` | market, up to 64 two-hex prefixes of `s` | `{patterns: [{id, ...pattern, n}], revoked: [tag]}`, cacheable for an hour |

`n` is how many distinct contributors past the age gate sent a share that
lies on the opened polynomial; it grows as more phones send the same pattern
after publication (the phone treats `n < 10` as "Checking").

Bodies are capped at 16 KB. An unknown key is a 400. Error bodies are one
generic word. Nothing is ever logged: the Worker has no `console` call, and
invocation logs are off in `wrangler.toml`.

## What it stores

`schema.sql` is the whole list. Every table and index is `fl_`-prefixed and
the file only creates (`IF NOT EXISTS`), so it can share the relay's D1
database without touching its tables (DEPLOY.md, option a).

- **fl_contributors**: `HMAC(FL_SALT, install id)`, first and last seen, and
  today's contribution and demotion counts. Deleted after 90 days without a
  request.
- **fl_patterns**: the tag (SHA-256 of the pattern), the stag (SHA-256 of the skeleton alone),
  the sender key (SHA-256 of market and sender ID, never the sender itself),
  market, direction, the ciphertext, a status, and the opened pattern **only
  once published**. Before publication those fields are only the first
  contribution's claim; publication replaces them with the group that opened.
  Published rows also keep `n` and when it was last counted. Pending and
  conflicting patterns are deleted after 30 days.
- **fl_votes**: one Shamir share of the pattern key per contributor, what that
  contributor claims about the tag (stag, sender key, market, direction,
  ciphertext), the proof kind, and HMACs of the network prefix (IPv4 /16, IPv6 /32) and the
  Cloudflare ASN. Once a pattern is published each share is checked against
  the opened polynomial (`ok`). Votes are kept while their pattern is pending
  or published (so `n` can grow) and deleted with it.
- **fl_demotions**: who (as the HMAC) demoted which tag, and why.

Never stored: the IP address, the install id, the attestation field, any
message, amount, merchant or name.

## What it cannot read

A pattern's key is split so that fewer than N shares (3 for a debit pattern,
5 for a credit pattern) reveal nothing about it. A layout that only one
person's phone produces, because it contains their name or an account
nickname, stays ciphertext here and is deleted after 30 days.

Be precise about the limits:

- **Published patterns are readable**, by design: that is what the library
  serves. They contain only digests and slot letters.
- **The tag is an unkeyed hash and the encryption is convergent.** Anyone who
  already knows a bank's exact layout can compute a pattern, its tag and its
  box, and so can confirm a guess (for example a name in a fixed position)
  against a pending tag. Whoever holds a database dump can do this offline.
  The API does not answer it: `/v1/contribute` accepts any well-formed
  contribution and `/v1/demote` answers `pending` for an unknown tag exactly
  as for a pending one (published and revoked tags are public anyway). An
  oblivious PRF for the tag would close the dump case; it is not built.
- **The salt is in the Worker.** The HMACs protect a database dump, not the
  service: whoever controls the Worker can recompute a pseudonym from an
  install id it is sent.
- **Network and ASN are a weak anti-sybil**, not identity. See the design
  doc, section 4.

## Publication and revocation

Nothing about a tag is fixed by whoever sends it first. Each vote carries its
own claim (box, stag, sender key, market, direction), and votes are grouped
by that claim. A group qualifies when, counting only contributors at least
`MIN_CONTRIBUTOR_AGE_HOURS` (72) old, it has N distinct share points (N from
its own direction) from at least `MIN_NETWORKS` (2) networks, and enough
distinct contributors for the trust threshold below. With fewer
than `REVOKE_DEMOTERS` (2) demoters, qualifying groups are tried, most
points first (at most 3, each at most 33 opens), and the first whose text
passes the phone's own validation, is the canonical serialisation byte for
byte, hashes to the tag and to its stag, and agrees with its claim, and
whose shares that lie on the opened polynomial still meet the trust
threshold, is published. The row then takes that group's fields. This runs after every
contribution and hourly in the cron, so contributors age into eligibility
without sending again.

- **Trust threshold**, separate from the cryptographic N: the open always
  needs N shares, but publication needs N + `LOW_TRUST_EXTRA` (2) distinct
  contributors (5 debit, 7 credit) when every one of them is younger than
  `YOUNG_CONTRIBUTOR_DAYS` (7) or they span fewer than `DIVERSE_NETWORKS` (3)
  networks. The cron re-checks as contributors age past 7 days. Bogus shares
  cannot fill the margin: only shares on the opened polynomial count.
- A junk box, a wrong stag or a wrong direction sent under a real tag is just
  another group: it cannot 409 or block the honest one.
- A group whose box opens to anything other than the tag's pattern is
  provably bogus; its votes are deleted and the tag stays pending.
- **Reading conflict.** `stag` is the hash of the skeleton alone (sender key,
  market, currency, tokens), without direction or amount/balance slots. The
  same skeleton claimed with any other reading (the other direction, or the
  amount and balance slots swapped) under two different tags marks both `conflict`,
  a published one included. Each side counts only once it is established: a
  vote from a contributor past the age gate, or a published row. So a single
  unaged request cannot conflict a real layout; one patient install (72 h)
  still can, which fails closed (that bank's messages go back to Review).
  Other readings under the same tag never conflict: the tag commits to the
  whole pattern, so that is a forgery and only forms a group that cannot open.
- Two distinct demoters revoke a pending or published pattern. Revoked
  patterns are kept so the same layout cannot publish again from scratch;
  they are listed under `revoked` for 90 days.

## Adding attestation later

`att` is accepted (a string of at most 4096 characters) and ignored. To make
it count, verify it in `contribute()` in `src/index.ts` before the
contributor's budget is spent: Play Integrity (decode the verdict with a
Google service account held as a Worker secret, check package name, app
certificate digest and a request hash over `tag` + `cid`) or App Attest
(verify the assertion against a key registered once per install). Then
either require it, or let an attested contributor skip the 72-hour age gate.
Keep never storing the token itself. Both need a native module in the app
first (design doc, section 4).

## Development

`node_modules` is a symlink to `../server/node_modules` (the same toolchain:
wrangler, esbuild, typescript, Workers types); `package.json` declares the same
versions. On a fresh clone run `npm --prefix server ci` first.

```bash
npm --prefix format-library-server test        # open + route tests, no network
npm --prefix format-library-server run typecheck
npm --prefix format-library-server run build:check
```

Deploying: `DEPLOY.md`.
