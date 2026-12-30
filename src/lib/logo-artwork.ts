import { registerLogoCacheReset } from '@/lib/logo-cache-lifecycle';

/** A failed address is tried first again after this long: the site may have been down for a moment. */
const RETRY_AFTER_MS = 10 * 60 * 1000;
const MAX_ADDRESSES = 1_000;
const TOGETHER_MS = 100;

/**
 * What became of each logo address in this session: the time it failed, or 0
 * for one that drew. A row that scrolls back in starts with the picture that
 * works instead of a letter. Which logos loaded says where someone shops, so
 * it stays in memory and goes with the lookups (erase, local-only mode).
 */
const seen = new Map<string, number>();
registerLogoCacheReset(() => seen.clear());

export function noteArtwork(address: string, drew: boolean): void {
  seen.delete(address);
  seen.set(address, drew ? 0 : Date.now());
  if (seen.size > MAX_ADDRESSES) seen.delete(seen.keys().next().value as string);
}

/** Undefined for an address nobody tried yet, and once an old failure deserves another try. */
export function artworkSeen(address: string | undefined): 'drew' | 'failed' | undefined {
  const failedAt = address === undefined ? undefined : seen.get(address);
  if (failedAt === undefined) return undefined;
  if (failedAt === 0) return 'drew';
  return Date.now() - failedAt < RETRY_AFTER_MS ? 'failed' : undefined;
}

let waiting: (() => void)[] = [];

/**
 * Any change to one row makes the phone lay out and compare the whole list, so
 * logos that arrive within a moment of each other are put on screen in one go.
 */
export function applyTogether(update: () => void): void {
  waiting.push(update);
  if (waiting.length > 1) return;
  setTimeout(() => {
    const updates = waiting;
    waiting = [];
    for (const apply of updates) apply();
  }, TOGETHER_MS);
}
