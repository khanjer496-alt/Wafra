import { categoryLabel, getCategory } from '@/lib/categories';
import { ledgerMoneySpec } from '@/lib/ledger-money';
import { monthKey, shiftMonthKey } from '@/lib/format';
import { countsInTotals, isMoneyMovementOnly } from '@/lib/ledger';
import type { Period } from '@/lib/period';
import { amountInCategories, touchesCategories } from '@/lib/splits';
import { transactionSource, type TransactionSourceKind } from '@/lib/transaction-source';
import { transactionDateQuery } from '@/lib/transaction-search-date';
import { transactionPresentation } from '@/lib/transaction-presentation';
import type { Account, CategoryId, CustomCategory, Transaction, TransactionType } from '@/lib/types';

export type DatePreset = 'selected' | 'all' | 'month' | 'lastMonth' | '3months' | 'custom';
export type SortMode = 'newest' | 'oldest' | 'largest';
/** The Transactions type chips beyond plain direction: transfers, and rows needing a check. */
type TransactionKind = 'transfers' | 'review';
export interface TransactionFilters {
  type: TransactionType | null; accountId: string | null; categories: Set<CategoryId>;
  datePreset: DatePreset; dateFrom: string | null; dateTo: string | null;
  minFils: number | null; sort: SortMode;
  /** Inclusive upper bound; null or absent = no maximum. */
  maxFils?: number | null;
  /** Empty or absent = every source. */
  sources?: ReadonlySet<TransactionSourceKind>;
  kind?: TransactionKind | null;
}
interface SearchItem { row: Transaction; merchantKey: string; search?: string }
interface IndexedTransaction extends SearchItem { month: string }
type TransactionFilterOptions = {
  query: string;
  merchant: string | null;
  smsOnly: boolean;
  /** Only rows auto-added from an unverified alert format, still unchecked. */
  bestEffortOnly?: boolean;
  currentKey: string;
  period: Period;
  live: Set<string>;
  internal: Set<string>;
  corroborating: Set<string>;
  /** Confirmed transfer records have a separate browsing surface. Their
   * existing financial contribution still belongs in the matching total. */
  separateTransferIds?: ReadonlySet<string>;
  /** Every row that is or may be a transfer (the Transfers chip). */
  transferIds?: ReadonlySet<string>;
  /** Rows waiting for the person: auto-added checks, transfer review, unassigned income (Needs review). */
  reviewIds?: ReadonlySet<string>;
  /** Ledger minor-unit exponent, for matching a typed amount. Defaults to 2. */
  amountExponent?: number;
  /** Only amounts in this ledger's currency can match a currency-qualified query. */
  amountCurrency?: string;
  decimalMark?: '.' | ',';
  /** Local civil day used for Today and Yesterday search terms. */
  todayISO?: string;
  /** Membership on the Transfers screen, independent of the active type filter. */
  searchTransferIds?: ReadonlySet<string>;
  /**
   * Transfers waiting for an answer (ownership not settled), queued by the
   * reconciler or not. Counted in the summary whether the row moved to
   * Transfers or stays in this list (an account not identified).
   */
  reviewTransferIds?: ReadonlySet<string>;
  /**
   * The other leg of each linked or likely own-account pair among the
   * separated records, both ways. The strip counts such a pair once when both
   * legs are in view. Counts only; amounts are unaffected.
   */
  separatedPartnerIds?: ReadonlyMap<string, string>;
};

const ARABIC_DIGITS = /[\u0660-\u0669\u06f0-\u06f9]/g;
const latinDigits = (value: string) => value.replace(ARABIC_DIGITS, digit => String(digit.charCodeAt(0) & 0xf));
const DIRECTION_MARKS = /[\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

// Search aliases only. Keep the recorded title, merchant grouping and displayed
// names intact. Plain ASCII labels usually need no second searchable form.
function foldSearch(value: string): string {
  if (!/[^\x00-\x7f]|['`]/.test(value)) return value;
  return latinDigits(value.normalize('NFKD')).replace(DIRECTION_MARKS, '')
    .replace(/[\u0300-\u036f\u0640\u064b-\u065f\u0670’'`]/g, '');
}

function searchable(value: string): string {
  const lower = value.toLowerCase();
  const folded = foldSearch(lower);
  return lower === folded ? lower : lower + '\u0000' + folded;
}
/**
 * A query that is only a number ("45", "1,200", "٤٥.٥") matches amounts as
 * well as names. Group marks are dropped; Arabic-Indic digits read as Latin.
 * Null for anything else.
 */
export function numericAmountQuery(query: string, decimalMark: '.' | ',' = '.'): string | null {
  const digits = latinDigits(query.trim());
  if (!/^\d[\d.,٬٫\s'’]*$/.test(digits)) return null;
  // Explicit Arabic separators are independent of the phone's region. Some
  // numeric keyboards still offer only a dot on decimal-comma devices.
  const comma = decimalMark === ',' && !/[٬٫]/.test(digits) &&
    (digits.includes(',') || /^\d{1,3}(?:\.\d{3})+$/.test(digits));
  const canonical = comma ? digits.replace(/[.,]/g, mark => mark === ',' ? '.' : ',')
    : digits.replace(/٫/g, '.').replace(/٬/g, ',');
  const grouped = canonical.replace(/[\s'’]/g, ',');
  // A misplaced separator must never turn 45,50 into 4550.
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d*)?$/.test(grouped)) return null;
  return grouped.replace(/,/g, '');
}

/**
 * A whole number matches that whole amount ("45" finds 45.00 and 45.62, not
 * 450); a typed decimal matches as a prefix ("45.6" finds 45.60–45.69).
 */
export function amountMatches(amountFils: number, numeric: string, exponent = 2): boolean {
  const text = amountSearchText(amountFils, exponent);
  if (!numeric.includes('.')) return text.split('.')[0] === numeric.replace(/^0+(?=\d)/, '');
  const [whole, fraction = ''] = numeric.split('.');
  const [amountWhole, amountFraction = ''] = text.split('.');
  return amountWhole === whole.replace(/^0+(?=\d)/, '') && amountFraction.startsWith(fraction);
}

/** The amount as typed digits at the ledger exponent: 4562 → "45.62". */
export function amountSearchText(amountFils: number, exponent = 2): string {
  const scale = 10 ** exponent;
  const whole = Math.trunc(amountFils / scale);
  const fraction = exponent > 0 ? String(Math.abs(amountFils) % scale).padStart(exponent, '0') : '';
  return fraction ? `${whole}.${fraction}` : String(whole);
}
type MovementKind = 'cash-withdrawal' | 'investing' | 'cash-deposit';
const movementKindOf = (row: Transaction): MovementKind =>
  row.category === 'cash-withdrawal' ? 'cash-withdrawal' : row.category === 'investing' ? 'investing' : 'cash-deposit';

type TransactionFilterProjection = {
  filtered: Transaction[];
  totalShown: number;
  excluded: { transfers: number; movements: number; hidden: number; movementKind?: MovementKind };
  separatedTransfers: { count: number; reviewCount: number; incomeFils: number; expenseFils: number };
  days: { date: string; totalFils: number; data: Transaction[] }[];
};

export function transactionSearchAccounts(accounts: readonly Account[]) {
  return new Map(accounts.map(account => [account.id,
    [account.name, account.bankName, account.last4 && /^\d{3,4}$/.test(account.last4) ? account.last4 : null]
      .filter(Boolean).join(' ')] as const));
}

function createSearchText(language: string, accountNames?: ReadonlyMap<string, string>,
  customCategories: readonly CustomCategory[] = []) {
  const labels = new Map<CategoryId, string>();
  // Only this mounted index owns these strings. Browsing does not need search
  // labels, and a date/account filter should not format years of excluded rows.
  // Build search text on first use, then reuse it across keystrokes.
  const displays = new Map<string, Map<string, string>>();
  const searchLabel = (id: CategoryId): string => {
    let label = labels.get(id);
    if (label === undefined) {
      const meta = getCategory(id, customCategories);
      label = searchable(meta.label + '\u0000' + categoryLabel(meta, 'ar'));
      labels.set(id, label);
    }
    return label;
  };
  const searchText = (row: Transaction): string => {
    const category = row.splits?.length
      ? [...new Set([row.category, ...row.splits.map(part => part.category)])].map(searchLabel).join('\u0000')
      : searchLabel(row.category);
    const cacheable = row.transferEvidence === undefined && row.transferDecision === undefined;
    // Display meaning distinguishes salary/business and unclassified income;
    // ordinary spending categories only affect the separately indexed label.
    const displayCategory = row.category === 'salary' || row.category === 'business'
      ? row.category : row.type === 'income' && row.category === 'other' ? 'other' : '';
    // The common bank purchase has the same presentation flags on every
    // occurrence. Avoid allocating a ten-part key per row in a long history.
    const purchase = row.type === 'expense' && !displayCategory && row.source === 'sms' && !!row.smsKey &&
      row.captureSource === undefined && !row.isTransfer && row.cardPaymentSide === undefined &&
      row.paymentFlowSide === undefined && !row.userEdited && !row.titleEdited;
    const key = purchase ? 'purchase' : cacheable ? [row.type, displayCategory, row.source, !!row.smsKey,
      row.captureSource, row.isTransfer === true, row.cardPaymentSide, row.paymentFlowSide,
      row.userEdited === true, row.titleEdited === true].join('|') : '';
    const variants = cacheable ? displays.get(row.title) : undefined;
    let display = variants?.get(key);
    if (display === undefined) {
      const presentation = transactionPresentation(row, language);
      display = searchable(row.title + '\u0000' + [presentation.title, presentation.tag].filter(Boolean).join(' '));
      if (cacheable) {
        if (variants) variants.set(key, display);
        else displays.set(row.title, new Map([[key, display]]));
      }
    }
    const account = accounts.get(row.accountId);
    const name = row.transferEvidence?.counterpartyName;
    return display + '\u0000' + category + (account ? '\u0000' + account : '') +
      (typeof name === 'string' && name.trim() ? '\u0000' + searchable(name) : '');
  };
  const accounts = new Map<string, string>();
  accountNames?.forEach((name, id) => accounts.set(id, searchable(name)));
  return (item: SearchItem) => item.search ??= searchText(item.row);
}

/** Owned by one mounted screen. Rebuild when ledger, language or salary day
 * changes; never cache personal strings globally or modify the source rows. */
export function createTransactionFilterIndex(rows: readonly Transaction[], language: string,
  accountNames?: ReadonlyMap<string, string>, customCategories: readonly CustomCategory[] = []) {
  const search = createSearchText(language, accountNames, customCategories);
  const entries: IndexedTransaction[] = rows.map(row => ({
    row, merchantKey: row.title.toLowerCase().trim(), search: undefined, month: monthKey(row.date),
  }));
  // Sorting changes no filter result and is needed at most once per ledger.
  // The expensive Date parse is computed once per row, not per comparison.
  const ordered = new Map<SortMode, IndexedTransaction[]>([['newest', entries]]);
  const newestDateOrdered = entries.every((item, index) =>
    index === 0 || (entries[index - 1].row.date >= item.row.date && entries[index - 1].month >= item.month));
  let oldestMonthsOrdered = false;
  let warmed = 0;
  // The filter sheet previews the exact result count before Apply. Without a
  // per-index memo, tapping Apply immediately repeated the same complete-ledger
  // projection while Android was dismissing the sheet. Keep only one exact
  // projection and tie its lifetime to this screen-owned index; personal query
  // strings never escape the mounted Transactions screen.
  let lastProjection: {
    filters: TransactionFilters;
    options: TransactionFilterOptions;
    result: TransactionFilterProjection;
  } | null = null;
  return {
    size: rows.length,
    newestDateOrdered,
    get oldestMonthsOrdered() { return oldestMonthsOrdered; },
    search,
    /**
     * Writes the rows' search text ahead of the first letter, a few rows at a
     * time, until `stop` says so. True once every row has it. A search that
     * starts sooner writes the rest itself.
     */
    warmSearch(stop: () => boolean): boolean {
      while (warmed < entries.length) {
        search(entries[warmed++]);
        if ((warmed & 15) === 0 && stop()) break;
      }
      return warmed >= entries.length;
    },
    ordered(sort: SortMode) {
      const prior = ordered.get(sort);
      if (prior) return prior;
      let result: IndexedTransaction[];
      if (sort === 'largest') result = [...entries].sort((a, b) => b.row.amountFils - a.row.amountFils);
      else {
        const times = new Map(entries.map(item => [item.row, item.row.ts ?? Date.parse(`${item.row.date}T12:00:00Z`)]));
        result = [...entries].sort((a, b) => (a.row.date < b.row.date ? -1 : a.row.date > b.row.date ? 1 : 0) ||
          times.get(a.row)! - times.get(b.row)!);
        oldestMonthsOrdered = result.every((item, i) => i === 0 || result[i - 1].month <= item.month);
      }
      ordered.set(sort, result); return result;
    },
    cached(filters: TransactionFilters, options: TransactionFilterOptions) {
      return lastProjection?.filters === filters && lastProjection.options === options
        ? lastProjection.result
        : null;
    },
    remember(filters: TransactionFilters, options: TransactionFilterOptions, result: TransactionFilterProjection) {
      lastProjection = { filters, options, result };
    },
  };
}

const TRANSFER_WORDS = new Set(['transfer', 'transfers', 'تحويل', 'التحويل', 'تحويلات', 'التحويلات']);

type SearchOptions = Pick<TransactionFilterOptions, 'query' | 'amountExponent' | 'amountCurrency' | 'decimalMark' |
  'todayISO' | 'searchTransferIds'>;

function searchAmount(query: string, options: SearchOptions) {
  const text = query.replace(DIRECTION_MARKS, '').trim();
  const currency = options.amountCurrency?.toLowerCase();
  const sign = text.match(/^[-−+]/)?.[0];
  let digits = sign ? text.slice(1).trim() : text;
  let foreign = false;
  if (currency) {
    const code = digits.match(/^[a-z]{3}|[a-z]{3}$/)?.[0];
    foreign = !!code && code !== currency && ledgerMoneySpec(code) !== null;
    const codes = foreign && code ? [code] : currency === 'aed' ? ['aed', 'د.إ', 'دإ', 'dhs']
      : currency === 'sar' ? ['sar', 'ر.س', 'ريال'] : [currency];
    for (const code of codes) {
      if (digits.startsWith(code)) { digits = digits.slice(code.length).trim(); break; }
      if (digits.endsWith(code)) { digits = digits.slice(0, -code.length).trim(); break; }
    }
  }
  const direction = sign ?? digits.match(/^[-−+]/)?.[0];
  if (!sign && direction) digits = digits.slice(1).trim();
  const numeric = numericAmountQuery(digits, options.decimalMark);
  if (!numeric) {
    // A malformed signed or currency amount is not a collection of text
    // tokens. In particular, "--45" must not find unrelated account digits.
    return text !== digits && /^[\d٠-٩۰-۹.,٫٬\s'’+−-]+$/.test(digits)
      ? { explicit: true, matches: () => false } : null;
  }
  if (foreign) return { explicit: true, matches: () => false };
  const exponent = options.amountExponent ?? 2;
  const scale = 10 ** exponent;
  const whole = Number(numeric.split('.')[0]);
  return {
    explicit: text !== digits,
    // Reject other whole amounts without formatting and splitting every row.
    matches: (row: Transaction) => (!direction || (direction === '+') === (row.type === 'income')) &&
      Math.trunc(row.amountFils / scale) === whole && amountMatches(row.amountFils, numeric, exponent),
  };
}

// A literal "Shop 12" can still match "Shop 120". For terms found in
// different places, don't satisfy "card 0" with an unrelated suffix 4101.
function containsDigits(text: string, term: string): boolean {
  for (let i = text.indexOf(term); i !== -1; i = text.indexOf(term, i + term.length)) {
    if (!/\d/.test(text.charAt(i - 1)) && !/\d/.test(text.charAt(i + term.length))) return true;
  }
  return false;
}

function createSearchMatcher(search: (item: SearchItem) => string, options: SearchOptions): ((item: SearchItem) => boolean) | null {
  const query = options.query.trim().toLowerCase();
  if (!query) return null;
  const dateQuery = transactionDateQuery(query, options.todayISO);
  if (dateQuery) return item => dateQuery(item.row.date) || item.merchantKey.includes(query);
  const amount = searchAmount(query, options);
  if (amount?.explicit) return item => amount.matches(item.row);
  const folded = foldSearch(query);
  // Never split a decimal into two unrelated text terms. A bare number can
  // still name a merchant or the visible last digits of an account.
  const terms = amount ? [folded] : folded.split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);
  const transfer = terms.some(term => TRANSFER_WORDS.has(term));
  const numbers = terms.length > 1 ? terms.filter(term => /^\d+$/.test(term)) : [];
  return item => {
    if (item.merchantKey.includes(query) || amount?.matches(item.row)) return true;
    const listed = transfer && options.searchTransferIds?.has(item.row.id);
    if (listed && terms.length === 1) return true;
    const text = search(item);
    if (text.includes(query)) return true;
    if (!terms.length || (terms.length === 1 && terms[0] === query)) return false;
    return terms.every(term => (listed && TRANSFER_WORDS.has(term)) || text.includes(term)) &&
      numbers.every(term => containsDigits(text, term));
  };
}

/** Calendar owns its date window and eight-row limit. Only index rows it
 * actually visits, reusing their labels when the query changes. */
export function createPreviewSearch(language: string, accounts: readonly Account[], catalog: readonly CustomCategory[]) {
  const search = createSearchText(language, transactionSearchAccounts(accounts), catalog);
  const items = new WeakMap<Transaction, SearchItem>();
  return (options: SearchOptions) => {
    const matches = createSearchMatcher(search, options);
    if (!matches) return null;
    return (row: Transaction) => {
      let item = items.get(row);
      if (!item) {
        item = { row, merchantKey: row.title.toLowerCase().trim() };
        items.set(row, item);
      }
      return matches(item);
    };
  };
}

/** Single filter/group/sum pass. Exact cents, split portions, hidden-account
 * and transfer exclusion rules stay identical to the canonical ledger. */
export function projectTransactionFilter(index: ReturnType<typeof createTransactionFilterIndex>, filters: TransactionFilters,
  options: TransactionFilterOptions): TransactionFilterProjection {
  const cached = index.cached(filters, options);
  if (cached) return cached;
  const merchant = options.merchant?.trim().toLowerCase();
  const matches = createSearchMatcher(index.search, options);
  const sources = filters.sources && filters.sources.size > 0 ? filters.sources : null;
  const maxFils = filters.maxFils ?? null;
  const kind = filters.kind ?? null;
  // Review counts every unchecked row, including a transfer. Keep those
  // rows reachable without changing the ledger's contribution rules.
  const separateTransfers = kind !== 'transfers' && !options.bestEffortOnly;
  const last = shiftMonthKey(options.currentKey, -1); const three = shiftMonthKey(options.currentKey, -2);
  let dateFrom: string | null = null; let dateTo: string | null = null;
  let monthFrom: string | null = null; let monthTo: string | null = null;
  if (filters.datePreset === 'selected') {
    if (options.period.mode === 'month') monthFrom = monthTo = options.period.key;
    else if (options.period.mode === 'year') {
      monthFrom = `${options.period.year}-01`; monthTo = `${options.period.year}-12`;
    } else if (options.period.mode === 'range') {
      dateFrom = options.period.from; dateTo = options.period.to;
    }
  } else if (filters.datePreset === 'month') monthFrom = monthTo = options.currentKey;
  else if (filters.datePreset === 'lastMonth') monthFrom = monthTo = last;
  else if (filters.datePreset === '3months') { monthFrom = three; monthTo = options.currentKey; }
  else if (filters.datePreset === 'custom') { dateFrom = filters.dateFrom; dateTo = filters.dateTo; }
  const filtered: Transaction[] = []; const byDay = new Map<string, { date: string; totalFils: number; data: Transaction[] }>();
  let totalShown = 0; let transfers = 0; let movements = 0; let hidden = 0;
  let movementKind: MovementKind | 'mixed' | undefined;
  const separatedTransfers = { count: 0, reviewCount: 0, incomeFils: 0, expenseFils: 0 };
  // Paired legs already counted, so the second leg of a pair in view adds no transfer.
  const countedLegs = new Set<string>(); const countedReviewLegs = new Set<string>();
  const ordered = index.ordered(filters.sort);
  const ascending = filters.sort === 'oldest';
  const canStopAtDateBoundary = ascending ? index.oldestMonthsOrdered
    : filters.sort === 'newest' && index.newestDateOrdered;
  for (const item of ordered) {
    const { row, month } = item;
    // Date filtering is normally the narrowest filter on a large ledger. The
    // source ledger is newest-first and the cached oldest view is explicitly
    // sorted, so once we cross the requested boundary there is no reason to
    // inspect the remaining 10k+ rows. `largest` stays a full scan because its
    // amount order deliberately destroys date locality.
    const belowDate = dateFrom !== null && row.date < dateFrom;
    const aboveDate = dateTo !== null && row.date > dateTo;
    const belowMonth = monthFrom !== null && month < monthFrom;
    const aboveMonth = monthTo !== null && month > monthTo;
    if (belowDate || belowMonth) {
      if (canStopAtDateBoundary && !ascending) break;
      continue;
    }
    if (aboveDate || aboveMonth) {
      if (canStopAtDateBoundary && ascending) break;
      continue;
    }
    if (options.smsOnly && row.source !== 'sms') continue;
    if (options.bestEffortOnly && !row.bestEffort) continue;
    if (merchant && merchant !== item.merchantKey) continue;
    if (filters.type && row.type !== filters.type) continue;
    if (filters.accountId && row.accountId !== filters.accountId) continue;
    if (filters.categories.size > 0 && !touchesCategories(row, filters.categories)) continue;
    if (filters.minFils && row.amountFils < filters.minFils) continue;
    if (maxFils !== null && row.amountFils > maxFils) continue;
    if (kind === 'transfers' && !options.transferIds?.has(row.id)) continue;
    if (kind === 'review' && !options.reviewIds?.has(row.id)) continue;
    if (sources && !sources.has(transactionSource(row))) continue;
    if (matches && !matches(item)) continue;
    if (options.corroborating.has(row.id)) continue;
    const counts = countsInTotals(row, options.live, options.internal);
    const part = !counts ? 0 : filters.categories.size > 0 ? amountInCategories(row, filters.categories) : row.amountFils;
    const contribution = row.type === 'expense' ? -part : part;
    totalShown += contribution;
    // Every transfer waiting for an answer in view is counted once (a pair once), the same rule as
    // Home's Needs you, whether it moves to Transfers below or stays in this list.
    const partner = options.separatedPartnerIds?.get(row.id);
    if (separateTransfers && options.reviewTransferIds?.has(row.id)) {
      if (partner === undefined || !countedReviewLegs.has(partner)) separatedTransfers.reviewCount++;
      if (partner !== undefined) countedReviewLegs.add(row.id);
    }
    // Browsing normally leaves transfer records to their dedicated screen.
    // A row on a hidden (archived) account stays in this list and in the
    // hidden count below, as it does everywhere else; only rows that belong to
    // a live account or already count in totals move to Transfers.
    if (separateTransfers && options.separateTransferIds?.has(row.id) && (counts || options.live.has(row.accountId))) {
      if (partner === undefined || !countedLegs.has(partner)) separatedTransfers.count++;
      if (partner !== undefined) countedLegs.add(row.id);
      if (row.type === 'income') separatedTransfers.incomeFils += part;
      else separatedTransfers.expenseFils += part;
      continue;
    }
    filtered.push(row);
    if (!counts) {
      if (!options.live.has(row.accountId)) hidden++;
      else if (isMoneyMovementOnly(row)) {
        movements++;
        const kind = movementKindOf(row);
        movementKind = movementKind === undefined || movementKind === kind ? kind : 'mixed';
      }
      else transfers++;
    }
    if (filters.sort !== 'largest') {
      let day = byDay.get(row.date);
      if (!day) { day = { date: row.date, totalFils: 0, data: [] }; byDay.set(row.date, day); }
      day.data.push(row); day.totalFils += contribution;
    }
  }
  const result = { filtered, totalShown, excluded: { transfers, movements, hidden, ...(movementKind && movementKind !== 'mixed' ? { movementKind } : {}) }, separatedTransfers, days: [...byDay.values()] };
  index.remember(filters, options, result);
  return result;
}
