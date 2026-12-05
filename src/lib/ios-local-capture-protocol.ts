/** Shared constants for the credential-free, device-local iPhone Shortcut. */

const RETIRED_CAPTURE_SHORTCUT_IDS = new Set([
  // Retired relay-backed release URL.
  '03d2ab22a33f4fef9d503142575a70fb',
  // Older graph with Apple's invalid file-path action.
  '85bd1e080e5849b591049eccffb9a3a1',
  // Build 99 public graph. It predates dual full-Message/plain-text capture and
  // must never be offered by a binary containing the new native fallback.
  '96f93402213144e8885db33f48fc6168',
]);

/**
 * Accept only Apple's exact public Shortcut URL shape.
 *
 * This deliberately does not share the relay-era normalizer. A URL with a
 * credential, query, fragment, extra path, non-hex ID, or retired graph must
 * leave setup unavailable instead of handing financial automation to an
 * ambiguous artifact.
 */
export function normalizeIosLocalCaptureShortcutUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^https:\/\/www\.icloud\.com\/shortcuts\/([0-9A-Fa-f]{32})$/.exec(value);
  if (!match) return null;
  const id = match[1].toLowerCase();
  if (RETIRED_CAPTURE_SHORTCUT_IDS.has(id)) return null;
  return `https://www.icloud.com/shortcuts/${id}`;
}

/**
 * Public, production Shortcut share.
 *
 * Keep the approved iCloud URL in source instead of making onboarding depend on
 * an EAS profile variable. We previously shipped builds where the profile did
 * not inject the variable, leaving "Add Shortcut" with nothing useful to open;
 * an older published graph also contained the GitHub-era handoff. Environment
 * overrides are still accepted for device testing, but production always has a
 * known-good Apple share as its fallback.
 */
// Deliberately no legacy fallback. A new binary must not silently send users
// to Build 99's older graph if its release environment was misconfigured.
export const IOS_LOCAL_CAPTURE_SHORTCUT_URL = normalizeIosLocalCaptureShortcutUrl(
  process.env.EXPO_PUBLIC_WAFRA_SHORTCUT_URL,
);

// Apple installs this published share with the name in its public record,
// which differs from the generator's default name. A name-based run must match
// that record, or a device with both versions can run the older Shortcut.
export const IOS_LOCAL_CAPTURE_SHORTCUT_NAME = IOS_LOCAL_CAPTURE_SHORTCUT_URL ===
  'https://www.icloud.com/shortcuts/9a85d5f8b44d416181a76e68fcdf569d'
  ? 'WafraLocalCapture'
  : 'Wafra Capture v2';

const IOS_LOCAL_CAPTURE_SETUP_CHECK_MARKER = 'WAFRA_SETUP_CHECK_V1';
export const IOS_BUNDLED_CAPTURE_SHORTCUT_NAME = 'Wafra Capture v3';
// Same value as IOS_ONE_SWITCH_CAPTURE_SHORTCUT_NAME (ios-setup-availability.ts).
const BUNDLED_CAPTURE_SHORTCUT_NAMES: ReadonlySet<string> = new Set([
  IOS_BUNDLED_CAPTURE_SHORTCUT_NAME, 'Wafra Capture v4',
]);
// Configure this version only with the verified share containing the control
// branch. Never send its marker into a legacy graph's plain-text capture path.
const hasSetupCheckBranch = IOS_LOCAL_CAPTURE_SHORTCUT_URL !== null &&
  IOS_LOCAL_CAPTURE_SHORTCUT_URL !== 'https://www.icloud.com/shortcuts/9a85d5f8b44d416181a76e68fcdf569d' &&
  process.env.EXPO_PUBLIC_WAFRA_SHORTCUT_SETUP_CHECK_VERSION === '1';

/** Callback correlation only; native setup proof remains the source of readiness. */
export const isIosCaptureAttemptId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{16,80}$/.test(value);

/**
 * Bundled v3's no-input branch records only its versioned setup proof and stops.
 * Use that path: the marker/type-comparison path returned errors on iOS 26.1
 * even after permission was granted, while the no-input native proof worked.
 * Older published shares retain their existing marker opt-in contract.
 */
export function iosLocalCaptureTestUrl(
  fromOnboarding = false, bundled = false, attemptId?: string, bundledName?: string,
): string {
  // A bundled Shortcut is run by its exact installed name. Only the names this
  // binary ships are accepted, so no caller text reaches the run URL.
  if (bundledName !== undefined && !BUNDLED_CAPTURE_SHORTCUT_NAMES.has(bundledName)) {
    throw new Error('invalid_capture_shortcut_name');
  }
  // Never append caller-supplied URL syntax to the return route.
  if (attemptId !== undefined && !isIosCaptureAttemptId(attemptId)) throw new Error('invalid_capture_attempt');
  const callback = (result: 'success' | 'cancel' | 'error') =>
    encodeURIComponent(
      `wafra://ios-setup?shortcutResult=${result}${
        fromOnboarding ? '&fromOnboarding=1' : ''
      }${attemptId ? `&shortcutAttempt=${attemptId}` : ''}`,
    );

  return `shortcuts://x-callback-url/run-shortcut?name=${encodeURIComponent(
    bundled ? bundledName ?? IOS_BUNDLED_CAPTURE_SHORTCUT_NAME : IOS_LOCAL_CAPTURE_SHORTCUT_NAME,
  )}` +
    (!bundled && hasSetupCheckBranch ? `&input=text&text=${encodeURIComponent(IOS_LOCAL_CAPTURE_SETUP_CHECK_MARKER)}` : '') +
    `&x-success=${callback('success')}` +
    `&x-cancel=${callback('cancel')}` +
    `&x-error=${callback('error')}`;
}

/**
 * Legacy catch-up URL helper. The app no longer calls this helper: bundled v3
 * uses its no-input lane only for the setup check above, and v2 recovery reads a
 * Content field those rows never carry. Explicit History import is the recovery
 * path. Kept for the URL-shape tests of the published v2 contract.
 */
export function iosLocalCaptureCatchupUrl(bundled = false): string {
  const callback = encodeURIComponent('wafra://');
  return `shortcuts://x-callback-url/run-shortcut?name=${encodeURIComponent(
    bundled ? IOS_BUNDLED_CAPTURE_SHORTCUT_NAME : IOS_LOCAL_CAPTURE_SHORTCUT_NAME,
  )}` +
    `&x-success=${callback}` +
    `&x-cancel=${callback}` +
    `&x-error=${callback}`;
}
