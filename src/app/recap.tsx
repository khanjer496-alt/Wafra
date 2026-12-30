import React, { useEffect, useMemo } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useRouter } from '@/hooks/use-app-router';

import { usePrivacyGateCleared } from '@/components/lock-gate';
import { RecapStory } from '@/components/recap/recap-story';
import { ThemedText } from '@/components/themed-text';
import { BandScaffold } from '@/components/ui/band-scaffold';
import { EButton } from '@/components/ui/band/e-button';
import { useBand } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { useToday } from '@/hooks/use-today';
import { recapWords } from '@/lib/recap-copy';
import { toISODate } from '@/lib/format';
import { ledgerMoneySpec } from '@/lib/ledger-money';
import { marketCurrencyCode } from '@/lib/markets';
import { normalizePreferredName } from '@/lib/onboarding';
import { isRecapPending, primaryRecapDescriptor, projectRecap, recapDescriptor } from '@/lib/recap';
import { markRecapViewed } from '@/lib/recap-view-state';
import { useStoreSelector } from '@/lib/store';
import { historyStatusOnly } from '@/lib/store-selection';
import { recapWentWell, requestStoreReviewIfDue } from '@/lib/store-review';

export default function RecapScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ kind?: string; value?: string }>();
  // Avoid rescanning a year of activity for progress ticks and other unrelated writes.
  const state = useStoreSelector(({ state: s }) => ({
    hydrated: s.hydrated, onboarded: s.onboarded, transactions: s.transactions, accounts: s.accounts,
    transferInternalIds: s.transferInternalIds, transferNormalizationVersion: s.transferNormalizationVersion,
    historyImport: historyStatusOnly(s.historyImport), customCategories: s.customCategories,
    monthStartDay: s.monthStartDay, language: s.language, ledgerMoney: s.ledgerMoney,
    marketId: s.marketId, userName: s.userName,
  }));
  const privacyGateCleared = usePrivacyGateCleared();
  const today = useToday();
  const descriptor = useMemo(() => {
    const { kind, value } = params;
    if (typeof value === 'string') {
      if (kind === 'year' && /^[1-9]\d{3}$/.test(value)) return recapDescriptor(kind, value, today);
      if (kind === 'month' && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value)) return recapDescriptor(kind, value, today);
    }
    return primaryRecapDescriptor(today);
    // The reporting boundary is applied globally by the ledger on hydration.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.kind, params.value, today, state.monthStartDay, state.language]);
  const band = useBand('home');
  const words = recapWords(useLanguage());
  // A link (or a deep link) can name a period with nothing recorded: say so
  // instead of a story of zeros. Home only offers periods that have activity.
  const ready = privacyGateCleared && state.hydrated;
  const pending = isRecapPending(descriptor, today);
  const snapshot = useMemo(() => ready && !pending ? projectRecap(state, descriptor) : null,
    [descriptor, state, ready, pending]);
  const active = snapshot && (snapshot.spendingCount > 0 || snapshot.incomeCount > 0);
  const moneySpec = state.ledgerMoney ?? ledgerMoneySpec(marketCurrencyCode(state.marketId))!;
  // "there" is the placeholder greeting name, never the person's own.
  // The same cleaning onboarding applied when it saved it (whitespace, control characters, length).
  const name = state.userName && state.userName.trim() !== 'there' ? normalizePreferredName(state.userName) : null;

  useEffect(() => {
    if (active) void markRecapViewed(descriptor.id);
  }, [active, descriptor.id]);

  if (!ready) return null;
  if (!snapshot || !active) return <BandScaffold band="home" testID="recap-empty" nav={{ close: () => router.back(), title: words.recap }}
    bandContent={<ThemedText type="title" accessibilityRole="header" style={{ color: band.onBand }}>
      {pending ? descriptor.label : words.emptyTitle(descriptor.label)}</ThemedText>}>
    <ThemedText type="default" style={{ color: band.textSecondary }}>{pending ? words.pending : words.emptyBody}</ThemedText>
    <EButton palette={band} label={words.done} onPress={() => router.back()} />
  </BandScaffold>;

  // Only finishing a closed, positive recap can prompt for a rating.
  const finished = () => {
    router.back();
    if (!recapWentWell(snapshot, toISODate(new Date()))) return;
    void requestStoreReviewIfDue({ onboarded: state.onboarded, ledgerRows: state.transactions.length, privacyGateCleared });
  };
  return <RecapStory key={descriptor.id} snapshot={snapshot} moneySpec={moneySpec} name={name} onClose={() => router.back()} onDone={finished} />;
}
