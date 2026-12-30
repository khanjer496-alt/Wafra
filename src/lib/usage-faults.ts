/**
 * Marks left beside the ledger for the two failures the anonymous usage counts
 * cannot record themselves, because the ledger is not there to write to when
 * they happen: Wafra's own error screen was shown (it sits above the store),
 * and a save failed (the save is what broke).
 *
 * A mark is a whole number per local day: no error text, no screen name, no
 * stack. The next healthy start adds the marks to the counts (usage-counts.ts
 * `addFaults`), and the counts remember, in the same encrypted write, how many
 * they took. So a mark counts once without anything having to be cleared here,
 * wherever the app is closed in between. After a week a mark is deleted.
 *
 * While counting is off (the switch, Private Mode, a tester build) the marks
 * are deleted and none are left. That answer is kept here too, because a save
 * can fail in the background, where nobody has read the ledger's settings.
 *
 * Nothing here throws, and nothing is imported when it loads: its callers are
 * the error screen and the catch blocks around the ledger.
 */
import type { FaultCounter, FaultNotes } from '@/lib/usage-counts';

type Disk = Pick<typeof import('@react-native-async-storage/async-storage').default, 'getItem' | 'setItem' | 'removeItem'>;

/** Not under wafra/state/v1: the ledger's erase and legacy migration take every key there. */
const STORAGE_KEY = 'wafra/usage-faults/v1';
const COUNTERS: readonly FaultCounter[] = ['error_screen_shown', 'save_failed'];
/** Today and the six days before it. */
const DAYS_KEPT = 7;
/** A phone with a full disk fails every save. Ten a day says so without drowning the others. */
const MOST_PER_DAY = 10;

/** Marks the disk has not taken yet. They last as long as this run of the app. */
let unsaved: FaultNotes = {};
let errorScreenNoted = false;
/** One read and write at a time, so two marks never overwrite each other. */
let queue: Promise<unknown> = Promise.resolve();

function disk(): Disk | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('@react-native-async-storage/async-storage') as typeof import('@react-native-async-storage/async-storage')).default;
  } catch {
    return null;
  }
}

function inTurn<T>(work: (storage: Disk) => Promise<T>, otherwise: T): Promise<T> {
  const turn = queue.then(async () => {
    const storage = disk();
    return storage ? work(storage) : otherwise;
  }).catch(() => otherwise);
  queue = turn;
  return turn;
}

/** The local calendar day `offset` days from today, as usage-counts.ts writes it. */
function localDay(offset = 0): string {
  const now = new Date();
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
}

function parse(raw: string | null): { off: boolean; days: FaultNotes } {
  let value: unknown = null;
  try {
    value = raw === null ? null : JSON.parse(raw);
  } catch {
    // A damaged mark is no mark.
  }
  const saved = (typeof value === 'object' && value !== null ? value : {}) as { off?: unknown; days?: unknown };
  return {
    off: saved.off === true,
    days: (typeof saved.days === 'object' && saved.days !== null ? saved.days : {}) as FaultNotes,
  };
}

const whole = (n: unknown): number => (typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : 0);

function sum(a: FaultNotes, b: FaultNotes): FaultNotes {
  const first = localDay(1 - DAYS_KEPT);
  const last = localDay(1); // A trip west can leave a mark dated tomorrow.
  const days: FaultNotes = {};
  for (const day of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (day < first || day > last) continue;
    for (const counter of COUNTERS) {
      const n = Math.min(MOST_PER_DAY, whole(a[day]?.[counter]) + whole(b[day]?.[counter]));
      if (n) days[day] = { ...days[day], [counter]: n };
    }
  }
  return days;
}

/** What is on disk plus what it has not taken yet, without the days that are too old. */
async function settle(storage: Disk): Promise<FaultNotes> {
  const raw = await storage.getItem(STORAGE_KEY);
  const saved = parse(raw);
  if (saved.off) {
    unsaved = {};
    return {};
  }
  const days = sum(saved.days, unsaved);
  const next = Object.keys(days).length ? JSON.stringify({ v: 1, days }) : null;
  if (next === null) {
    if (raw !== null) await storage.removeItem(STORAGE_KEY);
  } else if (next !== raw) {
    await storage.setItem(STORAGE_KEY, next);
  }
  unsaved = {};
  return days;
}

function note(counter: FaultCounter): void {
  const day = localDay();
  void inTurn(async (storage) => {
    unsaved = sum(unsaved, { [day]: { [counter]: 1 } });
    await settle(storage);
  }, undefined);
}

/** Call when Wafra's own error screen goes up. It stays up until the app starts again, so once a start. */
export function noteErrorScreenShown(): void {
  if (errorScreenNoted) return;
  errorScreenNoted = true;
  note('error_screen_shown');
}

/** Call once for each save of the ledger that failed. */
export function noteSaveFailed(): void {
  note('save_failed');
}

/** The marks of the last week, counted or not. */
export function readFaultNotes(): Promise<FaultNotes> {
  return inTurn(settle, {});
}

/** Whether this phone may be counted, from a ledger that has been read. No also deletes the marks. */
export function allowFaultNotes(allowed: boolean): Promise<void> {
  return inTurn(async (storage) => {
    const { off } = parse(await storage.getItem(STORAGE_KEY));
    if (allowed) {
      if (off) await storage.removeItem(STORAGE_KEY);
      return;
    }
    unsaved = {};
    if (!off) await storage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, off: true }));
  }, undefined);
}

/** Erase all data deletes the marks. An opt-out stays, as it does in the ledger. */
export function clearFaultNotes(): Promise<void> {
  return inTurn(async (storage) => {
    unsaved = {};
    if (!parse(await storage.getItem(STORAGE_KEY)).off) await storage.removeItem(STORAGE_KEY);
  }, undefined);
}
