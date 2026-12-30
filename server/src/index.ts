/**
 * Wafra iOS relay.
 *
 * iOS gives no app access to SMS, so the Android design — scan the inbox
 * on-device, never touch the network — cannot exist there. What iOS does allow
 * is a Shortcuts personal automation the USER creates: "when I get a message
 * from my bank, send it to Wafra". A Shortcut cannot hand data to a sleeping
 * app; it can only make an HTTP request. That is the entire reason this
 * service exists. Android's alert-capture path does not use this relay.
 *
 * The rule this file is built around: the message text is parsed and dropped.
 * It is never written to D1, never logged, never returned. What persists is
 * the parsed row, sealed to the device that will collect it, deleted the
 * moment that device acknowledges it.
 *
 * The parser is the SAME MODULE the app uses — imported from ../../src/lib,
 * not reimplemented. Every parser fix and corpus case therefore covers both
 * capture paths.
 *
 * Two things the parser needs that only the phone knows, and that this file
 * therefore carries end to end: the MARKET PACK (a Saudi user's "SAR 45.00 at
 * PANDA" parses to nothing under the hardcoded AE pack) and the SMS SENDER ID
 * (no UAE bank but HSBC names itself in the body, so without it an iOS card is
 * grey and nameless and three sender-gated parser rules never fire). Both are
 * inputs to parsing. Neither is ever a column: the sender is sealed with the
 * row, and the market is a two-letter country code the user already chose.
 */
import {
  detectLaunchMarketFromAlert,
  bankIdentityForName,
  MARKETS,
  withMarketPackForParsing,
} from '@/lib/markets';
import { ledgerMoneySpec } from '@/lib/ledger-money';
import { interpretBankAlert } from '@/lib/bank-alert-interpreter';
import { inspectUniversalAlert } from '@/lib/alert-market-detection';
import { sanitizeUniversalReviewEvent } from '@/lib/generic-review-entry';
import { inspectGenericBankEventForReview } from '@/lib/launch-alert-parser';
import { parseSms } from '@/lib/sms-parser';
import { RELAY_TEST_MESSAGE } from '@/lib/relay-protocol';
import { normalizeUnparsedLaunchTemplate } from '@/lib/unparsed-launch-alert';
import { PARSER_RESEARCH_FEEDBACK_TEXT } from '@/lib/feedback-wire';

import {
  b64encode,
  b64decode,
  hashToken,
  keyedFingerprint,
  randomToken,
  seal,
  timingSafeEqual,
} from './crypto';
import {
  FEEDBACK_DISPATCH_EVENT,
  FEEDBACK_RETENTION_SECONDS,
  githubRepository,
  isConsentedParserResearchDiagnostic,
  isFeedbackReject,
  MAX_FEEDBACK_BYTES,
  validateFeedback,
  type FeedbackPlatform,
  type FeedbackRecord,
} from './feedback';
import {
  decodeCsv,
  extractPdfStatementRows,
  normalizeEmailContent,
  parseRawEmail,
  legacyStatementDateHint,
  looksLikeStatementBody,
  parseStatementCsv,
  parseStatementLines,
  parseStatementXlsx,
  parseStructuredStatement,
  pdfOpenFailure,
  statementDateHintFrom,
  type StatementDateHint,
} from './imports';
import { relaySender } from './ingest-row';
import {
  MAX_SUBMIT_BYTES as MAX_FORMAT_SUBMIT_BYTES,
  adminAuthorized as formatsAdminAuthorized,
  blockShape as blockSharedFormat,
  listAllForAdmin as listSharedFormatsForAdmin,
  listPublished as listPublishedFormats,
  overSubmissionLimit as overFormatSubmissionLimit,
  recordSubmission as recordFormatSubmission,
  shapeHash as sharedShapeHash,
  sha256Hex as sharedFormatsSha256,
  validateSharedShape,
  vaultHash as sharedFormatsVaultHash,
} from './shared-formats';
import {
  decryptPushToken,
  encryptPushToken,
  isExpoProjectId,
  isExpoPushToken,
  PUSH_REGISTRATION_TTL_SECONDS,
  sendWakePush,
  type PushEnv,
} from './push';

interface DiagnosticEmailBinding {
  send(message: {
    to: string;
    from: string;
    subject: string;
    text: string;
    attachments?: Array<{
      content: string;
      filename: string;
      type: string;
      disposition: 'attachment';
    }>;
  }): Promise<{ messageId: string }>;
}

interface RateLimitBinding {
  limit(input: { key: string }): Promise<{ success: boolean }>;
}

export interface Env extends PushEnv {
  DB: D1Database;
  /** Cloudflare-native, pre-D1 guard for unauthenticated public write routes. */
  PUBLIC_RATE_LIMITER?: RateLimitBinding;
  /** Cloudflare-native guard for token-scoped relay traffic before D1 auth. */
  AUTH_RATE_LIMITER?: RateLimitBinding;
  /** Tighter guard for CPU-heavy statement parsing. */
  IMPORT_RATE_LIMITER?: RateLimitBinding;
  /** Optional Cloudflare Email Service binding for mail to the owner about reports. */
  DIAGNOSTIC_EMAIL?: DiagnosticEmailBinding;
  /** Verified mailbox that receives report notices and tester diagnostic attachments. */
  REPORT_EMAIL?: string;
  /** Sender on a domain onboarded to Cloudflare Email Service. */
  REPORT_FROM_EMAIL?: string;
  /** Domain routed to this Email Worker, for token@domain forwarding. */
  EMAIL_DOMAIN?: string;
  /**
   * Bearer secret the feedback→agent loop reads one item with. Absent means
   * `GET /v1/feedback/:id` is 503: no agent, no read path, feedback still
   * collected. See the feedback section below for why this is a Worker secret
   * rather than a row in `devices` like every other scope.
   */
  FEEDBACK_READ_TOKEN?: string;
  /** GitHub PAT used only to POST a repository_dispatch. Absent = no dispatch. */
  GITHUB_DISPATCH_TOKEN?: string;
  /** `owner/repo` the dispatch is aimed at. Not secret; a [vars] entry. */
  GITHUB_REPOSITORY?: string;
  /** Emergency kill switch. `0`, `false`, or `off` disables cloud imports. */
  IMPORTS_ENABLED?: string;
  /** Emergency kill switch for feedback -> GitHub coding-agent dispatch only. */
  FEEDBACK_AGENT_ENABLED?: string;
  /**
   * Secret keying the HMAC that turns a vault id into the pseudonymous
   * vault_hash stored with shared-format votes. Submissions are disabled
   * until the operator configures it.
   */
  FORMATS_SALT?: string;
  /**
   * Bearer secret for GET /v1/admin/formats and POST /v1/admin/formats/block.
   * Unset (or a wrong token) makes those routes answer 404.
   */
  FORMATS_ADMIN_TOKEN?: string;
}

/** Longer than any real bank SMS; anything bigger is abuse or a mistake. */
const MAX_BODY_BYTES = 8_192;
const MAX_PAIR_BYTES = 256;
const MAX_ACK_BYTES = 16_384;
const MAX_PUSH_BYTES = 1_024;
const MAX_EMAIL_BYTES = 128 * 1_024;
const MAX_RAW_EMAIL_BYTES = 6 * 1024 * 1024;
const MAX_EMAIL_ATTACHMENTS = 8;
const MAX_PDF_BYTES = 5 * 1024 * 1024;
const MAX_CSV_BYTES = 1024 * 1024;
/**
 * An .xlsx is a ZIP, so the same table is several times smaller than its
 * CSV; 2 MB of workbook is far more than any statement. What it may inflate
 * to is bounded separately in xlsx-records.ts (20 MB, 2,000 entries).
 */
const MAX_XLSX_BYTES = 2 * 1024 * 1024;
const MAX_PDF_PAGES = 100;
const MAX_IMPORT_ROWS = 200;
/**
 * Real-world PDF readers tolerate a small transport/publisher preamble before
 * the `%PDF-` header. Bank document generators occasionally emit one (for
 * example a BOM or a few whitespace/metadata bytes), so requiring the magic at
 * byte zero rejects a file that pdf.js can otherwise open. Keep the scan tight:
 * this is only a cheap media-type gate before the bounded pdf.js parse below.
 */
const MAX_PDF_HEADER_OFFSET = 1024;
const PDF_HEADER = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // %PDF-
/** Excel 2007+ workbooks only; legacy binary .xls is not read. */
const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/**
 * Every media type /v1/import/csv accepts, and — through capabilities'
 * `csv.accepts` — the list the app's document picker offers. The app uploads
 * each file under the type its extension implies: .csv → text/csv, .tsv →
 * text/tab-separated-values, .xlsx → the spreadsheetml type.
 */
const CSV_CONTENT_TYPES = new Set([
  'text/csv',
  'application/csv',
  'text/tab-separated-values',
  XLSX_CONTENT_TYPE,
]);
/**
 * Import behaviour a shipped app build would mishandle is opt-in. A build
 * that can show it names it in `x-wafra-import-features`, a comma-separated,
 * case-insensitive token list (unknown tokens ignored; a header longer than
 * MAX_IMPORT_FEATURES_HEADER_CHARS is ignored as a whole):
 *
 *  - `xlsx`: capabilities list the spreadsheetml type (picker builds from
 *    `csv.accepts`) and /v1/import/csv reads it. Without the token the type is
 *    absent and refused with 415 csv_required, as before .xlsx support.
 *  - `pdf-error-detail`: /v1/import/pdf may answer pdf_damaged,
 *    pdf_encryption_unsupported, and unreadable_pdf for a PDF with no text
 *    layer. Without it those collapse to the codes older builds know.
 *  - `structured`: capabilities list the OFX/QFX, QIF, camt.05x (XML) and
 *    MT940 types and /v1/import/csv reads those files (dispatched on their
 *    bytes, never on the label), answering invalid_statement_file for a
 *    malformed one. Without the token nothing changes.
 *  - `statement-checks`: /v1/import/pdf may answer dates_without_year (rows
 *    print no year and no statement period settles it). Without it that is the
 *    unsupported_statement_format older builds know. A statement is never
 *    refused for missing its stated balances: the reconciliation verdict is
 *    report-only.
 */
const IMPORT_FEATURES_HEADER = 'x-wafra-import-features';
const MAX_IMPORT_FEATURES_HEADER_CHARS = 200;
type ImportFeature = 'xlsx' | 'pdf-error-detail' | 'structured' | 'statement-checks';
/**
 * Media types of the structured statement formats. Only labels: the reader
 * decides from the bytes. MT940 has no registered type; the app labels
 * `.sta/.mt940/.940` with this private one. Android reports most of these
 * files as octet-stream.
 */
const STRUCTURED_CONTENT_TYPES = new Set([
  'application/x-ofx',
  'application/vnd.intu.qfx',
  'application/qif',
  'application/x-qif',
  'application/xml',
  'text/xml',
  'application/x-mt940',
  'application/octet-stream',
]);

function importFeatures(req: Request): ReadonlySet<ImportFeature> {
  const features = new Set<ImportFeature>();
  const raw = req.headers.get(IMPORT_FEATURES_HEADER);
  if (raw === null || raw.length > MAX_IMPORT_FEATURES_HEADER_CHARS) return features;
  for (const token of raw.split(',')) {
    const name = token.trim().toLowerCase();
    if (name === 'xlsx' || name === 'pdf-error-detail' || name === 'structured' ||
        name === 'statement-checks') features.add(name);
  }
  return features;
}

/** The statement-file media types this client may be offered and may upload. */
function statementFileTypes(features: ReadonlySet<ImportFeature>): string[] {
  return [
    ...[...CSV_CONTENT_TYPES].filter((type) => type !== XLSX_CONTENT_TYPE || features.has('xlsx')),
    ...(features.has('structured') ? STRUCTURED_CONTENT_TYPES : []),
  ];
}

/** UTF-8 bytes of a PDF password sent in `x-wafra-pdf-password-b64`. */
const MAX_PDF_PASSWORD_BYTES = 256;
const INVITE_TTL_SECONDS = 10 * 60;
const MAX_VAULT_DEVICES = 8;
/** Global backstop; edge rate limiting remains the production first line. */
const PAIR_PER_MINUTE = 60;
/** Per-device ingest ceiling. UAE banks send tens of alerts a day, not hundreds. */
const INGEST_PER_HOUR = 300;
/**
 * Heavy file parsing: generous for a person, finite for a loop or leaked token.
 *
 * This is the budget a person notices, so it is spent only by an upload that
 * did (or tried to do) new work: a locked PDF's password prompt, a wrong
 * password, and a re-upload of a file whose rows are already delivered all
 * hand their unit back (see reserveStatementBudget). The two ceilings below
 * keep those refunded outcomes finite.
 */
const STATEMENT_IMPORTS_PER_HOUR = 12;
/**
 * Every statement parse a device starts in an hour, refunded or not. This is
 * what bounds repeated re-uploads and password prompts, which no longer spend
 * the import budget above, so one device cannot spend the global backstop.
 */
const STATEMENT_ATTEMPTS_PER_HOUR = 48;
/**
 * PDF uploads that carry a password, per device per hour. Tighter than the
 * attempt ceiling: it is the bound on guessing a statement's password.
 */
const PDF_PASSWORD_ATTEMPTS_PER_HOUR = 20;
/** Account-wide backstop for a bad release repeatedly uploading statements. */
const GLOBAL_STATEMENT_IMPORTS_PER_HOUR = 1_000;
/** Forwarded alerts are more frequent than statements, but still bounded. */
const EMAIL_IMPORTS_PER_HOUR = 120;
const GLOBAL_EMAIL_IMPORTS_PER_HOUR = 5_000;
/**
 * One import of up to MAX_IMPORT_ROWS rows can fan out to as many as
 * MAX_VAULT_DEVICES (8) trusted phones: 200 × 8 = 1,600 sealed deliveries,
 * and 4,000 if the row ceiling is ever raised to 500. This budget counts
 * attempted sealed deliveries, not just HTTP requests, because that is what
 * drives queue + replay-receipt writes in D1 (and the X25519 seal per target).
 * Each route reserves the WHOLE import's rows × targets in one atomic step
 * (reserveSupplementalDeliveries) before it seals or queues anything, so an
 * import is either fully inside the budget or refused before a single row is
 * written; it never half-queues because of this budget. A re-upload of an
 * already-delivered file still reserves here: it still seals every row.
 */
const SUPPLEMENTAL_DELIVERIES_PER_DEVICE_PER_HOUR = 25_000;
const GLOBAL_SUPPLEMENTAL_DELIVERIES_PER_HOUR = 100_000;
/** Half-hour recovery cron may inspect/wake at most this many devices per run. */
const MAX_SCHEDULED_WAKE_DEVICES = 250;
const SCHEDULED_WAKE_CONCURRENCY = 20;
/** Retry idempotency window; exact repeat purchases remain possible later. */
const REPLAY_WINDOW_SECONDS = 15 * 60;
/** Bounded abuse without making a normal long-offline phone lose history. */
const MAX_QUEUED_ROWS = 10_000;
/**
 * Feedback writes per hour, globally.
 *
 * The only write path here with no bearer token in front of it, so it gets the
 * same shape of backstop /v1/pair has — a global fixed window that stores
 * nothing user-derived. Sixty an hour is far above any real rate (this is a
 * personal-finance app with a feedback screen, not a support desk) and far
 * below what makes the table interesting to fill.
 *
 * A GLOBAL window means one abuser can lock everyone else out for the rest of
 * the hour, exactly as on /v1/pair, and that is a deliberate trade: the
 * alternative is a per-IP bucket, and this service's whole claim is that it
 * keeps no IP addresses. The production first line stays a Cloudflare rate-
 * limiting rule at the edge, which does see the IP and does not persist it.
 */
const FEEDBACK_PER_HOUR = 60;
/** Separate ceiling for the expensive feedback → coding-agent path. */
const FEEDBACK_AGENT_RUNS_PER_HOUR = 5;
/** Mails to the owner about single reports; the rest of the hour goes in one summary. */
const OWNER_MAILS_PER_HOUR = 3;
/** How long the first uncovered report waits before that summary is sent. */
const OWNER_SUMMARY_WAIT_SECONDS = 60 * 60;
/** References a summary names. The others are only counted. */
const OWNER_SUMMARY_REFERENCES = 20;
/** Fallback pack for a device paired before market selection existed. */
const DEFAULT_MARKET = 'AE';
/**
 * At most one wake per device per this long.
 *
 * Apple throttles an app that exceeds roughly two or three background pushes an
 * hour, and the failure mode is invisible: the OS simply stops delivering them.
 * A busy shopping day on a family card sails past that, so a burst of alerts
 * must collapse into one knock. The scheduled re-wake below uses the same
 * window, which is what makes a half-hourly cron safe.
 */
const PUSH_COALESCE_SECONDS = 600;
const textEncoder = new TextEncoder();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ANDROID_TESTER_DIAGNOSTIC_TEXT = 'Android tester diagnostics.';

function featureEnabled(value: string | undefined): boolean {
  if (value === undefined) return true;
  return !['0', 'false', 'off'].includes(value.trim().toLowerCase());
}

function importsEnabled(env: Env): boolean {
  return featureEnabled(env.IMPORTS_ENABLED);
}

function feedbackAgentEnabled(env: Env): boolean {
  return featureEnabled(env.FEEDBACK_AGENT_ENABLED);
}

/**
 * Cloudflare's binding is the cheap first line and D1 counters remain the exact
 * backstop. If a configured binding itself errors, fail closed: availability of
 * an optional import/feedback operation is less important than accidentally
 * bypassing the cost firewall during a provider/configuration fault.
 */
async function rateLimitExceeded(binding: RateLimitBinding | undefined, key: string): Promise<boolean> {
  if (!binding) return false;
  try {
    return !(await binding.limit({ key })).success;
  } catch {
    return true;
  }
}

function publicRateLimitKey(req: Request, route: string): string {
  // Cloudflare already sees this address at the edge. It is used only as the
  // ephemeral Rate Limiting API key and is never written to D1 or application logs.
  // Health is machine traffic rather than a user action. A route-global key
  // prevents a distributed address spray in one Cloudflare location from
  // turning a public liveness probe into repeated D1 schema reads.
  if (route === '/v1/health') return route;
  const address = req.headers.get('cf-connecting-ip')?.trim() || 'unknown';
  return `${route}:${address}`;
}

function authenticatedTrafficScope(method: string, pathname: string): string | null {
  if (!pathname.startsWith('/v1/')) return null;
  if (['/v1/pair', '/v1/join', '/v1/feedback', '/v1/health', '/v1/formats/published'].includes(pathname)) return null;
  if (/^\/v1\/feedback\/[^/]+$/.test(pathname)) return `${method}:feedback-item`;
  if (/^\/v1\/devices\/[^/]+$/.test(pathname)) return `${method}:device-item`;
  return `${method}:${pathname}`;
}

function headers(contentType?: string): HeadersInit {
  return {
    ...(contentType ? { 'content-type': contentType } : {}),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
  };
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: headers('application/json'),
  });
}

function empty(status: number): Response {
  return new Response(null, { status, headers: headers() });
}

function secureTransport(url: URL): boolean {
  return (
    url.protocol === 'https:' ||
    (url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1'))
  );
}

async function readBody(
  req: Request,
  maxBytes: number,
): Promise<{ text: string; tooLarge: boolean }> {
  const result = await readBytes(req, maxBytes);
  return {
    text: result.tooLarge ? '' : new TextDecoder().decode(result.bytes),
    tooLarge: result.tooLarge,
  };
}

async function readBytes(
  req: Request,
  maxBytes: number,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; tooLarge: boolean }> {
  const refused = () => ({ bytes: new Uint8Array(0), tooLarge: true });
  const declared = Number(req.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await req.body?.cancel().catch(() => {});
    return refused();
  }
  if (!req.body) return { bytes: new Uint8Array(0), tooLarge: false };
  const reader = req.body.getReader();
  const buffer = new Uint8Array(maxBytes);
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.byteLength > maxBytes - length) {
        await reader.cancel().catch(() => {});
        return refused();
      }
      buffer.set(value, length);
      length += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  return { bytes: buffer.slice(0, length), tooLarge: false };
}

function pdfHeaderOffset(bytes: Uint8Array): number {
  const last = Math.min(MAX_PDF_HEADER_OFFSET, bytes.length - PDF_HEADER.length);
  for (let offset = 0; offset <= last; offset += 1) {
    let matches = true;
    for (let index = 0; index < PDF_HEADER.length; index += 1) {
      if (bytes[offset + index] !== PDF_HEADER[index]) {
        matches = false;
        break;
      }
    }
    if (matches) return offset;
  }
  return -1;
}

interface Device {
  id: string;
  vault_id: string;
  role: 'owner' | 'member';
  public_key: string;
  /** Market pack this device's messages are parsed under — 'AE', 'SA', … */
  market: string;
  /** Server-owned setup generation captured when this request authenticates. */
  automationGeneration: string | null;
  /** False only for the copied Shortcut ingest surface; app scopes remain live. */
  shortcutIngestEnabled: boolean;
  /** Present only for this request; never written, returned, sealed or logged. */
  requestSecret: string;
}

/** A market id the app actually ships a pack for, or null. */
function validMarket(id: unknown): string | null {
  if (typeof id !== 'string') return null;
  const up = id.trim().toUpperCase();
  return MARKETS.some((market) => market.id === up) ? up : null;
}

async function statementCoverage(rows: ReadonlyArray<{ kind?: string; date?: string | null; card?: { last4: string; kind: string } | null; bankHint?: string }>): Promise<{
  sourceKey: string; label: string; startDate: string; endDate: string;
} | null> {
  // A statement's summary row is dated by its DUE date, which is not a day
  // the statement covers.
  const dates = rows.filter((row) => row.kind !== 'cardStatement').map((row) => row.date).filter((date): date is string =>
    typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date));
  if (dates.length === 0) return null;
  dates.sort();
  const instruments = new Map<string, { key: string; label: string }>();
  for (const row of rows) {
    if (!row.card || !/^\d{4}$/.test(row.card.last4)) continue;
    const kind = row.card.kind === 'account' ? 'account' : 'card';
    const key = `${kind}:${row.card.kind}:${row.card.last4}`;
    instruments.set(key, { key, label: `${kind === 'account' ? 'Account' : 'Card'} •${row.card.last4}` });
  }
  const banks = new Map(rows.filter(row => row.bankHint).map(row => [bankIdentityForName(row.bankHint), row.bankHint!.trim()]));
  const bank = banks.size === 1 && rows.every(row => bankIdentityForName(row.bankHint))
    ? [...banks.entries()][0] : undefined;
  // Preserve Unicode issuer identity without truncating different bank names
  // into one key. This digest names an issuer, never a statement or person.
  const bankKey = bank?.[0] ? [...new Uint8Array(await crypto.subtle.digest('SHA-256',
    new TextEncoder().encode(bank[0])))].slice(0, 8).map(byte => byte.toString(16).padStart(2, '0')).join('') : undefined;
  const source = instruments.size === 1
    ? (() => {
        const instrument = [...instruments.values()][0];
        return bankKey && bank ? { key: `issuer:${bankKey}:${instrument.key}`,
          label: `${bank[1].slice(0, 50)} ${instrument.label}` } : instrument;
      })()
    : bankKey && bank
      ? { key: `bank:${bankKey}`, label: bank[1].slice(0, 60) }
      : { key: 'bank-statements', label: 'Bank statements' };
  return { sourceKey: source.key, label: source.label, startDate: dates[0], endDate: dates[dates.length - 1] };
}

/**
 * The legacy password header, unchanged for builds that predate the base64
 * one. HTTP strips its leading/trailing spaces and it cannot carry non-ASCII
 * text; an unusable value is dropped and the PDF answers
 * pdf_password_required, which those builds already handle.
 */
function pdfPassword(req: Request): string | undefined {
  const value = req.headers.get('x-wafra-pdf-password');
  if (!value) return undefined;
  if (value.length > 128 || /[\r\n\0]/.test(value)) return undefined;
  return value;
}

/**
 * The password for this one request, from `x-wafra-pdf-password-b64` when
 * present (standard, padded base64 of the password's UTF-8 bytes), else from
 * the legacy header. The base64 form preserves every character exactly —
 * spaces included — and carries any script. It is decoded strictly and
 * refused rather than dropped: invalid base64 or UTF-8, more than
 * MAX_PDF_PASSWORD_BYTES bytes, or any C0 control character is
 * pdf_password_invalid. The value is used for this parse only; it is never
 * logged, stored, or echoed.
 */
function pdfPasswordFromRequest(req: Request): { password: string | undefined } | { error: 'pdf_password_invalid' } {
  const encoded = req.headers.get('x-wafra-pdf-password-b64');
  if (encoded === null) return { password: pdfPassword(req) };
  const refused = { error: 'pdf_password_invalid' } as const;
  if (encoded.length === 0 || encoded.length > Math.ceil(MAX_PDF_PASSWORD_BYTES / 3) * 4) return refused;
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = b64decode(encoded);
  } catch {
    return refused;
  }
  // Canonical only: non-zero padding bits are a different string that
  // decodes to the same bytes, which a strict decoder does not accept.
  if (b64encode(bytes) !== encoded || bytes.length > MAX_PDF_PASSWORD_BYTES) return refused;
  let password: string;
  try {
    password = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return refused;
  }
  if (/[\u0000-\u001f]/.test(password)) return refused;
  return { password };
}

function pdfPasswordFailure(error: unknown): 'pdf_password_required' | 'pdf_password_incorrect' | null {
  if (!error || typeof error !== 'object') return null;
  const row = error as { name?: unknown; code?: unknown; message?: unknown };
  if (row.name !== 'PasswordException') return null;
  if (row.code === 1 || /password.*required|no password/i.test(String(row.message ?? ''))) return 'pdf_password_required';
  return 'pdf_password_incorrect';
}

/**
 * The launch-era statement currency of a device that never said otherwise:
 * AED or SAR from its market pack. Only a request from a build that predates
 * the ledger-currency header, or an email address minted before its currency
 * was recorded, reaches this.
 */
function legacyStatementCurrencyForMarket(market: string): 'AED' | 'SAR' {
  return market === 'SA' ? 'SAR' : 'AED';
}

/**
 * The numeric date order the phone sent (`x-wafra-date-order`), from the
 * user's country. Absent means an older build: the launch rule applies.
 */
function statementDateHintForRequest(
  req: Request,
  currency: string,
): { hint: StatementDateHint } | { error: true } {
  const raw = req.headers.get('x-wafra-date-order');
  if (raw === null) return { hint: legacyStatementDateHint(currency) };
  const hint = statementDateHintFrom(raw);
  return hint === undefined ? { error: true } : { hint };
}

/**
 * What a forwarded statement email is parsed under: the ledger currency and
 * date order recorded when this device minted its forwarding address, or the
 * launch behaviour for an address that predates them.
 */
async function emailStatementLocale(
  env: Env,
  device: Device,
): Promise<{ currency: string; hint: StatementDateHint }> {
  const row = await env.DB.prepare(
    'SELECT email_statement_currency, email_statement_date_order FROM devices WHERE id = ?1',
  )
    .bind(device.id)
    .first<{ email_statement_currency: string | null; email_statement_date_order: string | null }>();
  const recorded = row?.email_statement_currency ? ledgerMoneySpec(row.email_statement_currency) : null;
  const currency = recorded?.currency ?? legacyStatementCurrencyForMarket(device.market);
  const hint = recorded ? statementDateHintFrom(row?.email_statement_date_order) : undefined;
  return { currency, hint: hint === undefined ? legacyStatementDateHint(currency) : hint };
}

function statementCurrencyForRequest(
  req: Request,
  legacyMarket: string,
): { currency: string } | { error: true } {
  const rawCurrency = req.headers.get('x-wafra-ledger-currency');
  const rawExponent = req.headers.get('x-wafra-ledger-exponent');
  // Backwards compatibility for already-shipped clients. Current builds always
  // send the ledger's explicit ISO denomination and never infer it from country.
  if (rawCurrency === null && rawExponent === null) {
    return { currency: legacyStatementCurrencyForMarket(legacyMarket) };
  }
  if (rawCurrency === null || rawExponent === null) return { error: true };
  const spec = ledgerMoneySpec(rawCurrency);
  const exponent = Number(rawExponent);
  if (!spec || !Number.isInteger(exponent) || spec.exponent !== exponent) return { error: true };
  return { currency: spec.currency };
}

/**
 * Resolve a scope-specific bearer token. The Shortcut receives ingest-only
 * authority; it cannot read, acknowledge, or delete the user's queue.
 */
async function authenticate(
  req: Request,
  env: Env,
  scope: 'ingest' | 'email' | 'sync' | 'admin',
): Promise<Device | null> {
  const token = bearerToken(req);
  if (!token) return null;
  return authenticateSecret(token, env, scope);
}

function bearerToken(req: Request): string {
  const header = req.headers.get('authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

async function authenticateSecret(
  token: string,
  env: Env,
  scope: 'ingest' | 'email' | 'sync' | 'admin',
): Promise<Device | null> {
  const digest = await hashToken(token);
  const column =
    scope === 'ingest'
      ? 'ingest_token_hash'
      : scope === 'email'
        ? 'email_token_hash'
        : scope === 'sync'
          ? 'sync_token_hash'
          : 'admin_token_hash';
  const row = await env.DB.prepare(
    `SELECT d.id, d.vault_id, d.role, d.public_key, d.market,
            d.shortcut_ingest_enabled,
            d.${column} AS token_hash,
            ag.generation AS automation_generation
       FROM devices d
       LEFT JOIN automation_generations ag ON ag.device_id = d.id
      WHERE d.${column} = ?1`,
  )
    .bind(digest)
    .first<{
      id: string;
      vault_id: string;
      role: 'owner' | 'member';
      public_key: string;
      market: string | null;
      shortcut_ingest_enabled: number;
      token_hash: string;
      automation_generation: string | null;
    }>();
  if (!row || !timingSafeEqual(row.token_hash, digest)) return null;
  // Shortcut traffic is not proof the app still exists: an automation can
  // survive an uninstall. Only an app-admin operation refreshes last_seen.
  if (scope === 'admin' || scope === 'sync') {
    await env.DB.prepare('UPDATE devices SET last_seen = unixepoch() WHERE id = ?1')
      .bind(row.id)
      .run();
  }
  return {
    id: row.id,
    vault_id: row.vault_id,
    role: row.role,
    public_key: row.public_key,
    // A row written before the column existed reads NULL. Falling back keeps
    // those devices parsing under exactly what they were parsing under.
    market: validMarket(row.market) ?? DEFAULT_MARKET,
    automationGeneration: row.automation_generation,
    shortcutIngestEnabled: row.shortcut_ingest_enabled === 1,
    requestSecret: token,
  };
}

const ADMIN_DELETION_RECEIPT_TTL_SECONDS = 2_592_000;

async function authorizeAdminDeletion(
  req: Request,
  env: Env,
  route: string,
): Promise<{ device: Device | null; tokenHash: string | null; replay: boolean }> {
  const token = bearerToken(req);
  if (!token) return { device: null, tokenHash: null, replay: false };
  const tokenHash = await hashToken(token);
  const receipt = await env.DB.prepare(
    `SELECT token_hash FROM admin_deletion_receipts
      WHERE token_hash = ?1 AND route = ?2 AND expires_at > unixepoch()`,
  )
    .bind(tokenHash, route)
    .first<{ token_hash: string }>();
  if (receipt && timingSafeEqual(receipt.token_hash, tokenHash)) {
    return { device: null, tokenHash, replay: true };
  }
  return {
    device: await authenticateSecret(token, env, 'admin'),
    tokenHash,
    replay: false,
  };
}

function recordAdminDeletion(
  env: Env,
  tokenHash: string,
  route: string,
): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO admin_deletion_receipts (token_hash, route, expires_at)
     VALUES (?1, ?2, unixepoch() + ?3)
     ON CONFLICT(token_hash, route) DO UPDATE SET expires_at = excluded.expires_at`,
  ).bind(tokenHash, route, ADMIN_DELETION_RECEIPT_TTL_SECONDS);
}

function recordVaultDeviceDeletions(env: Env, vaultId: string): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO admin_deletion_receipts (token_hash, route, expires_at)
     SELECT admin_token_hash, '/v1/device', unixepoch() + ?1
       FROM devices WHERE vault_id = ?2
     ON CONFLICT(token_hash, route) DO UPDATE SET expires_at = excluded.expires_at`,
  ).bind(ADMIN_DELETION_RECEIPT_TTL_SECONDS, vaultId);
}

/** A global fixed window prevents unbounded identity creation in the Worker. */
async function overPairRateLimit(env: Env): Promise<boolean> {
  const windowStart = Math.floor(Date.now() / 60_000) * 60;
  const row = await env.DB.prepare(
    `INSERT INTO pair_limits (id, window_start, request_count)
     VALUES ('global', ?1, 1)
     ON CONFLICT(id) DO UPDATE SET
       request_count = CASE
         WHEN pair_limits.window_start = excluded.window_start
         THEN pair_limits.request_count + 1
         ELSE 1
       END,
       window_start = excluded.window_start
     WHERE pair_limits.window_start != excluded.window_start
        OR pair_limits.request_count < ?2
     RETURNING request_count`,
  )
    .bind(windowStart, PAIR_PER_MINUTE)
    .first<{ request_count: number }>();
  // NULL means the existing window was already full. Crucially, the guarded
  // UPSERT also made ZERO writes, so rejected abuse cannot itself inflate D1.
  return row === null;
}

/**
 * Allocate one request from the Shortcut's historical fixed-hour traffic
 * budget. The enabled-device predicate is part of the write itself: if an
 * admin retirement wins the race after authentication, this statement cannot
 * recreate the counter that retirement deleted.
 */
async function consumeShortcutRateLimit(
  env: Env,
  deviceId: string,
  windowStart: number,
): Promise<number | null> {
  const row = await env.DB.prepare(
    `INSERT INTO ingest_limits (device_id, window_start, request_count)
     SELECT ?1, ?2, 1
      WHERE EXISTS (
        SELECT 1 FROM devices
         WHERE id = ?1 AND shortcut_ingest_enabled = 1
      )
     ON CONFLICT(device_id) DO UPDATE SET
       request_count = CASE
         WHEN ingest_limits.window_start = excluded.window_start
         THEN ingest_limits.request_count + 1
         ELSE 1
       END,
       window_start = excluded.window_start
     WHERE EXISTS (
       SELECT 1 FROM devices
        WHERE id = ?1 AND shortcut_ingest_enabled = 1
     )
       AND (
         ingest_limits.window_start != excluded.window_start
         OR ingest_limits.request_count < ?3
       )
     RETURNING request_count`,
  )
    .bind(deviceId, windowStart, INGEST_PER_HOUR)
    .first<{ request_count: number }>();
  return row?.request_count ?? null;
}

/** Null means the authenticated row was deleted, not explicitly retired. */
async function shortcutIngestEnabled(env: Env, deviceId: string): Promise<boolean | null> {
  const row = await env.DB.prepare(
    'SELECT shortcut_ingest_enabled AS enabled FROM devices WHERE id = ?1',
  )
    .bind(deviceId)
    .first<{ enabled: number }>();
  return row ? row.enabled === 1 : null;
}

/**
 * The feedback windows, in one helper over one table.
 *
 * Same fixed-window UPSERT as the two above and for the same reason: the
 * counter is read back out of `RETURNING` in the SAME statement that increments
 * it, so two concurrent requests cannot both observe "not over yet" before
 * either writes. `id` is the bucket name — 'feedback' for writes, 'dispatch'
 * for agent runs, 'notice' for mail to the owner — so the budgets share the
 * mechanism and nothing else.
 */
async function overFeedbackWindow(env: Env, bucket: string, ceiling: number): Promise<boolean> {
  const windowStart = Math.floor(Date.now() / 3_600_000) * 3_600;
  const row = await env.DB.prepare(
    `INSERT INTO feedback_limits (id, window_start, request_count)
     VALUES (?1, ?2, 1)
     ON CONFLICT(id) DO UPDATE SET
       request_count = CASE
         WHEN feedback_limits.window_start = excluded.window_start
         THEN feedback_limits.request_count + 1
         ELSE 1
       END,
       window_start = excluded.window_start
     WHERE feedback_limits.window_start != excluded.window_start
        OR feedback_limits.request_count < ?3
     RETURNING request_count`,
  )
    .bind(bucket, windowStart, ceiling)
    .first<{ request_count: number }>();
  return row === null;
}

/**
 * Exact hourly cost budget. Unlike a normal "count then reject" limiter, the
 * ceiling lives in the UPSERT's WHERE clause. Once exhausted, later requests
 * return no row and cause no further D1 writes. `actorId = global` is the
 * account-wide circuit breaker; device UUIDs are independent per-user budgets.
 */
async function consumeCostBudget(
  env: Env,
  actorId: string,
  scope: string,
  ceiling: number,
  units = 1,
): Promise<boolean> {
  return (await reserveCostBudget(env, actorId, scope, ceiling, units)) !== null;
}

/**
 * consumeCostBudget, returning the hour window the units were charged to (or
 * null when refused), so a caller can hand them back with refundCostBudget.
 */
async function reserveCostBudget(
  env: Env,
  actorId: string,
  scope: string,
  ceiling: number,
  units = 1,
): Promise<number | null> {
  if (!Number.isInteger(units) || units <= 0 || units > ceiling) return null;
  const windowStart = Math.floor(Date.now() / 3_600_000) * 3_600;
  const row = await env.DB.prepare(
    `INSERT INTO cost_limits (actor_id, scope, window_start, usage_count)
     VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT(actor_id, scope) DO UPDATE SET
       usage_count = CASE
         WHEN cost_limits.window_start = excluded.window_start
         THEN cost_limits.usage_count + excluded.usage_count
         ELSE excluded.usage_count
       END,
       window_start = excluded.window_start
     WHERE cost_limits.window_start != excluded.window_start
        OR cost_limits.usage_count + excluded.usage_count <= ?5
     RETURNING usage_count`,
  )
    .bind(actorId, scope, windowStart, units, ceiling)
    .first<{ usage_count: number }>();
  return row === null ? null : windowStart;
}

/**
 * Hand back units reserveCostBudget charged. Only to the SAME hour window:
 * after the hour rolls over the counter restarted without those units, and
 * decrementing the new window would mint budget nobody spent. The decrement
 * is one conditional UPDATE, so concurrent refunds and reservations cannot
 * interleave into a negative or lost count. A failed refund is deliberately
 * swallowed: the unit simply stays spent, which is the conservative outcome,
 * and the response the user is owed does not depend on it.
 */
async function refundCostBudget(
  env: Env,
  actorId: string,
  scope: string,
  windowStart: number,
  units = 1,
): Promise<void> {
  try {
    await env.DB.prepare(
      `UPDATE cost_limits SET usage_count = usage_count - ?4
        WHERE actor_id = ?1 AND scope = ?2 AND window_start = ?3 AND usage_count >= ?4`,
    ).bind(actorId, scope, windowStart, units).run();
  } catch {
    // See above: an unrefunded unit is the safe failure.
  }
}

interface StatementBudget {
  /** Return this request's import unit; idempotent. */
  refund(): Promise<void>;
}

/**
 * The cost firewall in front of /v1/import/pdf and /v1/import/csv.
 *
 * Reserve-then-refund, not charge-after-parse. Every unit is taken with the
 * same atomic UPSERT as before, BEFORE any parsing, so concurrent uploads can
 * never parse more files than there are units; outcomes that should not cost
 * the person anything then give their import unit back. In order:
 *
 *  1. the device's import budget (STATEMENT_IMPORTS_PER_HOUR). First, so an
 *     exhausted device is refused without writing any other counter;
 *  2. the device's attempt ceiling (STATEMENT_ATTEMPTS_PER_HOUR) — never
 *     refunded, so refunded outcomes stay finite per device;
 *  3. for a PDF carrying a password, the password-attempt ceiling
 *     (PDF_PASSWORD_ATTEMPTS_PER_HOUR) — never refunded: the guessing bound;
 *  4. the account-wide backstop (GLOBAL_STATEMENT_IMPORTS_PER_HOUR) — never
 *     refunded, so total parsing work stays bounded whatever the outcome.
 *
 * A refusal at 2–4 hands the step-1 unit back. Because the import unit is
 * reserved first, a device whose 12 imports are spent is refused even for a
 * password retry or a re-upload; those simply no longer spend it.
 */
async function reserveStatementBudget(
  env: Env,
  deviceId: string,
  passwordAttempt: boolean,
): Promise<StatementBudget | null> {
  const windowStart = await reserveCostBudget(env, deviceId, 'statement_requests', STATEMENT_IMPORTS_PER_HOUR);
  if (windowStart === null) return null;
  let refunded = false;
  const refund = async (): Promise<void> => {
    if (refunded) return;
    refunded = true;
    await refundCostBudget(env, deviceId, 'statement_requests', windowStart);
  };
  if (
    !(await consumeCostBudget(env, deviceId, 'statement_attempts', STATEMENT_ATTEMPTS_PER_HOUR)) ||
    (passwordAttempt && !(await consumeCostBudget(env, deviceId, 'pdf_password_attempts', PDF_PASSWORD_ATTEMPTS_PER_HOUR))) ||
    !(await consumeCostBudget(env, 'global', 'statement_requests', GLOBAL_STATEMENT_IMPORTS_PER_HOUR))
  ) {
    await refund();
    return null;
  }
  return { refund };
}

async function consumeRequestBudget(
  env: Env,
  deviceId: string,
  scope: 'email_requests',
): Promise<boolean> {
  if (!(await consumeCostBudget(env, deviceId, scope, EMAIL_IMPORTS_PER_HOUR))) return false;
  return consumeCostBudget(env, 'global', scope, GLOBAL_EMAIL_IMPORTS_PER_HOUR);
}

async function reserveSupplementalDeliveries(
  env: Env,
  deviceId: string,
  rowCount: number,
  targetCount: number,
): Promise<boolean> {
  const units = rowCount * targetCount;
  if (units === 0) return true;
  if (!(await consumeCostBudget(
    env,
    deviceId,
    'supplemental_deliveries',
    SUPPLEMENTAL_DELIVERIES_PER_DEVICE_PER_HOUR,
    units,
  ))) return false;
  return consumeCostBudget(
    env,
    'global',
    'supplemental_deliveries',
    GLOBAL_SUPPLEMENTAL_DELIVERIES_PER_HOUR,
    units,
  );
}

/**
 * Ask GitHub to run the feedback agent for ONE id.
 *
 * The client_payload carries the id and nothing else. That is the whole point
 * of the read endpoint: the feedback text never travels through GitHub's event
 * API, never lands in a workflow-run record, and never appears in Actions logs
 * — the job fetches it with its own scoped token and writes it to a file. A
 * dispatch payload is visible to anyone with read access to the repository's
 * Actions data; a feedback item should not be.
 *
 * Failures are recorded as a status on the row and are never thrown at the
 * user: their report is already stored, and a GitHub outage is not a reason to
 * tell them their feedback was rejected. Nothing about the payload is logged,
 * here or anywhere else in this file.
 */
async function sendRepositoryDispatch(env: Env, feedbackId: string): Promise<void> {
  const repository = githubRepository(env.GITHUB_REPOSITORY);
  let status: 'sent' | 'failed' = 'failed';
  if (repository && env.GITHUB_DISPATCH_TOKEN) {
    try {
      const res = await fetch(`https://api.github.com/repos/${repository}/dispatches`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${env.GITHUB_DISPATCH_TOKEN}`,
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
          'content-type': 'application/json',
          // GitHub rejects an API request with no User-Agent outright.
          'user-agent': 'wafra-relay',
        },
        body: JSON.stringify({
          event_type: FEEDBACK_DISPATCH_EVENT,
          client_payload: { feedbackId },
        }),
      });
      if (res.ok) status = 'sent';
    } catch {
      // Network, DNS, TLS. The row keeps 'failed' and the item is still there.
    }
  }
  await env.DB.prepare(
    'UPDATE feedback SET dispatch_status = ?2, dispatched_at = unixepoch() WHERE id = ?1',
  )
    .bind(feedbackId, status)
    .run();
}

/** Best-effort convenience copy for the owner's final-test inbox. True once it is sent. */
async function sendTesterDiagnosticEmail(
  env: Env,
  feedbackId: string,
  record: FeedbackRecord,
): Promise<boolean> {
  if (!env.DIAGNOSTIC_EMAIL || !env.REPORT_EMAIL || !env.REPORT_FROM_EMAIL) return false;

  const diagnostic = (() => {
    if (!record.diagnostic) return null;
    try {
      return JSON.parse(record.diagnostic) as unknown;
    } catch {
      return null;
    }
  })();
  const attachment = JSON.stringify({
    id: feedbackId,
    appVersion: record.appVersion,
    platform: record.platform,
    locale: record.locale,
    text: record.text,
    diagnostic,
  }, null, 2);

  try {
    await env.DIAGNOSTIC_EMAIL.send({
      to: env.REPORT_EMAIL,
      from: env.REPORT_FROM_EMAIL,
      subject: `Wafra Android diagnostic · ${record.appVersion} · ${feedbackId.slice(0, 8)}`,
      text:
        `A Wafra Android tester diagnostic was received.\n\n` +
        `Report ID: ${feedbackId}\n` +
        `App version: ${record.appVersion}\n` +
        `Locale: ${record.locale ?? 'unknown'}\n\n` +
        `The privacy-safe diagnostic JSON is attached. The Cloudflare D1 copy remains available for 14 days.`,
      attachments: [{
        content: b64encode(textEncoder.encode(attachment)),
        filename: `wafra-diagnostic-${feedbackId}.json`,
        type: 'application/json',
        disposition: 'attachment',
      }],
    });
    return true;
  } catch {
    // D1 storage already succeeded. Email is only a convenience channel.
    return false;
  }
}

const FEEDBACK_PLATFORM_NAMES: Record<FeedbackPlatform, string> = {
  ios: 'iOS', android: 'Android', web: 'Web',
};

/**
 * The version as a mail may show it. Anyone can post a report, and mail apps
 * turn a "version" like `login.example.com` into a link.
 */
const mailedVersion = (appVersion: string): string =>
  /^\d{1,4}(?:\.\d{1,4}){1,2}$/.test(appVersion) ? appVersion : 'not given';

/** Mail to the owner about reports. True once it is sent. */
async function mailOwner(env: Env, subject: string, lines: string[]): Promise<boolean> {
  if (!env.DIAGNOSTIC_EMAIL || !env.REPORT_EMAIL || !env.REPORT_FROM_EMAIL) return false;
  try {
    await env.DIAGNOSTIC_EMAIL.send({
      to: env.REPORT_EMAIL,
      from: env.REPORT_FROM_EMAIL,
      subject,
      text: [
        ...lines,
        '',
        'What people wrote is not in this email. A report is deleted ' +
          `${FEEDBACK_RETENTION_SECONDS / 86_400} days after it arrives.`,
        'How to read one: server/README.md, "Reading a report".',
      ].join('\n'),
    });
    return true;
  } catch {
    return false;
  }
}

/** Counts reports towards the summary. `since` is when the first of them arrived. */
async function holdForSummary(env: Env, since: number, count: number): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO feedback_limits (id, window_start, request_count) VALUES ('notice-held', ?1, ?2)
     ON CONFLICT(id) DO UPDATE SET
       window_start = MIN(feedback_limits.window_start, excluded.window_start),
       request_count = feedback_limits.request_count + excluded.request_count`,
  ).bind(since, count).run();
}

/**
 * Tells the owner a report arrived, while there is still time to read it.
 *
 * The mail names the report and never quotes it: reference, platform and app
 * version. Only a few go out in an hour. A report past those, or one whose mail
 * failed, is counted instead and `sendFeedbackSummary` covers it, so a flood of
 * reports cannot become a flood of mail. This runs after the response and keeps
 * its errors to itself: the report is already stored.
 */
async function tellOwnerAboutFeedback(
  env: Env,
  feedbackId: string,
  record: FeedbackRecord,
): Promise<void> {
  if (!env.DIAGNOSTIC_EMAIL || !env.REPORT_EMAIL || !env.REPORT_FROM_EMAIL) return;
  try {
    // While a summary is waiting, later reports join it.
    const waiting = await env.DB.prepare(
      `UPDATE feedback_limits SET request_count = request_count + 1
        WHERE id = 'notice-held' RETURNING request_count`,
    ).first<{ request_count: number }>();
    if (waiting) return;

    if (!(await overFeedbackWindow(env, 'notice', OWNER_MAILS_PER_HOUR))) {
      const tester = record.text === ANDROID_TESTER_DIAGNOSTIC_TEXT && record.platform === 'android';
      const platform = FEEDBACK_PLATFORM_NAMES[record.platform];
      const version = mailedVersion(record.appVersion);
      const sent = tester
        ? await sendTesterDiagnosticEmail(env, feedbackId, record)
        : await mailOwner(env, `Wafra report · ${platform} ${version} · ${feedbackId.slice(0, 8)}`, [
          'A report was sent from the app.',
          '',
          `Reference: ${feedbackId}`,
          `Platform: ${platform}`,
          `App version: ${version}`,
        ]);
      if (sent) return;
    }

    const stored = await env.DB.prepare('SELECT created_at FROM feedback WHERE id = ?1')
      .bind(feedbackId)
      .first<{ created_at: number }>();
    if (stored) await holdForSummary(env, stored.created_at, 1);
  } catch {
    // D1 is unavailable. Nobody is waiting for this mail.
  }
}

/** One mail for the reports `tellOwnerAboutFeedback` only counted. Runs from the cron. */
async function sendFeedbackSummary(env: Env): Promise<void> {
  if (!env.DIAGNOSTIC_EMAIL || !env.REPORT_EMAIL || !env.REPORT_FROM_EMAIL) return;
  try {
    // Read and removed in one statement, so two overlapping runs cannot both send it.
    const held = await env.DB.prepare(
      `DELETE FROM feedback_limits
        WHERE id = 'notice-held' AND window_start <= unixepoch() - ?1
        RETURNING window_start, request_count`,
    )
      .bind(OWNER_SUMMARY_WAIT_SECONDS)
      .first<{ window_start: number; request_count: number }>();
    if (!held) return;

    let sent = false;
    try {
      const { results } = await env.DB.prepare(
        `SELECT id, platform, app_version FROM feedback
          WHERE created_at >= ?1 ORDER BY created_at, id LIMIT ?2`,
      )
        .bind(held.window_start, Math.min(held.request_count, OWNER_SUMMARY_REFERENCES))
        .all<{ id: string; platform: FeedbackPlatform; app_version: string }>();
      const reports = held.request_count === 1 ? '1 report' : `${held.request_count} reports`;
      const unnamed = held.request_count - results.length;
      sent = await mailOwner(env, `Wafra reports · ${reports} in one email`, [
        `${reports} arrived without an email of their own.`,
        '',
        ...results.map((row) =>
          `${row.id} · ${FEEDBACK_PLATFORM_NAMES[row.platform]} ${mailedVersion(row.app_version)}`),
        ...(unnamed > 0 ? [`and ${unnamed} more`] : []),
      ]);
    } finally {
      // Kept for the next run, with whatever arrived in the meantime.
      if (!sent) await holdForSummary(env, held.window_start, held.request_count);
    }
  } catch {
    // Best effort, and the rest of the half-hourly job has to go on.
  }
}

async function queueIsFull(env: Env, deviceId: string): Promise<boolean> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM queue WHERE device_id = ?1')
    .bind(deviceId)
    .first<{ n: number }>();
  return (row?.n ?? MAX_QUEUED_ROWS) >= MAX_QUEUED_ROWS;
}

async function validPublicKey(value: unknown): Promise<boolean> {
  if (typeof value !== 'string' || value.length > 128) return false;
  try {
    const decoded = b64decode(value);
    if (decoded.length !== 32) return false;
    await crypto.subtle.importKey('raw', decoded, { name: 'X25519' }, false, []);
    return true;
  } catch {
    return false;
  }
}

function friendlyName(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f-\u009f]/.test(value)) return undefined;
  const normalized = value.trim().replace(/\s+/g, ' ');
  if (!normalized || [...normalized].length > 40) return undefined;
  return normalized;
}

/**
 * Optional compatibility timestamp from older or manually edited Shortcuts.
 *
 * The audited 50-action iOS 26.1 graph deliberately omits `receivedAt`: the
 * Messages input available to that graph has no Date field. Official captures
 * therefore use this relay's receipt time. A legacy/manual Shortcut may still
 * send a timestamp, but an unbounded caller value could park a valid transaction
 * years in the past or future, so implausible values fall back to now.
 */
function resolveReceivedAt(value: unknown, nowMs: number): number {
  if (typeof value !== 'string' && typeof value !== 'number') return nowMs;
  const ms = typeof value === 'number' ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return nowMs;
  if (ms > nowMs + 86_400_000) return nowMs;
  if (ms < nowMs - 365 * 86_400_000) return nowMs;
  return ms;
}

function withoutRaw(parsed: NonNullable<ReturnType<typeof parseSms>>): Record<string, unknown> {
  const { raw: _discard, ...structured } = parsed;
  return structured;
}

/**
 * One receipt timestamp per ROW. Never one per batch.
 *
 * A multi-row import — a forwarded statement email, an uploaded PDF, a PDF
 * attached to a forwarded email — used to compute a single
 * `new Date().toISOString()` and stamp every row in the batch with it. Every
 * row then had the SAME `receivedAt`, and that is not a cosmetic detail:
 * src/lib/relay.ts turns `receivedAt` into `smsTs`, src/lib/import-plan.ts
 * fingerprints a row as `s{smsTs}-{amountFils}`, and src/lib/dedupe.ts treats a
 * repeated fingerprint inside one batch as a duplicate. So a statement carrying
 *
 *     03 Jan  SALIK    4.00
 *     17 Jan  PARKING  4.00
 *
 * queued two rows here — this Worker's own replay suppression is keyed on the
 * row's INDEX within the upload (`${baseKey}:${index}`), so it kept both —
 * sealed both, and delivered both, and the phone dropped the second as a
 * duplicate of the first. Different day, different merchant, one transaction
 * silently gone. The client then acknowledged EVERY id it was sent and this
 * Worker wrote a 72-hour replay receipt, so uploading the same PDF again
 * recovered nothing. What the user saw was "accepted 47 / imported 31", with no
 * explanation available on either side.
 *
 * A statement row carries its own date, and that is a better clock than this
 * relay's receipt time in any case: it puts the row's event time on the day the
 * money actually moved, which is also the order src/lib/relay.ts sorts a synced
 * page into before handing it to buildImportPlan. It is also DETERMINISTIC,
 * which the old `now()` stamps were not — re-importing the same statement now
 * reproduces the same `smsKey` and is idempotent on the phone.
 *
 * THIS IS FOR STATEMENT ROWS ONLY. A forwarded bank ALERT also reaches
 * queueEmailRows, parses to a single row, and usually DOES carry a date
 * (extractDate reads "03/07/26 05:53" out of a Gulf alert) — but it must keep
 * the receipt clock, not the transaction date. The same purchase commonly
 * arrives twice, once by forwarded email and once through the Shortcut, and
 * dedupe.ts collapses those two copies only when their timestamps are within
 * SAME_EVENT_MS. Midday-of-the-transaction-date would put them hours apart and
 * file the purchase twice. A single row cannot collide with anything anyway, so
 * it gains nothing here — see the call site in queueEmailRows.
 *
 * Three details that are load-bearing:
 *
 * 1. Uniqueness is enforced, not assumed, and the SIZE of the separation
 *    matters. A statement legitimately lists two merchants for the same amount
 *    on the same day, and those collide on the date alone — the same bug one
 *    level down. What a bump has to defeat is not one test but two: the exact
 *    `smsKey` equality in import-plan.ts (any separation at all does that), and
 *    dedupe.ts's `date|amount|title` test, which drops the later row unless the
 *    two timestamps are more than SAME_EVENT_MS = 120s apart. Rows differing
 *    only in direction — `03 Jan AMAZON 100.00 DR` and the matching `CR`
 *    refund — share a `date|amount|title` key, because dedupe.ts's key has no
 *    direction in it. So the bump clears 120s rather than a millisecond, which
 *    keeps a refund and its charge as two rows. It moves EARLIER rather than
 *    later so that note 3's ceiling can never be crossed by the separation
 *    itself; the only thing that costs is the relative order of rows already
 *    identical in date and amount, which nothing reads. A 200-row worst case
 *    drifts under seven hours, still inside the same UTC day.
 *
 * 2. Midday UTC, not midnight. Only `smsTs` comes from this value — the ledger
 *    date is taken from the row's own `date` field in import-plan.ts — but
 *    midnight UTC lands on the previous calendar day for any device west of
 *    Greenwich, and there is no reason to leave that edge lying around.
 *
 * 3. A date that is today or later (UTC) is stamped at the START of the
 *    relay's current UTC day, for the same reason resolveReceivedAt bounds
 *    the Shortcut's clock: `smsTs` feeds the callers'
 *    `newestTs`, which becomes `lastScanTs`, and capture.ts starts the next SMS
 *    inbox scan at `lastScanTs + 1`. A message is only ever offered once, so
 *    every SMS arriving before that watermark is skipped for good. This is not
 *    an exotic case: at UTC+4, any statement row dated TODAY is stamped midday
 *    UTC, which is up to fifteen hours ahead of a phone importing at 00:30
 *    local. Old dates need no such bound — every caller takes
 *    `Math.max(..., state.lastScanTs)`, and a statement import is historical by
 *    definition. Taken together with note 1's direction, the invariant this
 *    function guarantees is simply: no row is ever stamped ahead of the relay's
 *    own clock. It used to be `now` itself, which made the same statement
 *    uploaded twice give its today-dated rows two different identities; the
 *    start of the day is just as safe and the same for every upload that day.
 *
 * Overlap between two uploads no longer rests on this clock at all: each
 * upload carries its own opaque `statementImportId`, and src/lib/dedupe.ts
 * matches rows of different uploads one-to-one by day, amount, direction and
 * account, whatever offsets each file's row order produced here.
 *
 * A row with no usable date falls back to a monotonic offset from now. Nothing
 * reaches that branch today — parseStatementText refuses a row whose date it
 * cannot read, and the one dateless case, a forwarded alert, does not come
 * through here — so it is a floor rather than a path: enough to keep such rows
 * distinct from each other, and never ahead of this relay's own clock.
 *
 * The wire format is unchanged: still one ISO-8601 string per row, in the
 * `receivedAt` field src/lib/relay.ts already reads and validates.
 */
/** Must exceed SAME_EVENT_MS in src/lib/dedupe.ts; see note 1 above. */
const ROW_RECEIPT_SEPARATION_MS = 121_000;

/**
 * One id per statement FILE, stamped on each of its rows: the phone uses it
 * only to tell "two rows of one statement" (a genuine repeat) from "the same
 * row in two overlapping statements" (a duplicate). Derived from the upload's
 * device-keyed replay fingerprint, so it reveals nothing about the file and is
 * the same when the same file is sent again — a re-upload that finishes a
 * partially queued file is then one statement, matched by exact row identity,
 * not a second statement whose genuine repeats would pair with the first's.
 * 32 lowercase hex characters.
 */
async function statementImportIdFor(baseKey: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest(
    'SHA-256', new TextEncoder().encode(`statement-file:${baseKey}`),
  ));
  return [...digest.slice(0, 16)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** One corrected delivery after the settlement-parser upgrade.
 * File identity and row clocks remain unchanged, so the client can heal rather
 * than duplicate existing entries. Do not tie this to unrelated SMS releases.
 * Bumping again requires stable-row and repeat-import compatibility tests.
 */
function statementReplayKey(baseKey: string, rowIndex: number): string {
  return `${baseKey}:settlement-v1:${rowIndex}`;
}

/** Canonical key order, preserving row order because it owns replay indices. */
function orderedInterpretation(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(orderedInterpretation);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, orderedInterpretation(item)]));
  return value;
}

async function bindStatementInterpretation(
  env: Env, device: Device, baseKey: string, rows: readonly NonNullable<ReturnType<typeof parseSms>>[], receiptTtlSeconds: number,
  options?: string,
): Promise<'bound' | 'legacy' | 'conflict'> {
  return (await bindStatementRead(env, device, baseKey, rows, receiptTtlSeconds, options)).status;
}

/**
 * The options a statement file was read with, stored beside its row digest so
 * a later refusal can tell a parser update (same options, different rows)
 * from a genuinely different reading (another day/month order or currency).
 * Not secret: a date-order word and a currency code.
 */
function statementReadOptions(dateHint: StatementDateHint, currency: string): string {
  return `d=${dateHint ?? 'auto'};c=${currency}`;
}

/** `x-wafra-statement-reread: 1` — the phone holds no transaction of an earlier read of this file. */
function statementRereadRequested(req: Request): boolean {
  return req.headers.get('x-wafra-statement-reread') === '1';
}

/** The refusal of a genuinely different reading, naming what the phone needs to decide. */
function statementConflict(bound: {
  statementImportId: string; statementImportIds: string[]; previousOptions: string | null;
  reason?: 'options' | 'parser' | 'unknown';
}, currentOptions: string): Response {
  // The earlier day/month order is named only when it is NOT the one this
  // upload used (another currency is the difference otherwise): naming the
  // order already chosen would send the person round in a circle.
  const order = bound.reason === 'options' ? previousDateOrder(bound.previousOptions) : null;
  const named = order && order !== previousDateOrder(currentOptions) ? order : null;
  return json({ error: 'statement_options_conflict', statementImportId: bound.statementImportId,
    statementImportIds: bound.statementImportIds, reason: bound.reason ?? 'unknown',
    ...(named ? { previousDateOrder: named } : {}) }, 409);
}

function previousDateOrder(options: string | null): 'day-first' | 'month-first' | null {
  const order = options ? /(?:^|;)d=([a-z-]+)/.exec(options)?.[1] : undefined;
  return order === 'day-first' || order === 'month-first' ? order : null;
}

async function statementRowsDigest(device: Device, rows: readonly NonNullable<ReturnType<typeof parseSms>>[]): Promise<string> {
  return keyedFingerprint(device.requestSecret,
    `statement-interpretation-v1:${JSON.stringify(orderedInterpretation(rows.map(withoutRaw)))}`);
}

/**
 * A stored binding: `digest` (older binds, email), `digest|options`, or
 * `digest|options|alias=<key>` — the file's CURRENT reading lives under that
 * other key, after a re-read.
 */
function parseBinding(stored: string): { rows: string; options: string | null; alias: string | null } {
  const [rows, ...rest] = stored.split('|');
  const alias = rest.find((part) => part.startsWith('alias='))?.slice('alias='.length) ?? null;
  const options = rest.find((part) => !part.startsWith('alias=')) ?? null;
  return { rows, options, alias };
}

async function bindStatementRead(
  env: Env, device: Device, baseKey: string, rows: readonly NonNullable<ReturnType<typeof parseSms>>[], receiptTtlSeconds: number,
  options?: string,
): Promise<{ status: 'bound' | 'legacy' | 'conflict'; previousOptions: string | null }> {
  const rowsDigest = await statementRowsDigest(device, rows);
  // Stored as `digest` (older binds and email) or `digest|options`.
  const digest = options ? `${rowsDigest}|${options}` : rowsDigest;
  const priorReceipts = `${baseKey}:*`;
  // SQLite serializes this conditional insert, so simultaneous requests with
  // different date/currency interpretations cannot both become authoritative.
  // A live old receipt without a binding never licenses guessing its contents.
  await env.DB.prepare(
    `INSERT INTO statement_import_bindings
       (device_id, source_key, interpretation_digest, created_at, expires_at)
     SELECT ?1, ?2, ?3, unixepoch(), unixepoch() + ?4
      WHERE EXISTS (SELECT 1 FROM devices WHERE id = ?1)
        AND NOT EXISTS (SELECT 1 FROM ingest_receipts
          WHERE device_id = ?1 AND replay_key GLOB ?5 AND expires_at > unixepoch())
     ON CONFLICT(device_id, source_key) DO UPDATE SET
       interpretation_digest = excluded.interpretation_digest,
       created_at = excluded.created_at, expires_at = excluded.expires_at
     WHERE statement_import_bindings.expires_at <= unixepoch()`,
  ).bind(device.id, baseKey, digest, receiptTtlSeconds, priorReceipts).run();
  const binding = await env.DB.prepare(
    'SELECT interpretation_digest FROM statement_import_bindings WHERE device_id = ?1 AND source_key = ?2 AND expires_at > unixepoch()',
  ).bind(device.id, baseKey).first<{ interpretation_digest: string }>();
  if (binding) {
    const stored = parseBinding(binding.interpretation_digest);
    if (stored.rows !== rowsDigest) return { status: 'conflict', previousOptions: stored.options };
    const renewed = await env.DB.prepare(
      `UPDATE statement_import_bindings SET expires_at = MAX(expires_at, unixepoch() + ?4)
        WHERE device_id = ?1 AND source_key = ?2 AND interpretation_digest = ?3 AND expires_at > unixepoch()
        RETURNING interpretation_digest`,
    ).bind(device.id, baseKey, binding.interpretation_digest, receiptTtlSeconds).first<{ interpretation_digest: string }>();
    return { status: renewed ? 'bound' : 'conflict', previousOptions: stored.options };
  }
  const legacy = await env.DB.prepare(
    'SELECT 1 AS present FROM ingest_receipts WHERE device_id = ?1 AND replay_key GLOB ?2 AND expires_at > unixepoch() LIMIT 1',
  ).bind(device.id, priorReceipts).first<{ present: number }>();
  return { status: legacy ? 'legacy' : 'conflict', previousOptions: null };
}

const STATEMENT_BINDING_SECONDS = 72 * 60 * 60;

/**
 * Bind one statement upload to its reading. Conservative: a file whose rows
 * the phone may hold is never filed a second time under a different reading.
 *  - `reread` (the phone holds NO transaction of the earlier read: a
 *    reinstall, an erase, a restore from an older backup) reads the file
 *    under a fresh identity, so its rows are delivered again inside the
 *    replay window — and the file's own key is repointed at that new read,
 *    so every later upload of the file is judged against it (its id, its
 *    date order), not against the read the phone no longer has;
 *  - otherwise the upload is judged against the file's current read: the
 *    same reading is bound (or already processed); a different one is
 *    refused naming that read and why — `options` (another day/month order
 *    or currency), `parser` (same options, a newer parser reads it
 *    differently) or `unknown` (an older binding that did not record them).
 */
async function bindStatementUpload(
  env: Env, device: Device, fileKey: string, rows: readonly NonNullable<ReturnType<typeof parseSms>>[],
  options: string, reread: boolean,
): Promise<{
  status: 'bound' | 'legacy' | 'conflict'; baseKey: string; statementImportId: string; statementImportIds: string[];
  previousOptions: string | null; reason?: 'options' | 'parser' | 'unknown';
}> {
  const rowsDigest = await statementRowsDigest(device, rows);
  // The file key's binding as it stands now (expired or not): the pointer is
  // only ever moved from exactly this value, so a concurrent upload cannot be
  // rolled back by this one (compare-and-set).
  const prior = await env.DB.prepare(
    'SELECT interpretation_digest, expires_at > unixepoch() AS live FROM statement_import_bindings WHERE device_id = ?1 AND source_key = ?2',
  ).bind(device.id, fileKey).first<{ interpretation_digest: string; live: number }>();
  const moved = async (pointer: string): Promise<boolean> => {
    const result = prior
      ? await env.DB.prepare(
        `UPDATE statement_import_bindings SET interpretation_digest = ?3, expires_at = unixepoch() + ?4
          WHERE device_id = ?1 AND source_key = ?2 AND interpretation_digest = ?5`,
      ).bind(device.id, fileKey, pointer, STATEMENT_BINDING_SECONDS, prior.interpretation_digest).run()
      : await env.DB.prepare(
        `INSERT INTO statement_import_bindings (device_id, source_key, interpretation_digest, created_at, expires_at)
         SELECT ?1, ?2, ?3, unixepoch(), unixepoch() + ?4 WHERE EXISTS (SELECT 1 FROM devices WHERE id = ?1)
         ON CONFLICT(device_id, source_key) DO NOTHING`,
      ).bind(device.id, fileKey, pointer, STATEMENT_BINDING_SECONDS).run();
    return (result.meta?.changes ?? 0) > 0;
  };
  const priorAlias = prior?.live ? parseBinding(prior.interpretation_digest).alias : null;
  const ids = async (current: string): Promise<string[]> =>
    [...new Set([await statementImportIdFor(fileKey), ...(priorAlias ? [await statementImportIdFor(priorAlias)] : []),
      await statementImportIdFor(current)])];
  if (reread) {
    const key = await keyedFingerprint(device.requestSecret, `${fileKey}:reread:${crypto.randomUUID()}`);
    const read = await bindStatementRead(env, device, key, rows, STATEMENT_BINDING_SECONDS, options);
    // Lost the race to another upload of this file: that one's reading stands.
    if (read.status === 'bound' && !(await moved(`${rowsDigest}|${options}|alias=${key}`))) {
      return { status: 'conflict', baseKey: fileKey, statementImportId: await statementImportIdFor(fileKey),
        statementImportIds: await ids(fileKey), previousOptions: null, reason: 'unknown' };
    }
    return { status: read.status, baseKey: key, statementImportId: await statementImportIdFor(key),
      statementImportIds: await ids(key), previousOptions: null };
  }
  const key = priorAlias ?? fileKey;
  const read = await bindStatementRead(env, device, key, rows, STATEMENT_BINDING_SECONDS, options);
  // Keep the pointer alive as long as the read it names (same value only).
  if (priorAlias && read.status === 'bound' && prior) await moved(prior.interpretation_digest);
  return {
    status: read.status, baseKey: key, statementImportId: await statementImportIdFor(key),
    statementImportIds: await ids(key),
    previousOptions: read.previousOptions,
    ...(read.status === 'conflict'
      ? { reason: read.previousOptions === null ? 'unknown' as const : read.previousOptions === options ? 'parser' as const : 'options' as const }
      : {}),
  };
}

const DAY_MS = 86_400_000;

function rowReceiptTimes(
  rows: { date?: string | null; kind?: string; statementDate?: string }[], nowMs: number,
): string[] {
  const used = new Set<number>();
  const todayStart = Math.floor(nowMs / DAY_MS) * DAY_MS;
  return rows.map((row, index) => {
    // A card statement summary is dated by its DUE date, but it is a reading
    // of the card as of its ISSUE date: timed there, its balance snapshot
    // cannot outrank a newer alert, and it sorts beside that cycle's alerts.
    const when = row.kind === 'cardStatement' && typeof row.statementDate === 'string' ? row.statementDate : row.date;
    const day = typeof when === 'string' ? Date.parse(`${when}T00:00:00.000Z`) : NaN;
    // Clamped, not refused: a row dated today is ordinary and must keep its
    // place in the batch, it just may not carry a clock ahead of this relay's.
    let ms = Number.isFinite(day) ? (day < todayStart ? day + DAY_MS / 2 : todayStart) : nowMs - index;
    while (used.has(ms)) ms -= ROW_RECEIPT_SEPARATION_MS;
    used.add(ms);
    return new Date(ms).toISOString();
  });
}

type QueueStructuredRowOptions =
  | {
    sourceScope: 'shortcut';
    targetDeviceId?: string | null;
  }
  | {
    sourceScope: 'supplemental';
    targetDeviceId?: string | null;
  };

interface QueueTarget {
  id: string;
  public_key: string;
}

async function supplementalQueueTargets(env: Env, device: Device): Promise<QueueTarget[]> {
  const { results } = await env.DB.prepare(
    `SELECT d.id, d.public_key FROM devices d WHERE d.vault_id = ?1`,
  ).bind(device.vault_id).all<QueueTarget>();
  return results ?? [];
}

async function queueStructuredRow(
  env: Env,
  device: Device,
  row: Record<string, unknown>,
  replayKey: string,
  receiptTtlSeconds: number,
  options: QueueStructuredRowOptions,
  knownTargets?: readonly QueueTarget[],
): Promise<string[]> {
  const targetDeviceId = options.targetDeviceId ?? null;
  const targets = knownTargets
    ? knownTargets.filter((target) => targetDeviceId === null || target.id === targetDeviceId)
    : (await env.DB.prepare(
      `SELECT d.id, d.public_key
         FROM devices d
        WHERE d.vault_id = ?1
          AND (?3 IS NULL OR d.id = ?3)
          AND (SELECT COUNT(*) FROM queue q WHERE q.device_id = d.id) < ?2`,
    ).bind(device.vault_id, MAX_QUEUED_ROWS, targetDeviceId).all<QueueTarget>()).results ?? [];
  if (targets.length === 0) return [];
  const sealedTargets = await Promise.all(targets.map(async (target) => ({
    id: target.id,
    queueId: crypto.randomUUID(),
    sealed: await seal(target.public_key, row),
  })));
  const queueStatements = options.sourceScope === 'shortcut'
    ? sealedTargets.map((target) =>
      env.DB.prepare(
        `INSERT INTO queue (id, device_id, epk, iv, ct, created_at)
         SELECT ?1, ?2, ?3, ?4, ?5, unixepoch()
          WHERE EXISTS (
            SELECT 1 FROM devices
             WHERE id = ?6 AND shortcut_ingest_enabled = 1
          )
            AND NOT EXISTS (
              SELECT 1 FROM ingest_receipts
               WHERE device_id = ?6 AND replay_key = ?7 AND expires_at > unixepoch()
            )
            AND (SELECT COUNT(*) FROM queue WHERE device_id = ?2) < ?8`,
      ).bind(
        target.queueId,
        target.id,
        target.sealed.epk,
        target.sealed.iv,
        target.sealed.ct,
        device.id,
        `${replayKey}:${target.id}`,
        MAX_QUEUED_ROWS,
      ))
    : sealedTargets.map((target) =>
      env.DB.prepare(
        `INSERT INTO queue (id, device_id, epk, iv, ct, created_at)
         SELECT ?1, ?2, ?3, ?4, ?5, unixepoch()
          WHERE EXISTS (SELECT 1 FROM devices WHERE id = ?2 AND vault_id = ?9)
            AND (SELECT COUNT(*) FROM queue WHERE device_id = ?2) < ?8
            AND NOT EXISTS (
              SELECT 1 FROM ingest_receipts
               WHERE device_id = ?6 AND replay_key = ?7 AND expires_at > unixepoch()
            )`,
      ).bind(
        target.queueId,
        target.id,
        target.sealed.epk,
        target.sealed.iv,
        target.sealed.ct,
        device.id,
        `${replayKey}:${target.id}`,
        MAX_QUEUED_ROWS,
        device.vault_id,
      ));
  // A replay receipt belongs to one source event AND one target. A shared
  // receipt lets one full phone suppress delivery to itself after a peer
  // succeeds. Target-scoped keys keep retries idempotent for successful peers
  // while allowing the missed phone to recover when it has capacity again.
  const receiptStatements = sealedTargets.map((target) => options.sourceScope === 'shortcut'
    ? env.DB.prepare(
      `INSERT INTO ingest_receipts (device_id, replay_key, created_at, expires_at)
       SELECT ?1, ?2, unixepoch(), unixepoch() + ?3
        WHERE EXISTS (
          SELECT 1 FROM devices
           WHERE id = ?1 AND shortcut_ingest_enabled = 1
        )
          AND EXISTS (SELECT 1 FROM queue WHERE id = ?4)
       ON CONFLICT(device_id, replay_key) DO UPDATE SET
         created_at = excluded.created_at,
         expires_at = excluded.expires_at`,
    ).bind(
      device.id,
      `${replayKey}:${target.id}`,
      receiptTtlSeconds,
      target.queueId,
    )
    : env.DB.prepare(
      `INSERT INTO ingest_receipts (device_id, replay_key, created_at, expires_at)
       SELECT ?1, ?2, unixepoch(), unixepoch() + ?3
        WHERE EXISTS (SELECT 1 FROM queue WHERE id = ?4)
       ON CONFLICT(device_id, replay_key) DO UPDATE SET
         created_at = excluded.created_at,
         expires_at = excluded.expires_at`,
    ).bind(
      device.id,
      `${replayKey}:${target.id}`,
      receiptTtlSeconds,
      target.queueId,
    ));
  const results = await env.DB.batch([
    ...queueStatements,
    ...receiptStatements,
  ]);
  return sealedTargets
    .filter((_, index) => results[index].meta.changes === 1)
    .map((target) => target.id);
}

interface SupplementalDeliveryResult {
  wake: Set<string>;
  /** Rows durably delivered to the requesting device, including safe replays. */
  acceptedRows: number;
  insertedRows: number;
  remainingRows: number;
  remainingDeliveries: number;
}

async function queueSupplementalRows(
  env: Env,
  device: Device,
  rows: readonly { row: Record<string, unknown>; replayKey: string; receiptTtlSeconds: number }[],
  targets: readonly QueueTarget[],
  replayOnly = false,
): Promise<SupplementalDeliveryResult> {
  const wake = new Set<string>();
  let acceptedRows = 0;
  let insertedRows = 0;
  let remainingDeliveries = 0;
  const requiredTargets = [...new Set([device.id, ...targets.map(target => target.id)])];
  const CONCURRENCY = 8;
  for (let start = 0; start < rows.length; start += CONCURRENCY) {
    const deliveries = await Promise.all(rows.slice(start, start + CONCURRENCY).map(async (item) => {
      const inserted = replayOnly ? [] : await queueStructuredRow(env, device, item.row, item.replayKey, item.receiptTtlSeconds,
        { sourceScope: 'supplemental' }, targets);
      const completed = new Set(inserted);
      const missing = requiredTargets.filter(id => !completed.has(id));
      if (missing.length > 0) {
        // Zero inserts can mean either a replay or a full/disappeared target.
        // Only the existing atomic queue+receipt write proves prior delivery.
        const keys = missing.map(id => `${item.replayKey}:${id}`);
        const placeholders = keys.map((_, index) => `?${index + 2}`).join(',');
        const { results } = await env.DB.prepare(
          `SELECT replay_key FROM ingest_receipts
            WHERE device_id = ?1 AND expires_at > unixepoch()
              AND replay_key IN (${placeholders})`,
        ).bind(device.id, ...keys).all<{ replay_key: string }>();
        const receipts = new Set((results ?? []).map(row => row.replay_key));
        for (const id of missing) if (receipts.has(`${item.replayKey}:${id}`)) completed.add(id);
      }
      return { inserted, completed };
    }));
    for (const delivery of deliveries) {
      for (const id of delivery.inserted) wake.add(id);
      if (delivery.inserted.includes(device.id)) insertedRows += 1;
      if (delivery.completed.has(device.id)) acceptedRows += 1;
      remainingDeliveries += requiredTargets.filter(id => !delivery.completed.has(id)).length;
    }
  }
  return { wake, acceptedRows, insertedRows, remainingRows: rows.length - acceptedRows, remainingDeliveries };
}

const opaqueFingerprint = (value: string): string => value
  .replace(/\+/g, '-')
  .replace(/\//g, '_')
  .replace(/=+$/g, '');

async function queueEmailRows(
  env: Env,
  device: Device,
  normalized: string,
  eventMaterial: string,
  knownTargets?: readonly QueueTarget[],
): Promise<SupplementalDeliveryResult> {
  // Forwarded single alerts use the same per-alert AED/SAR routing as the
  // Shortcut. The paired device market remains the default only for
  // currency-less statement rows and older evidence-free templates.
  const alertMarket = detectLaunchMarketFromAlert(normalized) ?? device.market;
  // A forwarded STATEMENT body is read as a statement first. Its summary
  // (total, minimum, due date) also satisfies the alert reader, and taking
  // that one card-statement alert dropped every transaction row below it.
  // Once it reads rows, rows it could not read are reported, never dropped:
  // the same incomplete_statement refusal as any other partial statement. A
  // body it reads nothing from, or refuses outright, is still offered to the
  // alert reader exactly as before (which then falls back to this parser).
  const statementBody = looksLikeStatementBody(normalized);
  const bodyLocale = statementBody ? await emailStatementLocale(env, device) : null;
  let bodyStatement: ReturnType<typeof parseStatementLines> | null = null;
  if (bodyLocale) {
    try {
      bodyStatement = parseStatementLines(normalized, bodyLocale.currency, { card: null }, bodyLocale.hint);
    } catch {
      bodyStatement = null;
    }
  }
  const readAsStatement = bodyStatement !== null && bodyStatement.rows.length > 0;
  if (readAsStatement && (bodyStatement!.rejectedRows > 0 || !bodyStatement!.completeRowAccounting)) {
    throw new Error('incomplete_statement');
  }
  const alertInterpretation = readAsStatement ? null : interpretBankAlert({
    source: normalized,
    sender: '',
    market: alertMarket as 'AE' | 'SA',
  });
  const alert = alertInterpretation?.outcome === 'parsed'
    ? alertInterpretation.parsed
    : null;
  const statementLocale = alert || readAsStatement ? bodyLocale : await emailStatementLocale(env, device);
  const statement = alert ? null : readAsStatement ? bodyStatement
    : parseStatementLines(normalized, statementLocale!.currency, { card: null }, statementLocale!.hint);
  if (statement && statement.rows.length > 0 &&
      (statement.rejectedRows > 0 || !statement.completeRowAccounting)) throw new Error('incomplete_statement');
  const parsedRows = alert ? [alert] : statement!.rows;
  if (parsedRows.length === 0) return { acceptedRows: 0, insertedRows: 0, remainingRows: 0,
    remainingDeliveries: 0, wake: new Set() };
  if (parsedRows.length > MAX_IMPORT_ROWS) throw new Error('too_many_rows');
  const baseKey = await keyedFingerprint(device.requestSecret, eventMaterial);
  // Per ROW, not per batch — see rowReceiptTimes. One shared stamp here gave
  // every row of a forwarded statement the same import-plan fingerprint and the
  // phone kept exactly one of them.
  //
  // A forwarded ALERT is the exception and keeps the receipt clock. It is one
  // row, so it has nothing to collide with, and it usually carries the
  // transaction's own date — which would move it hours away from the copy of
  // the SAME purchase that arrived through the Shortcut, past the window
  // dedupe.ts uses to recognise them as one event, and file the charge twice.
  const receivedAt = alert
    ? [new Date().toISOString()]
    : rowReceiptTimes(parsedRows, Date.now());
  const targets = knownTargets ?? await supplementalQueueTargets(env, device);
  if (!(await reserveSupplementalDeliveries(env, device.id, parsedRows.length, targets.length))) {
    throw new Error('supplemental_budget_exceeded');
  }
  const interpretation = await bindStatementInterpretation(env, device, baseKey, parsedRows, REPLAY_WINDOW_SECONDS);
  if (interpretation === 'conflict') throw new Error('statement_options_conflict');
  const delivery = await queueSupplementalRows(
    env, device,
    parsedRows.map((_, index) => ({
      row: { ...withoutRaw(parsedRows[index]), captureSource: 'email', market: alert ? alertMarket : device.market, receivedAt: receivedAt[index] },
      replayKey: `${baseKey}:${index}`, receiptTtlSeconds: REPLAY_WINDOW_SECONDS,
    })),
    targets, interpretation === 'legacy',
  );
  if (interpretation === 'legacy' && delivery.remainingDeliveries > 0) throw new Error('statement_options_conflict');
  return delivery;
}

async function wakeDevice(env: Env, deviceId: string): Promise<void> {
  if (!env.PUSH_TOKEN_KEY) return;
  // The coalescing window is part of the WHERE clause, not a comparison made
  // after the read: a burst of alerts would otherwise each see "no push sent
  // yet" before any of them wrote, and all of them would send.
  const row = await env.DB.prepare(
    `SELECT token_iv, token_ct
       FROM push_registrations
      WHERE device_id = ?1 AND expires_at > unixepoch()
        AND push_sent_at < unixepoch() - ?2`,
  )
    .bind(deviceId, PUSH_COALESCE_SECONDS)
    .first<{ token_iv: string; token_ct: string }>();
  if (!row) return;

  // Claim the window BEFORE sending, not after. If the send hangs, the next
  // message must not be able to start a second one.
  await env.DB.prepare('UPDATE push_registrations SET push_sent_at = unixepoch() WHERE device_id = ?1')
    .bind(deviceId)
    .run();

  try {
    const token = await decryptPushToken(env.PUSH_TOKEN_KEY, { iv: row.token_iv, ct: row.token_ct });
    const result = await sendWakePush(token, env.EXPO_ACCESS_TOKEN);
    if (result.unregistered) {
      await env.DB.prepare('DELETE FROM push_registrations WHERE device_id = ?1')
        .bind(deviceId)
        .run();
    }
  } catch {
    // The queue is durable and foreground sync remains available. Push token,
    // provider and network errors are deliberately not allowed to reject the
    // user's bank alert or expose it through error logging.
  }
}

/**
 * Workers always supplies an ExecutionContext. The route tests drive
 * `fetch(req, env)` directly and do not, so one is defaulted in rather than
 * making every call site `ctx?.waitUntil(...)` — an optional-looking wake reads
 * as if delivery were optional in production, and server/test/schema.test.cjs
 * asserts the plain `ctx.waitUntil` form because the "a setup probe must not
 * wake the collector" rule is expressed in it. Work handed to this stand-in is
 * detached: a test that wants to OBSERVE the wake passes its own ctx and awaits
 * what it collects.
 */
function detachedContext(): ExecutionContext {
  const ctx = {
    waitUntil: (promise: Promise<unknown>) => {
      void promise.catch(() => {});
    },
  };
  return ctx as unknown as ExecutionContext;
}

export default {
  async fetch(
    req: Request,
    env: Env,
    ctx: ExecutionContext = detachedContext(),
  ): Promise<Response> {
    const url = new URL(req.url);
    if (!secureTransport(url)) return json({ error: 'https_required' }, 400);

    // These bindings execute before any D1 query. The D1 fixed windows below
    // remain exact/accounting-safe backstops; this first layer keeps ordinary
    // floods and accidental client loops from reaching the database at all.
    if (
      req.method === 'POST' &&
      (url.pathname === '/v1/pair' || url.pathname === '/v1/join' || url.pathname === '/v1/feedback') &&
      await rateLimitExceeded(
        env.PUBLIC_RATE_LIMITER,
        publicRateLimitKey(req, url.pathname),
      )
    ) return json({ error: 'rate_limited' }, 429);
    if (
      req.method === 'GET' &&
      url.pathname === '/v1/health' &&
      await rateLimitExceeded(env.PUBLIC_RATE_LIMITER, publicRateLimitKey(req, url.pathname))
    ) return json({ error: 'rate_limited' }, 429);
    if (
      req.method === 'GET' &&
      url.pathname === '/v1/formats/published' &&
      await rateLimitExceeded(env.PUBLIC_RATE_LIMITER, publicRateLimitKey(req, url.pathname))
    ) return json({ error: 'rate_limited' }, 429);

    const authTrafficScope = authenticatedTrafficScope(req.method, url.pathname);
    const presentedBearer = authTrafficScope ? bearerToken(req) : '';
    if (
      authTrafficScope &&
      presentedBearer &&
      await rateLimitExceeded(
        env.AUTH_RATE_LIMITER,
        `${authTrafficScope}:${await hashToken(presentedBearer)}`,
      )
    ) return json({ error: 'rate_limited' }, 429);

    // ── Pairing: the app posts its X25519 public key, gets a bearer token ──
    //
    // No email, no password, no account. Identity is a key the phone generated
    // and never sends again. Losing the phone loses the queue, which is the
    // correct outcome for a service that is meant to hold nothing.
    if (req.method === 'POST' && url.pathname === '/v1/pair') {
      if (await overPairRateLimit(env)) return json({ error: 'rate_limited' }, 429);
      const incoming = await readBody(req, MAX_PAIR_BYTES);
      if (incoming.tooLarge) return json({ error: 'too_large' }, 413);
      const body = (() => {
        try {
          return JSON.parse(incoming.text) as {
            publicKey?: unknown;
            deviceName?: unknown;
            market?: unknown;
          };
        } catch {
          return null;
        }
      })();
      const pk = body?.publicKey;
      if (!(await validPublicKey(pk))) return json({ error: 'bad_public_key' }, 400);
      const name = friendlyName(body?.deviceName);
      if (name === undefined) return json({ error: 'bad_device_name' }, 400);
      // An unknown or absent market falls back rather than failing the pairing:
      // a build that ships a pack this relay has not deployed yet must still be
      // able to connect, and AE is what it would have parsed under anyway.
      const market = validMarket(body?.market) ?? DEFAULT_MARKET;
      const id = crypto.randomUUID();
      const vaultId = crypto.randomUUID();
      const ingestToken = randomToken();
      const syncToken = randomToken();
      const adminToken = randomToken();
      await env.DB.batch([
        env.DB.prepare('INSERT INTO vaults (id, created_at) VALUES (?1, unixepoch())')
          .bind(vaultId),
        env.DB.prepare(
          `INSERT INTO devices
            (id, vault_id, role, friendly_name, public_key, market, ingest_token_hash,
             sync_token_hash, admin_token_hash, created_at, last_seen)
           VALUES (?1, ?2, 'owner', ?3, ?4, ?5, ?6, ?7, ?8, unixepoch(), unixepoch())`,
        ).bind(
          id,
          vaultId,
          name,
          pk,
          market,
          await hashToken(ingestToken),
          await hashToken(syncToken),
          await hashToken(adminToken),
        ),
      ]);
      return json({
        deviceId: id,
        ingestToken,
        syncToken,
        adminToken,
        // Echoed so the app stores the pack the relay will actually parse
        // under, rather than the one it asked for.
        market,
      });
    }

    // ── Trusted-device enrollment ──
    // The existing phone creates a short-lived, one-use token. The new phone
    // still generates its own X25519 keypair and receives independent scoped
    // credentials, so no private key or long-lived admin secret is copied.
    if (req.method === 'POST' && url.pathname === '/v1/device-invites') {
      const device = await authenticate(req, env, 'admin');
      if (!device) return json({ error: 'unauthorized' }, 401);
      if (device.role !== 'owner') return json({ error: 'owner_required' }, 403);
      const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM devices WHERE vault_id = ?1')
        .bind(device.vault_id)
        .first<{ n: number }>();
      if ((count?.n ?? MAX_VAULT_DEVICES) >= MAX_VAULT_DEVICES) {
        return json({ error: 'device_limit' }, 409);
      }
      const inviteToken = randomToken();
      await env.DB.prepare(
        `INSERT INTO device_invites (token_hash, vault_id, expires_at, created_at)
         VALUES (?1, ?2, unixepoch() + ?3, unixepoch())`,
      )
        .bind(await hashToken(inviteToken), device.vault_id, INVITE_TTL_SECONDS)
        .run();
      return json({ inviteToken, expiresIn: INVITE_TTL_SECONDS }, 201);
    }

    if (req.method === 'POST' && url.pathname === '/v1/join') {
      if (await overPairRateLimit(env)) return json({ error: 'rate_limited' }, 429);
      const incoming = await readBody(req, MAX_PAIR_BYTES);
      if (incoming.tooLarge) return json({ error: 'too_large' }, 413);
      const body = (() => {
        try {
          return JSON.parse(incoming.text) as {
            publicKey?: unknown;
            inviteToken?: unknown;
            deviceName?: unknown;
            market?: unknown;
          };
        } catch {
          return null;
        }
      })();
      if (!(await validPublicKey(body?.publicKey))) {
        return json({ error: 'bad_public_key' }, 400);
      }
      const name = friendlyName(body?.deviceName);
      if (name === undefined) return json({ error: 'bad_device_name' }, 400);
      if (
        typeof body?.inviteToken !== 'string' ||
        body.inviteToken.length < 40 ||
        body.inviteToken.length > 128
      ) {
        return json({ error: 'bad_invite' }, 400);
      }
      const inviteHash = await hashToken(body.inviteToken);
      const id = crypto.randomUUID();
      const ingestToken = randomToken();
      const syncToken = randomToken();
      const adminToken = randomToken();
      // A joining phone states its own market, but the vault's existing pack
      // wins when it has one: two phones sharing a ledger that parse the same
      // family card under different packs would file the same purchase twice,
      // with two different amounts.
      const requestedMarket = validMarket(body?.market);
      const [joined] = await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO devices
            (id, vault_id, role, friendly_name, public_key, market, ingest_token_hash,
             sync_token_hash, admin_token_hash, created_at, last_seen)
           SELECT ?1, vault_id, 'member', ?2, ?3,
                  COALESCE(
                    (SELECT d.market FROM devices d
                      WHERE d.vault_id = device_invites.vault_id
                      ORDER BY CASE d.role WHEN 'owner' THEN 0 ELSE 1 END, d.created_at ASC
                      LIMIT 1),
                    ?4),
                  ?5, ?6, ?7, unixepoch(), unixepoch()
             FROM device_invites
            WHERE token_hash = ?8 AND expires_at > unixepoch()
              AND (SELECT COUNT(*) FROM devices WHERE devices.vault_id = device_invites.vault_id) < ?9`,
        ).bind(
          id,
          name,
          body.publicKey,
          requestedMarket ?? DEFAULT_MARKET,
          await hashToken(ingestToken),
          await hashToken(syncToken),
          await hashToken(adminToken),
          inviteHash,
          MAX_VAULT_DEVICES,
        ),
        env.DB.prepare('DELETE FROM device_invites WHERE token_hash = ?1').bind(inviteHash),
      ]);
      if ((joined.meta.changes ?? 0) !== 1) return json({ error: 'bad_invite' }, 400);
      const joinedDevice = await env.DB.prepare('SELECT market FROM devices WHERE id = ?1')
        .bind(id)
        .first<{ market: string | null }>();
      return json({
        deviceId: id,
        ingestToken,
        syncToken,
        adminToken,
        market: validMarket(joinedDevice?.market) ?? DEFAULT_MARKET,
      }, 201);
    }

    // ── Vault devices: list, name and revoke ──
    if (req.method === 'GET' && url.pathname === '/v1/devices') {
      const device = await authenticate(req, env, 'admin');
      if (!device) return json({ error: 'unauthorized' }, 401);
      const { results } = await env.DB.prepare(
        `SELECT id, role, friendly_name, created_at, last_seen,
                email_token_hash IS NOT NULL AS email_enabled
           FROM devices WHERE vault_id = ?1
          ORDER BY CASE role WHEN 'owner' THEN 0 ELSE 1 END, created_at ASC`,
      )
        .bind(device.vault_id)
        .all<{
          id: string;
          role: 'owner' | 'member';
          friendly_name: string | null;
          created_at: number;
          last_seen: number;
          email_enabled: number;
        }>();
      return json({
        devices: (results ?? []).map((row) => ({
          id: row.id,
          name: row.friendly_name,
          role: row.role,
          isCurrent: row.id === device.id,
          joinedAt: row.created_at,
          lastSeenAt: row.last_seen,
          emailForwardingEnabled: row.email_enabled === 1,
        })),
      });
    }

    const deviceRoute = /^\/v1\/devices\/([^/]+)$/.exec(url.pathname);
    if (deviceRoute && req.method === 'PATCH') {
      const device = await authenticate(req, env, 'admin');
      if (!device) return json({ error: 'unauthorized' }, 401);
      const targetId = deviceRoute[1];
      if (!UUID_RE.test(targetId)) return json({ error: 'bad_device_id' }, 400);
      const target = await env.DB.prepare(
        'SELECT id FROM devices WHERE id = ?1 AND vault_id = ?2',
      )
        .bind(targetId, device.vault_id)
        .first<{ id: string }>();
      if (!target) return json({ error: 'device_not_found' }, 404);
      if (device.role !== 'owner' && target.id !== device.id) {
        return json({ error: 'owner_required' }, 403);
      }
      const incoming = await readBody(req, MAX_PAIR_BYTES);
      if (incoming.tooLarge) return json({ error: 'too_large' }, 413);
      const body = (() => {
        try {
          return JSON.parse(incoming.text) as { name?: unknown };
        } catch {
          return null;
        }
      })();
      const name = friendlyName(body?.name);
      if (name === undefined || name === null) return json({ error: 'bad_device_name' }, 400);
      await env.DB.prepare('UPDATE devices SET friendly_name = ?1 WHERE id = ?2')
        .bind(name, target.id)
        .run();
      return json({ id: target.id, name });
    }

    if (deviceRoute && req.method === 'DELETE') {
      const authorization = await authorizeAdminDeletion(req, env, url.pathname);
      if (authorization.replay) return empty(204);
      const { device, tokenHash } = authorization;
      if (!device || !tokenHash) return json({ error: 'unauthorized' }, 401);
      const targetId = deviceRoute[1];
      if (!UUID_RE.test(targetId)) return json({ error: 'bad_device_id' }, 400);
      const target = await env.DB.prepare(
        'SELECT id, role, admin_token_hash FROM devices WHERE id = ?1 AND vault_id = ?2',
      )
        .bind(targetId, device.vault_id)
        .first<{ id: string; role: 'owner' | 'member'; admin_token_hash: string }>();
      if (!target) return json({ error: 'device_not_found' }, 404);
      if (device.role !== 'owner' && target.id !== device.id) {
        return json({ error: 'owner_required' }, 403);
      }
      if (target.role === 'owner') {
        const owners = await env.DB.prepare(
          `SELECT COUNT(*) AS n FROM devices WHERE vault_id = ?1 AND role = 'owner'`,
        )
          .bind(device.vault_id)
          .first<{ n: number }>();
        if ((owners?.n ?? 0) <= 1) return json({ error: 'last_owner' }, 409);
      }
      await env.DB.batch([
        recordAdminDeletion(env, tokenHash, url.pathname),
        recordAdminDeletion(env, target.admin_token_hash, '/v1/device'),
        env.DB.prepare('DELETE FROM push_registrations WHERE device_id = ?1').bind(target.id),
        env.DB.prepare('DELETE FROM ingest_receipts WHERE device_id = ?1').bind(target.id),
        env.DB.prepare('DELETE FROM statement_import_bindings WHERE device_id = ?1').bind(target.id),
        env.DB.prepare('DELETE FROM queue WHERE device_id = ?1').bind(target.id),
        env.DB.prepare('DELETE FROM ingest_limits WHERE device_id = ?1').bind(target.id),
        env.DB.prepare('DELETE FROM cost_limits WHERE actor_id = ?1').bind(target.id),
        env.DB.prepare('DELETE FROM automation_generations WHERE device_id = ?1').bind(target.id),
        env.DB.prepare('DELETE FROM devices WHERE id = ?1').bind(target.id),
      ]);
      return empty(204);
    }

    if (req.method === 'DELETE' && url.pathname === '/v1/vault') {
      const authorization = await authorizeAdminDeletion(req, env, url.pathname);
      if (authorization.replay) return empty(204);
      const { device, tokenHash } = authorization;
      if (!device || !tokenHash) return json({ error: 'unauthorized' }, 401);
      if (device.role !== 'owner') return json({ error: 'owner_required' }, 403);
      await env.DB.batch([
        recordAdminDeletion(env, tokenHash, url.pathname),
        recordVaultDeviceDeletions(env, device.vault_id),
        env.DB.prepare(
          'DELETE FROM push_registrations WHERE device_id IN (SELECT id FROM devices WHERE vault_id = ?1)',
        ).bind(device.vault_id),
        env.DB.prepare(
          'DELETE FROM ingest_receipts WHERE device_id IN (SELECT id FROM devices WHERE vault_id = ?1)',
        ).bind(device.vault_id),
        env.DB.prepare(
          'DELETE FROM statement_import_bindings WHERE device_id IN (SELECT id FROM devices WHERE vault_id = ?1)',
        ).bind(device.vault_id),
        env.DB.prepare(
          'DELETE FROM queue WHERE device_id IN (SELECT id FROM devices WHERE vault_id = ?1)',
        ).bind(device.vault_id),
        env.DB.prepare(
          'DELETE FROM ingest_limits WHERE device_id IN (SELECT id FROM devices WHERE vault_id = ?1)',
        ).bind(device.vault_id),
        env.DB.prepare(
          'DELETE FROM cost_limits WHERE actor_id IN (SELECT id FROM devices WHERE vault_id = ?1)',
        ).bind(device.vault_id),
        env.DB.prepare(
          'DELETE FROM automation_generations WHERE device_id IN (SELECT id FROM devices WHERE vault_id = ?1)',
        ).bind(device.vault_id),
        env.DB.prepare('DELETE FROM device_invites WHERE vault_id = ?1').bind(device.vault_id),
        env.DB.prepare('DELETE FROM devices WHERE vault_id = ?1').bind(device.vault_id),
        env.DB.prepare('DELETE FROM vaults WHERE id = ?1').bind(device.vault_id),
      ]);
      return empty(204);
    }

    // ── Message-automation attestation generation ──
    //
    // Processing time is not proof time: an old sealed row can be retried from
    // the relay or replayed from the encrypted local inbox days later. Rotate
    // an opaque, server-owned generation when the foreground user confirms
    // the automation, then stamp that captured generation on later ingest
    // requests. No phone/server clock comparison is involved.
    if (req.method === 'POST' && url.pathname === '/v1/automation-generation') {
      const device = await authenticate(req, env, 'admin');
      if (!device) return json({ error: 'unauthorized' }, 401);
      const generation = randomToken();
      await env.DB.prepare(
        `INSERT INTO automation_generations (device_id, generation)
         VALUES (?1, ?2)
         ON CONFLICT(device_id) DO UPDATE SET
           generation = excluded.generation`,
      )
        .bind(device.id, generation)
        .run();
      return json({ generation });
    }

    // Retire only the ingest bearer already copied into an Apple Shortcut.
    // Sync/admin/email credentials, sealed queue rows, device membership,
    // invites, push registration and the vault all remain usable.
    if (req.method === 'POST' && url.pathname === '/v1/device/retire-shortcut-capture') {
      const device = await authenticate(req, env, 'admin');
      if (!device) return json({ error: 'unauthorized' }, 401);
      await env.DB.batch([
        env.DB.prepare(
          'UPDATE devices SET shortcut_ingest_enabled = 0 WHERE id = ?1',
        ).bind(device.id),
        env.DB.prepare(
          'DELETE FROM automation_generations WHERE device_id = ?1',
        ).bind(device.id),
        env.DB.prepare(
          'DELETE FROM ingest_receipts WHERE device_id = ?1',
        ).bind(device.id),
        env.DB.prepare(
          'DELETE FROM ingest_limits WHERE device_id = ?1',
        ).bind(device.id),
      ]);
      return empty(204);
    }

    // ── Ingest: one message from the user's Shortcut ──
    if (req.method === 'POST' && url.pathname === '/v1/ingest') {
      const device = await authenticate(req, env, 'ingest');
      if (!device || !device.shortcutIngestEnabled) {
        return json({ error: 'unauthorized' }, 401);
      }
      const rateLimitWindowStart = Math.floor(Date.now() / 3_600_000) * 3_600;
      const shortcutRequestCount = await consumeShortcutRateLimit(
        env,
        device.id,
        rateLimitWindowStart,
      );
      if (shortcutRequestCount === null) {
        // NULL has two meanings by design: retirement/deletion won the guarded
        // write race, or this device already spent its exact hourly budget.
        // Distinguish them without reintroducing a write on the rejected path.
        if (await shortcutIngestEnabled(env, device.id) !== true) {
          return json({ error: 'unauthorized' }, 401);
        }
        return json({ error: 'rate_limited' }, 429);
      }
      if (await queueIsFull(env, device.id)) return json({ error: 'queue_full' }, 429);

      const incoming = await readBody(req, MAX_BODY_BYTES);
      if (incoming.tooLarge) return json({ error: 'too_large' }, 413);
      const body = ((): {
        text?: string;
        eventId?: unknown;
        sender?: unknown;
        receivedAt?: unknown;
        automation?: unknown;
      } | null => {
        try {
          const parsed = JSON.parse(incoming.text) as unknown;
          if (typeof parsed === 'string') return { text: parsed };
          if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
            return parsed as {
              text?: string;
              eventId?: unknown;
              sender?: unknown;
              receivedAt?: unknown;
              automation?: unknown;
            };
          }
          return null;
        } catch {
          // Shortcuts is fiddly about JSON; accept a bare text body too.
          return { text: incoming.text };
        }
      })();
      const text = body?.text;
      if (typeof text !== 'string' || !text.trim()) return json({ error: 'empty' }, 400);
      const eventId = body?.eventId;
      if (
        eventId !== undefined &&
        (typeof eventId !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(eventId))
      ) {
        return json({ error: 'bad_event_id' }, 400);
      }
      // Optional, so a Shortcut built against the older two-field contract and
      // the manual setup test both keep working unchanged.
      const validatedSender = relaySender(body?.sender);
      // Sender identity improves account placement, but the transaction is the
      // asset. A Message/Contact object that Shortcuts failed to convert to
      // Text must not turn the whole alert into an invisible 400. Keep the
      // validator strict, discard only the unusable optional label, and parse
      // the message through the same safe no-sender path older Shortcuts use.
      const sender = validatedSender === undefined ? null : validatedSender;
      // The official Shortcut adds this exact discriminator only on its
      // Messages-input branch. Manual Text runs intentionally omit it, so a
      // harmless setup test cannot masquerade as proof that the personal
      // automation fired. Unknown values remain backwards-compatible and are
      // simply discarded rather than crossing the encrypted row boundary.
      const captureAutomation =
        body?.automation === 'message' && device.automationGeneration
          ? {
              kind: 'message' as const,
              sourceDeviceId: device.id,
              generation: device.automationGeneration,
            }
          : null;

      const isTest = text.trim() === RELAY_TEST_MESSAGE;
      const universalInspection = !isTest
        ? inspectUniversalAlert({ source: text, sender: sender ?? '' })
        : null;
      const routedGlobalMarket = universalInspection?.route.decision === 'single' &&
        universalInspection.route.market !== 'AE' && universalInspection.route.market !== 'SA'
        ? universalInspection.route.market
        : null;
      // Choose UAE/Saudi from this alert's sender/currency evidence. The
      // paired device market is only a fallback for older formats without
      // explicit evidence; it must not turn SAR into AED on an en-US phone.
      // Selection and parsing remain one synchronous block so another request
      // cannot change module-level parser state between them.
      //
      // `sender` goes in as a parse INPUT, not as data to store: it is the only
      // thing that says which bank sent the message, and three sender-gated
      // rules (islamic / ownPot / brand) never fire without it.
      const parsedMarket = isTest
        ? device.market
        : routedGlobalMarket ?? detectLaunchMarketFromAlert(text, sender ?? undefined) ?? device.market;
      const interpretation = !isTest && !routedGlobalMarket && sender
        ? interpretBankAlert({
            source: text,
            sender,
            market: parsedMarket as 'AE' | 'SA',
          })
        : null;
      const parsedWithoutSender = !isTest && !routedGlobalMarket && !sender
        ? withMarketPackForParsing(parsedMarket as 'AE' | 'SA', () => parseSms(text))
        : null;
      const parsed = interpretation?.outcome === 'parsed'
        ? interpretation.parsed
        : parsedWithoutSender;
      const review = interpretation?.outcome === 'review' ? interpretation.review : null;
      const universalReview = !parsed && !review && !isTest
        ? sanitizeUniversalReviewEvent(inspectGenericBankEventForReview(text, sender ?? ''))
        : null;
      // Not a transaction — an OTP, a promo, a delivery notice. Nothing is
      // stored and nothing is echoed back: the Shortcut fires on every message
      // from the sender, and most of them are none of our business.
      if (!parsed && !isTest && !review && !universalReview) return empty(204);

      const receivedAt = new Date(
        isTest ? Date.now() : resolveReceivedAt(body?.receivedAt, Date.now()),
      ).toISOString();
      const replayMaterial =
        typeof eventId === 'string'
          ? `event:${eventId}`
          : // Without an eventId the body is the identity, and the sender is
            // part of that body: two banks can send the same wording for the
            // same amount on the same day, and collapsing those loses a real
            // transaction. Absent sender leaves the old material untouched.
            `body:${sender ? `${sender}:` : ''}${text.trim().replace(/\s+/g, ' ')}`;
      const replayKey = await keyedFingerprint(device.requestSecret, replayMaterial);

      // `raw` is deliberately dropped here. It is the one field the app's own
      // importer keeps for its "unrecognised format" report, and keeping it
      // server-side would turn this database into a readable archive of the
      // user's bank messages — the thing this design exists to avoid.
      const row = await (async () => {
        if (isTest) return { relayTest: true as const };
        if (parsed) {
          const { raw: _discard, ...structured } = parsed;
          return structured;
        }
        const sourceDigest = opaqueFingerprint(replayKey);
        const templateDigest = opaqueFingerprint(await keyedFingerprint(
          device.requestSecret,
          `review-template:${sender ?? ''}:${normalizeUnparsedLaunchTemplate(text)}`,
        ));
        return review
          ? {
              relayReview: true as const,
              reviewKind: 'launch' as const,
              id: `ari1_${sourceDigest}`,
              sourceKey: `arc1_${sourceDigest}`,
              templateKey: `art1_${templateDigest}`,
              review,
            }
          : {
              relayReview: true as const,
              reviewKind: 'universal' as const,
              id: `ari1_${sourceDigest}`,
              sourceKey: `arc1_${sourceDigest}`,
              templateKey: `art1_${templateDigest}`,
              event: universalReview!,
            };
      })();
      const rowWithReceipt = {
        ...row,
        ...(!isTest && { captureSource: 'shortcut' as const }),
        ...(!isTest && parsed && captureAutomation
          ? { captureAutomation }
          : {}),
        // Sealed alongside the parsed row and nowhere else. The setup probe is
        // not a bank message, so it gets no bank label.
        ...(!isTest && parsed && sender ? { sender } : {}),
        // Which pack this row was parsed under, sealed with it. Not a column.
        ...(!isTest && parsed ? { market: parsedMarket } : {}),
        // The audited official graph omits receivedAt on iOS 26.1, so its rows
        // use relay receipt time. Bounded legacy/manual values remain accepted;
        // probes are not bank messages and are always stamped now.
        receivedAt,
      };
      // A SETUP PROBE IS NEVER A REPLAY, and treating it as one locked users
      // out of onboarding entirely.
      //
      // The probe body is a constant, so every "Try again" on the test step is
      // byte-identical to the last one. The receipt below suppressed it — and
      // the UPSERT refreshes `expires_at`, so each retry pushed the block
      // further out. A user whose first probe went astray could retry forever
      // and be silently refused, on a correctly configured phone, with the
      // setup screen reporting nothing arrived.
      //
      // A zero TTL rather than a skipped receipt: `expires_at = unixepoch()`
      // fails the suppression test's `expires_at > unixepoch()` immediately,
      // so one row is written, it never suppresses anything, and the ordinary
      // retention sweep collects it. Nothing else about the ingest path has to
      // learn what a probe is.
      //
      // `isTest` already gates the wake below for the same underlying reason:
      // the foreground setup screen is the only thing allowed to consume a
      // probe.
      const insertedTargets = await queueStructuredRow(
        env,
        device,
        rowWithReceipt,
        replayKey,
        isTest ? 0 : REPLAY_WINDOW_SECONDS,
        // A test proves only that THIS phone ran its installed Shortcut. Real
        // financial rows still fan out to every device sharing the vault.
        {
          sourceScope: 'shortcut',
          targetDeviceId: isTest ? device.id : null,
        },
      );
      if (insertedTargets.length === 0) {
        // Authentication can race retirement. Queue and receipt writes are
        // conditional in the same D1 transaction; this reread distinguishes
        // that cutover from ordinary replay and queue-full zero-change cases.
        if (await shortcutIngestEnabled(env, device.id) === false) {
          return json({ error: 'unauthorized' }, 401);
        }
        if (await queueIsFull(env, device.id)) {
          return json({ error: 'queue_full' }, 429);
        }
      }
      // A setup probe is consumed by the foreground proof screen. Waking the
      // headless collector here could acknowledge the marker before that
      // screen observes it, making a working setup time out at random.
      if (!isTest && insertedTargets.length > 0) ctx.waitUntil(
        Promise.all(insertedTargets.map((targetId) => wakeDevice(env, targetId))),
      );
      return empty(202);
    }

    // ── Forwarded email and statement-file supplements ──
    if (req.method === 'GET' && url.pathname === '/v1/import/capabilities') {
      const device = await authenticate(req, env, 'admin');
      if (!device) return json({ error: 'unauthorized' }, 401);
      const enabled = importsEnabled(env);
      const features = importFeatures(req);
      const fileTypes = statementFileTypes(features);
      return json({
        email: {
          enabled: enabled && !!env.EMAIL_DOMAIN,
          accepts: ['text/plain', 'text/html', 'message/rfc822'],
          maxBytes: MAX_EMAIL_BYTES,
        },
        pdf: {
          enabled,
          accepts: ['application/pdf'],
          maxBytes: MAX_PDF_BYTES,
          maxRows: MAX_IMPORT_ROWS,
          maxPages: MAX_PDF_PAGES,
          // Additive: `x-wafra-pdf-password-b64` is understood. Older builds
          // ignore both fields and keep the legacy header.
          passwordEncoding: ['b64'],
          maxPasswordBytes: MAX_PDF_PASSWORD_BYTES,
          parser: 'text-structured-direction-v2',
          note: 'Supports explicit debit/credit and strongly identified credit-card Total Amount tables; ambiguous rows are rejected, not guessed.',
        },
        csv: {
          enabled,
          // The spreadsheetml type only for a client that sent `xlsx`
          // (IMPORT_FEATURES_HEADER): older pickers offer every listed type.
          accepts: fileTypes,
          // The ceiling for text files. A workbook may be larger; additive
          // per-type ceilings for builds that read them.
          maxBytes: MAX_CSV_BYTES,
          maxBytesByType: Object.fromEntries(fileTypes.map((type) =>
            [type, type === XLSX_CONTENT_TYPE || STRUCTURED_CONTENT_TYPES.has(type) ? MAX_XLSX_BYTES : MAX_CSV_BYTES])),
          maxRows: MAX_IMPORT_ROWS,
          parser: 'named-columns-explicit-direction-v1',
          note: (features.has('xlsx')
            ? 'CSV, TSV, semicolon and Excel .xlsx (first worksheet) exports need date, description, and explicit debit/credit direction.'
            : 'CSV, TSV, and semicolon exports need date, description, and explicit debit/credit direction.') +
            (features.has('structured') ? ' OFX/QFX, QIF, ISO 20022 camt.052/053/054 and MT940 files are read from their own fields.' : ''),
        },
      });
    }

    if (req.method === 'POST' && url.pathname === '/v1/email-token') {
      const device = await authenticate(req, env, 'admin');
      if (!device) return json({ error: 'unauthorized' }, 401);
      if (!importsEnabled(env)) return json({ error: 'imports_disabled' }, 503);
      if (!env.EMAIL_DOMAIN) return json({ error: 'email_not_configured' }, 503);
      // Current builds say which ledger currency and numeric date order the
      // statements forwarded to this address should be read under; an older
      // build sends no body and keeps the launch behaviour (both NULL).
      const incoming = await readBody(req, MAX_PAIR_BYTES);
      if (incoming.tooLarge) return json({ error: 'too_large' }, 413);
      const locale = (() => {
        if (!incoming.text.trim()) return { currency: null, dateOrder: null };
        let body: { ledgerCurrency?: unknown; ledgerExponent?: unknown; dateOrder?: unknown } | null;
        try {
          body = JSON.parse(incoming.text);
        } catch {
          return null;
        }
        if (!body || typeof body !== 'object') return null;
        const spec = typeof body.ledgerCurrency === 'string' ? ledgerMoneySpec(body.ledgerCurrency) : null;
        if (!spec || body.ledgerExponent !== spec.exponent) return null;
        const hint = statementDateHintFrom(body.dateOrder);
        if (hint === undefined) return null;
        return { currency: spec.currency, dateOrder: hint ?? 'unknown' };
      })();
      if (!locale) return json({ error: 'bad_statement_locale' }, 400);
      const emailToken = randomToken();
      await env.DB.prepare(
        `UPDATE devices
            SET email_token_hash = ?1, email_statement_currency = ?3, email_statement_date_order = ?4
          WHERE id = ?2`,
      )
        .bind(await hashToken(emailToken), device.id, locale.currency, locale.dateOrder)
        .run();
      return json({
        emailToken,
        forwardingAddress: `${emailToken}@${env.EMAIL_DOMAIN}`,
      }, 201);
    }

    if (req.method === 'DELETE' && url.pathname === '/v1/email-token') {
      const device = await authenticate(req, env, 'admin');
      if (!device) return json({ error: 'unauthorized' }, 401);
      await env.DB.prepare('UPDATE devices SET email_token_hash = NULL WHERE id = ?1')
        .bind(device.id)
        .run();
      return empty(204);
    }

    if (req.method === 'POST' && url.pathname === '/v1/email/ingest') {
      const device = await authenticate(req, env, 'email');
      if (!device) return json({ error: 'unauthorized' }, 401);
      if (!importsEnabled(env)) return json({ error: 'imports_disabled' }, 503);
      if (!(await consumeRequestBudget(env, device.id, 'email_requests'))) {
        return json({ error: 'rate_limited' }, 429);
      }
      const incoming = await readBody(req, MAX_EMAIL_BYTES);
      if (incoming.tooLarge) return json({ error: 'too_large' }, 413);
      const body = (() => {
        try {
          return JSON.parse(incoming.text) as {
            text?: unknown;
            html?: unknown;
            eventId?: unknown;
          };
        } catch {
          return null;
        }
      })();
      const rawText = body?.text;
      const rawHtml = body?.html;
      if (
        (rawText !== undefined && typeof rawText !== 'string') ||
        (rawHtml !== undefined && typeof rawHtml !== 'string')
      ) return json({ error: 'bad_email_content' }, 400);
      // Re-derived through a plain `typeof` rather than relying on the guard
      // above to narrow: narrowing out of a negated compound condition needs
      // strictNullChecks, and this file is also compiled WITHOUT it by
      // scripts/test/run.sh, where it would fail the build rather than a test.
      // Anything not a string was already refused, so this discards nothing.
      const emailText = typeof rawText === 'string' ? rawText : undefined;
      const emailHtml = typeof rawHtml === 'string' ? rawHtml : undefined;
      if (
        body?.eventId !== undefined &&
        (typeof body.eventId !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(body.eventId))
      ) return json({ error: 'bad_event_id' }, 400);
      const normalized = normalizeEmailContent(emailText, emailHtml);
      if (!normalized) return json({ error: 'empty' }, 400);
      const eventMaterial =
        typeof body?.eventId === 'string' ? `email-event:${body.eventId}` : `email:${normalized}`;
      let imported;
      try {
        imported = await queueEmailRows(env, device, normalized, eventMaterial);
      } catch (error) {
        if (error instanceof Error && error.message === 'supplemental_budget_exceeded') {
          return json({ error: 'rate_limited' }, 429);
        }
        if (error instanceof Error && error.message === 'too_many_rows') {
          return json({ error: 'too_many_rows' }, 413);
        }
        if (error instanceof Error && error.message === 'statement_options_conflict') {
          return json({ error: 'statement_options_conflict' }, 409);
        }
        if (error instanceof Error && ['multiple_statement_accounts', 'statement_currency_mismatch', 'incomplete_statement'].includes(error.message)) {
          return json({ error: error.message }, 422);
        }
        throw error;
      }
      if (imported.wake.size > 0) ctx.waitUntil(
        Promise.all([...imported.wake].map((id) => wakeDevice(env, id))),
      );
      if (imported.remainingDeliveries > 0) return json({ error: 'queue_full',
        acceptedRows: imported.acceptedRows, remainingRows: imported.remainingRows,
        remainingDeliveries: imported.remainingDeliveries }, 429);
      if (imported.acceptedRows === 0) return empty(204);
      return empty(202);
    }

    if (req.method === 'POST' && url.pathname === '/v1/import/pdf') {
      const device = await authenticate(req, env, 'admin');
      if (!device) return json({ error: 'unauthorized' }, 401);
      if (!importsEnabled(env)) return json({ error: 'imports_disabled' }, 503);
      if (await rateLimitExceeded(env.IMPORT_RATE_LIMITER, `${device.id}:pdf`)) {
        return json({ error: 'rate_limited' }, 429);
      }
      // Header-only check, before any budget: a malformed password costs no
      // parse, and refusing it beats answering "password required".
      const requestedPassword = pdfPasswordFromRequest(req);
      if ('error' in requestedPassword) return json({ error: requestedPassword.error }, 400);
      const budget = await reserveStatementBudget(env, device.id, requestedPassword.password !== undefined);
      if (!budget) return json({ error: 'rate_limited' }, 429);
      const requestedMoney = statementCurrencyForRequest(req, device.market);
      if ('error' in requestedMoney) return json({ error: 'bad_ledger_currency' }, 400);
      const requestedDates = statementDateHintForRequest(req, requestedMoney.currency);
      if ('error' in requestedDates) return json({ error: 'bad_date_order' }, 400);
      if (req.headers.get('content-type')?.split(';', 1)[0].trim() !== 'application/pdf') {
        return json({ error: 'pdf_required' }, 415);
      }
      const incoming = await readBytes(req, MAX_PDF_BYTES);
      if (incoming.tooLarge) return json({ error: 'too_large' }, 413);
      if (pdfHeaderOffset(incoming.bytes) < 0) return json({ error: 'invalid_pdf' }, 400);

      // BEFORE the extract, not after. extractPdfStatementRows hands the array
      // to pdf.js, which takes OWNERSHIP of the underlying buffer and detaches
      // it — `incoming.bytes` comes back with length 0. Digesting it afterwards
      // therefore hashed the empty string, identically for every upload, so
      // `pdf:${digest}` was one constant per device instead of one value per
      // statement. The first PDF a user sent wrote 72-hour replay receipts
      // under that constant and every DIFFERENT statement uploaded in the next
      // three days was suppressed by them: the route answered
      // `{ acceptedRows: 47 }` and queued nothing at all.
      const digest = b64encode(await crypto.subtle.digest('SHA-256', incoming.bytes));

      let extracted: Awaited<ReturnType<typeof extractPdfStatementRows>>;
      try {
        extracted = await extractPdfStatementRows(
          incoming.bytes,
          requestedMoney.currency,
          requestedPassword.password,
          requestedDates.hint,
        );
      } catch (error) {
        const passwordError = pdfPasswordFailure(error);
        if (passwordError) {
          // A password prompt or a wrong guess is not an import: the unit
          // goes back. PDF_PASSWORD_ATTEMPTS_PER_HOUR bounds the guessing.
          await budget.refund();
          return json({ error: passwordError }, 422);
        }
        // A text PDF past the extraction budget is a limit, not a scan; the
        // generic code below carries the "scanned PDF" copy on the phone.
        if (error instanceof Error && error.message === 'pdf_too_long') {
          return json({ error: 'pdf_too_long' }, 413);
        }
        if (error instanceof Error && ['multiple_statement_accounts', 'statement_currency_mismatch'].includes(error.message)) {
          return json({ error: error.message }, 422);
        }
        // Damaged structure and an unimplemented security handler are named;
        // whatever pdf.js does not name precisely stays the generic code.
        // Older builds get the generic code they already know (see
        // IMPORT_FEATURES_HEADER).
        const openFailure = importFeatures(req).has('pdf-error-detail') ? pdfOpenFailure(error) : null;
        if (openFailure) return json({ error: openFailure }, 422);
        return json({ error: 'unreadable_pdf' }, 422);
      }
      if (extracted.pages > MAX_PDF_PAGES) return json({ error: 'too_many_pages' }, 413);
      if (extracted.rows.length === 0) {
        // Opened, but not one character of text on any page: a scan (or a
        // photo saved as PDF). That is what unreadable_pdf's copy says.
        // Older builds keep the unsupported_statement_format answer below.
        if (!extracted.textLayer && importFeatures(req).has('pdf-error-detail')) {
          return json({ error: 'unreadable_pdf' }, 422);
        }
        // A card statement whose rows carry only a bare minus, and which never
        // says whether that minus is a payment or a charge. Say so, rather
        // than the generic "no explicit direction" refusal.
        if (extracted.ambiguousCardSignRows > 0) {
          return json({ error: 'ambiguous_card_signs' }, 422);
        }
        // Every date could be day/month or month/day and the ledger's market
        // does not settle it: refused by name rather than guessed.
        if (extracted.ambiguousDateRows > 0) {
          return json({ error: 'ambiguous_dates' }, 422);
        }
        // Rows printed without a year (US `09/01`, UK `1 Sep`) and no
        // statement period to take it from: the CSV export carries full dates.
        if (extracted.yearlessDateRows > 0 && importFeatures(req).has('statement-checks')) {
          return json({ error: 'dates_without_year' }, 422);
        }
        // `layout` is the layout, never the contents. Every token that could
        // carry a merchant, an amount, a balance, a card number or a name is
        // reported as its class only, so a bank whose table defeats this parser
        // can be diagnosed and fixed without anyone having to send in a
        // statement. See statementLayoutFingerprint.
        return json({
          error: 'unsupported_statement_format',
          requirement: 'text_pdf_with_explicit_debit_credit_rows',
          ...(extracted.layout ? { layout: extracted.layout } : {}),
        }, 422);
      }
      if (extracted.totalRows > MAX_IMPORT_ROWS) return json({ error: 'too_many_rows' }, 413);
      // The reconciliation verdict (extracted.reconciliation) is report-only:
      // a statement is never refused because its rows miss its stated
      // balances, since a wrong refusal costs the user a statement that main
      // imports right. The one thing a `contradicted` verdict does is keep the
      // statement's date range out of the coverage record below.
      const fileKey = await keyedFingerprint(device.requestSecret, `pdf:${digest}`);
      // Per ROW, not per batch — see rowReceiptTimes.
      const receivedAt = rowReceiptTimes(extracted.rows, Date.now());
      const reread = statementRereadRequested(req);
      // A re-read is for the phone that asked: the vault's other devices
      // still hold the earlier read's rows, and must not be sent them twice.
      const targets = (await supplementalQueueTargets(env, device)).filter((target) => !reread || target.id === device.id);
      if (!(await reserveSupplementalDeliveries(env, device.id, extracted.rows.length, targets.length))) {
        return json({ error: 'rate_limited' }, 429);
      }
      const readOptions = statementReadOptions(requestedDates.hint, requestedMoney.currency);
      const bound = await bindStatementUpload(env, device, fileKey, extracted.rows, readOptions, reread);
      const interpretation = bound.status;
      // statementImportIds: every id this file has had on this device (its
      // first read, its current re-read); the phone holds it if it holds any.
      const { baseKey, statementImportId, statementImportIds } = bound;
      // A refusal is not an import: the statement budget unit goes back.
      if (interpretation === 'conflict') { await budget.refund(); return statementConflict(bound, readOptions); }
      const delivery = await queueSupplementalRows(
        env, device,
        extracted.rows.map((_, index) => ({
          row: {
            ...withoutRaw(extracted.rows[index]), captureSource: 'pdf', receivedAt: receivedAt[index], statementImportId, statementRowIndex: index,
          },
          replayKey: statementReplayKey(baseKey, index), receiptTtlSeconds: 72 * 60 * 60,
        })),
        targets, interpretation === 'legacy',
      );
      if (delivery.wake.size > 0) ctx.waitUntil(Promise.all([...delivery.wake].map((id) => wakeDevice(env, id))));
      if (delivery.remainingDeliveries > 0) {
        if (interpretation === 'legacy') return json({ error: 'statement_options_conflict' }, 409);
        return json({ error: 'queue_full', acceptedRows: delivery.acceptedRows,
          remainingRows: delivery.remainingRows, remainingDeliveries: delivery.remainingDeliveries }, 429);
      }
      // Nothing new queued and the queue has room: every row already carried
      // this upload's replay receipt, i.e. this exact file was processed in
      // the last 72 hours. Say that, rather than let the phone report
      // "already in your ledger" about rows it has not looked at.
      const alreadyProcessed = delivery.insertedRows === 0;
      // A replay queued nothing new: it is not another import, so the unit
      // goes back. STATEMENT_ATTEMPTS_PER_HOUR bounds repeated replays.
      if (alreadyProcessed) await budget.refund();
      // rejectedRows is a count of date-led money lines the parser would not
      // read: without it a statement that half-imported looked, on the phone,
      // like it had imported completely. Counts and coverage only, never rows.
      return json({
        acceptedRows: extracted.rows.length,
        rejectedRows: extracted.rejectedRows,
        totalRows: extracted.totalRows,
        pages: extracted.pages,
        cardSignRowsSkipped: extracted.ambiguousCardSignRows,
        alreadyProcessed,
        statementImportId,
        statementImportIds,
        ...(interpretation === 'legacy' ? { legacyInterpretation: true } : {}),
        // Only the observed transaction-date range, never proof of a complete
        // statement or month. Refused/unaccounted rows and unbound legacy
        // replays cannot even establish that range for this interpretation.
        coverage: interpretation !== 'legacy' && extracted.completeRowAccounting && extracted.rejectedRows === 0 &&
          extracted.reconciliation.verdict !== 'contradicted'
          ? await statementCoverage(extracted.rows)
          : null,
      }, 202);
    }

    if (req.method === 'POST' && url.pathname === '/v1/import/csv') {
      const device = await authenticate(req, env, 'admin');
      if (!device) return json({ error: 'unauthorized' }, 401);
      if (!importsEnabled(env)) return json({ error: 'imports_disabled' }, 503);
      if (await rateLimitExceeded(env.IMPORT_RATE_LIMITER, `${device.id}:csv`)) {
        return json({ error: 'rate_limited' }, 429);
      }
      const budget = await reserveStatementBudget(env, device.id, false);
      if (!budget) return json({ error: 'rate_limited' }, 429);
      const requestedMoney = statementCurrencyForRequest(req, device.market);
      if ('error' in requestedMoney) return json({ error: 'bad_ledger_currency' }, 400);
      const requestedDates = statementDateHintForRequest(req, requestedMoney.currency);
      if ('error' in requestedDates) return json({ error: 'bad_date_order' }, 400);
      const contentType = req.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() ?? '';
      // A build that did not ask for `xlsx` is refused exactly as before
      // .xlsx support existed (see IMPORT_FEATURES_HEADER).
      if (!statementFileTypes(importFeatures(req)).includes(contentType)) return json({ error: 'csv_required' }, 415);
      const features = importFeatures(req);
      const workbook = contentType === XLSX_CONTENT_TYPE;
      const structuredClient = features.has('structured');
      const structuredType = STRUCTURED_CONTENT_TYPES.has(contentType);
      // OFX and camt are verbose: they get the workbook ceiling.
      const incoming = workbook || structuredType ? await readBytes(req, MAX_XLSX_BYTES) : await readBytes(req, MAX_CSV_BYTES);
      if (incoming.tooLarge) return json({ error: 'too_large' }, 413);
      const unreadable = workbook ? 'invalid_xlsx' : 'invalid_csv';
      if (incoming.bytes.length === 0) return json({ error: unreadable }, 400);

      // Digest the bytes as uploaded, before any parsing touches them.
      const digest = b64encode(await crypto.subtle.digest('SHA-256', incoming.bytes));
      let parsed: ReturnType<typeof parseStatementCsv>;
      let structured = false;
      try {
        // An .xlsx is unzipped to its first worksheet's rows and read by the
        // SAME named-column rules (parseStatementRecords) as a CSV, and so is
        // a structured file (OFX/QIF/camt/MT940) for a build that asked.
        const structuredRead = !workbook && structuredClient
          ? parseStructuredStatement(incoming.bytes, requestedMoney.currency, MAX_IMPORT_ROWS, requestedDates.hint)
          : null;
        if (!structuredRead && structuredType) return json({ error: 'unsupported_file_type' }, 415);
        structured = structuredRead !== null;
        parsed = structuredRead ?? (workbook
          ? await parseStatementXlsx(incoming.bytes, requestedMoney.currency, MAX_IMPORT_ROWS, requestedDates.hint)
          : parseStatementCsv(
            decodeCsv(incoming.bytes),
            requestedMoney.currency,
            MAX_IMPORT_ROWS,
            requestedDates.hint,
          ));
      } catch (error) {
        const code = error instanceof Error ? error.message : unreadable;
        if (code === 'too_many_rows' || code === 'too_large') return json({ error: code }, 413);
        if (code === 'unsupported_statement_format' || code === 'statement_currency_mismatch') return json({ error: code }, 422);
        if (code === 'invalid_statement_file' && structuredClient) return json({ error: code }, 400);
        return json({ error: unreadable }, 400);
      }
      if (parsed.rows.length === 0) {
        if (parsed.ambiguousCardSignRows > 0) {
          return json({ error: 'ambiguous_card_signs' }, 422);
        }
        if (parsed.ambiguousDateRows > 0) {
          return json({ error: 'ambiguous_dates' }, 422);
        }
        return json({
          error: 'unsupported_statement_format',
          requirement: 'named_columns_with_explicit_debit_credit_direction',
        }, 422);
      }

      // The prefix only separates namespaces; different bytes already differ.
      const fileKey = await keyedFingerprint(device.requestSecret, `${workbook ? 'xlsx' : structured ? 'structured' : 'csv'}:${digest}`);
      const receivedAt = rowReceiptTimes(parsed.rows, Date.now());
      const reread = statementRereadRequested(req);
      // A re-read is for the phone that asked: the vault's other devices
      // still hold the earlier read's rows, and must not be sent them twice.
      const targets = (await supplementalQueueTargets(env, device)).filter((target) => !reread || target.id === device.id);
      if (!(await reserveSupplementalDeliveries(env, device.id, parsed.rows.length, targets.length))) {
        return json({ error: 'rate_limited' }, 429);
      }
      const readOptions = statementReadOptions(requestedDates.hint, requestedMoney.currency);
      const bound = await bindStatementUpload(env, device, fileKey, parsed.rows, readOptions, reread);
      const interpretation = bound.status;
      // statementImportIds: every id this file has had on this device (its
      // first read, its current re-read); the phone holds it if it holds any.
      const { baseKey, statementImportId, statementImportIds } = bound;
      // A refusal is not an import: the statement budget unit goes back.
      if (interpretation === 'conflict') { await budget.refund(); return statementConflict(bound, readOptions); }
      const delivery = await queueSupplementalRows(
        env, device,
        parsed.rows.map((row, index) => ({
          row: { ...withoutRaw(row), captureSource: 'csv', receivedAt: receivedAt[index], statementImportId, statementRowIndex: index },
          replayKey: statementReplayKey(baseKey, index), receiptTtlSeconds: 72 * 60 * 60,
        })),
        targets, interpretation === 'legacy',
      );
      if (delivery.wake.size > 0) ctx.waitUntil(Promise.all([...delivery.wake].map((id) => wakeDevice(env, id))));
      if (delivery.remainingDeliveries > 0) {
        if (interpretation === 'legacy') return json({ error: 'statement_options_conflict' }, 409);
        return json({ error: 'queue_full', acceptedRows: delivery.acceptedRows,
          remainingRows: delivery.remainingRows, remainingDeliveries: delivery.remainingDeliveries }, 429);
      }
      // Nothing new queued and the queue has room: every row already carried
      // this upload's replay receipt, i.e. this exact file was processed in
      // the last 72 hours. Say that, rather than let the phone report
      // "already in your ledger" about rows it has not looked at.
      const alreadyProcessed = delivery.insertedRows === 0;
      // A replay queued nothing new: it is not another import (see the PDF route).
      if (alreadyProcessed) await budget.refund();
      return json({
        acceptedRows: parsed.rows.length,
        rejectedRows: parsed.rejectedRows,
        totalRows: parsed.totalRows,
        cardSignRowsSkipped: parsed.ambiguousCardSignRows,
        alreadyProcessed,
        statementImportId,
        statementImportIds,
        ...(interpretation === 'legacy' ? { legacyInterpretation: true } : {}),
        coverage: interpretation !== 'legacy' && parsed.rejectedRows === 0 ? await statementCoverage(parsed.rows) : null,
      }, 202);
    }

    // ── Wake-only push registration ──
    // The admin token stays in the app; the ingest-only Shortcut cannot swap
    // the destination or use this endpoint to target another Expo device.
    if (req.method === 'PUT' && url.pathname === '/v1/push') {
      const device = await authenticate(req, env, 'admin');
      if (!device) return json({ error: 'unauthorized' }, 401);
      if (!env.PUSH_TOKEN_KEY || !env.EXPO_PROJECT_ID) {
        return json({ error: 'push_not_configured' }, 503);
      }
      const incoming = await readBody(req, MAX_PUSH_BYTES);
      if (incoming.tooLarge) return json({ error: 'too_large' }, 413);
      const body = (() => {
        try {
          return JSON.parse(incoming.text) as { expoPushToken?: unknown; projectId?: unknown };
        } catch {
          return null;
        }
      })();
      if (!isExpoPushToken(body?.expoPushToken)) return json({ error: 'bad_push_token' }, 400);
      if (
        !isExpoProjectId(body?.projectId) ||
        body.projectId.toLowerCase() !== env.EXPO_PROJECT_ID.toLowerCase()
      ) {
        return json({ error: 'bad_project_id' }, 400);
      }
      let encrypted;
      try {
        encrypted = await encryptPushToken(env.PUSH_TOKEN_KEY, body.expoPushToken);
      } catch {
        return json({ error: 'push_not_configured' }, 503);
      }
      await env.DB.prepare(
        `INSERT INTO push_registrations
          (device_id, token_iv, token_ct, project_id, expires_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, unixepoch() + ?5, unixepoch())
         ON CONFLICT(device_id) DO UPDATE SET
           token_iv = excluded.token_iv,
           token_ct = excluded.token_ct,
           project_id = excluded.project_id,
           expires_at = excluded.expires_at,
           updated_at = excluded.updated_at`,
      )
        .bind(
          device.id,
          encrypted.iv,
          encrypted.ct,
          body.projectId,
          PUSH_REGISTRATION_TTL_SECONDS,
        )
        .run();
      return empty(204);
    }

    if (req.method === 'DELETE' && url.pathname === '/v1/push') {
      const device = await authenticate(req, env, 'admin');
      if (!device) return json({ error: 'unauthorized' }, 401);
      await env.DB.prepare('DELETE FROM push_registrations WHERE device_id = ?1')
        .bind(device.id)
        .run();
      return empty(204);
    }

    // ── Sync: the app collects and acknowledges ──
    //
    // Delivery is acknowledged separately rather than deleted on read, so a
    // dropped response loses nothing: the app asks again and the row is still
    // there. Rows only disappear once the phone confirms it has them.
    if (req.method === 'GET' && url.pathname === '/v1/sync') {
      const device = await authenticate(req, env, 'sync');
      if (!device) return json({ error: 'unauthorized' }, 401);
      const { results } = await env.DB.prepare(
        'SELECT id, epk, iv, ct FROM queue WHERE device_id = ?1 ORDER BY created_at ASC LIMIT 200',
      )
        .bind(device.id)
        .all<{ id: string; epk: string; iv: string; ct: string }>();
      return json({ items: results ?? [] });
    }

    if (req.method === 'POST' && url.pathname === '/v1/ack') {
      const device = await authenticate(req, env, 'sync');
      if (!device) return json({ error: 'unauthorized' }, 401);
      const incoming = await readBody(req, MAX_ACK_BYTES);
      if (incoming.tooLarge) return json({ error: 'too_large' }, 413);
      const body = (() => {
        try {
          return JSON.parse(incoming.text) as { ids?: unknown };
        } catch {
          return null;
        }
      })();
      const ids = body?.ids;
      if (!Array.isArray(ids) || ids.length === 0) return json({ error: 'no_ids' }, 400);
      if (ids.length > 200) return json({ error: 'too_many' }, 400);
      if (!ids.every((id) => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id))) {
        return json({ error: 'bad_ids' }, 400);
      }
      const uniqueIds = [...new Set(ids)];
      const marks = uniqueIds.map((_, i) => `?${i + 2}`).join(',');
      await env.DB.prepare(`DELETE FROM queue WHERE device_id = ?1 AND id IN (${marks})`)
        .bind(device.id, ...uniqueIds)
        .run();
      return empty(204);
    }

    // ── Market: the user changed country in Settings ──
    //
    // Separate from pairing because re-pairing would invalidate the ingest
    // token baked into the user's Shortcut, and the Shortcut is the one piece
    // of this system the app cannot repair for them. It changes only this
    // device: a second phone in the same vault keeps its own pack until it
    // says otherwise.
    if (req.method === 'PATCH' && url.pathname === '/v1/device') {
      const device = await authenticate(req, env, 'admin');
      if (!device) return json({ error: 'unauthorized' }, 401);
      const incoming = await readBody(req, MAX_PAIR_BYTES);
      if (incoming.tooLarge) return json({ error: 'too_large' }, 413);
      const body = (() => {
        try {
          return JSON.parse(incoming.text) as { market?: unknown };
        } catch {
          return null;
        }
      })();
      const market = validMarket(body?.market);
      if (!market) return json({ error: 'bad_market' }, 400);
      await env.DB.prepare('UPDATE devices SET market = ?2 WHERE id = ?1')
        .bind(device.id, market)
        .run();
      return json({ market });
    }

    // ── Unpair: the user's delete button ──
    if (req.method === 'DELETE' && url.pathname === '/v1/device') {
      const authorization = await authorizeAdminDeletion(req, env, url.pathname);
      if (authorization.replay) return empty(204);
      const { device, tokenHash } = authorization;
      if (!device || !tokenHash) return json({ error: 'unauthorized' }, 401);
      if (device.role === 'owner') {
        const others = await env.DB.prepare(
          'SELECT COUNT(*) AS n FROM devices WHERE vault_id = ?1 AND id <> ?2',
        )
          .bind(device.vault_id, device.id)
          .first<{ n: number }>();
        if ((others?.n ?? 0) > 0) return json({ error: 'last_owner' }, 409);
      }
      await env.DB.batch([
        recordAdminDeletion(env, tokenHash, url.pathname),
        env.DB.prepare('DELETE FROM push_registrations WHERE device_id = ?1').bind(device.id),
        env.DB.prepare('DELETE FROM ingest_receipts WHERE device_id = ?1').bind(device.id),
        env.DB.prepare('DELETE FROM statement_import_bindings WHERE device_id = ?1').bind(device.id),
        env.DB.prepare('DELETE FROM queue WHERE device_id = ?1').bind(device.id),
        env.DB.prepare('DELETE FROM ingest_limits WHERE device_id = ?1').bind(device.id),
        env.DB.prepare('DELETE FROM cost_limits WHERE actor_id = ?1').bind(device.id),
        env.DB.prepare('DELETE FROM automation_generations WHERE device_id = ?1').bind(device.id),
        env.DB.prepare('DELETE FROM devices WHERE id = ?1').bind(device.id),
      ]);
      await env.DB.prepare(
        `DELETE FROM vaults
          WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM devices WHERE vault_id = ?1)`,
      )
        .bind(device.vault_id)
        .run();
      await env.DB.prepare(
        'DELETE FROM device_invites WHERE vault_id NOT IN (SELECT id FROM vaults)',
      ).run();
      return empty(204);
    }

    // ── Feedback: the user files a bug, an agent picks it up ──
    //
    // The transport half of feedback → agent → pull request. The app POSTs a
    // sentence and a client-redacted diagnostic; the Worker stores it, and
    // asks GitHub to run an agent against the repository carrying THE ID ONLY.
    // The agent fetches the item back through the read route below.
    //
    // Why the id and not the payload: a repository_dispatch client_payload is
    // readable by anyone with access to the repository's Actions data and is
    // retained in the run record. The feedback is not.
    //
    // NO BEARER TOKEN GUARDS THE WRITE, and that is a decision rather than an
    // oversight. Android is the platform this app was built for — it scans the
    // inbox on-device and never touches this relay — so the users most likely
    // to find a parser bug have no device row here to authenticate as.
    // Requiring pairing would silently exclude exactly the reports worth
    // having. What stands in for the token is: a global fixed window, a hard
    // body ceiling, a separate budget on the expensive half (agent runs), and
    // a table whose contents expire in fourteen days.
    if (req.method === 'POST' && url.pathname === '/v1/feedback') {
      if (await overFeedbackWindow(env, 'feedback', FEEDBACK_PER_HOUR)) {
        return json({ error: 'rate_limited' }, 429);
      }
      const incoming = await readBody(req, MAX_FEEDBACK_BYTES);
      if (incoming.tooLarge) return json({ error: 'too_large' }, 413);
      const parsed = ((): unknown => {
        try {
          return JSON.parse(incoming.text) as unknown;
        } catch {
          // Unlike /v1/ingest there is no bare-text fallback: that one exists
          // because Shortcuts is fiddly about JSON, and nothing but the app
          // itself posts here.
          return null;
        }
      })();
      const validated = validateFeedback(parsed);
      // The rejected value is never echoed: an error that quotes what it
      // refused turns a write-only endpoint into a way to read data back out
      // of it.
      if (isFeedbackReject(validated)) {
        return json({ error: validated.error }, validated.status);
      }

      // Decided BEFORE the insert so the stored row explains itself. Ordinary
      // feedback remains human-only. Only the separate parser-research screen
      // can produce the strictly validated consented shape.
      let dispatchStatus = 'skipped_no_consent';
      let dispatched = false;
      if (validated.aiReviewConsent) {
        if (!feedbackAgentEnabled(env)) {
          dispatchStatus = 'skipped_disabled';
        } else if (!githubRepository(env.GITHUB_REPOSITORY) || !env.GITHUB_DISPATCH_TOKEN) {
          dispatchStatus = 'skipped_unconfigured';
        } else if (await overFeedbackWindow(env, 'dispatch', FEEDBACK_AGENT_RUNS_PER_HOUR)) {
          dispatchStatus = 'skipped_budget';
        } else {
          dispatchStatus = 'pending';
          dispatched = true;
        }
      }

      const id = crypto.randomUUID();
      await env.DB.prepare(
        `INSERT INTO feedback
          (id, created_at, expires_at, app_version, platform, locale, text, diagnostic,
           dispatch_status, dispatched_at)
         VALUES (?1, unixepoch(), unixepoch() + ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL)`,
      )
        .bind(
          id,
          FEEDBACK_RETENTION_SECONDS,
          validated.appVersion,
          validated.platform,
          validated.locale,
          validated.text,
          validated.diagnostic,
          dispatchStatus,
        )
        .run();

      // The report is already durable. A GitHub/network failure updates the row
      // to `failed` without turning a successful submission into a client error.
      if (dispatched) ctx.waitUntil(sendRepositoryDispatch(env, id));
      ctx.waitUntil(tellOwnerAboutFeedback(env, id, validated));
      return json({ id, dispatched }, 202);
    }

    // ── Feedback read: one item, by id, for the agent ──
    //
    // Scoped bearer token, hashed, compared in constant time — the same shape
    // as every other credential here. It is the ONE scope that is a Worker
    // secret rather than a column in `devices`, because the caller is a CI job
    // and not a phone: there is no keypair to seal to, no vault to belong to,
    // and no device row to hang a `feedback_token_hash` off. Inventing a
    // device to represent GitHub would be a worse fit than this, not a better
    // one. Everything else about the pattern is unchanged, including the rule
    // that the credential is least-privilege: it reads one feedback item and
    // can do nothing else on this service.
    const feedbackRoute = /^\/v1\/feedback\/([^/]+)$/.exec(url.pathname);
    if (feedbackRoute && req.method === 'GET') {
      // Absent secret degrades the way EMAIL_DOMAIN and PUSH_TOKEN_KEY do:
      // the feature reports itself off rather than the Worker 500ing.
      if (!env.FEEDBACK_READ_TOKEN) return json({ error: 'feedback_read_not_configured' }, 503);
      const header = req.headers.get('authorization') ?? '';
      const presented = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
      if (!presented) return json({ error: 'unauthorized' }, 401);
      // Digest both sides before comparing, so the compare is over
      // fixed-length values and length alone leaks nothing.
      const [presentedHash, expectedHash] = await Promise.all([
        hashToken(presented),
        hashToken(env.FEEDBACK_READ_TOKEN),
      ]);
      if (!timingSafeEqual(presentedHash, expectedHash)) {
        return json({ error: 'unauthorized' }, 401);
      }
      if (!UUID_RE.test(feedbackRoute[1])) return json({ error: 'bad_feedback_id' }, 400);
      // `expires_at` is in the WHERE clause, not only in the cron sweep: the
      // retention promise must hold in the half-hour between sweeps too.
      const row = await env.DB.prepare(
        `SELECT id, created_at, app_version, platform, locale, text, diagnostic
           FROM feedback WHERE id = ?1 AND expires_at > unixepoch()`,
      )
        .bind(feedbackRoute[1])
        .first<{
          id: string;
          created_at: number;
          app_version: string;
          platform: string;
          locale: string | null;
          text: string;
          diagnostic: string | null;
        }>();
      if (!row) return json({ error: 'feedback_not_found' }, 404);
      const diagnostic = ((): unknown => {
        if (!row.diagnostic) return null;
        try {
          return JSON.parse(row.diagnostic) as unknown;
        } catch {
          return null;
        }
      })();
      return json({
        id: row.id,
        createdAt: row.created_at,
        appVersion: row.app_version,
        platform: row.platform,
        locale: row.locale,
        text: row.text,
        // Derived from the stored, strictly validated diagnostic instead of a
        // separate mutable column. Manual workflow runs cannot promote an
        // ordinary report into model input by changing one flag.
        aiReviewConsent:
          row.text === PARSER_RESEARCH_FEEDBACK_TEXT &&
          isConsentedParserResearchDiagnostic(diagnostic),
        // Handed back as JSON rather than as the stored string, so the agent
        // does not have to double-parse. A row whose diagnostic somehow will
        // not parse yields null rather than failing the whole fetch — the
        // user's words are the part that matters.
        diagnostic,
      });
    }

    // ── Opt-in shared bank-alert formats ──
    // Value-free shapes only; see docs/shared-alert-formats.md. The shape is
    // never logged and the vault id is stored only as a keyed HMAC.
    if (req.method === 'POST' && url.pathname === '/v1/formats/submit') {
      const device = await authenticate(req, env, 'sync');
      if (!device) return json({ error: 'unauthorized' }, 401);
      if (!env.FORMATS_SALT?.trim()) return json({ error: 'formats_unavailable' }, 503);
      const incoming = await readBody(req, MAX_FORMAT_SUBMIT_BYTES);
      if (incoming.tooLarge) return json({ error: 'too_large' }, 413);
      const body = ((): unknown => {
        try {
          return JSON.parse(incoming.text) as unknown;
        } catch {
          return null;
        }
      })();
      const shape = validateSharedShape(
        typeof body === 'object' && body !== null ? (body as { shape?: unknown }).shape : undefined,
      );
      if (!shape) return json({ error: 'invalid_shape' }, 400);
      const voter = await sharedFormatsVaultHash(env, device.vault_id);
      if (await overFormatSubmissionLimit(env, voter)) return json({ error: 'rate_limited' }, 429);
      const vault = await env.DB.prepare('SELECT created_at FROM vaults WHERE id = ?1')
        .bind(device.vault_id)
        .first<{ created_at: number }>();
      if (!vault) return json({ error: 'unauthorized' }, 401);
      const status = await recordFormatSubmission(env, shape, await sharedShapeHash(shape), voter, vault.created_at);
      return json({ status });
    }

    if (req.method === 'GET' && url.pathname === '/v1/formats/published') {
      const formats = await listPublishedFormats(env);
      const etag = `"${await sharedFormatsSha256(formats.map((format) => format.hash).join(','))}"`;
      const cacheHeaders = {
        etag,
        'cache-control': 'public, max-age=3600',
        'x-content-type-options': 'nosniff',
      };
      if ((req.headers.get('if-none-match') ?? '').split(',').some((tag) => tag.trim().replace(/^W\//, '') === etag)) {
        return new Response(null, { status: 304, headers: cacheHeaders });
      }
      return new Response(JSON.stringify({ formats }), {
        status: 200,
        headers: { ...cacheHeaders, 'content-type': 'application/json' },
      });
    }

    if (url.pathname === '/v1/admin/formats' || url.pathname === '/v1/admin/formats/block') {
      // 404 for everything unauthorised so the route's existence is not revealed.
      if (!(await formatsAdminAuthorized(req, env))) return json({ error: 'not_found' }, 404);
      if (req.method === 'GET' && url.pathname === '/v1/admin/formats') {
        return json({ formats: await listSharedFormatsForAdmin(env) });
      }
      if (req.method === 'POST' && url.pathname === '/v1/admin/formats/block') {
        const incoming = await readBody(req, 1024);
        if (incoming.tooLarge) return json({ error: 'too_large' }, 413);
        const hash = ((): unknown => {
          try {
            return (JSON.parse(incoming.text) as { hash?: unknown }).hash;
          } catch {
            return null;
          }
        })();
        if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash)) return json({ error: 'bad_hash' }, 400);
        if (!(await blockSharedFormat(env, hash))) return json({ error: 'not_found' }, 404);
        return json({ status: 'blocked' });
      }
    }

    // There is no list route on purpose. An id is a UUID the client is told
    // once; nothing here will enumerate what users have written.

    if (req.method === 'GET' && url.pathname === '/v1/health') {
      /**
       * A health check that cannot fail is not a health check.
       *
       * This returned `{ ok: true }` unconditionally and never touched D1, so
       * it proved the Worker could run JavaScript — which answering at all
       * already proved. Production ran for an unknown period with the remote
       * database two additive columns behind `schema.sql`; `POST /v1/pair`
       * threw and returned Cloudflare's 500 HTML, meaning NO NEW DEVICE could
       * finish setup, and this endpoint reported healthy throughout. So did
       * `npm run deploy`, whose runbook step is to curl exactly this.
       *
       * It now reads the known additive schema surfaces whose absence breaks
       * pairing, authentication, or push registration. `LIMIT 0` returns no
       * rows and no user data; a missing column or table still makes D1 throw
       * at prepare/execute time, which is the whole signal. This is a focused
       * sentinel, not a substitute for checking the complete schema catalogue.
       */
      try {
        await env.DB.prepare('SELECT market FROM devices LIMIT 0').all();
        await env.DB.prepare('SELECT shortcut_ingest_enabled FROM devices LIMIT 0').all();
        await env.DB.prepare('SELECT device_id, source_key, interpretation_digest, expires_at FROM statement_import_bindings LIMIT 0').all();
        await env.DB.prepare(
          'SELECT email_statement_currency, email_statement_date_order FROM devices LIMIT 0',
        ).all();
        await env.DB.prepare('SELECT push_sent_at FROM push_registrations LIMIT 0').all();
        await env.DB.prepare(
          'SELECT device_id, generation FROM automation_generations LIMIT 0',
        ).all();
        await env.DB.prepare(
          'SELECT actor_id, scope, usage_count FROM cost_limits LIMIT 0',
        ).all();
      } catch {
        // The exception text can name internals, and this endpoint is public.
        return json({ ok: false, error: 'schema_drift' }, 503);
      }
      return json({ ok: true });
    }

    return json({ error: 'not_found' }, 404);
  },

  /** Cloudflare Email Routing hook for `<email-token>@EMAIL_DOMAIN`. */
  async email(message: ForwardableEmailMessage, env: Env, ctx: ExecutionContext): Promise<void> {
    const separator = message.to.lastIndexOf('@');
    const token = separator > 0 ? message.to.slice(0, separator) : '';
    const domain = separator > 0 ? message.to.slice(separator + 1).toLowerCase() : '';
    if (!env.EMAIL_DOMAIN || domain !== env.EMAIL_DOMAIN.toLowerCase()) {
      message.setReject('Unknown Wafra forwarding destination.');
      return;
    }
    const device = await authenticateSecret(token, env, 'email');
    if (!device) {
      message.setReject('This Wafra forwarding address is no longer active.');
      return;
    }
    if (!importsEnabled(env)) {
      message.setReject('Wafra imports are temporarily disabled.');
      return;
    }
    if (
      message.rawSize > MAX_RAW_EMAIL_BYTES ||
      !(await consumeRequestBudget(env, device.id, 'email_requests'))
    ) {
      message.setReject('This forwarded email exceeds Wafra import limits.');
      return;
    }

    let parsedEmail: Awaited<ReturnType<typeof parseRawEmail>>;
    try {
      parsedEmail = await parseRawEmail(message.raw);
    } catch {
      message.setReject('Wafra could not read this forwarded email.');
      return;
    }

    const messageId = message.headers.get('message-id')?.slice(0, 512) ?? crypto.randomUUID();
    const wake = new Set<string>();
    const rejectImport = (reason: string) => {
      if (wake.size > 0) ctx.waitUntil(Promise.all([...wake].map(id => wakeDevice(env, id))));
      message.setReject(reason);
    };
    const acceptDelivery = (delivery: SupplementalDeliveryResult): boolean => {
      for (const id of delivery.wake) wake.add(id);
      if (delivery.remainingDeliveries === 0) return true;
      rejectImport('Wafra queue space is exhausted. Some rows may already be queued; sync your devices and resend this email.');
      return false;
    };
    const rejectExtraction = (error?: unknown) => rejectImport(
      error instanceof Error && error.message === 'statement_options_conflict'
        ? 'This statement was previously imported with a different or unverified interpretation. Review the earlier import before retrying.'
        : error instanceof Error && error.message === 'statement_currency_mismatch'
        ? 'The statement currency differs from your Wafra ledger. Check the forwarding currency before resending.'
        : error instanceof Error && error.message === 'multiple_statement_accounts'
          ? 'Wafra cannot safely import multiple statement accounts in one PDF. Split the accounts before resending.'
          : 'Wafra could not import every statement row or attachment. Some rows may already be queued; use file import to review the result.',
    );
    let importedRows = 0;
    if (parsedEmail.pdfAttachments.length + parsedEmail.csvAttachments.length > MAX_EMAIL_ATTACHMENTS) {
      rejectImport('This email has too many statement attachments. Split it into smaller emails.');
      return;
    }
    // Reuse this target set for the whole MIME message. Previously every row of
    // every attachment rediscovered the vault devices, multiplying D1 reads.
    const targets = await supplementalQueueTargets(env, device);
    const emailLocale = await emailStatementLocale(env, device);
    if (parsedEmail.text) {
      try {
        const imported = await queueEmailRows(
          env,
          device,
          parsedEmail.text,
          `mime:${messageId}`,
          targets,
        );
        if (!acceptDelivery(imported)) return;
        importedRows += imported.acceptedRows;
      } catch (error) {
        if (error instanceof Error && error.message === 'supplemental_budget_exceeded') {
          rejectImport('Wafra import limit reached; try again later.');
        } else rejectExtraction(error);
        return;
      }
    }

    let attachmentBudget = MAX_EMAIL_ATTACHMENTS;
    for (
      let attachmentIndex = 0;
      attachmentIndex < parsedEmail.pdfAttachments.length && attachmentBudget > 0;
      attachmentIndex++, attachmentBudget--
    ) {
      const bytes = parsedEmail.pdfAttachments[attachmentIndex];
      if (bytes.byteLength > MAX_PDF_BYTES) { rejectExtraction(); return; }
      // BEFORE the extract. pdf.js detaches the buffer it is handed, so a
      // digest taken afterwards is the digest of nothing — see the note on
      // /v1/import/pdf, where that was an outage.
      //
      // It was NOT one here, and the reason is worth keeping: this key is
      // `mime-pdf:${messageId}:${attachmentIndex}:${digest}`, and the message
      // id — a fresh UUID when the header is missing — already separated one
      // forward from the next whatever the digest said. What the fix buys is
      // the digest actually carrying information when a mail server redelivers
      // the same Message-ID with different bytes.
      //
      // The cast is for the DOM-lib compile in scripts/test/run.sh, where
      // BufferSource refuses `Uint8Array<ArrayBufferLike>`. Same bytes.
      const digest = b64encode(
        await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>),
      );
      let extracted: Awaited<ReturnType<typeof extractPdfStatementRows>>;
      try {
        extracted = await extractPdfStatementRows(bytes, emailLocale.currency, undefined, emailLocale.hint);
      } catch (error) {
        rejectExtraction(error);
        return;
      }
      if (
        extracted.pages > MAX_PDF_PAGES ||
        extracted.rows.length === 0 ||
        extracted.totalRows > MAX_IMPORT_ROWS ||
        importedRows + extracted.rows.length > MAX_IMPORT_ROWS ||
        extracted.rejectedRows > 0 || !extracted.completeRowAccounting
      ) { rejectExtraction(); return; }
      if (!(await reserveSupplementalDeliveries(env, device.id, extracted.rows.length, targets.length))) {
        rejectImport('Wafra import limit reached; try again later.');
        return;
      }
      const baseKey = await keyedFingerprint(
        device.requestSecret,
        `mime-pdf:${messageId}:${attachmentIndex}:${digest}`,
      );
      // Per ROW, not per batch — see rowReceiptTimes.
      const receivedAt = rowReceiptTimes(extracted.rows, Date.now());
      const statementImportId = await statementImportIdFor(baseKey);
      const interpretation = await bindStatementInterpretation(env, device, baseKey, extracted.rows, 72 * 60 * 60);
      if (interpretation === 'conflict') { rejectExtraction(new Error('statement_options_conflict')); return; }
      const delivery = await queueSupplementalRows(env, device, extracted.rows.map((row, index) => ({
        row: { ...withoutRaw(row), captureSource: 'pdf', receivedAt: receivedAt[index], statementImportId, statementRowIndex: index },
        replayKey: statementReplayKey(baseKey, index), receiptTtlSeconds: 72 * 60 * 60,
      })), targets, interpretation === 'legacy');
      if (interpretation === 'legacy' && delivery.remainingDeliveries > 0) { rejectExtraction(new Error('statement_options_conflict')); return; }
      if (!acceptDelivery(delivery)) return;
      importedRows += extracted.rows.length;
    }
    for (
      let attachmentIndex = 0;
      attachmentIndex < parsedEmail.csvAttachments.length && attachmentBudget > 0;
      attachmentIndex++, attachmentBudget--
    ) {
      const attachment = parsedEmail.csvAttachments[attachmentIndex];
      if (attachment.bytes.byteLength === 0 || attachment.bytes.byteLength > MAX_CSV_BYTES) { rejectExtraction(); return; }
      let parsed: ReturnType<typeof parseStatementCsv>;
      try {
        parsed = parseStatementCsv(
          decodeCsv(attachment.bytes),
          emailLocale.currency,
          MAX_IMPORT_ROWS,
          emailLocale.hint,
        );
      } catch (error) {
        rejectExtraction(error);
        return;
      }
      if (parsed.rows.length === 0 || importedRows + parsed.rows.length > MAX_IMPORT_ROWS ||
          parsed.rejectedRows > 0) { rejectExtraction(); return; }
      if (!(await reserveSupplementalDeliveries(env, device.id, parsed.rows.length, targets.length))) {
        rejectImport('Wafra import limit reached; try again later.');
        return;
      }
      const digest = b64encode(
        await crypto.subtle.digest(
          'SHA-256',
          attachment.bytes as Uint8Array<ArrayBuffer>,
        ),
      );
      const baseKey = await keyedFingerprint(
        device.requestSecret,
        `mime-csv:${messageId}:${attachmentIndex}:${digest}`,
      );
      const receivedAt = rowReceiptTimes(parsed.rows, Date.now());
      const statementImportId = await statementImportIdFor(baseKey);
      const interpretation = await bindStatementInterpretation(env, device, baseKey, parsed.rows, 72 * 60 * 60);
      if (interpretation === 'conflict') { rejectExtraction(new Error('statement_options_conflict')); return; }
      const delivery = await queueSupplementalRows(env, device, parsed.rows.map((row, index) => ({
        row: { ...withoutRaw(row), captureSource: 'csv', receivedAt: receivedAt[index], statementImportId, statementRowIndex: index },
        replayKey: statementReplayKey(baseKey, index), receiptTtlSeconds: 72 * 60 * 60,
      })), targets, interpretation === 'legacy');
      if (interpretation === 'legacy' && delivery.remainingDeliveries > 0) { rejectExtraction(new Error('statement_options_conflict')); return; }
      if (!acceptDelivery(delivery)) return;
      importedRows += parsed.rows.length;
    }
    if (importedRows === 0) { rejectExtraction(); return; }
    if (wake.size > 0) ctx.waitUntil(Promise.all([...wake].map((id) => wakeDevice(env, id))));
  },

  /**
   * Retry wake-only delivery for retained rows and sweep expiry. APNs delivery
   * is best-effort, so one push at ingest time is not a recovery strategy.
   * The half-hour cadence stays within Apple's background-update guidance.
   */
  async scheduled(_event: ScheduledController, env: Env): Promise<void> {
    // README's retention promise is enforced here, not left to successful
    // client acknowledgements or device cleanup.
    await env.DB.prepare('DELETE FROM queue WHERE created_at < unixepoch() - 2592000').run();
    // Feedback expires on its own written ceiling — fourteen days, half the
    // queue's — whether or not an agent ever looked at it, whether or not a PR
    // was opened, and whether or not anyone marked it handled. There is no
    // "keep this one" path, because the moment there is one, this table stops
    // being a fourteen-day buffer and starts being an archive of things users
    // typed about their bank accounts.
    await env.DB.prepare('DELETE FROM feedback WHERE expires_at <= unixepoch()').run();
    // A transient GitHub/DNS failure must not make a one-tap tester report
    // disappear. Retry the same id for two hours, at most once per cron tick.
    // The workflow concurrency key is the id, so an accepted dispatch whose
    // response was lost cannot create two simultaneous agent runs.
    if (feedbackAgentEnabled(env)) {
      const { results: failedFeedback } = await env.DB.prepare(
        `SELECT id FROM feedback
          WHERE dispatch_status = 'failed'
            AND created_at > unixepoch() - 7200
            AND dispatched_at <= unixepoch() - 900
          ORDER BY created_at ASC
          LIMIT 5`,
      ).all<{ id: string }>();
      for (const row of failedFeedback ?? []) {
        await sendRepositoryDispatch(env, row.id);
      }
    }
    await env.DB.prepare('DELETE FROM push_registrations WHERE expires_at <= unixepoch()').run();
    await env.DB.prepare('DELETE FROM device_invites WHERE expires_at <= unixepoch()').run();
    await env.DB.prepare(
      'DELETE FROM admin_deletion_receipts WHERE expires_at <= unixepoch()',
    ).run();
    await env.DB.prepare(
      'DELETE FROM ingest_receipts WHERE expires_at <= unixepoch()',
    ).run();
    await env.DB.prepare('DELETE FROM statement_import_bindings WHERE expires_at <= unixepoch()').run();
    await env.DB.prepare(
      `DELETE FROM devices
       WHERE last_seen < unixepoch() - 31536000
         AND NOT EXISTS (SELECT 1 FROM queue WHERE queue.device_id = devices.id)`,
    ).run();
    await env.DB.prepare(
      'DELETE FROM ingest_limits WHERE device_id NOT IN (SELECT id FROM devices)',
    ).run();
    await env.DB.prepare(
      "DELETE FROM cost_limits WHERE actor_id <> 'global' AND actor_id NOT IN (SELECT id FROM devices)",
    ).run();
    await env.DB.prepare(
      'DELETE FROM ingest_receipts WHERE device_id NOT IN (SELECT id FROM devices)',
    ).run();
    await env.DB.prepare('DELETE FROM statement_import_bindings WHERE device_id NOT IN (SELECT id FROM devices)').run();
    await env.DB.prepare(
      'DELETE FROM automation_generations WHERE device_id NOT IN (SELECT id FROM devices)',
    ).run();
    await env.DB.prepare(
      'DELETE FROM vaults WHERE id NOT IN (SELECT DISTINCT vault_id FROM devices)',
    ).run();
    const { results: pending } = await env.DB.prepare(
      `SELECT p.device_id AS id
         FROM push_registrations p
        WHERE p.expires_at > unixepoch()
          AND EXISTS (SELECT 1 FROM queue q WHERE q.device_id = p.device_id)
        ORDER BY p.updated_at ASC
        LIMIT ?1`,
    ).bind(MAX_SCHEDULED_WAKE_DEVICES).all<{ id: string }>();
    const pendingRows = pending ?? [];
    for (let start = 0; start < pendingRows.length; start += SCHEDULED_WAKE_CONCURRENCY) {
      await Promise.all(
        pendingRows
          .slice(start, start + SCHEDULED_WAKE_CONCURRENCY)
          .map((row) => wakeDevice(env, row.id)),
      );
    }
    // Last, so a slow mail service never holds up a wake or a sweep.
    await sendFeedbackSummary(env);
  },
} satisfies ExportedHandler<Env>;
