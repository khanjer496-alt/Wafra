/**
 * Copy added to Ask Wafra by the redesign: the transaction count on the
 * evidence button, the compact on-device badge, and labels for the payment
 * rows and the monthly chart. English and Arabic keep identical keys.
 */
import { arabicDate } from '@/lib/assistant-copy';
import { arabicCount } from '@/lib/settings-copy';

type Lang = 'en' | 'ar';

const en = {
  onThisPhone: 'On this phone',
  onThisPhoneA11y: 'Answers are calculated on this phone from your recorded transactions.',
  seeTransactions: (count: number) => `See ${count} ${count === 1 ? 'transaction' : 'transactions'}`,
  dueToday: 'today',
  dueIn: (days: number) => `in ${days} ${days === 1 ? 'day' : 'days'}`,
  dueLate: (days: number) => `${days} ${days === 1 ? 'day' : 'days'} late`,
  monthlyChartLabel: 'Recorded spending by month',
  // The sheet that lists the transactions behind an answer.
  evidenceCount: (count: number) => `${count} recorded transaction${count === 1 ? '' : 's'}`,
  evidenceDate: (iso: string) => iso,
  evidenceDates: (from: string, to: string) => `${from} – ${to}`,
  evidencePage: (page: number, pages: number) => `Page ${page} of ${pages}`,
  evidenceRow: (title: string, iso: string, amount: string) => `${title}, ${iso}, ${amount} included. View transaction details`,
};

type AssistantScreenCopy = typeof en;

const ar: AssistantScreenCopy = {
  onThisPhone: 'على هذا الهاتف',
  onThisPhoneA11y: 'تُحسب الإجابات على هذا الهاتف من عملياتك المسجّلة.',
  seeTransactions: (count: number) => `عرض ${arabicCount(count, {
    one: 'عملية واحدة', two: 'عمليتين', few: 'عمليات', many: 'عملية', hundreds: 'عملية',
  })}`,
  dueToday: 'اليوم',
  dueIn: (days: number) => `خلال ${arabicCount(days, { one: 'يوم واحد', two: 'يومين', few: 'أيام', many: 'يومًا', hundreds: 'يوم' })}`,
  dueLate: (days: number) => `متأخر ${arabicCount(days, { one: 'يومًا واحدًا', two: 'يومين', few: 'أيام', many: 'يومًا', hundreds: 'يوم' })}`,
  monthlyChartLabel: 'الإنفاق المسجّل حسب الشهر',
  evidenceCount: (count: number) => (count === 0 ? 'لا عمليات مسجّلة' : arabicCount(count, {
    one: 'عملية مسجّلة واحدة', two: 'عمليتان مسجّلتان', few: 'عمليات مسجّلة', many: 'عملية مسجّلة', hundreds: 'عملية مسجّلة',
  })),
  evidenceDate: (iso: string) => arabicDate(iso),
  evidenceDates: (from: string, to: string) => `من ${arabicDate(from)} إلى ${arabicDate(to)}`,
  evidencePage: (page: number, pages: number) => `الصفحة ${page} من ${pages}`,
  evidenceRow: (title: string, iso: string, amount: string) => `${title}، ${arabicDate(iso)}، المحتسب ${amount}. عرض تفاصيل العملية`,
};

export const ASSISTANT_SCREEN_COPY: Record<Lang, AssistantScreenCopy> = { en, ar };

export function assistantScreenCopy(language: string | null | undefined): AssistantScreenCopy {
  return language === 'ar' ? ar : en;
}

/** Distinct transactions behind an answer's evidence groups. */
export function evidenceTransactionCount(evidence: readonly { transactionIds: readonly string[] }[] | undefined): number {
  const ids = new Set<string>();
  for (const group of evidence ?? []) for (const id of group.transactionIds) ids.add(id);
  return ids.size;
}
