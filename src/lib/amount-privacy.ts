import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

/**
 * Whether the person has hidden the amounts on Wafra's screens (the eye on
 * Home). One choice for the whole app, kept on this device beside the other
 * view preferences: it is never part of the ledger or a backup.
 *
 * Presentation only. Widgets and notifications keep their own settings, and
 * exports, inputs and every calculation always use the real figures.
 *
 * Module-level, like theme-preference.ts. The store waits for
 * loadAmountPrivacy before it shows a ledger, so a hidden amount is never
 * drawn first and covered afterwards.
 */
const STORAGE_KEY = 'wafra/ui/amounts-hidden/v1';

let hidden = false;
let loading: Promise<void> | null = null;
let changed = false;
let writes: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

function apply(next: boolean): void {
  if (next === hidden) return;
  hidden = next;
  for (const listener of listeners) listener();
}

export function amountsHidden(): boolean {
  return hidden;
}

/** Reads the saved choice once. A failed read hides: one tap shows them again. Never rejects. */
export function loadAmountPrivacy(): Promise<void> {
  loading ??= (async () => {
    let next: boolean;
    try {
      next = await AsyncStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      next = true;
    }
    // A tap made while the read was in flight is the newer answer.
    if (!changed) apply(next);
  })();
  return loading;
}

/** Applies at once and saves in tap order. A failed save still holds until Wafra closes. */
export function setAmountsHidden(next: boolean): Promise<void> {
  changed = true;
  apply(next);
  writes = writes.then(() => AsyncStorage.setItem(STORAGE_KEY, next ? '1' : '0')).catch(() => {});
  return writes;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useAmountsHiddenPreference(): boolean {
  return useSyncExternalStore(subscribe, amountsHidden, amountsHidden);
}
