import { useRouter } from '@/hooks/use-app-router';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';

import { BandCount } from '@/components/capture/band-count';
import { SheetLinkRow, SheetSectionTitle } from '@/components/capture/sheet-link-row';
import { ThemedText } from '@/components/themed-text';
import { BandScaffold } from '@/components/ui/band-scaffold';
import { EButton } from '@/components/ui/band/e-button';
import { GlyphTile } from '@/components/ui/band/glyph-tile';
import { StatTile, statTileColors } from '@/components/ui/band/stat-tile';
import { BankAvatar } from '@/components/ui/bank-avatar';
import { useBand } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { resolvedAndroidCaptureSources } from '@/lib/android-capture-sources';
import { hasBankNotificationAccess, hasBankNotificationSystemAccess, hasSmsDeliveryPermission, hasSmsPermission } from '@/lib/auto-import';
import { getIosCaptureNativeModule, subscribeIosCaptureStatusRefresh } from '@/lib/capture';
import { handledTimeParts } from '@/lib/capture-band';
import { activityCopy, captureBandCopy } from '@/lib/capture-band-copy';
import { banksSeenInAlerts, captureHealthStatus, captureLedgerActivity } from '@/lib/capture-health-summary';
import { regionalCivilDate } from '@/lib/date-time-locale';
import { detailsWords } from '@/lib/details-copy';
import { toISODate } from '@/lib/format';
import { formatCaptureReceipt, iosCaptureHealthCopy, readIosCaptureHealth, type IosCaptureHealth } from '@/lib/ios-capture-health';
import { isProActive } from '@/lib/purchases';
import { useStore } from '@/lib/store';
import { iosSupportsApplePayAutomation } from '@/lib/ios-setup-availability';
import type { Account } from '@/lib/types';

type AndroidAccess = { inbox: boolean; delivery: boolean; notifications: boolean };
type Load = { state: 'loading' } | { state: 'ready'; health: IosCaptureHealth | null; android?: AndroidAccess };

/** Queue activity, financial evidence and pending decisions have independent sources. */
export default function CaptureHealthScreen() {
  const router = useRouter();
  const language = useLanguage();
  const band = useBand('flow');
  const largeText = useLargeTextLayout();
  const d = detailsWords(language);
  const words = captureBandCopy(language);
  const healthCopy = iosCaptureHealthCopy(language);
  const copy = activityCopy[language === 'ar' ? 'ar' : 'en'];
  const { state } = useStore();
  const ios = Platform.OS === 'ios';
  const android = Platform.OS === 'android';
  const sources = resolvedAndroidCaptureSources(state);
  const selected = android && (sources.sms || sources.notifications);
  const entitled = selected && isProActive(state);
  const smsEnabled = entitled && sources.sms;
  const notificationsEnabled = entitled && sources.notifications;
  const accessCopy = d.capture.android;
  const applePaySetupAvailable = ios && iosSupportsApplePayAutomation(Platform.Version) &&
    getIosCaptureNativeModule()?.applePayCaptureSupported === true;
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const alive = useRef(true);
  const sequence = useRef(0);

  const refresh = useCallback(async () => {
    const run = ++sequence.current;
    try {
      if (android) {
        // Read access only. An inbox permission alone cannot prove live delivery.
        setLoad({ state: 'loading' });
        const inbox = smsEnabled && await hasSmsPermission();
        const delivery = inbox && await hasSmsDeliveryPermission();
        const notifications = notificationsEnabled && hasBankNotificationSystemAccess() && hasBankNotificationAccess();
        if (alive.current && run === sequence.current) {
          setLoad({ state: 'ready', health: null, android: { inbox, delivery, notifications } });
        }
        return;
      }
      if (!ios) return;
      const native = getIosCaptureNativeModule();
      const health = native ? readIosCaptureHealth(await native.getCaptureStatus()) : null;
      if (alive.current && run === sequence.current) setLoad({ state: 'ready', health });
    } catch {
      if (alive.current && run === sequence.current) setLoad({ state: 'ready', health: null });
    }
  }, [ios, android, smsEnabled, notificationsEnabled]);

  useFocusEffect(useCallback(() => {
    alive.current = true;
    void refresh();
    const listener = AppState.addEventListener('change', (value) => { if (value === 'active') void refresh(); });
    const unsubscribe = ios ? subscribeIosCaptureStatusRefresh(() => { void refresh(); }) : undefined;
    return () => { alive.current = false; listener.remove(); unsubscribe?.(); };
  }, [ios, refresh]));

  const now = Date.now();
  const health = load.state === 'ready' ? load.health : null;
  const status = captureHealthStatus(health, now);
  const reviewWaiting = state.reviewTray.pending.filter((item) => item.expiresAt > now).length;
  const month = toISODate(new Date(now)).slice(0, 7);
  const { thisMonth: added, latestEntryDate } = useMemo(() => captureLedgerActivity(state.transactions, month),
    [state.transactions, month]);
  const banks = useMemo(() => banksSeenInAlerts(state.accounts, state.transactions), [state.accounts, state.transactions]);
  // The logo tile needs the account the name came from (first live match).
  const bankAccounts = useMemo(() => banks.map((name): Account | null => state.accounts.find((account) => !account.archived
    && account.bankName?.trim().toLowerCase() === name.toLowerCase()) ?? null),
  [banks, state.accounts]);

  const queueActive = status.kind === 'working' || status.kind === 'quiet' || status.kind === 'never';
  const access = load.state === 'ready' ? load.android : undefined;
  const androidHeadline = !selected ? accessCopy.off : !entitled ? accessCopy.paused
    : load.state === 'loading' ? accessCopy.checking : !access ? accessCopy.unavailable
    : (smsEnabled && access.inbox) || (notificationsEnabled && access.notifications) ? accessCopy.allowed : copy.access;
  const headline = android ? androidHeadline : !ios ? copy.activity
    : load.state === 'loading' ? healthCopy.unknown
    : queueActive && health?.pending ? copy.waiting
    : status.kind === 'working' ? copy.processed
    : status.kind === 'quiet' ? copy.quiet
    : status.kind === 'never' ? copy.noReceipt
    : healthCopy[status.kind];
  const handled = handledTimeParts(health?.lastHandledAt ?? null, now, language, words);
  const detail = handled && queueActive ? copy.caution : null;
  const warning = health && (health.corrupt || health.dropped > 0);
  const dot = status.kind === 'attention' || status.kind === 'paused' ? band.onBand : band.onBandSecondary;
  const tile = statTileColors(band, 'band');
  const queue = health ? String(health.pending) : '—';
  const evidence = (id: string, label: string, value: string) =>
    <View testID={id} accessible accessibilityRole="text" accessibilityLabel={`${label}, ${value}`}
      style={[styles.evidence, largeText && styles.evidenceStacked]}>
      <ThemedText type="small" style={[!largeText && styles.grow, { color: band.textSecondary }]}>{label}</ThemedText>
      <ThemedText type="smallBold" style={[styles.value, { color: band.text }]}>{value}</ThemedText>
    </View>;

  const bandContent = <View style={styles.bandBlock}>
    <View testID="capture-health-status" style={styles.status} accessible accessibilityRole="text" accessibilityLiveRegion="polite"
      accessibilityLabel={[headline, handled ? `${copy.handled}, ${handled.day} ${handled.time}` : null, detail].filter(Boolean).join('. ')}>
      <View style={styles.statusLine}>
        <View style={[styles.dot, { backgroundColor: dot }]} />
        <ThemedText type="smallBold" style={[styles.statusText, { color: band.onBand }]}>{headline}</ThemedText>
      </View>
      {handled ? <View testID="capture-health-last-handled" style={styles.figure}>
        <ThemedText type="small" style={{ color: band.onBandSecondary }}>{copy.handled}</ThemedText>
        <BandCount value={handled.time} size="hero" color={band.onBand} />
        <ThemedText type="meta" style={{ color: band.onBandSecondary }}>{handled.day}</ThemedText>
      </View> : null}
      {detail ? <ThemedText type="small" style={{ color: band.onBandSecondary }}>{detail}</ThemedText> : null}
    </View>
    <View testID="capture-health-counters" style={[styles.tiles, largeText && styles.tilesStacked]}>
      {ios ? <StatTile testID="capture-health-queue" palette={band} label={d.capture.queue} style={styles.tile}
        accessibilityLabel={`${queue} ${d.capture.queue}`}>
        <BandCount value={queue} color={tile.fg} />
      </StatTile> : null}
      <StatTile testID="capture-health-review" palette={band} label={words.inReview} style={styles.tile}
        accessibilityLabel={`${reviewWaiting} ${d.capture.review}. ${d.capture.openReview}`}
        onPress={() => router.push('/review-alerts')}>
        <BandCount value={String(reviewWaiting)} color={tile.fg} />
      </StatTile>
      <StatTile testID="capture-health-added" palette={band} label={copy.monthly} style={styles.tile}
        accessibilityLabel={`${added} ${copy.monthly}`}>
        <BandCount value={String(added)} color={tile.fg} />
      </StatTile>
    </View>
  </View>;

  return (
    <BandScaffold band="flow" testID="capture-health"
      nav={{ back: () => router.canGoBack() ? router.back() : router.replace('/settings'), title: d.capture.title }}
      bandContent={bandContent}
      scrollProps={{ showsVerticalScrollIndicator: false }}>
      {ios || android ? <View testID="capture-health-activity" style={styles.section}>
        <SheetSectionTitle title={copy.activity} palette={band} />
        {android && access && (!selected || entitled) ? <>
          {evidence('capture-health-sms', accessCopy.sms, !smsEnabled || !access.inbox ? accessCopy.disabled
            : access.delivery ? accessCopy.delivery : accessCopy.inbox)}
          {evidence('capture-health-notifications', accessCopy.notifications,
            notificationsEnabled && access.notifications ? accessCopy.on : accessCopy.disabled)}
        </> : null}
        {health ? evidence('capture-health-delivery', copy.received, formatCaptureReceipt(health.lastReceivedAt, language)) : null}
        {health?.firstCapturedAt != null
          ? evidence('capture-health-first', copy.first, formatCaptureReceipt(health.firstCapturedAt, language)) : null}
        {evidence('capture-health-latest', copy.latest, latestEntryDate
          ? regionalCivilDate(latestEntryDate, language, { day: 'numeric', month: 'short', year: 'numeric' }) : copy.none)}
        {health?.dropped ? evidence('capture-health-dropped', healthCopy.dropped, String(health.dropped)) : null}
        {health?.corrupt ? <ThemedText type="smallBold" style={{ color: band.text }}>{healthCopy.corrupt}</ThemedText> : null}
        {reviewWaiting > 0 ? <SheetLinkRow testID="capture-health-open-review" icon="receipt" palette={band}
          title={d.capture.openReview} body={copy.review} onPress={() => router.push('/review-alerts')} /> : null}
        {android ? (selected && !entitled
          ? <SheetLinkRow testID="capture-health-access" icon="lock" palette={band}
              title={copy.access} onPress={() => router.push('/pro')} last />
          : <SheetLinkRow testID="capture-health-settings" icon="gear" palette={band} title={copy.recovery}
              onPress={() => router.push('/settings?section=imports')} last />)
          : warning || status.kind === 'off' ? <SheetLinkRow testID="capture-health-settings" icon="gear" palette={band}
          title={copy.recovery} body={warning ? copy.recover : copy.off} onPress={() => router.push('/settings')} last />
          : status.kind === 'paused' ? <SheetLinkRow testID="capture-health-access" icon="lock" palette={band}
            title={copy.access} onPress={() => router.push('/pro')} last />
          : <SheetLinkRow testID="capture-health-setup" icon="sliders" palette={band} title={d.capture.trouble}
            body={copy.setup} onPress={() => router.push('/ios-setup')} last />}
        <EButton testID="capture-health-refresh" palette={band} variant="quiet" label={d.capture.refresh} onPress={() => void refresh()} />
        {ios ? <ThemedText type="meta" style={{ color: band.textSecondary }}>{healthCopy.receiptHelp}</ThemedText> : null}
      </View> : null}

      <View testID="capture-health-banks" style={styles.section}>
        <SheetSectionTitle title={d.capture.banksTitle} palette={band} />
        {banks.length > 0 ? <View style={styles.bankList}>
          {bankAccounts.map((account, index) => <View key={banks[index]} style={styles.bankRow} accessible accessibilityRole="text"
            accessibilityLabel={banks[index]}>
            {account ? <BankAvatar account={account} size={44} /> : <GlyphTile icon="bank" palette={band} size={44} />}
            <ThemedText type="small" style={[styles.grow, { color: band.text }]}>{banks[index]}</ThemedText>
          </View>)}
        </View> : <ThemedText type="small" style={{ color: band.textSecondary }}>{copy.banksEmpty}</ThemedText>}
        {ios ? <ThemedText type="meta" style={{ color: band.textSecondary }}>{copy.banksNote}</ThemedText> : null}
      </View>

      <View style={styles.section}>
        <SheetSectionTitle title={d.capture.alsoTitle} palette={band} />
        {applePaySetupAvailable ? <SheetLinkRow testID="capture-health-apple-pay" icon="phone" palette={band} title={d.capture.applePay}
          body={d.capture.applePayBody} onPress={() => router.push('/ios-apple-pay-setup')} /> : null}
        <SheetLinkRow testID="capture-health-statements" icon="upload" palette={band} title={d.capture.statements}
          body={d.capture.statementsBody} onPress={() => router.push('/statement-import')} last />
      </View>
    </BandScaffold>
  );
}

const styles = StyleSheet.create({
  bandBlock: { gap: 18, paddingTop: 8 },
  status: { gap: 12 },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  statusText: { fontSize: 16, lineHeight: 22, flexShrink: 1 },
  dot: { width: 14, height: 14, borderRadius: 7 },
  figure: { gap: 2, alignItems: 'flex-start' },
  tiles: { flexDirection: 'row', gap: 8 },
  tilesStacked: { flexDirection: 'column' },
  tile: { minHeight: 96 },
  section: { gap: 10, paddingBottom: 20 },
  evidence: { flexDirection: 'row', gap: 8, alignItems: 'baseline' },
  evidenceStacked: { flexDirection: 'column', alignItems: 'stretch', gap: 2 },
  value: { flexShrink: 1 },
  bankList: { gap: 4 },
  bankRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1, minWidth: 0 },
});
