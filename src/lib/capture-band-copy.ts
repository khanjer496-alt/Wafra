/**
 * Words the capture and import screens speak in design language E: capture
 * status, Apple Pay setup, statement import and reading past bank texts.
 * Only strings those screens did not already have live here; everything
 * older stays in its own copy module (details-copy, ios-apple-pay-setup,
 * supplement-copy, motion-android-copy, i18n). English and Arabic carry
 * identical keys (capture-band-copy.test.cjs).
 */

export const captureBandCopyTables = {
  en: {
    /** Capture status: the band figure's label, over the time. */
    lastHandledLabel: 'Last message handled',
    today: 'Today',
    yesterday: 'Yesterday',
    /** Capture status stat tiles (the queue label is details-copy's). */
    inReview: 'in Review',
    addedThisMonth: 'added from alerts this month',
    /** A numbered setup step, spoken with whether its gates are met. */
    step: (index: number, done: boolean) => done ? `Step ${index}, done` : `Step ${index}`,
  },
  ar: {
    lastHandledLabel: 'آخر رسالة عولجت',
    today: 'اليوم',
    yesterday: 'أمس',
    inReview: 'في المراجعة',
    addedThisMonth: 'أُضيفت من التنبيهات هذا الشهر',
    step: (index: number, done: boolean) => done ? `الخطوة ${index}، مكتملة` : `الخطوة ${index}`,
  },
};

type CaptureBandCopy = (typeof captureBandCopyTables)['en'];

export function captureBandCopy(language: string): CaptureBandCopy {
  return language === 'ar' ? captureBandCopyTables.ar : captureBandCopyTables.en;
}

export const activityCopy = {
  en: {
    processed: 'Recent processing', handled: 'Last item processed', waiting: 'Waiting to process',
    noReceipt: 'Nothing processed yet', quiet: 'No recent processing',
    caution: 'Wafra also processes ordinary messages and duplicates.',
    activity: 'Alert activity', received: 'Last delivery to Wafra', first: 'First bank message found',
    latest: 'Latest transaction from an alert', none: 'No entries from alerts yet', monthly: 'alert entries this month',
    review: 'Check these alerts before adding them to your transactions.',
    recovery: 'Open automatic capture settings', off: 'Turn on automatic capture in Settings.',
    recover: 'Choose “Check now” in Settings. Add missing payments by hand.',
    access: 'Check automatic capture access', setup: 'Check the automation in Shortcuts if an alert is missing.',
    banksEmpty: 'No bank names found in saved alerts yet.',
    banksNote: 'This list reflects saved entries. There is no per-bank switch here.',
  },
  ar: {
    processed: 'تمت المعالجة مؤخراً', handled: 'آخر عنصر تمت معالجته', waiting: 'بانتظار المعالجة',
    noReceipt: 'لم يُعالج أي شيء بعد', quiet: 'لا توجد معالجة حديثة',
    caution: 'تعالج وفرة أيضاً الرسائل العادية والمكررة.',
    activity: 'نشاط التنبيهات', received: 'آخر ما وصل إلى وفرة', first: 'أول رسالة بنكية تعرّف عليها وفرة',
    latest: 'أحدث عملية من تنبيه', none: 'لم تُسجّل أي عملية من التنبيهات بعد', monthly: 'عمليات من التنبيهات هذا الشهر',
    review: 'راجع هذه التنبيهات قبل إضافتها إلى عملياتك.',
    recovery: 'فتح إعدادات الالتقاط التلقائي', off: 'فعّل الالتقاط التلقائي من الإعدادات.',
    recover: 'اختر «راجع الآن» في الإعدادات. أضف الدفعات الناقصة بنفسك.',
    access: 'تحقّق من صلاحية الالتقاط التلقائي', setup: 'إذا غاب تنبيه، فتحقّق من الأتمتة في تطبيق الاختصارات.',
    banksEmpty: 'لم يظهر اسم أي بنك في التنبيهات المسجّلة بعد.',
    banksNote: 'تعكس هذه القائمة العمليات المسجّلة. لا يوجد هنا مفتاح لكل بنك.',
  },
} as const;
