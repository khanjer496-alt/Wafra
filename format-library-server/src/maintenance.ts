import { sweep } from './index';
import type { Env } from './index';

const MAINTENANCE_ID = 'format-library';
const ALARM_ENDPOINT = 'https://format-library-maintenance.invalid/ensure';
const INTERVAL_MS = 60 * 60 * 1000;

/** A single alarm for library retention and pending patterns. */
export class LibraryMaintenance {
  constructor(private readonly state: DurableObjectState, private readonly env: Env) {}

  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST' || request.url !== ALARM_ENDPOINT) {
      return new Response(null, { status: 404 });
    }
    if (await this.state.storage.getAlarm() === null) {
      await this.state.storage.setAlarm(Date.now() + INTERVAL_MS);
    }
    return new Response(null, { status: 204 });
  }

  async alarm(): Promise<void> {
    const now = Date.now();
    // Save the next run before touching D1 so a failed sweep does not stop maintenance.
    await this.state.storage.setAlarm(now + INTERVAL_MS);
    await sweep(this.env, Math.floor(now / 1000));
  }
}

export async function ensureLibraryMaintenance(env: Pick<Env, 'LIBRARY_MAINTENANCE'>): Promise<void> {
  if (!env.LIBRARY_MAINTENANCE) return;
  const stub = env.LIBRARY_MAINTENANCE.getByName(MAINTENANCE_ID);
  if (!(await stub.fetch(ALARM_ENDPOINT, { method: 'POST' })).ok) {
    throw new Error('Could not schedule format library maintenance');
  }
}
