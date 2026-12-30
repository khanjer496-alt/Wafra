/**
 * Every automatic iPhone capture path (bank texts, notifications, Apple Pay)
 * runs through App Intents, which arrived in iOS 16. Parsed as the native
 * module gate parses it (capture.ts): a whole-number major, unknown is 0.
 */
export function iosSupportsLiveCapture(version: unknown): boolean {
  const major = typeof version === 'number' ? Math.trunc(version) : Number.parseInt(String(version), 10);
  return Number.isFinite(major) && major >= 16;
}

/**
 * Product exposure only: older captured Apple Pay records remain valid.
 * Wallet Transaction automations arrived in iOS 17; before iOS 27 the owner
 * builds a personal automation that runs the bundled Shortcut.
 */
export function iosSupportsApplePayAutomation(version: unknown): boolean {
  if (typeof version !== 'string' && typeof version !== 'number') return false;
  const value = String(version);
  if (!/^\d+(?:\.\d+)*$/.test(value)) return false;
  const parts = value.split('.').map(Number);
  return parts.every(Number.isSafeInteger) && parts[0] >= 17;
}

/** A view choice, never a mutation of the owner's saved source or receipts. */
export function visibleIosSetupSource(source: unknown, available: { applePay: boolean; notification: boolean }):
  'message' | 'apple-pay' | 'notification' {
  if (source === 'apple-pay' && available.applePay) return 'apple-pay';
  if (source === 'notification' && available.notification) return 'notification';
  return 'message';
}

/** iOS 27 shortcuts carry their own automations; earlier versions use a personal automation. */
export function iosShortcutsCarryAutomations(version: unknown): boolean {
  if (typeof version !== 'string' && typeof version !== 'number') return false;
  const major = Number(String(version).split('.')[0]);
  return Number.isSafeInteger(major) && major >= 27;
}

/**
 * How the owner says their bank tells them about a payment. The same three
 * answers first-run stores as `OnboardingAlertDelivery` ('neither' and
 * 'unsure' are one answer here: both mean no text to read).
 */
export type IosBankAlertAnswer = 'sms' | 'notifications' | 'unsure';
export type IosCaptureRoute = 'message' | 'notification' | 'apple-pay' | 'statement';

/**
 * The one capture setup that fits an answer, so nobody has to weigh
 * "Apple Pay or Shortcut" themselves:
 * - a bank that texts: the Message automation catches everything it texts;
 * - a bank whose app notifies: the notification automation where this iPhone
 *   has one (iOS 27), otherwise Apple Pay taps, otherwise statements;
 * - no alert, or not sure: Apple Pay taps, which need nothing from the bank.
 *   Without Apple Pay automation the Message route is still offered, because
 *   "not sure" may yet be a bank that texts.
 */
export function iosCaptureRouteForAnswer(
  answer: IosBankAlertAnswer,
  available: { applePay: boolean; notification: boolean },
): IosCaptureRoute {
  if (answer === 'sms') return 'message';
  if (answer === 'notifications') {
    return available.notification ? 'notification' : available.applePay ? 'apple-pay' : 'statement';
  }
  return available.applePay ? 'apple-pay' : 'message';
}

/**
 * iOS 27 one-switch capture.
 *
 * iOS 27 keeps an automation inside the Shortcut that runs it, and a shared
 * Shortcut carries it. "Wafra Capture v4" is the v3 action graph plus the
 * Message trigger, so setup is: add the Shortcut, turn its Automation switch
 * on. Verified on an iPhone 15 running iOS 27.0.1: the trigger arrives turned
 * off, the switch sits behind the arrow on the trigger card, "Confirm Before
 * Run" is off once it is on, and a real incoming message runs the Shortcut.
 *
 * Wafra cannot read Shortcuts' library, so which Shortcut this iPhone was set
 * up with is remembered here. It is kept outside the setup-progress record on
 * purpose: that record is parsed strictly, and an older bundle would discard
 * the whole record if it met a field it does not know.
 */
export const IOS_ONE_SWITCH_CAPTURE_SHORTCUT_NAME = 'Wafra Capture v4';
export const IOS_ONE_SWITCH_INSTALLED_KEY = 'wafra/ios-one-switch-capture/v1';
/**
 * Apple's public share of the same signed Wafra Capture v4 file this binary
 * bundles (docs/ios-shortcut-spec.md). Opening it hands over to Shortcuts'
 * own "Add Shortcut" sheet, which spares the share sheet and its "pick
 * Shortcuts" step. It is opened only when IOS_ONE_SWITCH_LINK_FIRST is on.
 * The bundled file is still the route when the link cannot be opened, and
 * behind the owner's "Add it another way".
 */
export const IOS_ONE_SWITCH_CAPTURE_SHORTCUT_LINK = 'https://www.icloud.com/shortcuts/b8fa313aa34e4f67949018a305c294e5';
/**
 * Whether setup opens that link first. On: the link goes straight to
 * Shortcuts' "Add Shortcut" sheet, with no share sheet and no "pick
 * Shortcuts" step. Seen on an iPhone 15 on iOS 27.0.1 (2026-12-05), where the
 * system opened the link directly on that sheet without a web page.
 *
 * Two things keep it safe. `scripts/release/check-ios-one-switch-link.mjs`
 * runs in the TestFlight workflow and stops a build whose link no longer
 * serves the bundled file (one-switch-capture.test.cjs enforces that it is
 * wired). And an https link opens without an error even offline, so nothing
 * can fall back to the file automatically: the owner's "Add it another way"
 * hands over the bundled file instead.
 */
export const IOS_ONE_SWITCH_LINK_FIRST = true;

export interface IosOneSwitchStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/** The system can carry an automation inside a Shortcut and this build ships that Shortcut. */
export function iosOneSwitchCaptureAvailable(version: unknown, shortcutBundled: boolean): boolean {
  return shortcutBundled === true && iosShortcutsCarryAutomations(version);
}

/**
 * Whether setup should use the one-switch Shortcut.
 *
 * An iPhone whose owner already confirmed a Message automation for the older
 * Shortcut keeps it: that personal automation survives the iOS 27 upgrade and
 * still runs, and adding the new Shortcut beside it would run both on every
 * message. Everyone else on iOS 27 gets one-switch, including someone who
 * added or tested the older Shortcut but never built its automation: the
 * setup proof only shows that a Shortcut ran, not that an automation exists.
 * Once this iPhone has started the one-switch install it stays on that path.
 */
export function resolveIosOneSwitchCapture(input: {
  osVersion: unknown;
  shortcutBundled: boolean;
  /** This iPhone started the one-switch install (saved marker). */
  installed: boolean;
  /** Saved setup says a Message automation for the older Shortcut was confirmed. */
  olderAutomationConfirmed: boolean;
}): boolean {
  if (!iosOneSwitchCaptureAvailable(input.osVersion, input.shortcutBundled)) return false;
  if (input.installed) return true;
  return input.olderAutomationConfirmed !== true;
}

/**
 * Reads only "was a Message automation confirmed" from the saved setup record,
 * for the decision above. Unknown or unreadable means not confirmed.
 */
export function iosSavedMessageAutomationConfirmed(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  try {
    const value: unknown = JSON.parse(raw);
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    const record = value as Record<string, unknown>;
    const recorded = record.futureCaptureSource === undefined || record.futureCaptureSource === 'message';
    if (recorded) return record.futureAutomationConfirmed === true;
    const parked = (record.parkedSources as Record<string, unknown> | undefined)?.message;
    return parked !== null && typeof parked === 'object' &&
      (parked as Record<string, unknown>).automationConfirmed === true;
  } catch {
    return false;
  }
}

/** A failed read means "not known": setup then offers whichever Shortcut the proof implies. */
export async function readIosOneSwitchInstalled(storage: IosOneSwitchStorage): Promise<boolean> {
  try {
    return await storage.getItem(IOS_ONE_SWITCH_INSTALLED_KEY) === '1';
  } catch {
    return false;
  }
}

export async function markIosOneSwitchInstalled(storage: IosOneSwitchStorage): Promise<void> {
  await storage.setItem(IOS_ONE_SWITCH_INSTALLED_KEY, '1');
}

export async function clearIosOneSwitchInstalled(storage: IosOneSwitchStorage): Promise<void> {
  await storage.removeItem(IOS_ONE_SWITCH_INSTALLED_KEY);
}

/** Apple's documented route to one Shortcut's own page, where its Automation switch is. */
export const iosOpenShortcutUrl = (name: string): string =>
  `shortcuts://open-shortcut?name=${encodeURIComponent(name)}`;
