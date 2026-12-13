/**
 * Anonymous usage counts from the app (POST /v1/events).
 *
 * The body is rebuilt from the same allowlist the app uses
 * (src/lib/app-events-policy.ts), so a client that sends more than it should
 * still has nothing beyond the allowlist written. Each surviving event becomes
 * one Workers Analytics Engine data point: the event, platform, app version
 * and the event's enum values. No IP address, country, user agent, header,
 * timestamp from the client or identifier of any kind is written to it, and
 * this code never logs the payload. A missing binding records nothing and the
 * request still succeeds. See docs/product-analytics.md.
 */
import {
  appEventDataPoint,
  sanitizeAppEventBatch,
  type AppEvent,
} from '@/lib/app-events-policy';

export { MAX_APP_EVENTS_BODY_BYTES } from '@/lib/app-events-policy';

/** The slice of Cloudflare's AnalyticsEngineDataset this Worker uses. */
export interface AppEventsDataset {
  writeDataPoint(point: { indexes?: string[]; blobs?: string[]; doubles?: number[] }): void;
}

/** The allowlisted events of a body, or null when it is not a valid batch. */
export function parseAppEvents(text: string): AppEvent[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  return sanitizeAppEventBatch(parsed);
}

/** One counted data point per event. Never throws into the response. */
export function recordAppEvents(
  dataset: AppEventsDataset | undefined,
  events: readonly AppEvent[],
): void {
  if (!dataset) return;
  for (const event of events) {
    try {
      dataset.writeDataPoint(appEventDataPoint(event));
    } catch {
      // Measurement must never fail the request.
    }
  }
}
