/**
 * "Back from adding the Shortcut."
 *
 * Setup hands a Shortcut to the Shortcuts app (through the share sheet, or
 * Apple's link) and, when the owner comes back, runs the next check without
 * another tap. That check leaves Wafra again for Shortcuts, so it may only
 * follow a real hand-over. iOS reports nothing about what the share sheet
 * did. The only evidence is when Wafra left and came back:
 *
 *  - A hand-over leaves Wafra while the sheet is open, or within moments of it
 *    closing. Leaving later, after a sheet that only closed, is some other
 *    trip out of Wafra.
 *  - A return while the sheet is still on screen is not a return from
 *    Shortcuts. Only when the open operation ends right behind the return was
 *    its completion merely delivered late.
 *  - A return long after the hand-over started is not trusted either.
 *
 * Timing cannot tell a hand-over from someone who closed the sheet and left
 * Wafra straight away, so the screens also keep two rules of their own: any
 * other button cancels the watch, and the automatic check claims nothing.
 * Only a check that passes marks the Shortcut added.
 *
 * Pure state. The setup screens feed it their own clock and events, and act
 * on `run`.
 */
export interface IosHandoverWatch {
  /** When the hand-over was started. */
  armedAt: number;
  /** Wafra went to the background in a way that counts as the hand-over. */
  wentBackground: boolean;
  /** When the hand-over call (share sheet, link) ended with Wafra still in front. */
  sheetClosedAt?: number;
  /** A return that arrived while an operation was still open. */
  returnedAt?: number;
}

export interface IosHandoverStep {
  /** The watch to keep, or null when it is spent or no longer trusted. */
  watch: IosHandoverWatch | null;
  /** Run the check now. */
  run: boolean;
}

/** A return later than this after the hand-over started runs nothing. */
export const IOS_HANDOVER_RETURN_WINDOW_MS = 15 * 60 * 1000;
/** How long after the sheet closed leaving Wafra still counts as the hand-over. */
export const IOS_HANDOVER_LEAVE_GRACE_MS = 5 * 1000;
/**
 * How soon after a return an open operation must end for the return to count.
 * A completion that was only delivered late is handled within milliseconds;
 * nobody closes a sheet this fast after coming back.
 */
export const IOS_HANDOVER_SETTLE_MS = 500;

/**
 * Wafra went to the background. `leftAt` is when it stopped being in front:
 * the moment it turned inactive on the way out when the screen saw that, else
 * now. The background event itself can be handled late, after iOS suspended
 * the app.
 */
export function iosHandoverBackground(watch: IosHandoverWatch, leftAt: number): IosHandoverWatch | null {
  if (watch.sheetClosedAt !== undefined && leftAt - watch.sheetClosedAt > IOS_HANDOVER_LEAVE_GRACE_MS) return null;
  const { returnedAt: _waiting, ...rest } = watch;
  return { ...rest, wentBackground: true };
}

/** Wafra became active again. `operationOpen`: a setup operation (the share sheet, usually) has not ended. */
export function iosHandoverActive(watch: IosHandoverWatch, now: number, operationOpen: boolean): IosHandoverStep {
  if (!watch.wentBackground) return { watch, run: false };
  if (now - watch.armedAt >= IOS_HANDOVER_RETURN_WINDOW_MS) return { watch: null, run: false };
  // Its end decides: see iosHandoverOperationEnded.
  if (operationOpen) return { watch: { ...watch, wentBackground: false, returnedAt: now }, run: false };
  return { watch: null, run: true };
}

/** The hand-over call itself ended (the share sheet closed, the link was opened). */
export function iosHandoverSheetClosed(watch: IosHandoverWatch, now: number): IosHandoverWatch {
  // Wafra already left: this is the hand-over, and the return will run the check.
  if (watch.wentBackground) return watch;
  // The return is right behind us: iosHandoverOperationEnded runs the check.
  if (watch.returnedAt !== undefined && now - watch.returnedAt < IOS_HANDOVER_SETTLE_MS) return watch;
  // Still in front. If this was a hand-over, Wafra leaves within moments.
  return { armedAt: watch.armedAt, wentBackground: false, sheetClosedAt: now };
}

/** A setup operation ended. Decides a return that arrived while it was open. */
export function iosHandoverOperationEnded(watch: IosHandoverWatch, now: number): IosHandoverStep {
  if (watch.returnedAt === undefined) return { watch, run: false };
  if (now - watch.returnedAt < IOS_HANDOVER_SETTLE_MS && now - watch.armedAt < IOS_HANDOVER_RETURN_WINDOW_MS) {
    return { watch: null, run: true };
  }
  // The sheet was still on screen when Wafra came back, so that was not a
  // return from Shortcuts. What the owner does with the sheet next decides.
  const { returnedAt: _stale, ...rest } = watch;
  return { watch: rest, run: false };
}
