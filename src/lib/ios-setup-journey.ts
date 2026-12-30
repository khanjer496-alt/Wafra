import type { Account, Transaction } from './types';
import type { IosSetupReadiness } from './ios-capture-setup';
import type { IosMessageSetupProgress } from './ios-message-onboarding';

/** Self-confirmed automation plus a working native action, not delivery proof. */
export function futureSetupConfigured(readiness: IosSetupReadiness, confirmed: boolean): boolean {
  return confirmed && (readiness === 'shortcut-proven' || readiness === 'first-alert-captured');
}

/** A declined history review is different from choosing future-only setup. */
export function canFinishIosMessageSetup(
  progress: IosMessageSetupProgress,
  readiness: IosSetupReadiness,
): boolean {
  return futureSetupConfigured(readiness, progress.futureAutomationConfirmed) &&
    (progress.historyStatus === 'complete' ||
      (progress.historyStatus === 'skipped' && progress.historySkippedForNow === true));
}

/**
 * Guidance derived from the existing, saved ledger only. A bank name is NOT a
 * sender ID, an Apple picker value, a new bank connection or a coverage claim.
 * Never infer names from an account label or retain raw Message sender/body.
 */
export function detectedSetupBanks(
  accounts: readonly Account[], transactions: readonly Transaction[],
): string[] {
  const importedAccounts = new Set<string>();
  for (const row of transactions) {
    if (row.source === 'sms') importedAccounts.add(row.accountId);
  }
  const names = new Map<string, string>();
  for (const account of accounts) {
    if (account.archived || !importedAccounts.has(account.id)) continue;
    const raw = account.bankName;
    if (typeof raw !== 'string' || raw.length > 100 ||
      /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u.test(raw)) continue;
    const name = raw.normalize('NFKC').trim().replace(/\s+/gu, ' ');
    if (name) names.set(name.toLocaleLowerCase('en-US'), name);
  }
  return [...names.values()];
}

// Localized together so this trial cannot accidentally change shared onboarding
// contracts elsewhere. No fixed duration or recent-only default is promised.
const COPY = {
  en: {
    intro: 'New alerts first. Past messages when you’re ready.',
    historyRequest: 'Checks every past message this shortcut can reach, not just the last 30 days.',
    historyPending: 'History not imported yet.',
    historyRunning: 'History unfinished. New-alert setup is still available.',
    historyComplete: 'The completed history import was saved.',
    detected: 'Banks found in your saved transactions',
    detectedHelp: 'These bank names are only a guide. Apple’s Sender picker cannot select bank SMS IDs, so leave Sender empty and let Wafra filter on this iPhone.',
    noBanks: 'No banks recognised from saved transactions yet. You can continue using Wafra and revisit automatic capture later.',
    senderHelp: 'Apple lists Contacts only as senders. Leave Sender empty — do not create a fake contact. Wafra keeps bank alerts and discards other messages on this iPhone.',
    configureWhileImporting: 'Set up future alerts',
    checkTitle: 'Check your setup',
    needsSetup: 'New alerts not set up yet.',
    proofOnly: 'The shortcut check passed. You still need to confirm the Message automation.',
    waiting: 'Setup checked — waiting for your first bank alert.',
    applePayWaiting: 'Apple Pay is set up — waiting for your first purchase.',
    received: 'Your first bank alert was read. This does not mean every purchase will arrive.',
    proofHelp: 'This check tests only the shortcut. The first real bank alert shows that the rest works. You do not need to make a purchase to finish setup.',
  },
  ar: {
    intro: 'التنبيهات الجديدة أولاً، والرسائل السابقة عندما تكون مستعداً.',
    historyRequest: 'يفحص كل الرسائل السابقة التي يصل إليها هذا الاختصار، وليس آخر 30 يوماً فقط.',
    historyPending: 'لم يُستورد السجل بعد.',
    historyRunning: 'السجل غير مكتمل. يمكنك إعداد التنبيهات الجديدة دون إعادة ضبط هذا الاستيراد.',
    historyComplete: 'حُفظ استيراد السجل المكتمل.',
    detected: 'البنوك الموجودة في عملياتك المحفوظة',
    detectedHelp: 'أسماء البنوك للإرشاد فقط. لا تستطيع قائمة المرسلين لدى Apple تحديد معرّفات رسائل البنوك، لذلك اترك المرسل فارغاً ودع وفرة يصفّي على هذا الآيفون.',
    noBanks: 'لم نتعرّف على بنوك من عمليات محفوظة بعد. يمكنك متابعة استخدام وفرة والعودة إلى الالتقاط التلقائي لاحقاً.',
    senderHelp: 'تعرض Apple جهات الاتصال فقط كمرسلين. اترك المرسل فارغاً — لا تنشئ جهة اتصال وهمية. يحتفظ وفرة بتنبيهات البنك ويتجاهل بقية الرسائل على هذا الآيفون.',
    configureWhileImporting: 'إعداد التنبيهات الجديدة',
    checkTitle: 'التحقق من الإعداد',
    needsSetup: 'إعداد التنبيهات الجديدة غير مكتمل.',
    proofOnly: 'نجح فحص الاختصار. ما زالت أتمتة الرسائل تحتاج إلى تأكيدك.',
    waiting: 'فُحص الإعداد — بانتظار أول تنبيه بنكي.',
    applePayWaiting: 'أُعدّ Apple Pay — بانتظار أول عملية شراء.',
    received: 'قُرئ أول تنبيه من بنكك. هذا لا يعني وصول كل عملية شراء.',
    proofHelp: 'يختبر هذا الفحص الاختصار فقط. أول تنبيه حقيقي من بنكك يبيّن أن الباقي يعمل. لا تحتاج إلى إجراء عملية شراء لإنهاء الإعداد.',
  },
} as const;

export function iosSetupJourneyCopy(language: string) {
  return language === 'ar' ? COPY.ar : COPY.en;
}
