/**
 * Copy for Settings, its "Data and help" sub-screen, the erase dialog and the
 * App Lock screen. English and Arabic keep identical keys (a parity test pins
 * that); counts are functions so Arabic gets its singular, dual and plural.
 *
 * Truth rules this copy is held to:
 * - Keep the backup without a password distinct from the password-protected one,
 *   and say that anyone who has its file can read it.
 * - Trusted devices receive future relayed items only; nothing older is copied.
 * - The lock hides the ledger. The encryption key is not bound to the lock, so
 *   the lock screen never claims the ledger "stays encrypted until you unlock".
 */
import type { BiometricKind } from '@/lib/biometric-kind';

type Lang = 'en' | 'ar';

/**
 * Arabic count phrase, by the last two digits as the grammar counts them:
 * 1 and 2 alone take the singular and dual words; a last pair of 3–10 takes
 * the plural (5 أيام, 103 أيام); 11–99 the accusative singular (11 يومًا);
 * and a round hundred or 100+1/100+2 the genitive singular (100 يوم, 101 يوم).
 */
export function arabicCount(
  n: number,
  forms: { one: string; two: string; few: string; many: string; hundreds: string },
): string {
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  const mod100 = n % 100;
  if (mod100 >= 3 && mod100 <= 10) return `${n} ${forms.few}`;
  if (mod100 >= 11) return `${n} ${forms.many}`;
  return `${n} ${forms.hundreds}`;
}

const en = {
  // Settings
  search: 'Search settings',
  noMatches: 'No matching settings',
  showAll: 'Show all settings',
  capture: 'Automatic capture',
  notifications: 'Notifications',
  appearance: 'Appearance',
  countryAndCurrency: 'Country and currency',
  privacyAndSecurity: 'Privacy and security',
  theme: 'Theme',
  sharing: 'Data sharing',
  usageSummary: 'What gets counted',
  productActivity: 'Share app activity',
  productActivitySummary: 'What Superwall receives',
  productActivityQuestion: 'Share app activity with Superwall?',
  productActivityDetail: 'To improve Wafra, Superwall links sessions, screen views, purchase and restore steps, and device details to an SDK ID on this phone. No bank details or account transactions are shared. Turn sharing off anytime in Settings.',
  productActivityAllow: 'Allow sharing',
  productActivitySaveFailed: 'Sharing stopped for this session. Wafra couldn’t save your choice. Check this switch again after restarting.',
  patternsSummary: 'No message text or amounts',
  widgetPrivacy: 'Hide widget amounts',
  widgetPrivacySummary: 'While App Lock is on',
  freeUntil: (date: string) => `Until ${date}`,
  autoAdd: 'Add new kinds of bank alerts automatically',
  autoAddSummary: 'When off, they wait in Review',
  shareFormats: 'Share bank formats',
  shareFormatsSummary: 'What Wafra sends',
  shareFormatsDetail: 'Wafra shares eligible formats you teach or confirm. They include the bank’s wording, sender code, currency and payment direction. Wafra removes amounts, dates and card numbers and checks for names, but may miss some.\n\nPublication requires three independent matches. Turning this off stops future sharing. It doesn’t remove previous contributions.',
  sharingPaused: 'Sharing is paused in Private Mode.',
  currencyLocked: 'Locked once money is recorded',
  proTitle: 'Wafra Pro',
  proTrialTitle: 'Free automatic capture',
  captureWorking: (time: string) => `Working · last message ${time}`,
  // "SMS entries", not "added by the reader": a bank message pasted into
  // Import is stored the same way and cannot be told apart.
  smsAllowed: (count: number) =>
    count === 0
      ? 'Allowed · no SMS entries this month yet'
      : `Allowed · ${count} SMS ${count === 1 ? 'entry' : 'entries'} this month`,
  optionalOff: 'Optional · alerts from bank apps',
  trustedRow: 'Trusted devices & family',
  trustedDetail: 'Share new imports with phones you trust',
  dataAndHelp: 'Data and help',
  dataAndHelpDetail: 'Backup, exports, feedback and erase',
  // Data and help
  yourData: 'Your data',
  helpImprove: 'Help Wafra get better',
  about: 'About',
  advanced: 'Advanced',
  exportPdfDetail: 'Current month or everything',
  exportCsvDetail: 'All transactions',
  backupTitle: 'Backup without a password',
  backupDetail: 'Anyone who has the file can read it',
  encryptedBackup: 'Create encrypted backup',
  encryptedBackupDetail: 'Protected with a password',
  backupChoosePassword: 'Use a unique password of 12 to 256 characters. Keep it somewhere safe. Wafra cannot recover it.',
  backupPassword: 'Backup password',
  backupRepeatPassword: 'Repeat password',
  backupPasswordInvalid: 'Use 12 to 256 characters without line breaks.',
  backupMismatch: 'The passwords don’t match. Enter them again.',
  backupSave: 'Encrypt and save',
  backupWorking: 'Protecting your backup…',
  backupFailed: 'Wafra couldn’t create or share the encrypted backup. Try again.',
  backupExportTooLarge: 'The ledger exceeds the 16 MB limit for encrypted backups.',
  backupPlainTooLarge: 'Your ledger is over the 32 MB limit for this kind of backup.',
  backupPlainFailed: 'Wafra couldn’t save this backup. Try again.',
  backupFileTooLarge: 'Choose a backup file smaller than 32 MB.',
  backupUnlock: 'Unlock backup',
  backupUnlockHelp: 'Enter the password you chose when you saved this file. You’ll see a preview before you restore.',
  backupOpening: 'Opening your backup…',
  backupLocked: 'Check the password and try again. The file may also be damaged.',
  backupRefused: 'This is a Wafra backup, but this version of Wafra can’t read everything in it. Nothing on this phone was changed. Keep the file, update Wafra and try again.',
  backupRefusedUnlocked: 'Your password is right, but this version of Wafra can’t read everything in this backup. Nothing on this phone was changed. Keep the file, update Wafra and try again.',
  backupPreview: 'Review your backup',
  backupCreated: 'Backed up',
  backupDates: 'Transaction dates',
  backupAccounts: 'Accounts',
  backupBills: 'Bills',
  backupTransactions: 'Transactions',
  backupHere: 'On this device now',
  backupIncoming: 'In this backup',
  backupWarning: 'Restoring replaces your accounts, transactions, bills and budgets on this device. Anything missing from the file will be lost. This can’t be undone.',
  backupReplace: 'Replace my data',
  backupChanged: 'Your ledger changed. Open the backup again to review it.',
  backupRestored: 'Backup restored.',
  backupWriteFailed: 'The ledger was replaced, but Wafra couldn’t finish saving it. Keep the backup file and check your device storage.',
  /** After the share sheet closes. No phone tells an app whether the file was kept. */
  backupKeptTitle: 'Did you save the file?',
  backupKeptBody: 'Wafra can’t see where the file went. Keep it somewhere other than this phone.',
  backupKeptYes: 'Yes, it’s saved',
  backupKeptNo: 'Not yet',
  backupLast: (date: string) => `Last backup: ${date}`,
  backupNone: 'No backup yet',
  backupWhy: 'You’ll need a backup file to move to a new phone.',
  backupWithoutReview: 'Payments waiting in Review aren’t included.',
  /** Home's quiet row (backup-reminder.ts): this, then `backupWhy` or `backupLast`. */
  backupRemind: 'Back up your payments',
  backupRemindLater: 'Not now',
  restoreTitle: 'Restore from a backup',
  restoreDetail: 'Preview before replacing your data',
  improveCategories: 'Improve categories',
  merchantsToPlace: (count: number) =>
    count === 0
      ? 'Nothing waiting for a category'
      : `${count} ${count === 1 ? 'item' : 'items'} to place`,
  unreadAlerts: 'Unread alerts',
  unreadFormats: (count: number) =>
    count === 0
      ? 'No formats waiting'
      : `${count} ${count === 1 ? 'format' : 'formats'} Wafra couldn’t read`,
  versionFooter: (version: string) => `Wafra ${version} · No account · No ads`,
  // Erase dialog
  eraseTitle: 'Erase everything?',
  eraseKeep: 'Keep my data',
  eraseConfirm: 'Erase',
  // Lock
  lockTitle: {
    'face-id': 'Face ID lock',
    'touch-id': 'Touch ID lock',
    fingerprint: 'Fingerprint lock',
    face: 'Face unlock',
    iris: 'Iris lock',
    passcode: 'App lock',
  } satisfies Record<BiometricKind, string>,
  /** Apple's own names; other kinds keep the shared Android-first line. */
  lockDetail: {
    'face-id': 'Face ID or your iPhone passcode',
    'touch-id': 'Touch ID or your passcode',
  } as Partial<Record<BiometricKind, string>>,
  unlockWith: {
    'face-id': 'Unlock with Face ID',
    'touch-id': 'Unlock with Touch ID',
    fingerprint: 'Unlock with fingerprint',
    face: 'Unlock with your face',
    iris: 'Unlock with iris',
    passcode: 'Unlock',
  } satisfies Record<BiometricKind, string>,
  lockedTitle: 'Wafra is locked',
  lockedBody: 'Your balances stay hidden until you unlock.',
  lockedRetry: 'That didn’t work. Try again.',
  lockedFallback: 'Your phone passcode works too.',
};

type SettingsCopy = typeof en;

const ar: SettingsCopy = {
  search: 'البحث في الإعدادات',
  noMatches: 'لا توجد إعدادات مطابقة',
  showAll: 'عرض كل الإعدادات',
  capture: 'الالتقاط التلقائي',
  notifications: 'الإشعارات',
  appearance: 'المظهر',
  countryAndCurrency: 'الدولة والعملة',
  privacyAndSecurity: 'الخصوصية والأمان',
  theme: 'السمة',
  sharing: 'مشاركة البيانات',
  usageSummary: 'ما الذي يُحتسب؟',
  productActivity: 'مشاركة نشاط التطبيق',
  productActivitySummary: 'ماذا يتلقّى Superwall؟',
  productActivityQuestion: 'هل تريد مشاركة نشاط التطبيق مع Superwall؟',
  productActivityDetail: 'لتحسين وفرة، يربط Superwall الجلسات والشاشات التي تزورها وخطوات الشراء والاستعادة وتفاصيل الجهاز بمعرّف تنشئه حزمة التطوير (SDK) على هذا الهاتف. لا نشارك بياناتك المصرفية أو عملياتك البنكية. يمكنك إيقاف المشاركة في أي وقت من الإعدادات.',
  productActivityAllow: 'السماح بالمشاركة',
  productActivitySaveFailed: 'توقّفت المشاركة لهذه الجلسة. تعذّر حفظ اختيارك. تحقّق من هذا الخيار مجددًا بعد إعادة تشغيل التطبيق.',
  patternsSummary: 'بلا نص الرسالة أو المبالغ',
  widgetPrivacy: 'إخفاء مبالغ الودجات',
  widgetPrivacySummary: 'عند تشغيل قفل التطبيق',
  freeUntil: (date) => `حتى ${date}`,
  autoAdd: 'إضافة الأنواع الجديدة من تنبيهات البنك تلقائيًا',
  autoAddSummary: 'عند الإيقاف، تنتظر في المراجعة',
  shareFormats: 'مشاركة صيغ رسائل البنك',
  shareFormatsSummary: 'ما الذي يرسله وفرة؟',
  shareFormatsDetail: 'يشارك وفرة الصيغ المؤهلة التي تعلّمه إياها أو تؤكّدها. تشمل الصيغة كلمات البنك ورمز المرسل والعملة واتجاه الدفعة. يحذف وفرة المبالغ والتواريخ وأرقام البطاقات ويفحص الصيغة لاستبعاد الأسماء، لكن قد تفوته بعض الأسماء.\n\nيتطلّب النشر تطابق الصيغة من ثلاثة مصادر مستقلة. إيقاف المشاركة يمنع إرسال صيغ جديدة ولا يحذف المساهمات السابقة.',
  sharingPaused: 'المشاركة متوقفة في الوضع الخاص.',
  currencyLocked: 'تُثبّت عند تسجيل مبلغ',
  proTitle: 'وفرة برو',
  proTrialTitle: 'الالتقاط التلقائي المجاني',
  captureWorking: (time: string) => `يعمل · آخر رسالة ${time}`,
  smsAllowed: (count: number) =>
    count === 0
      ? 'مسموح · لا عمليات من الرسائل هذا الشهر بعد'
      : `مسموح · ${arabicCount(count, {
        one: 'عملية واحدة من الرسائل',
        two: 'عمليتان من الرسائل',
        few: 'عمليات من الرسائل',
        many: 'عملية من الرسائل',
        hundreds: 'عملية من الرسائل',
      })} هذا الشهر`,
  optionalOff: 'اختياري · تنبيهات تطبيقات البنوك',
  trustedRow: 'الأجهزة الموثوقة والعائلة',
  trustedDetail: 'شارك العمليات المستوردة الجديدة مع هواتف تثق بها',
  dataAndHelp: 'البيانات والمساعدة',
  dataAndHelpDetail: 'النسخ الاحتياطي والتصدير والملاحظات والحذف',
  yourData: 'بياناتك',
  helpImprove: 'ساعد وفرة على التحسن',
  about: 'حول التطبيق',
  advanced: 'متقدم',
  exportPdfDetail: 'الشهر الحالي أو كل شيء',
  exportCsvDetail: 'جميع العمليات',
  backupTitle: 'نسخة احتياطية بلا كلمة مرور',
  backupDetail: 'يمكن لأي شخص لديه الملف قراءته',
  encryptedBackup: 'إنشاء نسخة احتياطية مشفّرة',
  encryptedBackupDetail: 'محمية بكلمة مرور',
  backupChoosePassword: 'استخدم كلمة مرور فريدة من 12 إلى 256 حرفًا واحتفظ بها في مكان آمن. لا يستطيع وفرة استعادتها.',
  backupPassword: 'كلمة مرور النسخة الاحتياطية',
  backupRepeatPassword: 'أعد كتابة كلمة المرور',
  backupPasswordInvalid: 'استخدم من 12 إلى 256 حرفًا في سطر واحد.',
  backupMismatch: 'كلمتا المرور غير متطابقتين. أعد كتابتهما.',
  backupSave: 'تشفير وحفظ',
  backupWorking: 'جارٍ تشفير النسخة الاحتياطية…',
  backupFailed: 'تعذّر إنشاء النسخة المشفّرة أو مشاركتها. حاول مجددًا.',
  backupExportTooLarge: 'يتجاوز حجم السجلات الحد الأقصى للنسخ المشفّرة البالغ 16 ميغابايت.',
  backupPlainTooLarge: 'يتجاوز حجم سجلك الحد الأقصى لهذا النوع من النسخ البالغ 32 ميغابايت.',
  backupPlainFailed: 'تعذّر حفظ هذه النسخة. حاول مجددًا.',
  backupFileTooLarge: 'اختر نسخة احتياطية أصغر من 32 ميغابايت.',
  backupUnlock: 'فتح النسخة الاحتياطية',
  backupUnlockHelp: 'أدخل كلمة المرور التي اخترتها عند حفظ الملف. ستتمكن من معاينة النسخة قبل الاستعادة.',
  backupOpening: 'جارٍ فتح النسخة الاحتياطية…',
  backupLocked: 'تحقّق من كلمة المرور وحاول مجددًا. قد يكون الملف تالفًا أيضًا.',
  backupRefused: 'هذه نسخة احتياطية من وفرة، لكن هذا الإصدار من وفرة لا يستطيع قراءة كل ما فيها. لم يتغيّر شيء على هذا الهاتف. احتفظ بالملف وحدّث وفرة ثم حاول مجددًا.',
  backupRefusedUnlocked: 'كلمة المرور صحيحة، لكن هذا الإصدار من وفرة لا يستطيع قراءة كل ما في هذه النسخة الاحتياطية. لم يتغيّر شيء على هذا الهاتف. احتفظ بالملف وحدّث وفرة ثم حاول مجددًا.',
  backupPreview: 'مراجعة النسخة الاحتياطية',
  backupCreated: 'تاريخ النسخة',
  backupDates: 'تواريخ العمليات',
  backupAccounts: 'الحسابات',
  backupBills: 'الفواتير',
  backupTransactions: 'العمليات',
  backupHere: 'على هذا الجهاز حاليًا',
  backupIncoming: 'في هذه النسخة',
  backupWarning: 'ستستبدل الاستعادة حساباتك وعملياتك وفواتيرك وميزانياتك على هذا الجهاز. ستفقد أي بيانات منها لا يشملها الملف. لا يمكن التراجع عن ذلك.',
  backupReplace: 'استبدال بياناتي',
  backupChanged: 'تغيّرت سجلاتك. افتح النسخة مجددًا لمراجعتها.',
  backupRestored: 'تمت استعادة النسخة الاحتياطية.',
  backupWriteFailed: 'استُبدلت السجلات لكن تعذّر إكمال الحفظ. احتفظ بالنسخة الاحتياطية وتحقّق من مساحة التخزين على جهازك.',
  backupKeptTitle: 'هل حفظت الملف؟',
  backupKeptBody: 'لا يستطيع وفرة معرفة مكان الملف. احتفظ به في مكان غير هذا الهاتف.',
  backupKeptYes: 'نعم، حفظته',
  backupKeptNo: 'ليس بعد',
  backupLast: (date: string) => `آخر نسخة احتياطية: ${date}`,
  backupNone: 'لا توجد نسخة احتياطية بعد',
  backupWhy: 'ستحتاج إلى ملف نسخة احتياطية للانتقال إلى هاتف جديد.',
  backupWithoutReview: 'لا تشمل النسخة العمليات التي تنتظر في المراجعة.',
  backupRemind: 'احفظ نسخة احتياطية من عملياتك',
  backupRemindLater: 'ليس الآن',
  restoreTitle: 'الاستعادة من نسخة احتياطية',
  restoreDetail: 'عاين النسخة قبل استبدال بياناتك',
  improveCategories: 'تحسين التصنيفات',
  merchantsToPlace: (count: number) =>
    count === 0
      ? 'لا شيء بانتظار التصنيف'
      : arabicCount(count, {
        one: 'عنصر واحد بانتظار التصنيف',
        two: 'عنصران بانتظار التصنيف',
        few: 'عناصر بانتظار التصنيف',
        many: 'عنصرًا بانتظار التصنيف',
        hundreds: 'عنصر بانتظار التصنيف',
      }),
  unreadAlerts: 'تنبيهات غير مقروءة',
  unreadFormats: (count: number) =>
    count === 0
      ? 'لا توجد صيغ بانتظار المراجعة'
      : arabicCount(count, {
        one: 'صيغة واحدة تعذّرت قراءتها',
        two: 'صيغتان تعذّرت قراءتهما',
        few: 'صيغ تعذّرت قراءتها',
        many: 'صيغة تعذّرت قراءتها',
        hundreds: 'صيغة تعذّرت قراءتها',
      }),
  versionFooter: (version: string) => `وفرة ${version} · بلا حساب · بلا إعلانات`,
  eraseTitle: 'حذف كل شيء؟',
  eraseKeep: 'احتفظ ببياناتي',
  eraseConfirm: 'حذف',
  lockTitle: {
    'face-id': 'قفل Face ID',
    'touch-id': 'قفل Touch ID',
    fingerprint: 'قفل البصمة',
    face: 'فتح القفل بالوجه',
    iris: 'قفل القزحية',
    passcode: 'قفل التطبيق',
  },
  lockDetail: {
    'face-id': 'Face ID أو رمز الآيفون',
    'touch-id': 'Touch ID أو رمز الدخول',
  } as Partial<Record<BiometricKind, string>>,
  unlockWith: {
    'face-id': 'افتح باستخدام Face ID',
    'touch-id': 'افتح باستخدام Touch ID',
    fingerprint: 'افتح باستخدام البصمة',
    face: 'افتح باستخدام وجهك',
    iris: 'افتح باستخدام القزحية',
    passcode: 'فتح',
  },
  lockedTitle: 'وفرة مقفل',
  lockedBody: 'تبقى أرصدتك مخفية حتى تفتح القفل.',
  lockedRetry: 'لم ينجح ذلك. حاول مجددًا.',
  lockedFallback: 'يمكنك أيضًا استخدام رمز قفل هاتفك.',
};

export const SETTINGS_COPY: Record<Lang, SettingsCopy> = { en, ar };

export function settingsCopy(language: string | null | undefined): SettingsCopy {
  return language === 'ar' ? ar : en;
}
