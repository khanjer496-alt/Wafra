-- wafra-format-library schema (docs/design/shared-format-library.md, section 6).
--
-- There is no column for an IP address, an install id, a message, an amount
-- or a name. Contributors, networks and ASNs are HMACs under FL_SALT. A
-- pattern's body is NULL until N independent phones sent the identical sealed
-- pattern; before that the Worker holds only ciphertext it cannot open.
-- Times are unix seconds. Every statement is IF NOT EXISTS, so re-applying
-- this file is safe; later changes go in migrations/.

CREATE TABLE IF NOT EXISTS fl_contributors (
  -- HMAC-SHA256(FL_SALT, "cid\0" + install id). The install id is not stored.
  ch          TEXT PRIMARY KEY,
  -- A contributor counts toward publication only MIN_CONTRIBUTOR_AGE_HOURS
  -- after this.
  first_seen  INTEGER NOT NULL,
  -- Rows are deleted 90 days after this.
  last_seen   INTEGER NOT NULL,
  -- UTC day number (unix seconds / 86400) the two counters below belong to.
  day         INTEGER NOT NULL,
  day_count   INTEGER NOT NULL DEFAULT 0,
  day_demotes INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS fl_contributors_by_last_seen ON fl_contributors (last_seen);

CREATE TABLE IF NOT EXISTS fl_patterns (
  -- SHA-256 of the canonical pattern. stag/s/m/d/box below are the first
  -- contribution's claim until publication replaces them with the claim
  -- group whose box opened (votes hold every claim).
  tag          TEXT PRIMARY KEY,
  -- SHA-256 of the pattern without its direction.
  stag         TEXT NOT NULL,
  -- SHA-256 of market + normalised sender ID (never the sender itself).
  s            TEXT NOT NULL,
  m            TEXT NOT NULL,
  d            TEXT NOT NULL CHECK (d IN ('debit', 'credit')),
  -- AES-256-GCM ciphertext, hex. The key exists only as Shamir shares in votes.
  -- Each vote carries its own copy: the first contributor does not get to fix it.
  box          TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'published', 'revoked', 'conflict')),
  -- The opened canonical pattern JSON, set only on publication.
  body         TEXT,
  -- Published only: distinct contributors past the age gate whose share lies
  -- on the opened polynomial (served as `n`), and when that was last counted.
  contributors INTEGER NOT NULL DEFAULT 0,
  counted_at   INTEGER,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  published_at INTEGER
);
CREATE INDEX IF NOT EXISTS fl_patterns_by_market ON fl_patterns (m, status, s);
CREATE INDEX IF NOT EXISTS fl_patterns_by_stag ON fl_patterns (stag);
CREATE INDEX IF NOT EXISTS fl_patterns_by_status ON fl_patterns (status, created_at);

CREATE TABLE IF NOT EXISTS fl_votes (
  tag        TEXT NOT NULL,
  ch         TEXT NOT NULL,
  -- One Shamir share of the pattern key: point x (1..255), 32-byte y (hex).
  x          INTEGER NOT NULL CHECK (x BETWEEN 1 AND 255),
  y          TEXT NOT NULL,
  k          TEXT NOT NULL CHECK (k IN ('balance', 'taught')),
  -- HMAC of the IPv4 /16 or IPv6 /32, and of the Cloudflare ASN (or NULL).
  net        TEXT NOT NULL,
  asn        TEXT,
  -- What this contributor claims about the tag. The first contribution does
  -- not fix them: votes are grouped by these five columns at publication and
  -- only a group whose box opens to the tag's own pattern can publish.
  stag       TEXT NOT NULL,
  s          TEXT NOT NULL,
  m          TEXT NOT NULL,
  d          TEXT NOT NULL CHECK (d IN ('debit', 'credit')),
  box        TEXT NOT NULL,
  -- Set once the pattern is published: 1 when this share lies on the opened
  -- polynomial and the claim matches, 0 otherwise, NULL not yet checked.
  ok         INTEGER CHECK (ok IN (0, 1)),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (tag, ch)
);
CREATE INDEX IF NOT EXISTS fl_votes_by_contributor ON fl_votes (ch);
CREATE INDEX IF NOT EXISTS fl_votes_by_stag ON fl_votes (stag);

CREATE TABLE IF NOT EXISTS fl_demotions (
  tag        TEXT NOT NULL,
  ch         TEXT NOT NULL,
  reason     TEXT NOT NULL CHECK (reason IN ('balance', 'correction')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (tag, ch)
);

-- Successful Android hardware key enrollment. The server retains the public
-- key, revocation lookup serials and HMACs. There are no raw device IDs.
CREATE TABLE IF NOT EXISTS fl_attested_keys (
  ch        TEXT PRIMARY KEY,
  spki      TEXT NOT NULL,
  serials   TEXT NOT NULL,
  challenge TEXT NOT NULL UNIQUE,
  valid_until INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS fl_attested_keys_by_last_seen ON fl_attested_keys (last_seen);

-- Replays are rejected across isolates. Only a short-lived digest is stored.
CREATE TABLE IF NOT EXISTS fl_used_integrity_tokens (
  digest     TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS fl_used_integrity_tokens_by_expiry ON fl_used_integrity_tokens (expires_at);

-- A supervised internal test can assign one slot per inspected physical
-- phone. Key replacement moves the slot. Enrollment alone never assigns one.
CREATE TABLE IF NOT EXISTS fl_reviewed_devices (
  slot TEXT PRIMARY KEY,
  ch   TEXT NOT NULL UNIQUE
);
