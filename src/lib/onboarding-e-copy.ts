/**
 * Words for the design-language-E first run ("Your pattern"). English and
 * Arabic carry identical keys (onboarding-e-copy.test.cjs); counts are
 * functions so Arabic gets its singular, dual and plural forms.
 *
 * Truth rules this copy is held to:
 * - Reminders name only what Wafra actually sends: bills the day before and
 *   on the day, subscription renewals the day before, card statements three
 *   days before and on the day, and the daily summary at 21:00
 *   (notifications.ts SUMMARY_HOUR). There is no monthly recap notification.
 * - The trial is Wafra's own TRIAL_DAYS from first launch: no card, and when
 *   it ends automatic capture pauses, nothing is charged and the ledger stays.
 *   Wafra sends no trial-ending reminder, so nothing here promises one.
 * - The Watch step's "usual" is the Limit sheet's month average, which it
 *   shows once a month of spending is in the ledger.
 * - Nothing names a bank or claims which banks Wafra can read.
 */
import { arabicCount } from '@/lib/settings-copy';
import type { GoalHomeSectionId } from '@/lib/onboarding-e';
import type { GoalId } from '@/lib/types';

type Lang = 'en' | 'ar';

/** Home's own greeting (journal-home-screen): morning before noon, then afternoon/evening. */
function greetingEn(hour: number): string {
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}
function greetingAr(hour: number): string {
  return hour < 12 ? 'صباح الخير' : 'مساء الخير';
}

const en = {
  // Shared chrome
  stepOf: (step: number, total: number) => `Step ${step} of ${total}`,
  continue: 'Continue',
  /** Declining a permission. Leaving a step empty is skipForNow. */
  notNow: 'Not now',
  skipForNow: 'Skip for now',
  // 1 · Welcome
  welcomeHeadline: 'Money, made yours.',
  welcomeBody: 'A few questions. Every answer shapes your Wafra, and your pattern.',
  exampleLabel: 'An example pattern',
  /** The example alert's sender on Welcome: never a bank's name. */
  exampleSender: 'Your bank · example',
  getStarted: 'Get started',
  restoreBackup: 'Restore from a backup',
  // 2 · Name
  nameTitle: 'First, what’s your name?',
  namePlaceholder: 'Your name',
  firstTile: 'Your first tile.',
  homeGreets: 'Home will greet you:',
  greeting: (hour: number, name: string | null) => name ? `${greetingEn(hour)}, ${name}` : greetingEn(hour),
  countryLabel: 'Country',
  currencyLabel: 'Currency',
  change: 'Change',
  notSet: 'Not set',
  chooseCurrency: 'Choose currency',
  countryChange: (value: string) => `Country, ${value}. Change`,
  currencyChange: (value: string) => `Currency, ${value}. Change`,
  // 3 · Goals
  goalsTitle: 'What should Wafra do?',
  goals: {
    salary: 'See where my salary goes',
    bills: 'Never miss a bill',
    subscriptions: 'Catch forgotten subscriptions',
    'spend-less': 'Spend less on something',
    'cash-cards': 'Keep cash and cards together',
  } satisfies Record<GoalId, string>,
  goalsHintNone: 'Pick as many as you like. They set the order of your Home.',
  goalsHint: {
    due: 'Due payments come first, right under your totals.',
    upcoming: 'Upcoming payments come first, right under your totals.',
    insight: 'Your spending insight comes first, right under your totals.',
    activity: 'Your latest activity comes first after any payments due, right under your totals.',
    assistant: 'Ask Wafra comes first, right under your totals.',
  } satisfies Record<GoalHomeSectionId, string>,
  // 4 · Watch
  watchTitle: 'Anything to keep an eye on?',
  watchBody: 'Set a monthly limit for any of these. Rough is fine.',
  watchUsual: 'After a month, Wafra shows your usual next to it.',
  watchNoCurrency: 'Choose your currency to set a limit.',
  watchAdd: 'Add limit',
  watchNoLimit: 'No limit',
  watchPerMonth: 'per month',
  watchTypeAmount: (category: string) => `${category} limit per month`,
  watchRemove: (category: string) => `Remove ${category} limit`,
  watchSave: (count: number) => count === 1 ? 'Save 1 limit' : `Save ${count} limits`,
  // 5 · Reminders
  remindersTitle: 'When should we nudge you?',
  remindersBody: 'Wafra reminds you before money leaves. You can change this in Settings.',
  remindBillsTitle: 'Bills and renewals',
  remindBillsWhen: 'The day before a bill or renewal, and on a bill’s due day',
  remindCardsTitle: 'Card payments',
  remindCardsWhen: 'Three days before the due date, and on the day',
  remindPaymentsTitle: 'New payments',
  remindPaymentsWhen: 'When Wafra reads one from your bank alerts',
  remindIncludedTitle: 'Included when notifications are on',
  remindOptional: 'Optional',
  remindDailyTitle: 'Daily summary',
  remindDailyWhen: 'What you spent today, at 9 pm',
  allowNotifications: 'Allow notifications',
  // 6 · First payment
  captureTitle: 'Your first payment',
  captureBodyAndroid: 'Let Wafra check supported bank alerts on this phone. Payments can be added automatically or appear in Review.',
  captureBodyWeb: 'Add entries yourself here. Automatic capture needs the Android or iPhone app.',
  waitingTitle: 'Waiting for your first payment',
  waitingBody: 'New payments appear here as they arrive, from bank alerts or Apple Pay.',
  // Android has no Apple Pay; its payments arrive from bank SMS and bank-app alerts.
  waitingBodyAndroid: 'New payments appear here as they arrive, from your bank alerts.',
  workingTitle: (name: string | null) => name ? `${name}, it’s working.` : 'It’s working.',
  reviewReadyTitle: 'An alert is ready to review',
  reviewReadyBody: 'You can check the alert without adding a transaction.',
  savedToAccount: (account: string) => `Saved to ${account}`,
  openReview: 'Open Review',
  alsoInReview: 'There’s also an alert in Review.',
  addedByItself: 'Added automatically.',
  ofLimit: (spent: string, limit: string) => `${spent} of ${limit}`,
  importStatements: 'Import statements',
  importStatementsBody: 'PDF or CSV from your bank, for the months before today',
  addByHand: 'I’ll add by hand',
  addByHandBody: 'No message access. You can turn automatic capture on later.',
  manualTitle: 'You’ll add by hand.',
  // 7 · Pattern
  patternTitle: (name: string | null) => name ? `This is ${name}’s Wafra.` : 'This is your Wafra.',
  legendYou: 'You',
  legendGoals: 'Your goals',
  legendWatch: 'What you watch',
  legendRemind: 'Your reminders',
  patternNote: 'No two are the same. It sits at the top of your Home.',
  /** Only the first tile so far: limits and bills are what add tiles later (patternInputFromState). */
  patternNoteStarting: 'It starts with you. It fills in as you set limits and add bills, and sits at the top of your Home.',
  oneLastThing: 'One last thing',
  openWafra: 'Open Wafra',
  // 8 · Paywall
  paywallTitle: 'Skip the typing.',
  paywallBody: (category: string | null, reminders: boolean) => {
    if (category) return `Wafra logs spending from supported bank alerts so you can see how close you are to your ${category} limit.`;
    return reminders
      ? 'Wafra logs payments from supported bank alerts so you can check what’s paid and what’s due.'
      : 'Wafra turns supported bank alerts into spending entries. No bank login needed.';
  },
  trialToday: 'Today',
  freeUntil: (date: string) => `Free automatic capture until ${date}`,
  afterFree: 'After day 3, automatic capture needs Pro. Manual entry, pasted alerts, imports and backups stay free.',
  trialTodayBody: 'Automatic capture is on. No card needed.',
  /** For someone who chose to add by hand, or has not set capture up yet. */
  trialTodayBodyOff: 'Switch it on without a card.',
  /** trialDaysLeft rounds up, so the end is "within", never an exact count. */
  trialEnd: (days: number) => days === 1 ? 'Within a day' : `Within ${days} days`,
  trialEndBody: 'Automatic capture pauses. Nothing is charged, your ledger stays, and manual entry and imports stay free.',
  // The text component can infer RTL from the price. Isolate the full English
  // sentence and let the unmodified storefront string choose its own direction.
  subscribe: (price: string, period: string) => `\u2066Subscribe · \u2068${price}\u2069 ${period}\u2069`,
  planYearly: 'Yearly',
  planWeekly: 'Weekly',
  keepFree: 'Continue for free',
  continueFree: 'Continue without Pro',
  trialTimelineLabel: 'What happens with free automatic capture',
};

type OnboardingECopy = typeof en;

const ar: OnboardingECopy = {
  stepOf: (step: number, total: number) => `الخطوة ${step} من ${total}`,
  continue: 'متابعة',
  notNow: 'ليس الآن',
  skipForNow: 'تخطَّ حالياً',
  welcomeHeadline: 'مالك، على طريقتك.',
  welcomeBody: 'بضعة أسئلة. كل إجابة تشكّل وفرتك ونمطك.',
  exampleLabel: 'مثال على نمط',
  exampleSender: 'بنكك · مثال',
  getStarted: 'ابدأ',
  restoreBackup: 'الاستعادة من نسخة احتياطية',
  nameTitle: 'أولاً، ما اسمك؟',
  namePlaceholder: 'اسمك',
  firstTile: 'أول مربّع لك.',
  homeGreets: 'ستحيّيك الصفحة الرئيسية:',
  greeting: (hour: number, name: string | null) => name ? `${greetingAr(hour)}، ${name}` : greetingAr(hour),
  countryLabel: 'الدولة',
  currencyLabel: 'العملة',
  change: 'تغيير',
  notSet: 'غير محددة',
  chooseCurrency: 'اختر العملة',
  countryChange: (value: string) => `الدولة، ${value}. تغيير`,
  currencyChange: (value: string) => `العملة، ${value}. تغيير`,
  goalsTitle: 'ماذا تريد من وفرة؟',
  goals: {
    salary: 'أن أرى أين يذهب راتبي',
    bills: 'ألا تفوتني أي فاتورة',
    subscriptions: 'أن أكتشف الاشتراكات المنسية',
    'spend-less': 'أن أنفق أقل على شيء ما',
    'cash-cards': 'النقد والبطاقات في مكان واحد',
  },
  goalsHintNone: 'اختر ما تشاء منها. سترتّب صفحتك الرئيسية على أساسه.',
  goalsHint: {
    due: 'تظهر الدفعات المستحقة أولاً، تحت أرقامك مباشرة.',
    upcoming: 'تظهر الدفعات القادمة أولاً، تحت أرقامك مباشرة.',
    insight: 'تظهر ملاحظة إنفاقك أولاً، تحت أرقامك مباشرة.',
    activity: 'تظهر أحدث عملياتك أولاً بعد أي دفعات مستحقة، تحت أرقامك مباشرة.',
    assistant: 'يظهر «اسأل وفرة» أولاً، تحت أرقامك مباشرة.',
  },
  watchTitle: 'هل هناك ما تريد مراقبته؟',
  watchBody: 'حدّد حداً شهرياً لأي منها. التقدير التقريبي يكفي.',
  watchUsual: 'بعد شهر، يعرض وفرة معدلك المعتاد بجانبه.',
  watchNoCurrency: 'اختر عملتك لتحديد حد.',
  watchAdd: 'أضف حداً',
  watchNoLimit: 'دون حد',
  watchPerMonth: 'شهرياً',
  watchTypeAmount: (category: string) => `حد ${category} الشهري`,
  watchRemove: (category: string) => `إزالة حد ${category}`,
  watchSave: (count: number) => `احفظ ${arabicCount(count, { one: 'حداً واحداً', two: 'حدّين', few: 'حدود', many: 'حداً', hundreds: 'حد' })}`,
  remindersTitle: 'متى نذكّرك؟',
  remindersBody: 'يذكّرك وفرة قبل أن يخرج المال. يمكنك تغيير ذلك من الإعدادات.',
  remindBillsTitle: 'الفواتير والتجديدات',
  remindBillsWhen: 'قبل الفاتورة أو التجديد بيوم، وفي يوم استحقاق الفاتورة',
  remindCardsTitle: 'دفعات البطاقات',
  remindCardsWhen: 'قبل موعد الاستحقاق بثلاثة أيام، وفي يومه',
  remindPaymentsTitle: 'العمليات الجديدة',
  remindPaymentsWhen: 'عندما يقرأ وفرة عملية من تنبيهات البنك',
  remindIncludedTitle: 'مشمولة عند تفعيل الإشعارات',
  remindOptional: 'اختياري',
  remindDailyTitle: 'الملخص اليومي',
  remindDailyWhen: 'ما أنفقته اليوم، الساعة 9 مساءً',
  allowNotifications: 'السماح بالإشعارات',
  captureTitle: 'أول دفعة لك',
  captureBodyAndroid: 'دع وفرة يفحص تنبيهات البنوك المدعومة على هذا الهاتف. قد تُضاف العمليات تلقائياً أو تظهر في المراجعة.',
  captureBodyWeb: 'أضف العمليات بنفسك هنا. يتطلب الالتقاط التلقائي تطبيق أندرويد أو آيفون.',
  waitingTitle: 'بانتظار أول دفعة لك',
  waitingBody: 'تظهر الدفعات الجديدة هنا فور حدوثها، من تنبيهات البنك أو Apple Pay.',
  waitingBodyAndroid: 'تظهر الدفعات الجديدة هنا فور حدوثها، من تنبيهات البنك.',
  workingTitle: (name: string | null) => name ? `${name}، كل شيء يعمل.` : 'كل شيء يعمل.',
  reviewReadyTitle: 'وصل تنبيه للمراجعة',
  reviewReadyBody: 'يمكنك فتح التنبيه والاطّلاع عليه من دون إضافة أي عملية.',
  savedToAccount: (account: string) => `سُجّلت العملية في حساب \u2068${account}\u2069`,
  openReview: 'فتح المراجعة',
  alsoInReview: 'هناك تنبيه في المراجعة أيضاً.',
  addedByItself: 'أُضيفت تلقائياً.',
  ofLimit: (spent: string, limit: string) => `${spent} من ${limit}`,
  importStatements: 'استيراد كشوف الحساب',
  importStatementsBody: 'ملف PDF أو CSV من بنكك، للأشهر التي سبقت اليوم',
  addByHand: 'سأضيف بنفسي',
  addByHandBody: 'دون وصول للرسائل. يمكنك تفعيل الالتقاط التلقائي لاحقاً.',
  manualTitle: 'ستضيف عملياتك بنفسك.',
  patternTitle: (name: string | null) => name ? `هذه وفرة ${name}.` : 'هذه وفرتك.',
  legendYou: 'أنت',
  legendGoals: 'أهدافك',
  legendWatch: 'ما تراقبه',
  legendRemind: 'تذكيراتك',
  patternNote: 'لا يتشابه نمطان. سيظهر أعلى صفحتك الرئيسية.',
  patternNoteStarting: 'يبدأ نمطك بك، ويكتمل كلما وضعت حدوداً للإنفاق وأضفت فواتيرك. سيظهر أعلى صفحتك الرئيسية.',
  oneLastThing: 'أمر أخير',
  openWafra: 'افتح وفرة',
  paywallTitle: 'مصاريفك، تلقائياً.',
  paywallBody: (category: string | null, reminders: boolean) => {
    if (category) return `يسجّل وفرة مصاريفك من تنبيهات البنك المدعومة لتعرف كم تبقّى من حدّ ${category}.`;
    return reminders
      ? 'يسجّل وفرة المدفوعات من تنبيهات البنك المدعومة لتراجع ما دفعته وما تبقّى عليك.'
      : 'يحوّل وفرة تنبيهات البنك المدعومة إلى مصاريف مسجّلة دون تسجيل الدخول إلى البنك.';
  },
  trialToday: 'اليوم',
  freeUntil: (date: string) => `التقاط تلقائي مجاني حتى ${date}`,
  afterFree: 'بعد اليوم الثالث يتطلب الالتقاط التلقائي اشتراك برو. يبقى الإدخال اليدوي ولصق التنبيهات والاستيراد والنسخ الاحتياطي مجانياً.',
  trialTodayBody: 'الالتقاط التلقائي يعمل. دون بطاقة.',
  trialTodayBodyOff: 'يمكنك تفعيل الالتقاط التلقائي دون بطاقة.',
  trialEnd: (days: number) => days === 1 ? 'خلال يوم'
    : `خلال ${arabicCount(days, { one: 'يوم', two: 'يومين', few: 'أيام', many: 'يوماً', hundreds: 'يوم' })}`,
  trialEndBody: 'يتوقف الالتقاط التلقائي مؤقتاً. لا يُخصم أي مبلغ، ويبقى سجلك كما هو، ويبقى الإدخال اليدوي والاستيراد مجانيَّين.',
  subscribe: (price: string, period: string) => `\u2067اشترك · \u2068${price}\u2069 ${period}\u2069`,
  planYearly: 'سنوي',
  planWeekly: 'أسبوعي',
  keepFree: 'المتابعة مجاناً',
  continueFree: 'المتابعة دون Pro',
  trialTimelineLabel: 'ما يحدث مع الالتقاط التلقائي المجاني',
};

export const ONBOARDING_E_COPY: Record<Lang, OnboardingECopy> = { en, ar };

export function onboardingECopy(language: string): OnboardingECopy {
  return language === 'ar' ? ar : en;
}
