import { setAppEventTransport, startAppEvents } from '@/lib/app-events';
import { DEFAULT_RELAY_URL } from '@/lib/relay';

/**
 * The wire half of anonymous usage counts, kept apart from app-events.ts the
 * way feedback-transport.ts is kept apart from feedback.ts: that module decides
 * what may be sent and holds no network code, so its tests drive it with no
 * socket anywhere near. This one only posts the body it is given.
 *
 * Unauthenticated by design: a credential would be an identifier, and the
 * point of the endpoint is that it has none. The Worker rate-limits it,
 * caps the body, and rebuilds every event from the same allowlist.
 */

/** app-events.ts owns the signal: it times the request out and aborts it on opt-out. */
async function postAppEvents(body: string, signal: AbortSignal): Promise<void> {
  // The answer is not read: a refused or failed batch is dropped either way.
  await fetch(`${DEFAULT_RELAY_URL}/v1/events`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
    signal,
  });
}

/** Connect usage counts to the relay. A build without a relay sends nothing. */
export function installAppEventsTransport(): void {
  if (!DEFAULT_RELAY_URL) return;
  setAppEventTransport(postAppEvents);
  startAppEvents();
}
