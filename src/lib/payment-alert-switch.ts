/**
 * "Alert me on every charge" needs two yeses: Wafra's own switch, which starts
 * on, and the phone's permission, which it may never have asked for ("Not now"
 * during set-up) or may have refused. The Settings row is on only with both,
 * so it never claims an alert that cannot arrive.
 *
 * The rule alone. `paymentAlertsOnPhone` (notifications.ts) reads the phone and
 * `usePaymentAlertSwitch` joins the two for the screen.
 */

/** Alerts arrive; or the phone can still be asked; or only its own settings can let them through. */
export type PhoneAlerts = 'allowed' | 'ask' | 'blocked';

export function phoneAlerts(phone: {
  /** Whether a notification from Wafra would arrive, quietly or not. */
  delivers: boolean;
  /** False once the phone would no longer show its question. */
  canAskAgain: boolean;
  /** Android lets people mute one kind of notification: one entry per kind of payment alert this phone has had. */
  muted?: readonly boolean[];
}): PhoneAlerts {
  if (!phone.delivers) return phone.canAskAgain ? 'ask' : 'blocked';
  const muted = phone.muted ?? [];
  return muted.length > 0 && muted.every(Boolean) ? 'blocked' : 'allowed';
}

export function paymentAlertRow(switchedOn: boolean, phone: PhoneAlerts): { value: boolean; offInPhone: boolean } {
  return { value: switchedOn && phone === 'allowed', offInPhone: switchedOn && phone === 'blocked' };
}
