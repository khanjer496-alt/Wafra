/**
 * Background exchange with the shared format library
 * (docs/design/shared-format-library.md): sends this phone's queued sealed
 * patterns and demotion votes, and refreshes the downloaded patterns at most
 * once a day, when the app is foregrounded. Off with "Share anonymous message
 * patterns" off, in Private Mode, or while no library URL is configured.
 * Every failure is silent; the previous list stays in use.
 */
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { useAppActive } from '@/hooks/use-app-active';
import { formatLibraryFetchDue, libraryOutbox } from '@/lib/format-library';
import { FORMAT_LIBRARY_URL, formatLibraryInstallSecret, syncFormatLibrary } from '@/lib/format-library-runtime';
import { getActiveCountry } from '@/lib/country';
import { useStore } from '@/lib/store';

const RETRY_MS = 6 * 60 * 60 * 1000;

export function useFormatLibrary(): void {
  const { state, recordFormatLibrarySync } = useStore();
  const active = useAppActive();
  const inFlight = useRef(false);
  // A failed exchange is retried on a later foregrounding, not on every capture pass.
  const lastAttempt = useRef(0);
  const share = Platform.OS === 'android' && state.hydrated && state.shareMessagePatterns !== false && state.privateMode !== true;
  const library = state.formatLibrary;
  // Read at each request: turning sharing off mid-exchange stops the next one.
  const current = useRef({ share, library });
  current.current = { share, library };
  const fetchedAt = library?.fetchedAt ?? null;
  const queued = library ? libraryOutbox(library).length + library.votes.length : 0;

  useEffect(() => {
    const snapshot = current.current.library;
    if (!active || !share || !snapshot || !FORMAT_LIBRARY_URL || inFlight.current) return;
    const now = Date.now();
    if (now - lastAttempt.current < RETRY_MS) return;
    if (!formatLibraryFetchDue({ fetchedAt }, now) && !queued) return;
    lastAttempt.current = now;
    inFlight.current = true;
    void (async () => {
      try {
        const installSecret = await formatLibraryInstallSecret(true);
        if (!installSecret || !current.current.share) return;
        const result = await syncFormatLibrary({ baseUrl: FORMAT_LIBRARY_URL, store: snapshot, market: getActiveCountry(),
          installSecret, now, share: true, allowed: () => current.current.share });
        // What was sent stays sent: record it even if the screen moved on.
        if (result) recordFormatLibrarySync(result);
      } catch { /* never surface */ } finally { inFlight.current = false; }
    })();
  }, [active, share, fetchedAt, queued, recordFormatLibrarySync]);
}
