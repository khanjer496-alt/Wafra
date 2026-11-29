/**
 * wafra-format-library: the server half of the shared format library
 * (docs/design/shared-format-library.md, sections 2, 4 and 6).
 *
 * Phones upload threshold-sealed, empty bank-SMS layouts. This Worker can
 * open one only after N independent, aged contributors on at least two
 * networks sent the identical pattern, and publishes it only after the opened
 * text passes the same validation as the phone's. It shares nothing with
 * wafra-relay: own Worker, own D1 database, own secret.
 *
 * Never stored: the IP address, the install id (`cid`), the attestation
 * field. Never logged: anything. There is no console call in this file.
 */
import { openPattern, threshold, validMarket } from './open';
import type { PatternRow } from './open';

interface RateLimitBinding {
  limit(input: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  DB: D1Database;
  /** HMAC key for contributor, network and ASN pseudonyms. Unset: contribute and demote answer 503. */
  FL_SALT?: string;
  FETCH_RATE_LIMITER?: RateLimitBinding;
  CONTRIBUTE_RATE_LIMITER?: RateLimitBinding;
  MIN_CONTRIBUTOR_AGE_HOURS?: string;
  MIN_NETWORKS?: string;
  REVOKE_DEMOTERS?: string;
  DAILY_LIMIT?: string;
}

type Status = 'pending' | 'published' | 'revoked' | 'conflict';
type Direction = 'debit' | 'credit';

const MAX_BODY_BYTES = 16_384;
const MAX_PREFIXES = 64;
const MAX_PATTERNS = 2000;
/** Patterns the cron re-evaluates per tick, oldest first. */
const MAX_CRON_EVALUATIONS = 100;
/** Claim groups tried per evaluation (each up to 33 opens), and claims checked for a conflict. */
const MAX_OPEN_GROUPS = 3;
const MAX_CLAIMS = 16;
const DAY = 86_400;
const PENDING_TTL = 30 * DAY;
const CONTRIBUTOR_TTL = 90 * DAY;
const REVOKED_WINDOW = 90 * DAY;

const HEX64 = /^[a-f0-9]{64}$/u;
const HEX32 = /^[a-f0-9]{32}$/u;
const HEX = /^[a-f0-9]+$/u;
const PREFIX = /^[a-f0-9]{2}$/u;
const CONTRIBUTE_KEYS = new Set(['v', 'tag', 'stag', 's', 'm', 'd', 'k', 'x', 'y', 'box', 'cid', 'att']);
const DEMOTE_KEYS = new Set(['v', 'tag', 'cid', 'reason']);

/* ── config ───────────────────────────────────────────────────────────── */

function intVar(value: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

interface Config {
  minAgeSeconds: number;
  minNetworks: number;
  revokeDemoters: number;
  dailyLimit: number;
}

function config(env: Env): Config {
  return {
    minAgeSeconds: intVar(env.MIN_CONTRIBUTOR_AGE_HOURS, 72, 0, 24 * 365) * 3600,
    minNetworks: intVar(env.MIN_NETWORKS, 2, 1, 100),
    revokeDemoters: intVar(env.REVOKE_DEMOTERS, 2, 1, 100),
    dailyLimit: intVar(env.DAILY_LIMIT, 20, 1, 10_000),
  };
}

const nowSeconds = (): number => Math.floor(Date.now() / 1000);

/* ── responses ────────────────────────────────────────────────────────── */

function headers(cache = 'no-store'): HeadersInit {
  return {
    'content-type': 'application/json',
    'cache-control': cache,
    'x-content-type-options': 'nosniff',
    'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
  };
}

const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), { status, headers: headers() });
/** Every failure is one of these few generic bodies; none echoes the request. */
const fail = (error: 'bad_request' | 'too_large' | 'not_found' | 'rate_limited' | 'unavailable' | 'internal',
  status: number): Response => json({ error }, status);

function secureTransport(url: URL): boolean {
  return url.protocol === 'https:' ||
    (url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1'));
}

/**
 * Cloudflare-native limit before any D1 work. A configured binding that
 * errors fails closed, as in wafra-relay. The address is the ephemeral
 * limiter key only; it is never written to D1.
 */
async function rateLimited(binding: RateLimitBinding | undefined, scope: string, req: Request): Promise<boolean> {
  if (!binding) return false;
  const address = req.headers.get('cf-connecting-ip')?.trim() || 'unknown';
  try {
    return !(await binding.limit({ key: `${scope}:${address}` })).success;
  } catch {
    return true;
  }
}

/** The body, or null when it is over the cap (declared or actual). */
async function readBody(req: Request): Promise<string | null> {
  const declared = Number(req.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    await req.body?.cancel().catch(() => {});
    return null;
  }
  if (!req.body) return '';
  const reader = req.body.getReader();
  const buffer = new Uint8Array(MAX_BODY_BYTES);
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.byteLength > MAX_BODY_BYTES - length) {
        await reader.cancel().catch(() => {});
        return null;
      }
      buffer.set(value, length);
      length += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer.subarray(0, length));
  } catch {
    return '';
  }
}

/** A JSON object whose keys are all in `allowed`, or null. */
function parseObject(text: string, allowed: Set<string>): Record<string, unknown> | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  return Object.keys(row).every((key) => allowed.has(key)) ? row : null;
}

/* ── pseudonyms ───────────────────────────────────────────────────────── */

let cachedKey: { salt: string; key: Promise<CryptoKey> } | null = null;
function saltKey(salt: string): Promise<CryptoKey> {
  if (cachedKey?.salt !== salt) {
    cachedKey = {
      salt,
      key: crypto.subtle.importKey('raw', new TextEncoder().encode(salt), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
    };
  }
  return cachedKey.key;
}

async function hmacHex(salt: string, value: string): Promise<string> {
  const mac = await crypto.subtle.sign('HMAC', await saltKey(salt), new TextEncoder().encode(value));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Eight normalised hextets of an IPv6 address, or null. */
function ipv6Hextets(address: string): string[] | null {
  const [head, tail, extra] = address.split('::');
  if (extra !== undefined) return null;
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const missing = 8 - left.length - right.length;
  if (tail === undefined ? missing !== 0 : missing < 1) return null;
  const all = [...left, ...Array.from({ length: tail === undefined ? 0 : missing }, () => '0'), ...right];
  if (!all.every((h) => /^[0-9a-f]{1,4}$/u.test(h))) return null;
  return all.map((h) => parseInt(h, 16).toString(16));
}

/**
 * The coarse network an address belongs to: IPv4 /16 ("a.b") or IPv6 /32
 * (the first two hextets, normalised). Unparseable addresses share one
 * bucket, so they can never add a network.
 */
export function networkPrefix(raw: string | null): string {
  const address = (raw ?? '').trim().toLowerCase().replace(/%.*$/u, '');
  const v4 = (text: string): string | null => {
    const parts = text.split('.');
    return parts.length === 4 && parts.every((p) => /^\d{1,3}$/u.test(p) && Number(p) <= 255)
      ? `${Number(parts[0])}.${Number(parts[1])}` : null;
  };
  const four = v4(address);
  if (four) return four;
  // IPv4-mapped IPv6 (::ffff:a.b.c.d) is the IPv4 network it names.
  const mapped = /^(?:::|(?:0{1,4}:){5})ffff:(\d{1,3}(?:\.\d{1,3}){3})$/u.exec(address);
  if (mapped) {
    const inner = v4(mapped[1]);
    if (inner) return inner;
  }
  const six = address.includes(':') ? ipv6Hextets(address) : null;
  return six ? `${six[0]}:${six[1]}` : 'unknown';
}

/* ── contributors and their daily budget ─────────────────────────────── */

/**
 * Touch the contributor row and spend one unit of today's contribution or
 * demotion budget. False when that budget is already spent (429).
 */
async function spendDaily(env: Env, ch: string, kind: 'contribute' | 'demote', now: number, limit: number): Promise<boolean> {
  const day = Math.floor(now / DAY);
  const column = kind === 'contribute' ? 'day_count' : 'day_demotes';
  const other = kind === 'contribute' ? 'day_demotes' : 'day_count';
  const row = await env.DB.prepare(
    `INSERT INTO contributors (ch, first_seen, last_seen, day, day_count, day_demotes)
     VALUES (?1, ?2, ?2, ?3, ${kind === 'contribute' ? 1 : 0}, ${kind === 'demote' ? 1 : 0})
     ON CONFLICT (ch) DO UPDATE SET
       last_seen = ?2,
       ${column} = CASE WHEN day = ?3 THEN ${column} + 1 ELSE 1 END,
       ${other} = CASE WHEN day = ?3 THEN ${other} ELSE 0 END,
       day = ?3
     WHERE contributors.day <> ?3 OR contributors.${column} < ?4
     RETURNING ch`,
  ).bind(ch, now, day, limit).first<{ ch: string }>();
  return row !== null;
}

/* ── publication and direction conflicts ──────────────────────────────── */

interface PatternRecord extends PatternRow {
  box: string;
  status: Status;
}

/** What a vote claims about its tag. Only the opened text can prove it. */
interface Claim {
  stag: string;
  s: string;
  m: string;
  d: Direction;
}

const getPattern = (env: Env, tag: string): Promise<PatternRecord | null> =>
  env.DB.prepare('SELECT tag, stag, s, m, d, box, status FROM patterns WHERE tag = ?1').bind(tag).first<PatternRecord>();

/**
 * Reading conflict: the same skeleton (same stag, sender key and market)
 * claimed with another reading (the other direction, or other amount and
 * balance slots: any other tag) blocks every copy for good, published ones
 * included.
 *
 * A side counts only when it is established: a vote from a contributor past
 * the age gate, or a published row (whose fields the opened text proved).
 * Both sides must be established, so a single unaged request, or a forged
 * claim riding on someone else's aged votes, cannot conflict a real layout.
 * Claims on the same tag never conflict each other: the tag commits to the
 * direction, so a second direction under one tag is simply a forgery.
 */
async function checkConflict(env: Env, tag: string, now: number, cfg: Config): Promise<boolean> {
  const cutoff = now - cfg.minAgeSeconds;
  const { results: claims } = await env.DB.prepare(
    `SELECT DISTINCT v.stag AS stag, v.s AS s, v.m AS m, v.d AS d
       FROM votes v JOIN contributors c ON c.ch = v.ch
      WHERE v.tag = ?1 AND c.first_seen <= ?2
     UNION
     SELECT stag, s, m, d FROM patterns WHERE tag = ?1 AND status = 'published'
     LIMIT ${MAX_CLAIMS}`,
  ).bind(tag, cutoff).all<Claim>();
  const others = new Set<string>();
  for (const claim of claims ?? []) {
    const { results } = await env.DB.prepare(
      `SELECT DISTINCT v.tag AS tag
         FROM votes v JOIN contributors c ON c.ch = v.ch
        WHERE v.stag = ?1 AND v.s = ?2 AND v.m = ?3 AND v.tag <> ?4 AND c.first_seen <= ?5
       UNION
       SELECT tag FROM patterns
        WHERE stag = ?1 AND s = ?2 AND m = ?3 AND tag <> ?4 AND status = 'published'
       LIMIT ${MAX_CLAIMS}`,
    ).bind(claim.stag, claim.s, claim.m, tag, cutoff).all<{ tag: string }>();
    for (const row of results ?? []) others.add(row.tag);
  }
  if (!others.size) return false;
  const tags = [tag, ...others];
  await env.DB.prepare(
    `UPDATE patterns SET status = 'conflict', updated_at = ?1
      WHERE status <> 'conflict' AND tag IN (${tags.map((_, i) => `?${i + 2}`).join(', ')})`,
  ).bind(now, ...tags).run();
  return true;
}

interface EligibleVote extends Claim {
  x: number;
  y: string;
  net: string;
  box: string;
}

/**
 * Settle a pattern: first the direction conflict check, then, if it is still
 * pending, publication. Votes are grouped by what they claim (box, stag, s,
 * m, d), because the first contribution does not get to fix the box: a junk
 * box sent first is just another group. A group qualifies with N distinct
 * share points (N from its own d) from contributors past the age gate, on at
 * least MIN_NETWORKS networks; with fewer than REVOKE_DEMOTERS demoters, the
 * qualifying groups are tried, most distinct points first, until one opens
 * to text that passes validation. A group whose box opens to anything else
 * is provably bogus and its votes are deleted. The row takes the fields of
 * the group that published.
 */
async function evaluate(env: Env, tag: string, now: number, cfg: Config): Promise<Status | null> {
  let row = await getPattern(env, tag);
  if (!row) return null;
  if (row.status !== 'conflict' && (await checkConflict(env, tag, now, cfg))) return 'conflict';
  if (row.status !== 'pending') return row.status;
  const demoters = await env.DB.prepare('SELECT COUNT(*) AS n FROM demotions WHERE tag = ?1').bind(tag).first<{ n: number }>();
  if ((demoters?.n ?? 0) >= cfg.revokeDemoters) return 'pending';
  const { results } = await env.DB.prepare(
    `SELECT v.x AS x, v.y AS y, v.net AS net, v.box AS box, v.stag AS stag, v.s AS s, v.m AS m, v.d AS d
       FROM votes v JOIN contributors c ON c.ch = v.ch
      WHERE v.tag = ?1 AND c.first_seen <= ?2
      ORDER BY v.created_at, v.ch`,
  ).bind(tag, now - cfg.minAgeSeconds).all<EligibleVote>();
  const groups = new Map<string, EligibleVote[]>();
  for (const vote of results ?? []) {
    const key = [vote.box, vote.stag, vote.s, vote.m, vote.d].join('|');
    groups.set(key, [...(groups.get(key) ?? []), vote]);
  }
  const distinct = (votes: EligibleVote[], pick: (v: EligibleVote) => unknown) => new Set(votes.map(pick)).size;
  const qualifying = [...groups.values()]
    .filter((g) => distinct(g, (v) => v.x) >= threshold(g[0].d) && distinct(g, (v) => v.net) >= cfg.minNetworks)
    .sort((a, b) => distinct(b, (v) => v.x) - distinct(a, (v) => v.x));
  for (const group of qualifying.slice(0, MAX_OPEN_GROUPS)) {
    const { box, stag, s, m, d } = group[0];
    const opened = await openPattern(group, box, { tag, stag, s, m, d });
    if (opened.kind === 'invalid') {
      await env.DB.prepare('DELETE FROM votes WHERE tag = ?1 AND box = ?2 AND stag = ?3 AND s = ?4 AND m = ?5 AND d = ?6')
        .bind(tag, box, stag, s, m, d).run();
      continue;
    }
    if (opened.kind === 'locked') continue;
    // The demoter count is re-checked in the write so a demotion racing this
    // evaluation cannot be overtaken by it.
    await env.DB.prepare(
      `UPDATE patterns SET status = 'published', body = ?2, box = ?3, stag = ?4, s = ?5, m = ?6, d = ?7,
              published_at = ?8, updated_at = ?8
        WHERE tag = ?1 AND status = 'pending'
          AND (SELECT COUNT(*) FROM demotions WHERE demotions.tag = ?1) < ?9`,
    ).bind(tag, opened.text, box, stag, s, m, d, now, cfg.revokeDemoters).run();
    break;
  }
  row = await getPattern(env, tag);
  if (row?.status === 'pending' && qualifying.length) {
    // Tried and still shut: go to the back of the cron's queue.
    await env.DB.prepare("UPDATE patterns SET updated_at = ?2 WHERE tag = ?1 AND status = 'pending'").bind(tag, now).run();
  }
  return row?.status ?? null;
}

/* ── routes ───────────────────────────────────────────────────────────── */

interface Contribution {
  tag: string;
  stag: string;
  s: string;
  m: string;
  d: Direction;
  k: 'balance' | 'taught';
  x: number;
  y: string;
  box: string;
  cid: string;
}

function validContribution(row: Record<string, unknown> | null): Contribution | null {
  if (!row) return null;
  const { v, tag, stag, s, m, d, k, x, y, box, cid, att } = row;
  if (v !== 1 || typeof tag !== 'string' || !HEX64.test(tag) || typeof stag !== 'string' || !HEX64.test(stag) ||
    typeof s !== 'string' || !HEX64.test(s) || !validMarket(m) || (d !== 'debit' && d !== 'credit') ||
    (k !== 'balance' && k !== 'taught') || typeof x !== 'number' || !Number.isInteger(x) || x < 1 || x > 255 ||
    typeof y !== 'string' || !HEX64.test(y) || typeof box !== 'string' || box.length % 2 !== 0 ||
    box.length < 56 || box.length > 8192 || !HEX.test(box) || typeof cid !== 'string' || !HEX32.test(cid) ||
    (att !== undefined && (typeof att !== 'string' || att.length > 4096))) return null;
  // `att` is the attestation hook (README): accepted, never stored, not yet checked.
  return { tag, stag, s, m, d, k, x, y, box, cid };
}

async function contribute(req: Request, env: Env, salt: string): Promise<Response> {
  const text = await readBody(req);
  if (text === null) return fail('too_large', 413);
  const c = validContribution(parseObject(text, CONTRIBUTE_KEYS));
  if (!c) return fail('bad_request', 400);
  const cfg = config(env);
  const now = nowSeconds();
  const ch = await hmacHex(salt, `cid\u0000${c.cid}`);
  if (!(await spendDaily(env, ch, 'contribute', now, cfg.dailyLimit))) return fail('rate_limited', 429);
  const net = await hmacHex(salt, `net\u0000${networkPrefix(req.headers.get('cf-connecting-ip'))}`);
  const asnValue = (req as Request & { cf?: { asn?: unknown } }).cf?.asn;
  const asn = typeof asnValue === 'number' || (typeof asnValue === 'string' && asnValue)
    ? await hmacHex(salt, `asn\u0000${asnValue}`) : null;

  // The row's stag/s/m/d/box are only the first claim until publication
  // overwrites them with the group that opened; nothing reads them before.
  await env.DB.prepare(
    `INSERT OR IGNORE INTO patterns (tag, stag, s, m, d, box, status, body, created_at, updated_at, published_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'pending', NULL, ?7, ?7, NULL)`,
  ).bind(c.tag, c.stag, c.s, c.m, c.d, c.box, now).run();
  const row = await getPattern(env, c.tag);
  if (!row) return fail('internal', 500);

  // A contributor's first share stands; shares are kept only while they can still matter.
  if (row.status === 'pending') {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO votes (tag, ch, x, y, k, net, asn, stag, s, m, d, box, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`,
    ).bind(c.tag, ch, c.x, c.y, c.k, net, asn, c.stag, c.s, c.m, c.d, c.box, now).run();
  }
  return json({ status: (await evaluate(env, c.tag, now, cfg)) ?? 'pending' });
}

async function demote(req: Request, env: Env, salt: string): Promise<Response> {
  const text = await readBody(req);
  if (text === null) return fail('too_large', 413);
  const body = parseObject(text, DEMOTE_KEYS);
  const { v, tag, cid, reason } = body ?? {};
  if (!body || v !== 1 || typeof tag !== 'string' || !HEX64.test(tag) || typeof cid !== 'string' || !HEX32.test(cid) ||
    (reason !== 'balance' && reason !== 'correction')) return fail('bad_request', 400);
  const cfg = config(env);
  const now = nowSeconds();
  // The budget is spent before the lookup, and an unknown tag answers
  // 'pending' like a pending one, so this route is no membership oracle for
  // tags nobody has published.
  const ch = await hmacHex(salt, `cid\u0000${cid}`);
  if (!(await spendDaily(env, ch, 'demote', now, cfg.dailyLimit))) return fail('rate_limited', 429);
  if (!(await getPattern(env, tag))) return json({ status: 'pending' });
  await env.DB.prepare('INSERT OR IGNORE INTO demotions (tag, ch, reason, created_at) VALUES (?1, ?2, ?3, ?4)')
    .bind(tag, ch, reason, now).run();
  await env.DB.prepare(
    `UPDATE patterns SET status = 'revoked', updated_at = ?2
      WHERE tag = ?1 AND status IN ('pending', 'published')
        AND (SELECT COUNT(*) FROM demotions WHERE demotions.tag = ?1) >= ?3`,
  ).bind(tag, now, cfg.revokeDemoters).run();
  return json({ status: (await getPattern(env, tag))?.status ?? 'pending' });
}

async function patterns(url: URL, env: Env): Promise<Response> {
  const params = [...url.searchParams.keys()];
  if (params.some((key) => key !== 'm' && key !== 'p') || new Set(params).size !== params.length) return fail('bad_request', 400);
  const m = url.searchParams.get('m');
  if (!validMarket(m)) return fail('bad_request', 400);
  const raw = url.searchParams.get('p');
  let prefixes: string[] | null = null;
  if (raw !== null) {
    const list = raw.split(',');
    if (list.length > MAX_PREFIXES || !list.every((p) => PREFIX.test(p))) return fail('bad_request', 400);
    prefixes = [...new Set(list)];
  }
  const binds: unknown[] = [m];
  let filter = '';
  if (prefixes) {
    filter = ` AND substr(s, 1, 2) IN (${prefixes.map((_, i) => `?${i + 2}`).join(', ')})`;
    binds.push(...prefixes);
  }
  const { results: published } = await env.DB.prepare(
    `SELECT tag, body FROM patterns WHERE m = ?1 AND status = 'published'${filter}
      ORDER BY published_at DESC, tag LIMIT ${MAX_PATTERNS}`,
  ).bind(...binds).all<{ tag: string; body: string }>();
  const since = nowSeconds() - REVOKED_WINDOW;
  const { results: revoked } = await env.DB.prepare(
    `SELECT tag FROM patterns WHERE m = ?1 AND status IN ('revoked', 'conflict')${filter}
        AND updated_at >= ?${binds.length + 1}
      ORDER BY updated_at DESC, tag LIMIT ${MAX_PATTERNS}`,
  ).bind(...binds, since).all<{ tag: string }>();
  // Each body was stored only after it re-serialised canonically as
  // {"v":1,...}, so splicing the id in front is exact and costs no parse of
  // up to 2000 bodies inside the Worker's CPU budget.
  const items = (published ?? []).map((r) => `{"id":${JSON.stringify(r.tag)},${r.body.slice(1)}`);
  const text = `{"patterns":[${items.join(',')}],"revoked":${JSON.stringify((revoked ?? []).map((r) => r.tag))}}`;
  return new Response(text, { status: 200, headers: headers('public, max-age=3600') });
}

/* ── cron ─────────────────────────────────────────────────────────────── */

/**
 * Hourly: publish pending patterns whose contributors have aged into
 * eligibility, then enforce retention. Pending patterns go 30 days after
 * they were created, conflicts 30 days after they became one (so they stay
 * on the revoked list for that long), with their votes and demotions.
 * Contributors go after 90 days without a request. Revoked patterns are kept:
 * forgetting one would let the same layout publish again from scratch.
 */
async function sweep(env: Env, now: number): Promise<void> {
  const cfg = config(env);
  const cutoff = now - cfg.minAgeSeconds;
  // Contributors who aged in since the last tick can establish a direction
  // conflict: one side's eligible vote against the other side's eligible vote
  // or published row.
  const { results: conflicted } = await env.DB.prepare(
    `SELECT DISTINCT a.tag AS tag
       FROM votes a
       JOIN contributors ca ON ca.ch = a.ch
       JOIN patterns p ON p.tag = a.tag
      WHERE ca.first_seen <= ?1 AND p.status <> 'conflict'
        AND (EXISTS (SELECT 1 FROM votes b JOIN contributors cb ON cb.ch = b.ch
                      WHERE b.stag = a.stag AND b.s = a.s AND b.m = a.m AND b.d <> a.d AND b.tag <> a.tag
                        AND cb.first_seen <= ?1)
          OR EXISTS (SELECT 1 FROM patterns b
                      WHERE b.stag = a.stag AND b.s = a.s AND b.m = a.m AND b.d <> a.d AND b.tag <> a.tag
                        AND b.status = 'published'))
      LIMIT ${MAX_CRON_EVALUATIONS}`,
  ).bind(cutoff).all<{ tag: string }>();
  for (const row of conflicted ?? []) await evaluate(env, row.tag, now, cfg);

  // Pending patterns with at least one claim group that has the points and
  // networks to be tried, least recently tried first.
  const { results } = await env.DB.prepare(
    `SELECT tag FROM (
       SELECT p.tag AS tag, p.updated_at AS tried
         FROM patterns p
         JOIN votes v ON v.tag = p.tag
         JOIN contributors c ON c.ch = v.ch
        WHERE p.status = 'pending' AND c.first_seen <= ?1
        GROUP BY p.tag, v.box, v.stag, v.s, v.m, v.d
       HAVING COUNT(DISTINCT v.x) >= (CASE v.d WHEN 'credit' THEN ${threshold('credit')} ELSE ${threshold('debit')} END)
          AND COUNT(DISTINCT v.net) >= ?2)
      GROUP BY tag
      ORDER BY MIN(tried), tag
      LIMIT ${MAX_CRON_EVALUATIONS}`,
  ).bind(cutoff, cfg.minNetworks).all<{ tag: string }>();
  for (const row of results ?? []) await evaluate(env, row.tag, now, cfg);

  const expired = `SELECT tag FROM patterns
     WHERE (status = 'pending' AND created_at < ?1) OR (status = 'conflict' AND updated_at < ?1)`;
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM votes WHERE tag IN (${expired})`).bind(now - PENDING_TTL),
    env.DB.prepare(`DELETE FROM demotions WHERE tag IN (${expired})`).bind(now - PENDING_TTL),
    env.DB.prepare(`DELETE FROM patterns WHERE tag IN (${expired})`).bind(now - PENDING_TTL),
    env.DB.prepare('DELETE FROM contributors WHERE last_seen < ?1').bind(now - CONTRIBUTOR_TTL),
  ]);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    try {
      const url = new URL(req.url);
      if (!secureTransport(url)) return fail('bad_request', 400);
      const route = `${req.method} ${url.pathname}`;
      if (route === 'GET /v1/health') return json({ ok: true });
      if (route === 'GET /v1/patterns') {
        if (await rateLimited(env.FETCH_RATE_LIMITER, 'fetch', req)) return fail('rate_limited', 429);
        return await patterns(url, env);
      }
      if (route === 'POST /v1/contribute' || route === 'POST /v1/demote') {
        if (await rateLimited(env.CONTRIBUTE_RATE_LIMITER, 'contribute', req)) return fail('rate_limited', 429);
        const salt = env.FL_SALT;
        if (!salt) return fail('unavailable', 503);
        return route === 'POST /v1/contribute' ? await contribute(req, env, salt) : await demote(req, env, salt);
      }
      return fail('not_found', 404);
    } catch {
      // Deliberately silent: an error object can carry request content.
      return fail('internal', 500);
    }
  },

  async scheduled(_event: ScheduledController, env: Env): Promise<void> {
    await sweep(env, nowSeconds());
  },
} satisfies ExportedHandler<Env>;
