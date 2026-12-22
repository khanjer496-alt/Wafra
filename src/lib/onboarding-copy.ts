/**
 * First-run copy added by the redesign: the Welcome language switch and
 * backup restore, the iPhone capture checklist, the Android SMS explainer and
 * the "ready" summary. English and Arabic keep identical keys; counts are
 * functions so Arabic gets singular, dual and plural forms.
 *
 * Truth rules:
 * - Android names READ_SMS "send and view"; Wafra never sends or replies, and
 *   one-time codes are skipped. SMS stay on the phone: they are not uploaded
 *   unless the user chooses to send a report (the accuracy or feedback report
 *   can carry masked message text).
 * - The ready summary only reports what the ledger holds, and says so while
 *   imports are still being read.
 */
import { arabicCount } from '@/lib/settings-copy';

type Lang = 'en' | 'ar';

const en = {
  // Welcome
  switchLanguage: 'Switch the app to Arabic',
  restoreBackup: 'Restore from a backup',
  // iPhone capture checklist
  checklistFirstAlert: 'Wait for your next bank message',
  checklistFirstAlertDone: 'A bank message reached Wafra.',
  openShortcuts: 'Open Shortcuts',
  checklistDone: 'Done',
  checklistToDo: 'Not done yet',
  restoreReadFailed: 'Couldn’t read that file. Choose the backup file again.',
  // Android SMS explainer, shown before the system prompt
  smsExplainerTitle: 'Read bank messages',
  smsExplainerBody: 'Wafra checks the SMS inbox on this phone for bank alerts and uses supported payments to update your ledger or Review. For logos, Wafra sends only a cleaned merchant or bank name to Brandfetch and, if needed, Apple’s App Store search; they and Google can see the brand and your network address.',
  smsExplainerSystemName: 'Android calls this permission “send and view SMS messages”.',
  smsExplainerNever: 'Wafra never sends or replies to messages, and it skips one-time codes. Your SMS are not uploaded unless you choose to send a report.',
  smsExplainerContinue: 'Continue',
  smsExplainerNotNow: 'Not now',
  // Ready summary
  readyMonths: (months: number) => `${months} ${months === 1 ? 'month' : 'months'}`,
  readyMerchants: (count: number) => `${count} ${count === 1 ? 'merchant' : 'merchants'}`,
  whereItWent: 'Where it went',
  otherCategory: 'Everything else',
  foundRecurring: (subscriptions: number, bills: number) => {
    const parts: string[] = [];
    if (subscriptions > 0) parts.push(`${subscriptions} ${subscriptions === 1 ? 'subscription' : 'subscriptions'}`);
    if (bills > 0) parts.push(`${bills} other regular ${bills === 1 ? 'payment' : 'payments'}`);
    return `Repeating charges found: ${parts.join(' and ')}. They are in Bills.`;
  },
  readyPending: 'Still reading your imports. These figures will grow as they finish.',
};

type OnboardingCopy = typeof en;

const ar: OnboardingCopy = {
  switchLanguage: 'تحويل التطبيق إلى الإنجليزية',
  restoreBackup: 'الاستعادة من نسخة احتياطية',
  checklistFirstAlert: 'انتظر رسالتك البنكية القادمة',
  checklistFirstAlertDone: 'وصلت رسالة بنكية إلى وفرة.',
  openShortcuts: 'افتح الاختصارات',
  checklistDone: 'تم',
  checklistToDo: 'لم يكتمل بعد',
  restoreReadFailed: 'تعذّرت قراءة هذا الملف. اختر ملف النسخة الاحتياطية مجددًا.',
  smsExplainerTitle: 'قراءة رسائل البنك',
  smsExplainerBody: 'يفحص وفرة صندوق الرسائل على هذا الهاتف بحثًا عن تنبيهات البنك، ويستخدم الدفعات المدعومة لتحديث سجلك أو عرضها للمراجعة. لعرض الشعارات، ترسل وفرة اسماً منظّفاً للتاجر أو البنك فقط إلى Brandfetch، وعند الحاجة إلى بحث App Store لدى Apple، ويمكنها مع Google رؤية العلامة وعنوان اتصالك بالشبكة.',
  smsExplainerSystemName: 'يسمّي أندرويد هذا الإذن «إرسال رسائل SMS وعرضها».',
  smsExplainerNever: 'لا يرسل وفرة أي رسالة ولا يرد عليها، ويتجاوز رموز التحقق. لا تُرفع رسائلك إلا إذا اخترت إرسال تقرير.',
  smsExplainerContinue: 'متابعة',
  smsExplainerNotNow: 'ليس الآن',
  readyMonths: (months: number) => arabicCount(months, {
    one: 'شهر واحد', two: 'شهران', few: 'أشهر', many: 'شهرًا', hundreds: 'شهر',
  }),
  readyMerchants: (count: number) => arabicCount(count, {
    one: 'تاجر واحد', two: 'تاجران', few: 'تجار', many: 'تاجرًا', hundreds: 'تاجر',
  }),
  whereItWent: 'أين ذهب المال',
  otherCategory: 'كل ما عدا ذلك',
  foundRecurring: (subscriptions: number, bills: number) => {
    const parts: string[] = [];
    if (subscriptions > 0) {
      parts.push(arabicCount(subscriptions, {
        one: 'اشتراك واحد', two: 'اشتراكان', few: 'اشتراكات', many: 'اشتراكًا', hundreds: 'اشتراك',
      }));
    }
    if (bills > 0) {
      parts.push(arabicCount(bills, {
        one: 'دفعة منتظمة أخرى', two: 'دفعتان منتظمتان أخريان', few: 'دفعات منتظمة أخرى', many: 'دفعة منتظمة أخرى', hundreds: 'دفعة منتظمة أخرى',
      }));
    }
    return `رسوم متكررة وُجدت: ${parts.join(' و')}. ستجدها في الفواتير.`;
  },
  readyPending: 'لا يزال وفرة يقرأ ما استوردته. ستزيد هذه الأرقام عند اكتمال القراءة.',
};

export const ONBOARDING_COPY: Record<Lang, OnboardingCopy> = { en, ar };

export function onboardingCopy(language: string | null | undefined): OnboardingCopy {
  return language === 'ar' ? ar : en;
}
