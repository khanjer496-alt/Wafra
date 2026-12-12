/**
 * Copy for Settings, its "Data and help" sub-screen, the erase dialog and the
 * App Lock screen. English and Arabic keep identical keys (a parity test pins
 * that); counts are functions so Arabic gets its singular, dual and plural.
 *
 * Truth rules this copy is held to:
 * - Keep the plain JSON export distinct from the password-protected backup.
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
  capture: 'Capture',
  notifications: 'Notifications',
  appearance: 'Appearance',
  countryAndCurrency: 'Country and currency',
  privacyAndSecurity: 'Privacy and security',
  theme: 'Theme',
  proTitle: 'Wafra Pro',
  proTrialTitle: 'Free automatic capture',
  captureWorking: (time: string) => `Working · last message ${time}`,
  // "SMS entries", not "added by the reader": a bank message pasted into
  // Import is stored the same way and cannot be told apart.
  smsAllowed: (count: number) =>
    count === 0
      ? 'Allowed · no SMS entries this month yet'
      : `Allowed · ${count} SMS ${count === 1 ? 'entry' : 'entries'} this month`,
  optionalOff: 'Optional · catches alerts some banks only send in their app',
  trustedRow: 'Trusted devices & family',
  trustedDetail: 'Share new relayed items with phones you trust',
  dataAndHelp: 'Data and help',
  dataAndHelpDetail: 'Backup, exports, feedback and erase',
  // Data and help
  yourData: 'Your data',
  helpImprove: 'Help Wafra get better',
  about: 'About',
  advanced: 'Advanced',
  exportPdfDetail: 'Current month or everything',
  exportCsvDetail: 'Every transaction, for a spreadsheet',
  backupTitle: 'Export plain JSON',
  backupDetail: 'A plain JSON file you keep. It is not encrypted.',
  encryptedBackup: 'Create encrypted backup',
  encryptedBackupDetail: 'Protect your ledger with a password before saving or sharing.',
  backupChoosePassword: 'Use a unique password of 12 to 256 characters. Keep it somewhere safe. Wafra cannot recover it.',
  backupPassword: 'Backup password',
  backupRepeatPassword: 'Repeat password',
  backupPasswordInvalid: 'Use 12 to 256 characters without line breaks.',
  backupMismatch: 'The passwords don’t match. Enter them again.',
  backupSave: 'Encrypt and save',
  backupWorking: 'Protecting your backup…',
  backupFailed: 'Wafra couldn’t create or share the encrypted backup. Try again.',
  backupExportTooLarge: 'The ledger exceeds the 16 MB limit for encrypted backups.',
  backupPlainTooLarge: 'The ledger exceeds the 32 MB limit for plain JSON backups.',
  backupPlainFailed: 'Wafra couldn’t export the JSON file. Try again.',
  backupFileTooLarge: 'Choose a backup file smaller than 32 MB.',
  backupUnlock: 'Unlock backup',
  backupUnlockHelp: 'Enter the password you chose when you saved this file. You’ll see a preview before you restore.',
  backupOpening: 'Opening your backup…',
  backupLocked: 'Check the password and try again. The file may also be damaged.',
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
  restoreTitle: 'Restore from a backup',
  restoreDetail: 'Preview an encrypted or plain backup before replacing your data.',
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
  capture: 'الالتقاط',
  notifications: 'الإشعارات',
  appearance: 'المظهر',
  countryAndCurrency: 'الدولة والعملة',
  privacyAndSecurity: 'الخصوصية والأمان',
  theme: 'السمة',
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
  optionalOff: 'اختياري · يلتقط تنبيهات ترسلها بعض البنوك داخل تطبيقها فقط',
  trustedRow: 'الأجهزة الموثوقة والعائلة',
  trustedDetail: 'شارك العناصر الجديدة المنقولة مع هواتف تثق بها',
  dataAndHelp: 'البيانات والمساعدة',
  dataAndHelpDetail: 'النسخ الاحتياطي والتصدير والملاحظات والحذف',
  yourData: 'بياناتك',
  helpImprove: 'ساعد وفرة على التحسن',
  about: 'حول التطبيق',
  advanced: 'متقدم',
  exportPdfDetail: 'الشهر الحالي أو كل شيء',
  exportCsvDetail: 'كل العمليات، لجدول بيانات',
  backupTitle: 'تصدير ملف JSON عادي',
  backupDetail: 'ملف JSON عادي تحتفظ به. الملف غير مشفّر.',
  encryptedBackup: 'إنشاء نسخة احتياطية مشفّرة',
  encryptedBackupDetail: 'احمِ سجلاتك بكلمة مرور قبل الحفظ أو المشاركة.',
  backupChoosePassword: 'استخدم كلمة مرور فريدة من ١٢ إلى ٢٥٦ حرفًا واحتفظ بها في مكان آمن. لا يستطيع وفرة استعادتها.',
  backupPassword: 'كلمة مرور النسخة الاحتياطية',
  backupRepeatPassword: 'أعد كتابة كلمة المرور',
  backupPasswordInvalid: 'استخدم من ١٢ إلى ٢٥٦ حرفًا في سطر واحد.',
  backupMismatch: 'كلمتا المرور غير متطابقتين. أعد كتابتهما.',
  backupSave: 'تشفير وحفظ',
  backupWorking: 'جارٍ تشفير النسخة الاحتياطية…',
  backupFailed: 'تعذّر إنشاء النسخة المشفّرة أو مشاركتها. حاول مجددًا.',
  backupExportTooLarge: 'يتجاوز حجم السجلات الحد الأقصى للنسخ المشفّرة البالغ ١٦ ميغابايت.',
  backupPlainTooLarge: 'يتجاوز حجم السجلات الحد الأقصى لملفات JSON العادية البالغ ٣٢ ميغابايت.',
  backupPlainFailed: 'تعذّر تصدير ملف JSON. حاول مجددًا.',
  backupFileTooLarge: 'اختر نسخة احتياطية أصغر من ٣٢ ميغابايت.',
  backupUnlock: 'فتح النسخة الاحتياطية',
  backupUnlockHelp: 'أدخل كلمة المرور التي اخترتها عند حفظ الملف. ستتمكن من معاينة النسخة قبل الاستعادة.',
  backupOpening: 'جارٍ فتح النسخة الاحتياطية…',
  backupLocked: 'تحقّق من كلمة المرور وحاول مجددًا. قد يكون الملف تالفًا أيضًا.',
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
  restoreTitle: 'الاستعادة من نسخة احتياطية',
  restoreDetail: 'عاين نسخة مشفّرة أو عادية قبل استبدال بياناتك.',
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
