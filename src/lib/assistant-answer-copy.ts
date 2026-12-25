/**
 * The sentences of an Ask Wafra answer. `wafra-assistant.ts` does every
 * calculation and passes finished values in: money already formatted, counts and
 * recorded names. English and Arabic keep identical keys.
 *
 * Names and signed amounts inside an Arabic sentence sit in their own bidi
 * isolate, so a Latin shop name or a minus sign never reorders the words around it.
 */
import { arabicCategoryName, arabicCategoryWord, arabicDate, isolateName } from '@/lib/assistant-copy';
import type { AssistantPattern } from '@/lib/assistant-patterns';
import { assistantScreenCopy } from '@/lib/assistant-screen-copy';
import { regionalMonth } from '@/lib/date-time-locale';
import { structuralTitleLabel } from '@/lib/i18n';
import type { Period } from '@/lib/period';
import { arabicCount } from '@/lib/settings-copy';

/** A reporting period as a heading shows it, and as a sentence says it. */
export interface AnswerScope { label: string; within: string }
type AccountKind = 'all' | 'bank' | 'card' | 'credit-card' | 'debit-card';
type PatternTool = 'recurring-changes' | 'unusual-charges' | 'possible-duplicates';
interface CardCounts { total: number; settled: number; unsettled: number; unknown: number }
/** `remaining` is null once nothing is left to pay. */
interface CardStatement { card: string; statement: string; total: string; paid: string; remaining: string | null }
interface Comparison {
  money: string; scope: AnswerScope; previous: AnswerScope | null;
  /** Null when there is no earlier spending to compare with. */
  percent: number | null; delta: number;
  category?: { name: string; change: string }; merchant?: { name: string; change: string };
  purchases: number; purchaseDelta: number;
  largest?: { money: string; title: string };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const EN_ACCOUNTS: Record<AccountKind, string> = {
  all: 'account', bank: 'bank account', card: 'card', 'credit-card': 'credit card', 'debit-card': 'debit card',
};
const EN_RANKED = { all: 'account/card', bank: 'account', card: 'card' };
const enMonth = (month: string | null) => (month ? ` for ${month}` : '');

const en = {
  // Shared pieces
  scope: (_period: Period, label: string, soFar: boolean): AnswerScope => {
    const text = soFar ? `${label} so far` : label;
    return { label: text, within: text };
  },
  /** A stored title. English shows it as recorded. */
  title: (stored: string): string => stored,
  month: (_key: string, english: string): string => english,
  date: (_iso: string, english: string): string => english,
  signed: (up: boolean, amount: string): string => `${up ? '+' : '−'}${amount}`,
  clarification: (text: string): string => text,
  unassigned: 'Unassigned',
  unknownAccount: 'Unknown account',
  clarifyTitle: 'Let’s clarify that',
  noSpending: 'No recorded spending',
  transactionsMeta: (count: number, scope: AnswerScope) => `${plural(count, 'transaction')} · ${scope.label}`,
  noSpendingYet: (scope: AnswerScope) => `I do not see any spending in ${scope.label} yet.`,

  // Help
  helpTitle: 'What you can ask',
  helpBody: 'Ask Wafra about spending, income, merchants, categories, accounts/cards, card and bill status, historical monthly baselines, subscriptions, upcoming payments, cash outflow, period comparisons, daily averages, largest purchases, or a month forecast.',

  // Accounts and cards on record
  inventoryTitle: (kind: AccountKind, count: number, bank?: string) => {
    const noun = `${EN_ACCOUNTS[kind]}${count === 1 ? '' : 's'}`;
    return bank ? `${bank} ${noun}` : `Recorded ${noun}`;
  },
  inventoryHeadline: (kind: AccountKind, count: number) => plural(count, EN_ACCOUNTS[kind]),
  inventoryBody: (kind: AccountKind, count: number, bank?: string) => {
    const noun = `${bank ? `${bank} ` : ''}${EN_ACCOUNTS[kind]}`;
    return count ? `I found ${count} recorded ${noun}${count === 1 ? '' : 's'} in Wafra.` : `I do not see any recorded ${noun}s in Wafra.`;
  },
  aCard: 'Card',
  anAccount: 'Account',

  // How the credit cards stand together
  cardsTitle: 'Credit card status',
  cardsNone: 'No recorded credit cards',
  cardsNoneBody: 'I do not see any active recorded credit cards in Wafra.',
  cardsLatest: 'Latest recorded statements',
  cardsHeadline: ({ total, settled, unsettled, unknown }: CardCounts) => {
    if (settled === total) return total === 1 ? 'Settled' : `All ${total} settled`;
    return unknown ? `${settled} settled · ${unsettled} due · ${unknown} unconfirmed` : `${unsettled} of ${total} still due`;
  },
  cardsBody: ({ total, settled, unsettled, unknown }: CardCounts, month: string | null) => {
    if (settled === total) return total === 1
      ? `Your recorded credit-card statement${enMonth(month)} is settled based on Wafra's recorded statement total and matched payments.`
      : `All ${total} recorded credit-card statements${enMonth(month)} are settled based on Wafra's recorded statement totals and matched payments.`;
    return `Across ${total} recorded credit card${total === 1 ? '' : 's'}${enMonth(month)}, ${settled} ${settled === 1 ? 'is' : 'are'} settled, ${unsettled} ${unsettled === 1 ? 'still has' : 'still have'} an amount due${unknown ? `, and ${unknown} ${unknown === 1 ? 'does' : 'do'} not have a recorded statement total to confirm` : ''}.`;
  },
  noStatement: 'No statement recorded',
  settled: 'Settled',
  remaining: (money: string) => `${money} remaining`,

  // One card statement
  cardMissing: 'I cannot find that recorded credit card anymore. Choose a card from Accounts.',
  statement: (month: string | null) => (month ? `statement due in ${month}` : 'latest statement'),
  bankOutstanding: 'Latest bank outstanding',
  cardStatus: 'Card status',
  cardUnconfirmed: 'Can’t confirm settlement',
  cardUnconfirmedMeta: (card: string, month: string | null) => (month ? `${card} · ${month}` : card),
  cardUnconfirmedBody: (card: string, month: string | null, bankFigure: boolean) =>
    `I do not have a recorded statement total for ${card}${enMonth(month)}, so I cannot confirm whether it is settled.${bankFigure ? ' I do have a bank-reported outstanding snapshot, but that is not the same as a statement settlement.' : ''}`,
  statementTotal: 'Statement total',
  recordedPaid: 'Recorded paid',
  remainingLabel: 'Remaining',
  dueDate: 'Due date',
  latestMatchedPayment: 'Latest matched payment',
  recordedPaymentDate: 'Recorded payment date',
  matchedCardPayments: 'Matched card payments',
  cardPaidDateTitle: 'Card payment timing',
  paidDateUnavailable: 'Payment date unavailable',
  cardPaidDateMeta: ({ card, remaining }: CardStatement) => `${card} · ${remaining === null ? 'statement settled' : `${remaining} remaining`}`,
  cardPaidDateBody: ({ card, statement, remaining }: CardStatement, date: string | null, matched: boolean) => date === null
    ? `I do not have a dated payment transaction matched to ${card}'s ${statement}.`
    : `${matched ? `The latest payment Wafra matched to ${card}'s ${statement}` : `Wafra's recorded payment date for ${card}'s ${statement}`} is ${date}. ${remaining === null ? 'The recorded statement is settled.' : `${remaining} is still remaining.`}`,
  cardPayments: 'Card payments',
  cardPaymentsMeta: ({ card, statement }: CardStatement, count: number) => `${card} · ${plural(count, 'matched payment')} · ${statement}`,
  cardPaymentsBody: ({ card, statement, total, paid, remaining }: CardStatement) =>
    `Wafra has ${paid} recorded against ${card}'s ${statement} of ${total}.${remaining === null ? ' The statement is settled.' : ` ${remaining} remains.`}`,
  cardBalanceDue: 'Card balance due',
  cardStatusMeta: ({ card, total, paid }: CardStatement, due: string) => `${card} · ${paid} recorded paid of ${total} · due ${due}`,
  cardStatusBody: ({ card, statement, total, paid, remaining }: CardStatement) => remaining === null
    ? `${card}'s ${statement} is settled. Wafra records enough payment against the ${total} statement to bring its remaining amount to zero.`
    : `${card}'s ${statement} is not fully settled. Wafra has ${paid} recorded paid against ${total}, leaving ${remaining} due.`,

  // One bill
  billMissing: 'I cannot find that bill reminder anymore. Choose a bill from Bills.',
  billStatus: 'Bill status',
  billNotDue: 'Not due this month',
  billNotDueBody: (bill: string) => `${bill} is not scheduled in the current Wafra month.`,
  expectedAmount: 'Expected amount',
  billPaidDateTitle: 'Bill payment timing',
  paidThisMonth: 'Paid this month',
  noPaidStatus: 'No paid status recorded',
  billPaidDateBody: (bill: string, paid: boolean, matched: boolean) => (paid
    ? `${bill} is marked paid for the current Wafra month${matched ? ' from a matching recorded transaction' : ''}, but this reminder does not store an exact payment date.`
    : `${bill} is not marked paid for the current Wafra month.`),
  paid: 'Paid',
  amountDue: (money: string) => `${money} due`,
  billMeta: (bill: string, due: string) => `${bill} · due ${due}`,
  billBody: (bill: string, due: string | null, matched: boolean) => (due === null
    ? `${bill} is marked paid for the current Wafra month${matched ? ' from a matching recorded transaction' : ''}.`
    : `${bill} is not marked paid for the current Wafra month. ${due} is still due.`),

  // What the records cover
  historyTitle: 'Recorded history',
  historyBody: (records: number, scope: AnswerScope, accounts: number, available: number) =>
    `${records} recorded transaction${records === 1 ? ' matches' : 's match'} this view in ${scope.label}, across ${plural(accounts, 'account')} represented out of ${available} available. This describes the records available to Wafra, not complete financial coverage.`,
  noAccountNote: (records: number) => `${records} record${records === 1 ? ' has' : 's have'} no assigned account.`,
  importNote: (status?: string): string => (status === 'complete'
    ? 'The last inbox import finished. This does not confirm that all financial activity is recorded.'
    : status === 'running' ? 'An inbox import is running; recorded totals may change as it continues.'
      : status === 'paused' ? 'An inbox import is paused; more records may remain to import.'
        : status === 'failed' ? 'The last inbox import did not finish; additional records may be unavailable.'
          : 'There is no completed inbox import status available for this view.'),
  datesNote: 'Recorded dates show observed activity. Days without transactions do not prove missing imports.',
  noEarlierNote: 'No earlier spending records match the comparison. A zero recorded baseline cannot establish a complete spending change.',

  // Things worth a second look
  reviewTitle: 'Things to review',
  reviewBody: (count: number, scope: AnswerScope, duplicates: number, unusual: number, changes: number) => (count
    ? `I found ${plural(count, 'recorded pattern')} worth reviewing in ${scope.label}: ${plural(duplicates, 'possible duplicate group')}, ${plural(unusual, 'unusual purchase')}, and ${plural(changes, 'recurring charge change')}. These are conservative signals, not proof that anything is wrong.`
    : `I did not find a duplicate, unusual-purchase, or recurring-change candidate that met the conservative checks in ${scope.label}. That does not confirm every charge was expected or that the recorded history is complete.`),
  reviewNote: 'Combined review checks duplicates, unusually large same-merchant charges, and recurring amount changes only when enough comparable history exists.',
  reviewExcludedNote: 'Split receipts and charges with conversion metadata may be excluded from pattern checks.',
  patternsTitle: (tool: PatternTool): string => (tool === 'recurring-changes' ? 'Recurring charge changes'
    : tool === 'unusual-charges' ? 'Unusual purchases' : 'Possible duplicate charges'),
  patternsBody: (tool: PatternTool, count: number, scope: AnswerScope) => (count
    ? `Showing ${plural(count, 'recent candidate')} in ${scope.label}. ${tool === 'possible-duplicates' ? 'Review the original records before deciding whether charges are duplicates.' : 'These patterns compare recorded charges; they do not establish fraud or a merchant price change.'}`
    : `No ${tool === 'possible-duplicates' ? 'possible duplicate' : tool === 'unusual-charges' ? 'unusual purchase' : 'recurring change'} candidates met the checks in ${scope.label}. This does not confirm that every charge was expected or that the imported history is complete.`),
  patternsLimitNote: 'This view shows up to 3 recent candidates; additional candidates may not be shown.',
  patternsWholeNote: 'Pattern checks use comparable whole charges. Split receipts and charges with currency conversion metadata are excluded.',
  convertedNote: (count: number) => `${plural(count, 'charge')} excluded because of currency conversion metadata.`,
  splitNote: (count: number) => `${plural(count, 'split receipt')} excluded.`,
  patternsNoneNote: 'No candidate met the conservative checks. Missing candidates can reflect insufficient comparable earlier history.',
  reviewFindingTitle: (kind: AssistantPattern['kind'], title: string) =>
    `${kind === 'possible-duplicate' ? 'Possible duplicate' : kind === 'unusual-charge' ? 'Unusual purchase' : 'Recurring change'} · ${title}`,
  patternBody: (pattern: AssistantPattern, count: number, amount: string, baseline: string, earlier: number) => (pattern.kind === 'possible-duplicate'
    ? `${count} similar recorded charges are candidates for review. ${pattern.reason} They may be separate purchases; no transaction has been changed.`
    : `${amount} recorded, compared with an earlier median of ${baseline} from ${plural(earlier, 'charge')}. ${pattern.reason}`),

  // Subscriptions and upcoming payments
  subscriptionsTitle: 'Subscriptions',
  subscriptionsBody: (count: number, monthly: string) => (count
    ? `I found ${plural(count, 'active subscription')}, about ${monthly} per month.`
    : 'I do not see any active subscriptions yet.'),
  subscriptionsNote: 'These are estimates from recurring recorded charges; actual renewals may differ.',
  upcomingTitle: 'Upcoming payments',
  upcomingBody: (count: number, days: number, money: string) => (count
    ? `You have ${plural(count, 'payment')} due within ${plural(days, 'day')}, totaling ${money}.`
    : `I do not see any payments due within the next ${plural(days, 'day')}.`),
  upcomingLabel: (title: string, daysLeft: number) =>
    `${title} · ${daysLeft < 0 ? `${Math.abs(daysLeft)}d late` : daysLeft === 0 ? 'today' : `in ${daysLeft}d`}`,
  upcomingNote: 'Includes recorded bills and predicted recurring charges; amounts or dates may change.',

  // Spending and income
  spendingTitle: 'Spending',
  spentBody: (money: string, scope: AnswerScope, count: number) => `In ${scope.label}, you spent ${money} across ${plural(count, 'transaction')}.`,
  noSpendingBody: (scope: AnswerScope) => `No recorded spending in ${scope.label}.`,
  topCategory: 'Top category',
  averageTransaction: 'Average transaction',
  incomeTitle: 'Income',
  incomeBody: (money: string, scope: AnswerScope, count: number) => `In ${scope.label}, you received ${money} across ${plural(count, 'income transaction')}.`,
  noIncome: 'No recorded income',
  noIncomeBody: (scope: AnswerScope) => `No recorded income in ${scope.label}.`,
  categoryBody: (money: string, _id: string, label: string, scope: AnswerScope, count: number) =>
    `In ${scope.label}, you spent ${money} across ${plural(count, 'transaction')} in ${label}.`,
  noCategoryBody: (_id: string, label: string, scope: AnswerScope) => `No recorded ${label.toLowerCase()} spending in ${scope.label}.`,
  merchantBody: (money: string, merchant: string, scope: AnswerScope, count: number) =>
    `In ${scope.label}, you spent ${money} at ${merchant} across ${plural(count, 'transaction')}.`,
  noTransactions: 'No recorded transactions',
  noMerchantBody: (merchant: string, scope: AnswerScope) => `No recorded ${merchant} transactions in ${scope.label}.`,
  averagePurchase: 'Average purchase',
  largestPurchase: 'Largest purchase',

  // Two periods
  compareTitle: 'Spending change',
  compareBody: ({ money, scope, previous, percent, delta, category, merchant, purchases, purchaseDelta, largest }: Comparison) => {
    if (percent === null) return `You spent ${money} in ${scope.label}. I do not have enough earlier spending to make a reliable comparison.`;
    const drivers = [category && `${category.name} was the biggest category driver (${category.change})`,
      merchant && `${merchant.name} was the biggest merchant driver (${merchant.change})`].filter(Boolean).join('; ');
    const counts = `There ${purchases === 1 ? 'was' : 'were'} ${plural(purchases, 'purchase')}${purchaseDelta === 0 ? ' in both periods'
      : `, ${Math.abs(purchaseDelta)} ${purchaseDelta > 0 ? 'more' : 'fewer'} than before`}.`;
    return `You spent ${money} in ${scope.label}, ${percent}% ${delta >= 0 ? 'more' : 'less'} than ${previous?.label}. ${drivers ? `${drivers}. ` : ''}${counts}${largest ? ` The largest recorded purchase was ${largest.money} at ${largest.title}.` : ''} Category and merchant drivers are two views of the same spending, so they should not be added together.`;
  },
  previousPeriod: 'Previous period',
  purchaseCountChange: 'Purchase count change',
  topMerchantDriver: 'Top merchant driver',
  largestCurrentPurchase: 'Largest current purchase',
  namedAmount: (title: string, amount: string) => `${title} · ${amount}`,
  categoryChange: (_id: string, label: string) => `${label} change`,
  driverTitle: (dimension: 'category' | 'merchant', name: string) => `${name} · ${dimension}`,
  driverBody: (now: string, nowCount: number, before: string, beforeCount: number, delta: number, difference: string) => (beforeCount === 0
    ? `${now} across ${plural(nowCount, 'purchase')}, with none recorded in the earlier period.`
    : nowCount === 0
      ? `None recorded this period, after ${before} across ${plural(beforeCount, 'purchase')} in the earlier period.`
      : `${now} across ${plural(nowCount, 'purchase')}, compared with ${before} across ${beforeCount}. ${difference} ${delta >= 0 ? 'higher' : 'lower'} in recorded spending.`),
  exploreQuestion: (name: string) => `Explore ${name}`,

  // Recorded months
  baselineTitle: 'Spending history',
  baselineNone: 'I do not have recorded spending history for that scope yet.',
  highestTitle: 'Highest recorded month',
  highestBody: (selected: boolean, scope: AnswerScope, scopeMoney: string, month: string, money: string, months: number, _narrowed: boolean) => (selected
    ? `Yes. ${scope.label} is the highest recorded monthly spending for this scope at ${money} across ${plural(months, 'month')} with recorded spending. Months with no recorded transactions are not treated as zero.`
    : `No. ${scope.label} recorded ${scopeMoney}. ${month} is the highest recorded month at ${money} across ${plural(months, 'month')} with recorded spending.`),
  highestMonth: 'Highest month',
  currentSelection: 'Current selection',
  typicalTitle: 'Typical recorded month',
  typicalTooFew: (months: number) => `I only have ${plural(months, 'earlier month')} with recorded spending for this scope. I need at least 3 earlier recorded months before calling a monthly level typical.`,
  typicalBody: (months: number, typical: string, money: string, delta: number, difference: string) =>
    `The median across the ${months} most recent earlier months with recorded spending is ${typical}. Your selected period is ${money}, ${difference} ${delta >= 0 ? 'above' : 'below'} that recorded median. Months with no recorded transactions are excluded rather than assumed to be zero.`,
  monthlyMedian: 'Recorded monthly median',
  selectedPeriod: 'Selected period',
  closestTitle: 'Closest earlier month',
  closestNone: 'I do not have an earlier recorded month for that scope to compare with this amount.',
  similarTitle: 'Last similar month',
  similarBody: (month: string, then: string, now: string) =>
    `${month} is the most recent earlier recorded month within 10% of this amount: ${then} versus ${now} now.`,
  similarNoneTitle: 'No similar earlier month',
  similarNoneBody: (now: string, month: string, then: string) =>
    `I do not see an earlier recorded month within 10% of ${now}. The closest recorded month was ${month} at ${then}, so I am not calling it the last time you spent this much.`,
  closestRecorded: 'Closest recorded month',
  closestBody: (month: string, then: string, now: string) =>
    `${month} is the earlier recorded month closest to your selected period: ${then} versus ${now} now. This is the nearest recorded monthly total, not a claim that the histories are complete.`,

  // Rankings
  accountsTitle: (kind: 'all' | 'bank' | 'card', _metric: 'amount' | 'count') => `Top ${EN_RANKED[kind]}s`,
  accountsBody: (name: string, metric: 'amount' | 'count', money: string, count: number, scope: AnswerScope) => (metric === 'count'
    ? `${name} was used for the most recorded purchases in ${scope.label}: ${plural(count, 'transaction')}, totaling ${money}.`
    : `${name} has the most recorded spending in ${scope.label} at ${money}.`),
  accountsNone: (kind: 'all' | 'bank' | 'card', scope: AnswerScope) => `I do not see recorded spending on matching ${EN_RANKED[kind]}s in ${scope.label}.`,
  countedAmount: (count: number, money: string) => `${count} · ${money}`,
  accountComparison: 'Account comparison',
  accountComparisonBody: (left: string, leftMoney: string, right: string, rightMoney: string, higher: string | null, difference: string, scope: AnswerScope) =>
    `${left} recorded ${leftMoney} of spending in ${scope.label}; ${right} recorded ${rightMoney}. ${higher === null ? 'They are equal in this view.' : `${higher} is higher by ${difference}.`}`,
  merchantsTitle: 'Top merchants',
  merchantsBody: (merchant: string, money: string, scope: AnswerScope) => `${merchant} is your biggest merchant in ${scope.label} at ${money}.`,
  categoriesTitle: 'Top categories',
  categoriesBody: (label: string, money: string, scope: AnswerScope) => `${label} is your biggest spending category in ${scope.label} at ${money}.`,
  largestTitle: 'Largest purchases',
  largestBody: (merchant: string, money: string, scope: AnswerScope) => `Your largest purchase in ${scope.label} was ${money} at ${merchant}.`,

  // Averages, net, cash out, forecast
  dailyAverageTitle: 'Daily average',
  dailyAverageBody: (money: string, scope: AnswerScope, days: number) => `In ${scope.label}, you averaged ${money} of spending per day across ${plural(days, 'day')}.`,
  totalSpending: 'Total spending',
  daysCounted: 'Days counted',
  netTitle: 'Income minus spending',
  netBody: (net: number, difference: string, scope: AnswerScope) => (net >= 0
    ? `In ${scope.label}, income was ${difference} higher than spending.`
    : `In ${scope.label}, spending was ${difference} higher than income.`),
  difference: 'Difference',
  cashOutTitle: 'Cash out',
  cashOutBody: (money: string, scope: AnswerScope) => `${money} actually left your accounts in ${scope.label}.`,
  cardRepayments: 'Card repayments',
  otherOutflow: 'Other account outflow',
  forecastTitle: 'Month forecast',
  forecastBody: (month: string, projected: string) =>
    `If the everyday spending pace continues, estimated spending for ${month} is about ${projected}. This counts paid fixed costs once. Missing transactions or one-off purchases can change this estimate.`,
  noForecastBody: (spent: string, scope: AnswerScope, currentMonth: boolean) =>
    `Recorded spending in ${scope.label} is ${spent}. ${currentMonth ? 'The recorded dates do not provide enough recent coverage for a useful pace estimate.' : 'A pace estimate is available only for the current reporting month.'}`,
  spentSoFar: 'Spent so far',
  projectedTotal: 'Projected total',

  // The transactions behind an answer
  chargesToReview: 'Charges to review',
  recordedCharge: 'Recorded charge',
  earlierCharges: 'Earlier charges used for the median',
  currentContributions: 'Current contributions',
  earlierContributions: 'Earlier contributions',
  firstPeriod: 'First period',
  comparisonPeriod: 'Comparison period',
  largestShown: 'Largest purchases shown',
  spendingInMonth: (month: string) => `Recorded spending in ${month}`,
  baselineMonths: 'Recorded months used for baseline',
  rankedSpending: (by: 'accounts' | 'merchants' | 'categories') => `All spending used to rank ${by}`,
};

type AssistantAnswerCopy = typeof en;

type Forms = readonly [one: string, two: string, few: string, many: string, hundreds?: string];
/** 1, 2, 3–10, 11–99 and round hundreds each take their own form; the last two are often the same word. */
const counted = (n: number, [one, two, few, many, hundreds = many]: Forms) => arabicCount(n, { one, two, few, many, hundreds });
/** After عبر ("across"), which is why the dual ends in ين. */
const across = (n: number) => `عبر ${counted(n, ['عملية واحدة', 'عمليتين', 'عمليات', 'عملية'])}`;
const purchases = (n: number) => `عبر ${counted(n, ['عملية شراء واحدة', 'عمليتي شراء', 'عمليات شراء', 'عملية شراء'])}`;
const transactions = (n: number) => (n === 0 ? 'لا عمليات' : counted(n, ['عملية واحدة', 'عمليتان', 'عمليات', 'عملية']));
const days = (n: number) => counted(n, ['يوم واحد', 'يومين', 'أيام', 'يوماً', 'يوم']);
const earlierCharges = (n: number) => counted(n, ['خصم سابق واحد', 'خصمين سابقين', 'خصومات سابقة', 'خصماً سابقاً', 'خصم سابق']);

const AR_ACCOUNTS: Record<AccountKind, { count: Forms; some: string; all: string }> = {
  all: { count: ['حساب واحد', 'حسابان', 'حسابات', 'حساباً', 'حساب'], some: 'حسابات', all: 'الحسابات' },
  bank: { count: ['حساب بنكي واحد', 'حسابان بنكيان', 'حسابات بنكية', 'حساباً بنكياً', 'حساب بنكي'], some: 'حسابات بنكية', all: 'الحسابات البنكية' },
  card: { count: ['بطاقة واحدة', 'بطاقتان', 'بطاقات', 'بطاقة'], some: 'بطاقات', all: 'البطاقات' },
  'credit-card': { count: ['بطاقة ائتمان واحدة', 'بطاقتا ائتمان', 'بطاقات ائتمان', 'بطاقة ائتمان'], some: 'بطاقات ائتمان', all: 'بطاقات الائتمان' },
  'debit-card': { count: ['بطاقة خصم واحدة', 'بطاقتا خصم', 'بطاقات خصم', 'بطاقة خصم'], some: 'بطاقات خصم', all: 'بطاقات الخصم' },
};
const AR_RANKED = { all: 'الحسابات والبطاقات', bank: 'الحسابات البنكية', card: 'البطاقات' };
const atBank = (bank?: string) => (bank ? ` لدى ${isolateName(bank)}` : '');
const arMonth = (month: string | null) => (month ? ` لشهر ${month}` : '');

const UNKNOWN_NAME = 'جهة غير معروفة';
const titleAr = (stored: string): string => (/^(?:unknown(?: merchant)?)?$/i.test(stored.trim()) ? UNKNOWN_NAME : structuralTitleLabel(stored, 'ar'));
/** A stored title inside a sentence: a shop keeps its own direction, a title Wafra wrote is quoted. */
const named = (stored: string): string => {
  const shown = titleAr(stored);
  return shown === stored ? isolateName(stored) : shown === UNKNOWN_NAME ? shown : `«${shown}»`;
};
/** "At the shop"; a title such as "ATM withdrawal" is not a place, so it reads "in" instead. */
const at = (stored: string): string => {
  const shown = titleAr(stored);
  return `${shown === stored || shown === UNKNOWN_NAME ? 'لدى' : 'في'} ${named(stored)}`;
};
/** "The card Visa", without the word twice for a card already named "بطاقة الراتب". */
const kindOf = (noun: string, name: string): string => `${noun} ${isolateName(name.trim().replace(new RegExp(`^${noun}\\s+`), ''))}`;
const ofCard = (name: string) => `ل${kindOf('بطاقة', name)}`;
const billAr = (name: string) => kindOf('فاتورة', titleAr(name));

const ar: AssistantAnswerCopy = {
  scope: (period, label, soFar) => {
    const [from, to] = label.split(' – ');
    const within = to ? `من ${from} إلى ${to}` : period.mode === 'year' ? `في عام ${label}` : `في ${label}`;
    const suffix = soFar ? ' حتى الآن' : '';
    return { label: `${label}${suffix}`, within: `${within}${suffix}` };
  },
  title: titleAr,
  month: (key) => regionalMonth(key, 'ar', false),
  date: arabicDate,
  signed: (up, amount) => `\u2066${up ? '+' : '−'}${amount}\u2069`,
  clarification: (text) => clarificationAr(text),
  unassigned: 'غير محدد',
  unknownAccount: 'حساب غير معروف',
  clarifyTitle: 'نحتاج إلى توضيح',
  noSpending: 'لا إنفاق مسجّل',
  transactionsMeta: (count, scope) => `${transactions(count)} · ${scope.label}`,
  noSpendingYet: (scope) => `لا إنفاق مسجّل ${scope.within} بعد.`,

  helpTitle: 'ما يمكنك السؤال عنه',
  helpBody: 'اسأل وفرة عن الإنفاق والدخل والتجار والفئات والحسابات والبطاقات، وحالة البطاقات والفواتير، والاشتراكات والدفعات القادمة، ومقارنة الفترات والمتوسط اليومي وأكبر المشتريات وتوقع الشهر.',

  inventoryTitle: (kind, _count, bank) => `${AR_ACCOUNTS[kind].all}${bank ? atBank(bank) : ' المسجّلة'}`,
  inventoryHeadline: (kind, count) => (count ? counted(count, AR_ACCOUNTS[kind].count) : `لا ${AR_ACCOUNTS[kind].some}`),
  inventoryBody: (kind, count, bank) => (count
    ? `لديك في وفرة ${counted(count, AR_ACCOUNTS[kind].count)}${atBank(bank)}.`
    : `لا توجد في وفرة ${AR_ACCOUNTS[kind].some} مسجّلة${atBank(bank)}.`),
  aCard: 'بطاقة',
  anAccount: 'حساب',

  cardsTitle: 'حالة بطاقات الائتمان',
  cardsNone: 'لا بطاقات ائتمان مسجّلة',
  cardsNoneBody: 'لا توجد في وفرة بطاقات ائتمان نشطة مسجّلة.',
  cardsLatest: 'أحدث الكشوف المسجّلة',
  cardsHeadline: ({ total, settled, unsettled, unknown }) => {
    if (settled === total) return total === 1 ? 'مسدّدة' : total === 2 ? 'البطاقتان مسدّدتان' : `كل البطاقات مسدّدة (${total})`;
    return unknown ? `مسدّدة: ${settled} · غير مسدّدة: ${unsettled} · غير مؤكدة: ${unknown}` : `غير مسدّدة: ${unsettled} من ${total}`;
  },
  cardsBody: ({ total, settled, unsettled, unknown }, month) => {
    if (settled === total) return total === 1
      ? `لديك كشف مسجّل واحد لبطاقة ائتمان${arMonth(month)}، وهو مسدّد بحسب المبلغ المسجّل والدفعات المطابقة.`
      : `لديك ${counted(total, ['', 'كشفان مسجّلان', 'كشوف مسجّلة', 'كشفاً مسجّلاً', 'كشف مسجّل'])} لبطاقات الائتمان${arMonth(month)}، ${total === 2 ? 'وكلاهما مسدّد' : 'وكلها مسدّدة'} بحسب المبالغ المسجّلة والدفعات المطابقة.`;
    if (total === 1) return `لديك بطاقة ائتمان واحدة مسجّلة، ${unknown
      ? `ولا يوجد لها كشف مسجّل${arMonth(month)} يؤكد حالتها.` : `وما زال عليها مبلغ مستحق${arMonth(month)}.`}`;
    return `من أصل ${counted(total, ['', 'بطاقتي ائتمان مسجّلتين', 'بطاقات ائتمان مسجّلة', 'بطاقة ائتمان مسجّلة'])}${arMonth(month)}: المسدّد منها ${settled}، وما عليه مبلغ مستحق ${unsettled}${unknown ? `، وما لا يوجد له كشف مسجّل ${unknown}` : ''}.`;
  },
  noStatement: 'لا كشف مسجّل',
  settled: 'مسدّدة',
  remaining: (money) => `المتبقي ${money}`,

  cardMissing: 'لم تعد بطاقة الائتمان تلك موجودة. اختر بطاقة من الحسابات.',
  statement: (month) => (month ? `الكشف المستحق في ${month}` : 'أحدث كشف'),
  bankOutstanding: 'آخر رصيد مستحق من البنك',
  cardStatus: 'حالة البطاقة',
  cardUnconfirmed: 'لا يمكن تأكيد السداد',
  cardUnconfirmedMeta: (card, month) => (month ? `${isolateName(card)} · ${month}` : card),
  cardUnconfirmedBody: (card, month, bankFigure) =>
    `لا يوجد كشف مسجّل ${ofCard(card)}${arMonth(month)}، لذلك لا يمكن تأكيد سدادها.${bankFigure ? ' هناك رصيد مستحق أبلغ عنه البنك، لكنه لا يعني أن الكشف مسدّد.' : ''}`,
  statementTotal: 'إجمالي الكشف',
  recordedPaid: 'المدفوع المسجّل',
  remainingLabel: 'المتبقي',
  dueDate: 'تاريخ الاستحقاق',
  latestMatchedPayment: 'آخر دفعة مطابقة',
  recordedPaymentDate: 'تاريخ الدفع المسجّل',
  matchedCardPayments: 'دفعات البطاقة المطابقة',
  cardPaidDateTitle: 'تاريخ سداد البطاقة',
  paidDateUnavailable: 'تاريخ الدفع غير متاح',
  cardPaidDateMeta: ({ card, remaining }) => `${isolateName(card)} · ${remaining === null ? 'الكشف مسدّد' : `المتبقي ${remaining}`}`,
  cardPaidDateBody: ({ card, statement, remaining }, date, matched) => (date === null
    ? `لا توجد عملية دفع بتاريخ معروف تطابق ${statement} ${ofCard(card)}.`
    : `${matched ? `آخر دفعة تطابق ${statement} ${ofCard(card)} كانت في ${date}.` : `سُجّل سداد ${statement} ${ofCard(card)} بتاريخ ${date}.`} ${remaining === null ? 'الكشف المسجّل مسدّد.' : `المتبقي حتى الآن ${remaining}.`}`),
  cardPayments: 'دفعات البطاقة',
  cardPaymentsMeta: ({ card, statement }, count) =>
    `${isolateName(card)} · ${count ? counted(count, ['دفعة مطابقة واحدة', 'دفعتان مطابقتان', 'دفعات مطابقة', 'دفعة مطابقة']) : 'لا دفعات مطابقة'} · ${statement}`,
  cardPaymentsBody: ({ card, statement, total, paid, remaining }) =>
    `المدفوع المسجّل من ${statement} ${ofCard(card)} هو ${paid}، وإجمالي الكشف ${total}. ${remaining === null ? 'الكشف مسدّد.' : `المتبقي ${remaining}.`}`,
  cardBalanceDue: 'المستحق على البطاقة',
  cardStatusMeta: ({ card, total, paid }, due) => `${isolateName(card)} · المدفوع ${paid} من ${total} · يستحق في ${due}`,
  cardStatusBody: ({ card, statement, total, paid, remaining }) => (remaining === null
    ? `${statement} ${ofCard(card)} مسدّد. الدفعات المسجّلة تغطي كامل مبلغه ${total}.`
    : `${statement} ${ofCard(card)} غير مسدّد بالكامل. المدفوع المسجّل ${paid} من ${total}، والمتبقي ${remaining}.`),

  billMissing: 'لم يعد تذكير تلك الفاتورة موجوداً. اختر فاتورة من الفواتير.',
  billStatus: 'حالة الفاتورة',
  billNotDue: 'ليست مستحقة هذا الشهر',
  billNotDueBody: (bill) => `${billAr(bill)} ليس لها موعد في الشهر الحالي.`,
  expectedAmount: 'المبلغ المتوقع',
  billPaidDateTitle: 'تاريخ دفع الفاتورة',
  paidThisMonth: 'مدفوعة هذا الشهر',
  noPaidStatus: 'لم يُسجّل دفعها',
  billPaidDateBody: (bill, paid, matched) => (paid
    ? `${billAr(bill)} معلّمة كمدفوعة للشهر الحالي${matched ? ' بناءً على عملية مسجّلة مطابقة' : ''}، لكن التذكير لا يحفظ تاريخ الدفع بالتحديد.`
    : `${billAr(bill)} غير معلّمة كمدفوعة للشهر الحالي.`),
  paid: 'مدفوعة',
  amountDue: (money) => `المستحق ${money}`,
  billMeta: (bill, due) => `${named(bill)} · تستحق في ${due}`,
  billBody: (bill, due, matched) => (due === null
    ? `${billAr(bill)} معلّمة كمدفوعة للشهر الحالي${matched ? ' بناءً على عملية مسجّلة مطابقة' : ''}.`
    : `${billAr(bill)} غير معلّمة كمدفوعة للشهر الحالي. المبلغ المستحق ${due}.`),

  historyTitle: 'ما يغطيه سجلك',
  historyBody: (records, scope, accounts, available) => `${records
    ? `يضم سجلك ${counted(records, ['عملية مسجّلة واحدة', 'عمليتين مسجّلتين', 'عمليات مسجّلة', 'عملية مسجّلة'])} ${scope.within}، من ${counted(accounts, ['حساب واحد', 'حسابين', 'حسابات', 'حساباً', 'حساب'])} من أصل ${available}.`
    : `لا يضم سجلك أي عملية ${scope.within}.`} هذا ما سُجّل في وفرة، وليس تغطية كاملة لنشاطك المالي.`,
  noAccountNote: (records) => `${transactions(records)} بلا حساب محدد.`,
  importNote: (status) => (status === 'complete'
    ? 'اكتمل آخر استيراد من الرسائل. هذا لا يؤكد أن كل نشاطك المالي مسجّل.'
    : status === 'running' ? 'استيراد الرسائل جارٍ الآن، وقد تتغيّر المجاميع مع تقدّمه.'
      : status === 'paused' ? 'استيراد الرسائل متوقف مؤقتاً، وقد تبقى عمليات لم تُستورد.'
        : status === 'failed' ? 'لم يكتمل آخر استيراد من الرسائل، وقد تكون بعض العمليات غير متاحة.'
          : 'لا يوجد استيراد مكتمل للرسائل في هذا العرض.'),
  datesNote: 'تعكس التواريخ المسجّلة النشاط الظاهر فقط. الأيام بلا عمليات لا تعني وجود استيراد ناقص.',
  noEarlierNote: 'لا توجد عمليات إنفاق سابقة تطابق المقارنة. غيابها لا يكفي لحساب تغيّر كامل في الإنفاق.',

  reviewTitle: 'أمور تستحق المراجعة',
  reviewBody: (count, scope, duplicates, unusual, changes) => (count
    ? `هناك ${counted(count, ['أمر واحد يستحق المراجعة', 'أمران يستحقان المراجعة', 'أمور تستحق المراجعة', 'أمراً يستحق المراجعة', 'أمر يستحق المراجعة'])} ${scope.within}: التكرار المحتمل ${duplicates}، والمشتريات غير المعتادة ${unusual}، وتغيّرات الخصومات المتكررة ${changes}. هذه إشارات حذرة، ولا تعني بالضرورة وجود خطأ.`
    : `لم يظهر ${scope.within} تكرار محتمل ولا مشتريات غير معتادة ولا تغيّر في الخصومات المتكررة. هذا لا يؤكد أن كل خصم كان متوقعاً، ولا أن السجل مكتمل.`),
  reviewNote: 'تبحث المراجعة عن التكرار، والمبالغ الكبيرة غير المعتادة لدى التاجر نفسه، وتغيّر الخصومات المتكررة، عندما يكفي السجل للمقارنة.',
  reviewExcludedNote: 'قد تُستثنى من هذا الفحص المشتريات المقسّمة والخصومات المحوّلة من عملة أخرى.',
  patternsTitle: (tool) => (tool === 'recurring-changes' ? 'تغيّرات الخصومات المتكررة'
    : tool === 'unusual-charges' ? 'مشتريات غير معتادة' : 'خصومات قد تكون مكرّرة'),
  patternsBody: (tool, count, scope) => (count
    ? `تظهر ${counted(count, ['نتيجة حديثة واحدة', 'نتيجتان حديثتان', 'نتائج حديثة', 'نتيجة حديثة'])} ${scope.within}. ${tool === 'possible-duplicates' ? 'راجع العمليات الأصلية قبل أن تقرر إن كانت مكرّرة.' : 'تقارن هذه النتائج خصومات مسجّلة، ولا تثبت وجود احتيال أو تغيّر في سعر التاجر.'}`
    : `لم يظهر ${scope.within} ${tool === 'possible-duplicates' ? 'أي تكرار محتمل' : tool === 'unusual-charges' ? 'أي شراء غير معتاد' : 'أي تغيّر في خصم متكرر'}. هذا لا يؤكد أن كل خصم كان متوقعاً، ولا أن السجل المستورد مكتمل.`),
  patternsLimitNote: 'تُعرض هنا 3 نتائج حديثة كحد أقصى، وقد توجد نتائج أخرى لا تظهر.',
  patternsWholeNote: 'يقارن الفحص خصومات كاملة متشابهة، ويستثني المشتريات المقسّمة والخصومات المحوّلة من عملة أخرى.',
  convertedNote: (count) => `عدد الخصومات المستثناة بسبب تحويل العملة: ${count}.`,
  splitNote: (count) => `عدد المشتريات المقسّمة المستثناة: ${count}.`,
  patternsNoneNote: 'لم تظهر نتائج في هذا الفحص الحذر. قد يكون السبب أن السجل السابق لا يكفي للمقارنة.',
  reviewFindingTitle: (kind, title) =>
    `${kind === 'possible-duplicate' ? 'تكرار محتمل' : kind === 'unusual-charge' ? 'شراء غير معتاد' : 'تغيّر في خصم متكرر'} · ${named(title)}`,
  patternBody: (pattern, count, amount, baseline, earlier) => {
    if (pattern.kind === 'possible-duplicate') return `${counted(count, ['خصم واحد يستحق المراجعة', 'خصمان متشابهان يستحقان المراجعة', 'خصومات متشابهة تستحق المراجعة', 'خصماً متشابهاً يستحق المراجعة'])}. التاجر والحساب والمبلغ متطابقة، ${pattern.sameAlert
      ? 'والمصدر تنبيه البنك نفسه' : 'والفارق الزمني لا يزيد على دقيقتين'}. قد تكون مشتريات منفصلة، ولم يتغيّر أي شيء في سجلك.`;
    if (pattern.kind === 'unusual-charge') return `${amount}، أي ثلاثة أضعاف المعتاد أو أكثر: المعتاد ${baseline} في ${earlierCharges(earlier)} لدى التاجر نفسه ومن الحساب نفسه خلال 180 يوماً قبلها. قد يكون الشراء الأكبر متوقعاً، فراجع تفاصيله.`;
    const rhythm = pattern.cadence === 'weekly' ? ' بوتيرة أسبوعية' : pattern.cadence === 'yearly' ? ' بوتيرة سنوية' : pattern.cadence ? ' بوتيرة شهرية' : '';
    return `آخر خصم مسجّل ${pattern.direction === 'decrease' ? 'أقل' : 'أعلى'} من المعتاد: ${amount} مقابل ${baseline}، بحسب ${earlierCharges(earlier)}${rhythm}. المبلغ وحده لا يبيّن إن كان السعر أو الاستخدام أو الباقة قد تغيّر.`;
  },

  subscriptionsTitle: 'الاشتراكات',
  subscriptionsBody: (count, monthly) => (count
    ? `لديك ${counted(count, ['اشتراك نشط واحد', 'اشتراكان نشطان', 'اشتراكات نشطة', 'اشتراكاً نشطاً', 'اشتراك نشط'])}، بنحو ${monthly} شهرياً.`
    : 'لا توجد اشتراكات نشطة حتى الآن.'),
  subscriptionsNote: 'هذه تقديرات من الخصومات المتكررة المسجّلة، وقد تختلف عن التجديدات الفعلية.',
  upcomingTitle: 'الدفعات القادمة',
  upcomingBody: (count, within, money) => (count
    ? `لديك ${counted(count, ['دفعة مستحقة واحدة', 'دفعتان مستحقتان', 'دفعات مستحقة', 'دفعة مستحقة'])} خلال ${days(within)}، بمجموع ${money}.`
    : `لا دفعات مستحقة خلال ${days(within)} من الآن.`),
  upcomingLabel: (title, daysLeft) => {
    const when = assistantScreenCopy('ar');
    return `${named(title)} · ${daysLeft < 0 ? when.dueLate(-daysLeft) : daysLeft === 0 ? when.dueToday : when.dueIn(daysLeft)}`;
  },
  upcomingNote: 'يشمل ذلك الفواتير المسجّلة والخصومات المتكررة المتوقعة، وقد تتغيّر المبالغ أو التواريخ.',

  spendingTitle: 'الإنفاق',
  spentBody: (money, scope, count) => `أنفقت ${money} ${scope.within}، ${across(count)}.`,
  noSpendingBody: (scope) => `لا إنفاق مسجّل ${scope.within}.`,
  topCategory: 'أعلى فئة',
  averageTransaction: 'متوسط العملية',
  incomeTitle: 'الدخل',
  incomeBody: (money, scope, count) => `بلغ دخلك ${money} ${scope.within}، ${across(count)}.`,
  noIncome: 'لا دخل مسجّل',
  noIncomeBody: (scope) => `لا دخل مسجّل ${scope.within}.`,
  categoryBody: (money, id, label, scope, count) => `أنفقت ${money} على ${arabicCategoryWord(id, label)} ${scope.within}، ${across(count)}.`,
  noCategoryBody: (id, label, scope) => `لا إنفاق مسجّل على ${arabicCategoryWord(id, label)} ${scope.within}.`,
  merchantBody: (money, merchant, scope, count) => `أنفقت ${money} ${at(merchant)} ${scope.within}، ${across(count)}.`,
  noTransactions: 'لا عمليات مسجّلة',
  noMerchantBody: (merchant, scope) => `لا عمليات مسجّلة ${at(merchant)} ${scope.within}.`,
  averagePurchase: 'متوسط الشراء',
  largestPurchase: 'أكبر عملية شراء',

  compareTitle: 'تغيّر الإنفاق',
  compareBody: ({ money, scope, previous, percent, delta, category, merchant, purchases: count, purchaseDelta, largest }) => {
    if (percent === null) return `أنفقت ${money} ${scope.within}. لا يوجد إنفاق سابق كافٍ لمقارنة موثوقة.`;
    const change = percent === 0 ? `وهو ${delta === 0 ? '' : 'تقريباً '}المبلغ نفسه الذي أنفقته`
      : `${delta > 0 ? 'بزيادة' : 'بانخفاض'} ${percent}% عمّا أنفقته`;
    const drivers = [category && `الفئة الأكثر تأثيراً: ${isolateName(category.name)} (${category.change})`,
      merchant && `التاجر الأكثر تأثيراً: ${named(merchant.name)} (${merchant.change})`].filter(Boolean).join('؛ ');
    const counts = `عدد المشتريات ${count}${purchaseDelta === 0 ? ' في الفترتين'
      : `، ${purchaseDelta > 0 ? 'بزيادة' : 'بانخفاض'} ${Math.abs(purchaseDelta)} عن الفترة السابقة`}.`;
    return `أنفقت ${money} ${scope.within}، ${change} ${previous?.within}. ${drivers ? `${drivers}. ` : ''}${counts}${largest ? ` أكبر عملية شراء مسجّلة كانت ${largest.money} ${at(largest.title)}.` : ''} الفئات والتجار طريقتان لعرض الإنفاق نفسه، فلا تجمع أرقامهما معاً.`;
  },
  previousPeriod: 'الفترة السابقة',
  purchaseCountChange: 'تغيّر عدد المشتريات',
  topMerchantDriver: 'التاجر الأكثر تأثيراً',
  largestCurrentPurchase: 'أكبر عملية شراء حالياً',
  namedAmount: (title, amount) => `${named(title)} · ${amount}`,
  categoryChange: (id, label) => `التغيّر في ${arabicCategoryWord(id, label)}`,
  driverTitle: (dimension, name) => `${named(name)} · ${dimension === 'category' ? 'فئة' : 'تاجر'}`,
  driverBody: (now, nowCount, before, beforeCount, delta, difference) => (beforeCount === 0
    ? `${now} ${purchases(nowCount)}، ولا شيء مسجّل في الفترة السابقة.`
    : nowCount === 0
      ? `لا شيء مسجّل في هذه الفترة، بعد ${before} ${purchases(beforeCount)} في الفترة السابقة.`
      : `${now} ${purchases(nowCount)}، مقابل ${before} ${purchases(beforeCount)}. ${delta >= 0 ? 'زاد' : 'انخفض'} الإنفاق المسجّل بمقدار ${difference}.`),
  exploreQuestion: (name) => `تعمّق في ${named(name)}`,

  baselineTitle: 'سجل الإنفاق',
  baselineNone: 'لا يوجد إنفاق مسجّل ضمن هذا النطاق بعد.',
  highestTitle: 'أعلى شهر مسجّل',
  highestBody: (selected, scope, scopeMoney, month, money, months, narrowed) => {
    const among = months === 1 ? 'وهو الشهر الوحيد الذي فيه إنفاق مسجّل' : months === 2 ? 'من بين شهرين فيهما إنفاق مسجّل'
      : `من بين ${counted(months, ['', '', 'أشهر', 'شهراً', 'شهر'])} فيها إنفاق مسجّل`;
    return `أعلى شهر في إنفاقك المسجّل${narrowed ? ' ضمن هذا النطاق' : ''} هو ${month} بمبلغ ${money}، ${among}. ${selected
      ? 'الأشهر التي لا عمليات مسجّلة فيها لا تُحسب صفراً.' : `أما الإنفاق المسجّل ${scope.within} فبلغ ${scopeMoney}.`}`;
  },
  highestMonth: 'أعلى شهر',
  currentSelection: 'الفترة المختارة',
  typicalTitle: 'الشهر المعتاد',
  typicalTooFew: (months) => `${months === 0 ? 'لا يوجد شهر سابق فيه إنفاق مسجّل' : months === 1 ? 'هناك شهر سابق واحد فقط فيه إنفاق مسجّل' : 'هناك شهران سابقان فقط فيهما إنفاق مسجّل'}. يلزم وجود 3 أشهر سابقة على الأقل لتحديد الشهر المعتاد.`,
  typicalBody: (months, typical, money, delta, difference) =>
    `إنفاقك الشهري المعتاد ${typical}، وهو الوسيط لآخر ${counted(months, ['', '', 'أشهر سابقة', 'شهراً سابقاً', 'شهر سابق'])} فيها إنفاق مسجّل. أما إنفاق الفترة المختارة فهو ${money}، ${delta === 0 ? 'أي المعتاد نفسه' : `أي ${delta > 0 ? 'أعلى' : 'أقل'} من المعتاد بمقدار ${difference}`}. الأشهر التي لا عمليات مسجّلة فيها مستثناة، ولا تُحسب صفراً.`,
  monthlyMedian: 'الوسيط الشهري المسجّل',
  selectedPeriod: 'الفترة المختارة',
  closestTitle: 'أقرب شهر سابق',
  closestNone: 'لا يوجد شهر سابق مسجّل ضمن هذا النطاق لمقارنته بهذا المبلغ.',
  similarTitle: 'آخر شهر مشابه',
  similarBody: (month, then, now) => `آخر شهر سابق مسجّل يقترب من هذا المبلغ في حدود 10% هو ${month}: ${then} مقابل ${now} الآن.`,
  similarNoneTitle: 'لا شهر سابق مشابه',
  similarNoneBody: (now, month, then) =>
    `لا يوجد شهر سابق مسجّل يقترب من ${now} في حدود 10%. أقرب شهر مسجّل هو ${month} بمبلغ ${then}، وهو ليس قريباً بما يكفي لاعتباره مشابهاً.`,
  closestRecorded: 'أقرب شهر مسجّل',
  closestBody: (month, then, now) =>
    `أقرب شهر سابق مسجّل إلى الفترة المختارة هو ${month}: ${then} مقابل ${now} الآن. هذا أقرب مجموع شهري مسجّل، ولا يعني أن السجل مكتمل.`,

  accountsTitle: (kind, metric) => (metric === 'count' ? `أكثر ${AR_RANKED[kind]} استخداماً` : `أعلى ${AR_RANKED[kind]} إنفاقاً`),
  accountsBody: (name, metric, money, count, scope) => (metric === 'count'
    ? `أكثر العمليات المسجّلة ${scope.within} كانت من ${isolateName(name)}: ${transactions(count)}، بمجموع ${money}.`
    : `أعلى إنفاق مسجّل ${scope.within} كان من ${isolateName(name)}، بمبلغ ${money}.`),
  accountsNone: (kind, scope) => `لا إنفاق مسجّل من ${AR_RANKED[kind]} ${scope.within}.`,
  countedAmount: (count, money) => `${transactions(count)} · ${money}`,
  accountComparison: 'مقارنة الحسابات',
  accountComparisonBody: (left, leftMoney, right, rightMoney, higher, difference, scope) =>
    `الإنفاق المسجّل ${scope.within}: ${leftMoney} من ${isolateName(left)}، و${rightMoney} من ${isolateName(right)}. ${higher === null ? 'المبلغان متساويان.' : `الأعلى ${isolateName(higher)} بفارق ${difference}.`}`,
  merchantsTitle: 'أعلى التجار',
  merchantsBody: (merchant, money, scope) => `أعلى تاجر في إنفاقك ${scope.within}: ${named(merchant)}، بمبلغ ${money}.`,
  categoriesTitle: 'أعلى الفئات',
  categoriesBody: (label, money, scope) => `أعلى فئة إنفاق ${scope.within}: ${isolateName(label)}، بمبلغ ${money}.`,
  largestTitle: 'أكبر المشتريات',
  largestBody: (merchant, money, scope) => `أكبر عملية شراء لك ${scope.within}: ${named(merchant)}، بمبلغ ${money}.`,

  dailyAverageTitle: 'المتوسط اليومي',
  dailyAverageBody: (money, scope, elapsed) => `متوسط إنفاقك اليومي ${money} ${scope.within}، على مدى ${days(elapsed)}.`,
  totalSpending: 'إجمالي الإنفاق',
  daysCounted: 'الأيام المحسوبة',
  netTitle: 'الدخل ناقص الإنفاق',
  netBody: (net, difference, scope) => (net === 0 ? `تساوى الدخل والإنفاق ${scope.within}.`
    : `زاد ${net > 0 ? 'الدخل على الإنفاق' : 'الإنفاق على الدخل'} بمقدار ${difference} ${scope.within}.`),
  difference: 'الفرق',
  cashOutTitle: 'المبالغ الخارجة',
  cashOutBody: (money, scope) => `خرج من حساباتك فعلياً ${money} ${scope.within}.`,
  cardRepayments: 'سداد البطاقات',
  otherOutflow: 'مدفوعات أخرى من الحسابات',
  forecastTitle: 'توقع الشهر',
  forecastBody: (month, projected) =>
    `إذا استمر الإنفاق اليومي على هذه الوتيرة، فقد يبلغ إنفاق ${month} نحو ${projected}. تُحسب التكاليف الثابتة المدفوعة مرة واحدة. قد تغيّر العمليات الناقصة أو المشتريات الاستثنائية هذا التقدير.`,
  noForecastBody: (spent, scope, currentMonth) =>
    `الإنفاق المسجّل ${spent} ${scope.within}. ${currentMonth ? 'لا تكفي العمليات المسجّلة حديثاً لتقدير مفيد.' : 'التقدير متاح للشهر الحالي فقط.'}`,
  spentSoFar: 'الإنفاق حتى الآن',
  projectedTotal: 'الإجمالي المتوقع',

  chargesToReview: 'خصومات للمراجعة',
  recordedCharge: 'الخصم المسجّل',
  earlierCharges: 'الخصومات السابقة المستخدمة في حساب المعتاد',
  currentContributions: 'عمليات هذه الفترة',
  earlierContributions: 'عمليات الفترة السابقة',
  firstPeriod: 'الفترة الأولى',
  comparisonPeriod: 'فترة المقارنة',
  largestShown: 'أكبر المشتريات المعروضة',
  spendingInMonth: (month) => `الإنفاق المسجّل في ${month}`,
  baselineMonths: 'الأشهر المستخدمة في الحساب',
  rankedSpending: (by) => `كل الإنفاق المستخدم في ترتيب ${by === 'accounts' ? 'الحسابات' : by === 'merchants' ? 'التجار' : 'الفئات'}`,
};

/**
 * The planner writes its clarifications in English. Each one has its Arabic
 * here, keyed by the exact sentence; a test fails when one is missing.
 */
const CLARIFICATIONS: Record<string, string> = {
  'I could not resolve that date range. Use exact dates such as 2026-08-01 to 2026-08-31.': 'تعذّر تحديد هذه الفترة. جرّب شهراً واحداً، مثل: كم أنفقت في {month}؟',
  'I need a clearer date range for that question. Try exact dates such as 2026-08-01 to 2026-08-31.': 'يحتاج هذا السؤال إلى فترة أوضح. جرّب شهراً واحداً، مثل: كم أنفقت في {month}؟',
  'I found more than one matching credit card. Which card do you mean?': 'هناك أكثر من بطاقة ائتمان مطابقة. أي بطاقة تقصد؟',
  'I do not see a recorded credit card yet. Add or import the card first, then I can check its statement status.': 'لا توجد بطاقة ائتمان مسجّلة بعد. أضف البطاقة أو استوردها أولاً، ثم اسأل عن حالة كشفها.',
  'I found more than one matching bill. Which one do you mean?': 'هناك أكثر من فاتورة مطابقة. أي فاتورة تقصد؟',
  'That answer refers to more than one merchant. Choose which one is not a subscription.': 'تشمل تلك الإجابة أكثر من تاجر. اختر التاجر الذي ليس اشتراكاً.',
  'I cannot tell which recorded merchant “that” refers to. Name the merchant.': 'لم يتضح أي تاجر مسجّل تقصد. اكتب اسم التاجر.',
  'That answer contains more than one transaction. Open the transactions behind it and choose the transfer you want to correct.': 'تضم تلك الإجابة أكثر من عملية. افتح عملياتها واختر التحويل الذي تريد تصحيحه.',
  'The referenced transaction is not currently eligible for transfer ownership review.': 'لا يمكن حالياً تحديد ما إذا كانت هذه العملية تحويلاً بين حساباتك.',
  'That answer has no matching transaction to correct.': 'لا توجد في تلك الإجابة عملية لتصحيحها.',
  'That answer contains more than one transaction. Choose the transaction you want to correct.': 'تضم تلك الإجابة أكثر من عملية. اختر العملية التي تريد تصحيحها.',
  'That transaction is no longer available.': 'لم تعد تلك العملية متاحة.',
  'That purchase is split across categories. Open the transaction to edit its split amounts rather than replacing the whole purchase category.': 'عملية الشراء هذه مقسّمة على أكثر من فئة. افتحها وعدّل مبالغ التقسيم بدلاً من تغيير فئتها كلها.',
  'I could not identify that account. Choose its exact name from Accounts.': 'تعذّر تحديد ذلك الحساب. اختر اسمه كما يظهر في الحسابات.',
  'Every filter needs a recorded name.': 'يحتاج كل عامل تصفية إلى اسم مسجّل.',
  'Choose between 1 and 20 exact values for each filter.': 'اختر من 1 إلى 20 قيمة محددة لكل عامل تصفية.',
  'The single and multiple filters disagree. Ask with one clear set of values.': 'عوامل التصفية متعارضة. اسأل بمجموعة واحدة واضحة.',
  'I could not identify every requested account. Use its exact name from Accounts.': 'تعذّر تحديد كل الحسابات المطلوبة. استخدم أسماءها كما تظهر في الحسابات.',
  'I could not identify every category. Use a category name shown in Transactions.': 'تعذّر تحديد كل الفئات. استخدم أسماء الفئات كما تظهر في العمليات.',
  'I could not identify every merchant. Use its exact name from Transactions.': 'تعذّر تحديد كل التجار. استخدم أسماءهم كما تظهر في العمليات.',
  'This calculation supports account filters. Ask for spending or income separately to filter categories or merchants.': 'يمكن تحديد الحسابات فقط في هذا السؤال. للتصفية حسب الفئة أو التاجر، اسأل عن الإنفاق أو الدخل على حدة.',
  'Charge patterns need whole purchases. Ask by merchant or account without category filters.': 'يحتاج هذا الفحص إلى مشتريات كاملة. اسأل حسب التاجر أو الحساب، دون تحديد فئة.',
  'Please check the merchant name.': 'تحقّق من اسم التاجر.',
  'More than one account has that name. Give those accounts distinct names before filtering by name.': 'هناك أكثر من حساب بهذا الاسم. امنح كل حساب اسماً مختلفاً، ثم اسأل بالاسم.',
  'Use a category name from Transactions.': 'استخدم اسم فئة كما يظهر في العمليات.',
  'Name the selected reporting period or an explicit date.': 'حدّد الفترة المختارة أو تاريخاً واضحاً.',
  'Ask one short question about your recorded spending, income, or payments.': 'اكتب سؤالاً واحداً قصيراً عن إنفاقك أو دخلك أو دفعاتك المسجّلة.',
  'Ask about a spending or income period first, then show its matching transactions.': 'اسأل أولاً عن الإنفاق أو الدخل في فترة، ثم اعرض عملياتها.',
  'Use between 1 and 24 months ago.': 'اختر من شهر واحد إلى 24 شهراً مضت.',
  'Ask about a spending or income period first, then exclude a category, merchant, or account.': 'اسأل أولاً عن الإنفاق أو الدخل في فترة، ثم استبعد فئة أو تاجراً أو حساباً.',
  'Name two explicit date ranges to compare, or mention the selected reporting period once.': 'حدّد فترتين واضحتين للمقارنة، أو اذكر الفترة المختارة مرة واحدة.',
  'I can explain recorded spending and income, but cannot reliably answer that condition. Try a spending total or an income total.': 'تغطي الإجابات الإنفاق والدخل المسجّلين، ولا يمكن الإجابة عن هذا الشرط بثقة. جرّب السؤال عن إجمالي الإنفاق أو إجمالي الدخل.',
  'Ask for one ranking and one result count at a time.': 'اطلب ترتيباً واحداً وعدداً واحداً من النتائج في كل مرة.',
  'Choose between 1 and 10 results.': 'اختر من 1 إلى 10 نتائج.',
  'Ask for income and spending separately, or ask for income minus spending.': 'اسأل عن الدخل والإنفاق كل على حدة، أو اسأل عن الفرق بينهما.',
  'Active subscriptions and upcoming payments do not use the selected reporting period. Ask without a historical period.': 'الاشتراكات النشطة والدفعات القادمة لا ترتبط بالفترة المختارة. اسأل عنها دون تحديد فترة سابقة.',
  'Use a specific upcoming window, such as payments due within the next 7 days.': 'حدّد عدد الأيام القادمة، مثل: ما المستحق خلال الأيام السبعة القادمة؟',
  'I can show the overall upcoming payments or active subscriptions. A filtered historical view is not supported for those estimates.': 'تُعرض الدفعات القادمة أو الاشتراكات النشطة كاملة، ولا يمكن تصفيتها أو حصرها بفترة سابقة.',
  'Use an upcoming window between 1 and 90 days.': 'اختر مدة قادمة من يوم واحد إلى 90 يوماً.',
  'I can show all active subscription estimates. Try asking which recurring charges changed for a historical analysis.': 'تُعرض تقديرات كل الاشتراكات النشطة معاً. لتحليل ما مضى، اسأل: أي الخصومات المتكررة تغيّرت؟',
  'I can show all upcoming payments within a number of days. Filtering those estimates by service is not available yet.': 'تُعرض كل الدفعات القادمة خلال عدد من الأيام. تصفيتها حسب الخدمة غير متاحة بعد.',
  'I can show upcoming bills. For past spending, name a merchant or category and a date range.': 'يمكن عرض الفواتير القادمة. للإنفاق السابق، اذكر تاجراً أو فئة وحدّد فترة.',
  'Ask which recurring charges changed, or show active subscription estimates.': 'اسأل عن الخصومات المتكررة التي تغيّرت، أو اعرض الاشتراكات النشطة.',
  'Ask about one date range, or compare two clearly named periods.': 'اسأل عن فترة واحدة، أو قارن بين فترتين واضحتين.',
  'Choose the selected reporting period or an explicit date, rather than both.': 'استخدم الفترة المختارة أو تاريخاً محدداً، لا الاثنين معاً.',
  'Keep account selection before the exclusion, for example: spending from Everyday excluding rent. Name account exclusions separately.': 'اذكر الحساب قبل ما تريد استبعاده. واسأل عن استبعاد الحسابات في سؤال منفصل.',
  'Name the exact category, merchant, or account to exclude.': 'اذكر اسم الفئة أو التاجر أو الحساب الذي تريد استبعاده.',
  'I understood part of that, but not enough to answer safely. Try a merchant, category, account, or clearer date.': 'فُهم جزء من السؤال، لكنه لا يكفي لإجابة موثوقة. حدّد تاجراً أو فئة أو حساباً أو تاريخاً أوضح.',
  'I didn’t quite understand that. Try asking about spending, income, a merchant, category, account, subscription, bill, or date.': 'لم يُفهم السؤال تماماً. اختر أحد الأسئلة المقترحة، أو اسأل عن الإنفاق أو الدخل أو تاجر أو فئة أو حساب أو اشتراك أو فاتورة أو تاريخ.',
  'I can compare the combined spending for these filters over time. Name two periods or ask why their combined spending changed.': 'يمكن مقارنة مجموع هذا الإنفاق بين فترتين. حدّد فترتين، أو اسأل لماذا تغيّر مجموعه.',
  'Name two periods to compare the combined spending. Comparing individual categories, merchants, or accounts against each other is not supported yet.': 'حدّد فترتين لمقارنة مجموع الإنفاق. مقارنة الفئات أو التجار أو الحسابات بعضها ببعض غير متاحة بعد.',
  'I can show recorded recurring changes in both directions. Ask which recurring charges changed.': 'تُعرض تغيّرات الخصومات المتكررة زيادةً ونقصاناً معاً. اسأل: أي الخصومات المتكررة تغيّرت؟',
  'The combined review checks recorded spending. Ask about income separately.': 'تشمل هذه المراجعة الإنفاق المسجّل فقط. اسأل عن الدخل على حدة.',
  'The combined review needs whole purchases. Ask without a category filter, or review that category directly.': 'تحتاج هذه المراجعة إلى مشتريات كاملة. اسأل دون تحديد فئة، أو اسأل عن تلك الفئة مباشرة.',
  'Ask for one charge pattern at a time without a ranking, average, or forecast condition.': 'اسأل عن نمط واحد من الخصومات في كل مرة، دون ترتيب أو متوسط أو توقع.',
  'Charge patterns are available for recorded spending. Ask for income totals separately.': 'هذا الفحص متاح للإنفاق المسجّل. اسأل عن إجمالي الدخل على حدة.',
  'Income and spending use different categories and sources. Ask for the overall difference, optionally for accounts.': 'للدخل والإنفاق فئات ومصادر مختلفة. اسأل عن الفرق الإجمالي، ويمكنك تحديد حسابات.',
  'I can total income for a period, but cannot calculate that income metric yet. Try asking how much income you received.': 'يمكن جمع الدخل لفترة محددة، لكن هذا المقياس غير متاح بعد. اسأل: كم بلغ دخلي؟',
  'Cash out includes repayments and transfers. Ask for cash out by account, or spending for merchants and categories.': 'المبالغ الخارجة تشمل السداد والتحويلات. اسأل عنها حسب الحساب، أو اسأل عن الإنفاق لدى التجار والفئات.',
  'I can compare spending between periods. Ask for income in one period at a time.': 'يمكن مقارنة الإنفاق بين الفترات. أما الدخل فاسأل عنه في فترة واحدة كل مرة.',
  'Choose a month or date range to compare with another period.': 'اختر شهراً أو فترة لمقارنتها بفترة أخرى.',
  'I recognized a possible topic, but could not safely interpret the full question. Please specify the dates and any merchant or category you want to include.': 'يبدو موضوع السؤال واضحاً، لكن تعذّر فهمه كاملاً بثقة. حدّد التواريخ والتاجر أو الفئة التي تريد تضمينها.',
};

const recordedAs = (type: string): string => (type === 'income' ? 'كدخل' : type === 'expense' ? 'كمصروف' : / and /.test(type) ? 'كدخل ومصروف' : 'دون نوع معروف');
const quoted = (name: string): string => `«${isolateName(name)}»`;
const categoryNamed = (english: string): string => `فئة «${arabicCategoryName(english)}»`;

/** Clarifications with a name in them. */
const NAMED_CLARIFICATIONS: readonly (readonly [RegExp, (...parts: string[]) => string])[] = [
  [/^Several recorded merchants match “(.+)”\. (Choose|Name) the exact merchant\.$/, (name, verb) =>
    `هناك أكثر من تاجر مسجّل يطابق ${quoted(name)}. ${verb === 'Choose' ? 'اختر التاجر المقصود.' : 'اكتب اسم التاجر كاملاً.'}`],
  [/^I could not find a recorded merchant matching “(.+)”\.( Check the name in Transactions\.)?$/, (name, check) =>
    `لا يوجد تاجر مسجّل باسم ${quoted(name)}.${check ? ' تحقّق من الاسم في العمليات.' : ''}`],
  [/^(.+) is recorded as (.+), so (.+) would not apply to those transactions\.$/, (name, types, category) =>
    `عمليات ${named(name)} مسجّلة ${recordedAs(types)}، لذلك لا تنطبق عليها ${categoryNamed(category)}.`],
  [/^That answer contains more than one (.+) transaction\. Apply (.+) to all matching transactions, or choose one transaction\.$/, (name, category) =>
    `تضم تلك الإجابة أكثر من عملية ${at(name)}. طبّق ${categoryNamed(category)} على كل العمليات المطابقة، أو اختر عملية واحدة.`],
  [/^(.+) is a (income|expense) category, but that transaction is recorded as (income|expense)\.$/, (category, kind, type) =>
    `${categoryNamed(category)} خاصة ${kind === 'income' ? 'بالدخل' : 'بالمصروفات'}، لكن تلك العملية مسجّلة ${recordedAs(type)}.`],
  [/^I can’t reliably isolate “(.+)” from the recorded data without guessing\. I can show the broader (.+) category, or you can name a merchant\.$/, (phrase, category) =>
    `لا يمكن فصل ${quoted(phrase)} في السجل دون تخمين. يمكنك السؤال عن ${categoryNamed(category)} الأوسع، أو ذكر تاجر محدد.`],
];

/** Text that is already Arabic, such as the result of a correction, comes back as it is. */
function clarificationAr(text: string): string {
  const known = CLARIFICATIONS[text];
  if (known) return known.replace('{month}', () => regionalMonth('2026-08', 'ar', false));
  for (const [pattern, write] of NAMED_CLARIFICATIONS) {
    const match = pattern.exec(text);
    if (match) return write(...match.slice(1));
  }
  return text;
}

export const ASSISTANT_ANSWER_COPY: Record<'en' | 'ar', AssistantAnswerCopy> = { en, ar };

export function assistantAnswerCopy(language: string | null | undefined): AssistantAnswerCopy {
  return language === 'ar' ? ar : en;
}
