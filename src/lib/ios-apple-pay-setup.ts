import type { WafraLiveCaptureStatus } from '../../modules/wafra-live-capture';
import { isCaptureTimestamp } from './ios-capture-health';
import { iosShortcutsCarryAutomations, type IosOneSwitchStorage } from './ios-setup-availability';

export const IOS_APPLE_PAY_SHORTCUT_NAME = 'Wafra Apple Pay v1';

export { iosSupportsApplePayAutomation } from './ios-setup-availability';

/**
 * iOS 27 one-switch Apple Pay.
 *
 * iOS 27 keeps an automation inside the Shortcut that runs it, and a shared
 * Shortcut carries it (the bank-text Shortcut that works this way is described
 * in ios-setup-availability.ts). "Wafra Apple Pay v2" is the v1 action graph
 * plus the Wallet trigger, which Shortcuts shows as "When Any Card is tapped".
 * So setup is: add the Shortcut, turn its Automation switch on. Nobody builds
 * a Wallet automation by hand.
 *
 * Wafra cannot read Shortcuts' library, so which Shortcut this iPhone was set
 * up with is remembered under its own key. It is kept outside the
 * setup-progress record on purpose: that record is parsed strictly, and an
 * older bundle would discard the whole record if it met a field it does not
 * know.
 */
export const IOS_APPLE_PAY_ONE_SWITCH_SHORTCUT_NAME = 'Wafra Apple Pay v2';
/**
 * Apple's public share of the same signed Wafra Apple Pay v2 file this binary
 * bundles. Setup opens it first while IOS_ONE_SWITCH_LINK_FIRST
 * (ios-setup-availability.ts) is on, as it does for the bank-text Shortcut:
 * such a link hands over to Shortcuts' own "Add Shortcut" sheet, which spares
 * the share sheet and its "pick Shortcuts" step (what was seen on a device is
 * recorded there, for the bank-text link).
 * `scripts/release/check-ios-one-switch-link.mjs` stops a build whose link no
 * longer serves the bundled file. The bundled file is still the route when the
 * link cannot be opened, and behind the owner's "Add it another way".
 */
export const IOS_APPLE_PAY_ONE_SWITCH_SHORTCUT_LINK = 'https://www.icloud.com/shortcuts/136ea074b8ae41b58bae87d65a124fbf';
export const IOS_APPLE_PAY_ONE_SWITCH_INSTALLED_KEY = 'wafra/ios-apple-pay-one-switch/v1';

// A bundled Shortcut is run, and its file accepted, by its exact name. Only
// the names this binary ships are known, so no caller text reaches a URL.
const APPLE_PAY_SHORTCUT_NAMES: ReadonlySet<string> = new Set([
  IOS_APPLE_PAY_SHORTCUT_NAME, IOS_APPLE_PAY_ONE_SWITCH_SHORTCUT_NAME,
]);

/** The permission check: runs the Shortcut this iPhone uses, by name, with no input. */
export function iosApplePayCheckUrl(fromOnboarding: boolean, name: string = IOS_APPLE_PAY_SHORTCUT_NAME): string {
  if (!APPLE_PAY_SHORTCUT_NAMES.has(name)) throw new Error('invalid_apple_pay_shortcut_name');
  const callback = (result: string) => encodeURIComponent(
    `wafra://ios-apple-pay-setup?shortcutResult=${result}${fromOnboarding ? '&fromOnboarding=1' : ''}`,
  );
  // No input: the bundled graph runs only the separate setup-proof action.
  return `shortcuts://x-callback-url/run-shortcut?name=${encodeURIComponent(name)}` +
    `&x-success=${callback('success')}&x-cancel=${callback('cancel')}&x-error=${callback('error')}`;
}

/** Whether `value` is the bundled file of the named Shortcut and nothing else. */
export function isBundledApplePayShortcutUri(value: string, name: string = IOS_APPLE_PAY_SHORTCUT_NAME): boolean {
  if (!APPLE_PAY_SHORTCUT_NAMES.has(name)) return false;
  try {
    const uri = new URL(value);
    return uri.protocol === 'file:' && uri.hostname === '' && uri.search === '' && uri.hash === '' &&
      decodeURIComponent(uri.pathname).endsWith(`/WafraLiveCaptureResources.bundle/${name}.shortcut`);
  } catch { return false; }
}

/**
 * Whether Apple Pay setup should use the one-switch Shortcut.
 *
 * An iPhone that already has a working Apple Pay automation keeps the older
 * setup: that hand-built automation survives the iOS 27 upgrade and still
 * runs, and adding the new Shortcut beside it would run both on every tap.
 * Two things say such an automation exists: the owner confirmed it in Wafra,
 * or an Apple Pay purchase has already reached this iPhone (only an
 * automation delivers one; the owner may simply never have tapped "I saved
 * the automation"). Everyone else on iOS 27 gets one-switch, including
 * someone who added or tested the older Shortcut and nothing more: the setup
 * proof only shows that a Shortcut ran, not that an automation exists. Once
 * this iPhone has started the one-switch install it stays on that path.
 */
export function resolveIosApplePayOneSwitch(input: {
  osVersion: unknown;
  /** This binary can hand out the one-switch Shortcut file. */
  shortcutBundled: boolean;
  /** This iPhone started the one-switch install (saved marker). */
  installed: boolean;
  /** Saved Apple Pay setup says an automation was confirmed. */
  olderAutomationConfirmed: boolean;
  /** An Apple Pay purchase has reached this iPhone (native status). */
  olderAutomationDelivered?: boolean;
}): boolean {
  if (input.shortcutBundled !== true || !iosShortcutsCarryAutomations(input.osVersion)) return false;
  if (input.installed) return true;
  return input.olderAutomationConfirmed !== true && input.olderAutomationDelivered !== true;
}

/** A failed read means "not known": setup then follows what the saved progress implies. */
export async function readIosApplePayOneSwitchInstalled(storage: IosOneSwitchStorage): Promise<boolean> {
  try {
    return await storage.getItem(IOS_APPLE_PAY_ONE_SWITCH_INSTALLED_KEY) === '1';
  } catch {
    return false;
  }
}

/** Rejects when the marker cannot be saved; the caller then hands nothing over. */
export async function markIosApplePayOneSwitchInstalled(storage: IosOneSwitchStorage): Promise<void> {
  await storage.setItem(IOS_APPLE_PAY_ONE_SWITCH_INSTALLED_KEY, '1');
}

export async function clearIosApplePayOneSwitchInstalled(storage: IosOneSwitchStorage): Promise<void> {
  await storage.removeItem(IOS_APPLE_PAY_ONE_SWITCH_INSTALLED_KEY);
}

/**
 * A permission check answers for the attempt it was run in. Once adding the
 * Shortcut has been started (`futureAttemptStartedAt`), an older check
 * belongs to an earlier copy: the new one has not been allowed to reach
 * Wafra yet. Saved progress from before attempts were timed has no start
 * time, and any check still counts there.
 */
export function applePayCheckIsCurrent(
  status: Pick<WafraLiveCaptureStatus, 'applePaySetupProofAt'> | null | undefined,
  progress: { futureAttemptStartedAt?: number } = {},
): boolean {
  const proofAt = status?.applePaySetupProofAt;
  if (!isCaptureTimestamp(proofAt)) return false;
  return progress.futureAttemptStartedAt === undefined || proofAt >= progress.futureAttemptStartedAt;
}

export function resolveApplePaySetupState(
  status: WafraLiveCaptureStatus | null,
  progress: { futureCaptureSource?: string; futureShortcutConfirmed?: boolean; futureAutomationConfirmed?: boolean;
    futureAttemptStartedAt?: number; futureAutomationRelink?: boolean } = {},
) {
  const active = status?.enabled === true && status.entitled === true;
  const installed = progress.futureCaptureSource === 'apple-pay' && progress.futureShortcutConfirmed === true;
  const checked = active && applePayCheckIsCurrent(status, progress);
  // A one-switch Shortcut added again arrives with its Automation switch off:
  // the earlier confirmation was for the copy it replaced (futureAutomationRelink).
  const confirmed = progress.futureCaptureSource === 'apple-pay' && progress.futureAutomationConfirmed === true &&
    progress.futureAutomationRelink !== true;
  const received = isCaptureTimestamp(status?.firstApplePayReceivedAt);
  const incomplete = isCaptureTimestamp(status?.lastApplePayIncompleteAt) &&
    (!isCaptureTimestamp(status?.lastApplePayReceivedAt) || status.lastApplePayIncompleteAt >= status.lastApplePayReceivedAt);
  const pending = typeof status?.applePayPending === 'number' && Number.isSafeInteger(status.applePayPending) && status.applePayPending >= 0
    ? status.applePayPending : 0;
  return { active, installed, checked, confirmed, received, incomplete, pending, canConfirm: active && installed && checked };
}

/** One recent Apple Pay receipt and the Wallet card text it carried (observe-only). */
export interface ApplePayCardObservation {
  receivedAt: number;
  /** null: the automation supplied no usable Card or Pass value. */
  cardOrPass: string | null;
}

const MAX_CARD_OBSERVATIONS = 5;
/** Mirrors WafraLiveCaptureStore.maxApplePayCardOrPassCharacters (UTF-16 units). */
export const MAX_APPLE_PAY_CARD_OR_PASS_LENGTH = 80;
const UNSAFE_CARD_RE = /[\u0000-\u001F\u007F-\u009F\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/u;

/** Accepts exactly what the native sanitizer can emit: trimmed, bounded, no unsafe scalars. */
export const usableCardOrPass = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value === value.trim() &&
  value.length <= MAX_APPLE_PAY_CARD_OR_PASS_LENGTH && !UNSAFE_CARD_RE.test(value) &&
  Array.from(value).every(character => {
    const codePoint = character.codePointAt(0)!;
    return codePoint < 0xd800 || codePoint > 0xdfff;
  });

/**
 * Validate the native diagnostic rows, newest first. Anything malformed is
 * skipped: this list is for the owner to read, never an input to money.
 */
export function parseApplePayCardObservations(rows: unknown): ApplePayCardObservation[] {
  if (!Array.isArray(rows)) return [];
  const observations: ApplePayCardObservation[] = [];
  for (const row of rows.slice(-MAX_CARD_OBSERVATIONS)) {
    if (typeof row !== 'string' || row.length > 1024) continue;
    let value: unknown;
    try { value = JSON.parse(row); } catch { continue; }
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const record = value as Record<string, unknown>;
    if (Object.keys(record).some(key => key !== 'receivedAt' && key !== 'cardOrPass')) continue;
    if (!isCaptureTimestamp(record.receivedAt)) continue;
    if ('cardOrPass' in record && !usableCardOrPass(record.cardOrPass)) continue;
    observations.push({ receivedAt: record.receivedAt, cardOrPass: usableCardOrPass(record.cardOrPass) ? record.cardOrPass : null });
  }
  return observations.reverse();
}

const COPY = {
  en: {
    title: 'Apple Pay purchases', subtitle: 'Wafra Apple Pay setup · iOS 17 or later',
    intro: 'Capture new card taps with Apple Pay. The first purchase from each card asks which account it belongs to. After that, purchases from that card are added automatically.',
    scope: 'This covers positive purchase amounts. It does not import Wallet history, refunds, card numbers or payment status. No bank selection is needed here.',
    unsupported: 'Wafra Apple Pay setup needs iOS 17 or later, when Wallet automations arrived. Use regular bank-message setup on earlier versions.',
    checking: 'Checking Apple Pay capture support…', update: 'Update Wafra to a build with Apple Pay capture before continuing.',
    enable: 'Turn on automatic capture on this iPhone', inactive: 'Automatic capture is not active. Check your Wafra Pro access before continuing.',
    addTitle: '1. Add the Shortcut',
    addHelp: 'Choose Shortcuts in the share sheet, then Add Shortcut. If it says you already have it, tap Cancel: yours is ready. Keep the name Wafra Apple Pay v1. Then come back to Wafra: it runs the check below by itself.',
    add: 'Add Apple Pay Shortcut', installedButton: 'I added the Shortcut', installed: 'Shortcut marked as added. The check below proves it.', notInstalled: 'Installation has not been confirmed.',
    checkTitle: '2. Check permissions',
    checkHelp: 'Keep your iPhone unlocked. Run the permission check without input and allow access to Wafra if asked.',
    runCheck: 'Run permission check', checked: 'Permission check received. This does not prove that a card tap reaches Wafra.',
    waitingCheck: 'No Apple Pay permission check received yet. Run the check, then return here.',
    automationTitle: '3. Choose the card in Shortcuts',
    // iOS 17–26: a personal Transaction automation that runs the Shortcut.
    automationStepsLegacy: [
      'In Shortcuts, tap Automation, then +. Choose Wallet (called Transaction on some iOS versions).',
      'Under When I tap, choose only the cards whose bank does not text you (bank texts already reach Wafra). Pick Run Immediately and keep Notify When Run off, then tap Next.',
      'Choose Wafra Apple Pay v1. Tap Done if it appears, then return here to confirm.',
    ],
    // iOS 27: shortcuts carry their own automations.
    automationSteps: [
      'Open Wafra Apple Pay v1 in the Shortcuts editor. In its Automation section, add a Transaction trigger.',
      'Choose the Wallet card you use with Apple Pay and Run Immediately. Keep Amount and Merchant bound to Shortcut Input in the existing actions.',
      'Save the automation, then return here to confirm. Repeat for another card if needed.',
    ],
    // iOS 27 one-switch: Wafra Apple Pay v2 carries its own Wallet automation,
    // so the owner adds it and turns one switch on. The first help is for
    // Apple's link, the second for the bundled file through the share sheet.
    oneSwitchAddHelp: 'Tap the button, then Add Shortcut, tap the arrow beside “When Any Card is tapped” and turn on Automation. If it says you already have it, tap Cancel: yours is kept. Then come back to Wafra: it runs the check below by itself.',
    oneSwitchAddFileHelp: 'Choose Shortcuts in the share sheet, then Add Shortcut, tap the arrow beside “When Any Card is tapped” and turn on Automation. If it says you already have it, tap Cancel: yours is kept. Then come back to Wafra: it runs the check below by itself.',
    // One-switch wording for lines that otherwise describe the hand-built automation.
    oneSwitchConfirmed: 'Automation is on, confirmed by you',
    oneSwitchIncomplete: 'Wallet reached Wafra without usable purchase details. No purchase was added from that event. If it keeps happening, delete Wafra Apple Pay v2 in Shortcuts and add it again here.',
    oneSwitchPrivacy: 'Only the amount, currency, merchant and card or pass name that Wallet passes to the Shortcut are saved on this iPhone. Wafra cannot see or switch the Automation for you. Manage it in Shortcuts.',
    oneSwitchFailed: 'The check did not finish. If Shortcuts has no Wafra Apple Pay v2, add it above. If it has two, keep one and delete the other, then run the check again.',
    oneSwitchAdd: 'Open Shortcuts', oneSwitchUseFile: 'Add it another way',
    oneSwitchTitle: 'Is Automation on?',
    oneSwitchBody: 'Open Wafra Apple Pay v2 and tap the arrow beside “When Any Card is tapped”. The Automation switch is there.',
    oneSwitchOpen: 'Show me the switch', oneSwitchConfirm: 'Yes, it’s on',
    confirm: 'I saved the Apple Pay automation', confirmed: 'Automation confirmed by you',
    actualTitle: 'Purchase delivery', waiting: 'Waiting for the first Apple Pay purchase. No test purchase is required to finish setup.',
    received: 'An Apple Pay event reached this iPhone. A card you already confirmed is added automatically; otherwise check Review. This does not confirm that the payment went through.',
    incomplete: 'Wallet reached Wafra without usable purchase details. No purchase was added from that event. Check that Amount and Merchant come from Shortcut Input.',
    pending: 'Apple Pay purchases waiting to be checked or added', last: 'Last Apple Pay event received',
    cardTitle: 'Card or Pass from Wallet',
    cardHelp: 'What Wallet passed with each recent event. The first purchase from each card asks which account it belongs to; later ones from that card are added automatically. The card name stays on this iPhone. Older or manually built automations do not send it, so their purchases wait in Review.',
    linksTitle: 'Added automatically',
    linksHelp: 'Purchases from these cards go straight to their account. Forget a card to choose its account again on its next purchase.',
    linkGone: 'account removed or hidden, so purchases ask again',
    linkAmbiguous: 'confirmed on two accounts. More than one card may share this name, so its purchases always ask. Forget it to choose again',
    forget: 'Forget',
    cardMissing: 'No card name sent (optional)',
    review: 'Open Review', reviewOnboarding: 'Finish setup to open Review and choose the account for captured purchases.',
    manual: 'Set up the action manually', manualHelp: [
      'In Shortcuts, run Wafra’s “Check Wafra Apple Pay setup” action once with your iPhone unlocked. Allow access when asked. This adds no purchase.',
      'Create a Transaction automation for your card and choose Run Immediately. Add “Capture Apple Pay purchase”.',
      'Bind Wallet amount to the Amount property of Shortcut Input. Keep the whole currency amount; do not convert it to text or a number. Bind Merchant to the Merchant property of Shortcut Input.',
      'Save the automation and return here. Use the installation confirmation button once the action is in place.',
    ],
    open: 'Open Shortcuts', refresh: 'Check setup status', back: 'Back to setup',
    failed: 'The permission check did not finish. Add the Shortcut first, keep its original name, then run it again with your iPhone unlocked.',
    missing: 'Could not open or share the Shortcut. Check that Apple Shortcuts is installed, or use the manual steps.',
    error: 'Could not complete this step. Try again. Your existing transactions are unchanged.',
    confirmNeeded: 'Confirm the Shortcut is installed and run its permission check before confirming the automation.',
    privacy: 'Only the amount, currency, merchant and card or pass name passed by your automation are saved on this iPhone. Wafra cannot inspect or create the card automation for you. Manage it in Shortcuts.',
  },
  ar: {
    title: 'مشتريات Apple Pay', subtitle: 'إعداد Apple Pay في وفرة · iOS 17 أو أحدث',
    intro: 'التقط عمليات الشراء الجديدة بالبطاقة عبر Apple Pay. أول عملية من كل بطاقة تسألك عن الحساب الذي تنتمي إليه، وبعدها تُضاف مشتريات تلك البطاقة تلقائياً.',
    scope: 'يشمل هذا المبالغ الموجبة للمشتريات فقط. لا يستورد سجل المحفظة أو المبالغ المستردة أو أرقام البطاقات أو حالة الدفع. لا تحتاج إلى اختيار البنك هنا.',
    unsupported: 'يحتاج إعداد Apple Pay في وفرة إلى iOS 17 أو أحدث، حين وصلت أتمتة المحفظة. استخدم إعداد رسائل البنك المعتاد في الإصدارات الأقدم.',
    checking: 'جارٍ فحص دعم التقاط Apple Pay…', update: 'حدّث وفرة إلى إصدار يدعم التقاط Apple Pay قبل المتابعة.',
    enable: 'تفعيل الالتقاط التلقائي على هذا الآيفون', inactive: 'الالتقاط التلقائي غير نشط. تحقّق من صلاحية وفرة برو قبل المتابعة.',
    addTitle: '1. أضف الاختصار',
    addHelp: 'اختر الاختصارات من قائمة المشاركة ثم إضافة الاختصار. إذا ظهر أنه موجود لديك، اضغط «إلغاء»: اختصارك جاهز. احتفظ بالاسم Wafra Apple Pay v1. ثم عد إلى وفرة: سيشغّل الفحص أدناه تلقائياً.',
    add: 'إضافة اختصار Apple Pay', installedButton: 'أضفت الاختصار', installed: 'سُجّل الاختصار كمُضاف. الفحص أدناه يثبت ذلك.', notInstalled: 'لم يُؤكّد تثبيت الاختصار بعد.',
    checkTitle: '2. تحقّق من الأذونات',
    checkHelp: 'أبقِ الآيفون مفتوحاً. شغّل فحص الأذونات دون إدخال واسمح بالوصول إلى وفرة عند الطلب.',
    runCheck: 'تشغيل فحص الأذونات', checked: 'وصل فحص الأذونات. هذا لا يثبت وصول عمليات البطاقة إلى وفرة.',
    waitingCheck: 'لم يصل فحص أذونات Apple Pay بعد. شغّل الفحص ثم عد إلى هنا.',
    automationTitle: '3. اختر البطاقة في الاختصارات',
    automationStepsLegacy: [
      'في الاختصارات، اضغط «الأتمتة» ثم +. اختر «المحفظة» (تسمى «المعاملة» في بعض إصدارات iOS).',
      'تحت «عندما أضغط»، اختر فقط البطاقات التي لا يرسل بنكها رسائل (رسائل البنك تصل وفرة أصلاً). اختر «تشغيل فوراً» وأبقِ «الإشعار عند التشغيل» متوقفاً، ثم «التالي».',
      'اختر Wafra Apple Pay v1. اضغط «تم» إن ظهر، ثم عد إلى هنا للتأكيد.',
    ],
    automationSteps: [
      'افتح Wafra Apple Pay v1 في محرّر الاختصارات. من قسم الأتمتة فيه، أضف مشغّل المعاملة.',
      'اختر بطاقة المحفظة التي تستخدمها مع Apple Pay و«تشغيل فوراً». أبقِ المبلغ والتاجر مرتبطَين بإدخال الاختصار في الإجراءات الموجودة.',
      'احفظ الأتمتة ثم عد إلى هنا للتأكيد. كرّر ذلك لبطاقة أخرى عند الحاجة.',
    ],
    oneSwitchAddHelp: 'اضغط الزر ثم «إضافة اختصار»، ثم اضغط السهم بجانب «عند الضغط على أي بطاقة» وفعّل «الأتمتة». إذا ظهر أنه موجود لديك، اضغط «إلغاء»: اختصارك باقٍ كما هو. ثم عد إلى وفرة: سيشغّل الفحص أدناه تلقائياً.',
    oneSwitchAddFileHelp: 'اختر «الاختصارات» من قائمة المشاركة ثم «إضافة اختصار»، ثم اضغط السهم بجانب «عند الضغط على أي بطاقة» وفعّل «الأتمتة». إذا ظهر أنه موجود لديك، اضغط «إلغاء»: اختصارك باقٍ كما هو. ثم عد إلى وفرة: سيشغّل الفحص أدناه تلقائياً.',
    oneSwitchConfirmed: 'الأتمتة مفعّلة، بتأكيدك',
    oneSwitchIncomplete: 'وصلت المحفظة إلى وفرة دون تفاصيل شراء صالحة. لم تُضف عملية من هذا الحدث. إذا تكرّر ذلك، احذف Wafra Apple\u00A0Pay v2 من الاختصارات ثم أضفه من هنا مجدداً.',
    oneSwitchPrivacy: 'يُحفظ على هذا الآيفون فقط المبلغ والعملة والتاجر واسم البطاقة التي تمرّرها المحفظة إلى الاختصار. لا يستطيع وفرة رؤية الأتمتة أو تفعيلها نيابةً عنك. أدِرها من الاختصارات.',
    oneSwitchFailed: 'لم يكتمل الفحص. إذا لم يكن Wafra Apple\u00A0Pay v2 موجوداً في الاختصارات فأضفه من الأعلى. وإذا وُجدت نسختان فأبقِ واحدة واحذف الأخرى، ثم شغّل الفحص مجدداً.',
    oneSwitchAdd: 'افتح الاختصارات', oneSwitchUseFile: 'أضفه بطريقة أخرى',
    oneSwitchTitle: 'هل الأتمتة مفعّلة؟',
    oneSwitchBody: 'افتح Wafra Apple\u00A0Pay v2 واضغط السهم بجانب «عند الضغط على أي بطاقة». ستجد مفتاح «الأتمتة» هناك.',
    oneSwitchOpen: 'أرني المفتاح', oneSwitchConfirm: 'نعم، مفعّلة',
    confirm: 'حفظت أتمتة Apple Pay', confirmed: 'الأتمتة مؤكَّدة منك',
    actualTitle: 'وصول المشتريات', waiting: 'بانتظار أول عملية شراء عبر Apple Pay. لا تحتاج إلى إجراء شراء تجريبي لإكمال الإعداد.',
    received: 'وصل حدث Apple Pay إلى هذا الآيفون. البطاقة التي أكّدتها سابقاً تُضاف عملياتها تلقائياً، وإلا فافتح المراجعة. هذا لا يؤكد اكتمال الدفع.',
    incomplete: 'وصلت المحفظة إلى وفرة دون تفاصيل شراء صالحة. لم تُضف عملية من هذا الحدث. تحقّق من أن المبلغ والتاجر مأخوذان من إدخال الاختصار.',
    pending: 'عمليات Apple Pay بانتظار المراجعة أو الإضافة', last: 'آخر حدث Apple Pay وصل',
    cardTitle: 'البطاقة من المحفظة',
    cardHelp: 'ما مرّرته المحفظة مع كل حدث حديث. أول عملية من كل بطاقة تسألك عن الحساب الذي تنتمي إليه، وتُضاف العمليات اللاحقة من تلك البطاقة تلقائياً. يبقى اسم البطاقة على هذا الآيفون. الأتمتة الأقدم أو المُعدّة يدوياً لا ترسله، فتنتظر مشترياتها في المراجعة.',
    linksTitle: 'تُضاف تلقائياً',
    linksHelp: 'مشتريات هذه البطاقات تذهب مباشرة إلى حسابها. انسَ البطاقة لتختار حسابها من جديد في عمليتها التالية.',
    linkGone: 'الحساب محذوف أو مخفي، لذا ستسألك العمليات مجدداً',
    linkAmbiguous: 'أُكّدت على حسابين. قد تحمل أكثر من بطاقة هذا الاسم، لذا تسألك عملياتها دائماً. انسَها لتختار من جديد',
    forget: 'نسيان',
    cardMissing: 'لم يُرسل اسم البطاقة (اختياري)',
    review: 'فتح المراجعة', reviewOnboarding: 'أكمل الإعداد لفتح المراجعة واختيار الحساب للمشتريات الملتقطة.',
    manual: 'إعداد الإجراء يدوياً', manualHelp: [
      'شغّل إجراء وفرة «التحقق من إعداد Apple Pay في وفرة» مرة في الاختصارات والآيفون مفتوح. اسمح بالوصول عند الطلب. لا يضيف ذلك عملية شراء.',
      'أنشئ أتمتة معاملة لبطاقتك واختر تشغيل فوراً. أضف إجراء «التقاط عملية Apple Pay».',
      'اربط مبلغ المحفظة بخاصية المبلغ في إدخال الاختصار. احتفظ بالمبلغ مع العملة ولا تحوّله إلى نص أو رقم. اربط التاجر بخاصية التاجر في إدخال الاختصار.',
      'احفظ الأتمتة ثم عد إلى هنا. استخدم زر تأكيد التثبيت بعد إضافة الإجراء.',
    ],
    open: 'فتح الاختصارات', refresh: 'فحص حالة الإعداد', back: 'العودة إلى الإعداد',
    failed: 'لم يكتمل فحص الأذونات. أضف الاختصار أولاً واحتفظ باسمه الأصلي ثم شغّله مجدداً والآيفون مفتوح.',
    missing: 'تعذّر فتح الاختصار أو مشاركته. تحقّق من تثبيت اختصارات Apple أو استخدم الخطوات اليدوية.',
    error: 'تعذّر إكمال هذه الخطوة. حاول مجدداً. عملياتك الحالية لم تتغير.',
    confirmNeeded: 'أكّد تثبيت الاختصار وشغّل فحص الأذونات قبل تأكيد الأتمتة.',
    privacy: 'يُحفظ على هذا الآيفون فقط المبلغ والعملة والتاجر واسم البطاقة التي تمرّرها الأتمتة. لا يستطيع وفرة فحص أتمتة البطاقة أو إنشاؤها نيابةً عنك. أدِرها من الاختصارات.',
  },
} as const;

export const iosApplePayCopy = (language: string) => COPY[language === 'ar' ? 'ar' : 'en'];
