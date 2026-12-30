/**
 * Home v3's words: the Spent hero, its trend, the transactions list and the
 * "Needs you" pill. English and Arabic carry the same keys
 * (home-hero.test.cjs checks the parity). Amounts arrive already formatted.
 */
import type { TrendDirection } from '@/lib/home-hero';

const arCount = (count: number, one: string, two: string, few: (n: number) => string, many: (n: number) => string) =>
  // 103 to 110 take the small-number plural again, as 3 to 10 do.
  count === 1 ? one : count === 2 ? two : count % 100 >= 3 && count % 100 <= 10 ? few(count) : many(count);

const en = {
  spentIn: (month: string) => `Spent in ${month}`,
  spentForPeriod: (period: string) => `Spent · ${period}`,
  previousDay: 'Previous day',
  nextDay: 'Next day',
  previousWeek: 'Previous 7 days',
  nextWeek: 'Next 7 days',
  applySpendFilter: 'Shows spending and transactions for these dates.',
  resetSpendFilter: 'Returns to this month.',
  sevenDays: '7 days', month: 'Month', year: 'Year', custom: 'Custom',
  showAmounts: 'Show amounts', hideAmounts: 'Hide amounts',
  masked: 'Amounts hidden',
  /** Spoken in place of a hidden figure. */
  hiddenAmount: 'amount hidden',
  nextBills: 'Bills · Next 7 days', checkingBills: 'Checking renewals…',
  scheduledBills: 'Cards & reminders · Next 7 days',
  nothingDue: 'None due', noEntries: 'No transactions for these dates.',
  changeDates: 'Change dates',
  weeklyChange: (amount: string, delta: number) => delta === 0 ? 'Same as the previous 7 days'
    : `${amount} ${delta > 0 ? 'more' : 'less'} than the previous 7 days`,
  /** Between a name and its amount when spoken. */
  comma: ',',
  inLabel: 'In',
  netLabel: 'Net',
  /** The chip's qualifier, after the percentage. */
  versusSameDays: (month: string) => `vs same days of ${month}`,
  versusMonth: (month: string) => `vs ${month}`,
  aboutSame: 'About the same',
  spokenTrend: (direction: TrendDirection, percent: number, month: string, partial: boolean) => {
    const other = partial ? `the same days of ${month}` : month;
    return direction === 'same' ? `about the same as ${other}`
      : `${direction === 'up' ? 'up' : 'down'} ${Math.abs(percent)}% versus ${other}`;
  },
  spokenHero: (spent: string, trend: string | null, income: string, net: string) =>
    [spent + (trend ? `, ${trend}` : ''), `In ${income}`, `Net ${net}`].join('. '),
  showMonth: (month: string) => `Show ${month}`,
  backTo: (month: string) => `Back to ${month}`,
  heroHint: 'Opens Spending.',
  byCategory: 'Spending by category',
  transactions: 'Transactions',
  seeAll: 'See all', morePayments: 'More payments',
  versusPreviousWeek: 'vs previous week',
  spentToday: 'Spent today', spentWeek: 'Spent in 7 days',
  seeAllHint: 'Opens every transaction',
  needsYou: 'Needs you',
  /** The pill's one visible line; the full sentence above is what it speaks. */
  needShort: {
    trackingPaused: 'Automatic capture paused',
    trackingStopped: 'Messages stopped',
    trackingOff: 'Automatic capture off',
    cardOverdue: 'Card payment overdue',
  },
  dismiss: 'Dismiss',
  trackingPaused: 'Automatic capture is paused',
  trackingStopped: 'Bank messages stopped arriving',
  trackingOff: 'Automatic capture is off',
  cardOverdue: (title: string) => `${title} payment overdue`,
  /** The one term for unanswered transfers, as Transfers and Transactions say it: "need an answer". */
  transfersToAnswer: (count: number) => `${count} ${count === 1 ? 'transfer needs' : 'transfers need'} an answer`,
  /** Transfers the card cannot ask about (a likely card repayment, an archived account): Home's quiet line. */
  transfersWaiting: (count: number) => `${count} ${count === 1 ? 'transfer' : 'transfers'} waiting`,
  limitsOver: (count: number) => `${count} ${count === 1 ? 'limit' : 'limits'} over`,
  /** Payments Wafra could not add by itself, waiting in Review. */
  reviewsWaiting: (count: number) => `${count} ${count === 1 ? 'payment' : 'payments'} to review`,
  needHint: {
    tracking: 'Opens automatic capture setup',
    card: 'Opens the card payment',
    transfers: 'Opens Transfers',
    limit: 'Opens your limits',
    review: 'Opens Review',
    backup: 'Opens Data and help',
  },
};

type HomeCopy = typeof en;

const ar: HomeCopy = {
  spentIn: (month) => `الإنفاق في ${month}`,
  spentForPeriod: (period) => `الإنفاق · ${period}`,
  previousDay: 'اليوم السابق',
  nextDay: 'اليوم التالي',
  previousWeek: 'الأيام السبعة السابقة',
  nextWeek: 'الأيام السبعة التالية',
  applySpendFilter: 'يعرض الإنفاق والعمليات لهذه الفترة.',
  resetSpendFilter: 'يعود إلى الشهر الحالي.',
  sevenDays: '7 أيام', month: 'الشهر', year: 'السنة', custom: 'تخصيص',
  showAmounts: 'إظهار المبالغ', hideAmounts: 'إخفاء المبالغ',
  masked: 'المبالغ مخفية',
  hiddenAmount: 'المبلغ مخفي',
  nextBills: 'المستحق خلال 7 أيام', checkingBills: 'جارٍ التحقق من التجديدات…',
  scheduledBills: 'البطاقات والتذكيرات خلال 7 أيام',
  nothingDue: 'لا مستحقات', noEntries: 'لا عمليات في هذه الفترة.',
  changeDates: 'تغيير الفترة',
  weeklyChange: (amount, delta) => delta === 0 ? 'مثل الأيام السبعة السابقة'
    : `${delta > 0 ? 'أكثر' : 'أقل'} بـ${amount} مقارنة بالأيام السبعة السابقة`,
  comma: '،',
  inLabel: 'الدخل',
  netLabel: 'الصافي',
  versusSameDays: (month) => `مقارنة بنفس أيام ${month}`,
  versusMonth: (month) => `مقارنة بـ${month}`,
  aboutSame: 'تقريبًا كما هو',
  spokenTrend: (direction, percent, month, partial) => {
    const other = partial ? `بنفس أيام ${month}` : `بـ${month}`;
    return direction === 'same' ? `تقريبًا كما هو مقارنة ${other}`
      : `${direction === 'up' ? 'أعلى' : 'أقل'} بنسبة ${Math.abs(percent)}% مقارنة ${other}`;
  },
  spokenHero: (spent, trend, income, net) =>
    [spent + (trend ? `، ${trend}` : ''), `الدخل ${income}`, `الصافي ${net}`].join('. '),
  showMonth: (month) => `عرض ${month}`,
  backTo: (month) => `العودة إلى ${month}`,
  heroHint: 'يفتح الإنفاق.',
  byCategory: 'الإنفاق حسب الفئة',
  transactions: 'العمليات',
  seeAll: 'عرض الكل', morePayments: 'المزيد من المدفوعات',
  versusPreviousWeek: 'مقارنة بالأسبوع السابق',
  spentToday: 'إنفاق اليوم', spentWeek: 'الإنفاق في 7 أيام',
  seeAllHint: 'يفتح كل العمليات',
  needsYou: 'يحتاج إليك',
  needShort: {
    trackingPaused: 'الالتقاط التلقائي متوقف',
    trackingStopped: 'توقفت الرسائل',
    trackingOff: 'الالتقاط التلقائي غير مفعّل',
    cardOverdue: 'دفعة بطاقة متأخرة',
  },
  dismiss: 'إخفاء',
  trackingPaused: 'الالتقاط التلقائي متوقف مؤقتًا',
  trackingStopped: 'توقف وصول رسائل البنك',
  trackingOff: 'الالتقاط التلقائي غير مفعّل',
  cardOverdue: (title) => `دفعة ${title} متأخرة`,
  transfersToAnswer: (count) => arCount(count, 'تحويل واحد بانتظار إجابتك', 'تحويلان بانتظار إجابتك',
    (n) => `${n} تحويلات بانتظار إجابتك`, (n) => `${n} تحويلًا بانتظار إجابتك`),
  transfersWaiting: (count) => arCount(count, 'تحويل واحد قيد الانتظار', 'تحويلان قيد الانتظار',
    (n) => `${n} تحويلات قيد الانتظار`, (n) => `${n} تحويلًا قيد الانتظار`),
  limitsOver: (count) => arCount(count, 'تجاوزت حدًا واحدًا', 'تجاوزت حدّين',
    (n) => `تجاوزت ${n} حدود`, (n) => `تجاوزت ${n} حدًا`),
  reviewsWaiting: (count) => arCount(count, 'عملية واحدة للمراجعة', 'عمليتان للمراجعة',
    (n) => `${n} عمليات للمراجعة`, (n) => `${n} عملية للمراجعة`),
  needHint: {
    tracking: 'يفتح إعداد الالتقاط التلقائي',
    card: 'يفتح دفعة البطاقة',
    transfers: 'يفتح التحويلات',
    limit: 'يفتح حدودك',
    review: 'يفتح المراجعة',
    backup: 'يفتح البيانات والمساعدة',
  },
};

export const HOME_COPY: Record<'en' | 'ar', HomeCopy> = { en, ar };

export function homeCopy(language: string | null | undefined): HomeCopy {
  return language === 'ar' ? ar : en;
}
