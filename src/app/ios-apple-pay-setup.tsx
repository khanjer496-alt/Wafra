import AsyncStorage from '@react-native-async-storage/async-storage';
import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { useRouter } from '@/hooks/use-app-router';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, StyleSheet, View } from 'react-native';
import type { WafraLiveCaptureStatus } from '../../modules/wafra-live-capture';
import { ThemedText } from '@/components/themed-text';
import { IosSetupVideoCard } from '@/components/ios-setup-video-card';
import { BandScaffold } from '@/components/ui/band-scaffold';
import { EButton } from '@/components/ui/band/e-button';
import { Fonts, type BandPalette } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { getIosCaptureNativeModule, subscribeIosCaptureStatusRefresh } from '@/lib/capture';
import { captureBandCopy } from '@/lib/capture-band-copy';
import { detailsWords } from '@/lib/details-copy';
import { formatCaptureReceipt } from '@/lib/ios-capture-health';
import {
  iosHandoverActive, iosHandoverBackground, iosHandoverOperationEnded, iosHandoverSheetClosed, type IosHandoverWatch,
} from '@/lib/ios-handover-return';
import { dispatchIosMessageSetup, loadIosMessageSetupProgress, progressForSource, type IosMessageSetupProgress } from '@/lib/ios-message-onboarding';
import {
  IOS_APPLE_PAY_ONE_SWITCH_SHORTCUT_LINK, IOS_APPLE_PAY_ONE_SWITCH_SHORTCUT_NAME, IOS_APPLE_PAY_SHORTCUT_NAME,
  iosApplePayCheckUrl, iosApplePayCopy, iosSupportsApplePayAutomation,
  applePayCheckIsCurrent, isBundledApplePayShortcutUri, markIosApplePayOneSwitchInstalled, parseApplePayCardObservations,
  readIosApplePayOneSwitchInstalled, resolveApplePaySetupState, resolveIosApplePayOneSwitch,
  type ApplePayCardObservation,
} from '@/lib/ios-apple-pay-setup';
import { IOS_ONE_SWITCH_LINK_FIRST, iosOpenShortcutUrl, iosShortcutsCarryAutomations } from '@/lib/ios-setup-availability';
import { useStore } from '@/lib/store';

/**
 * A numbered step on the sheet. The number is the order, not a completion
 * claim: the badge fills (with a tick) only when `done`, which comes from the
 * real gates.
 */
function Step({ index, title, body, done, palette, spoken, children, last = false }: {
  index: number; title: string; body: string; done: boolean; palette: BandPalette; spoken: string;
  children: React.ReactNode; last?: boolean;
}) {
  return <View style={[styles.step, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.rule }]}>
    <View style={styles.stepHead}>
      <View accessible accessibilityRole="text" accessibilityLabel={spoken}
        style={[styles.stepBadge, done ? { backgroundColor: palette.fill, borderColor: palette.fill } : { borderColor: palette.text }]}>
        <ThemedText type="smallBold" style={[styles.stepNumber, { color: done ? palette.onFill : palette.text }]}>{done ? '\u2713' : String(index)}</ThemedText>
      </View>
      <View style={styles.stepCopy}>
        <ThemedText type="smallBold" accessibilityRole="header" style={[styles.stepTitle, { color: palette.text }]}>{title}</ThemedText>
        <ThemedText type="meta" style={{ color: palette.textSecondary }}>{body}</ThemedText>
      </View>
    </View>
    {children}
  </View>;
}


export default function IosApplePaySetup() {
  const params = useLocalSearchParams<{ fromOnboarding?: string }>();
  const { state } = useStore();
  const onboarding = params.fromOnboarding === '1' || (state.hydrated === true && !state.onboarded);
  if (Platform.OS !== 'ios' || !iosSupportsApplePayAutomation(Platform.Version)) {
    return <Redirect href={{ pathname: '/ios-setup', params: {
      section: 'future', ...(onboarding ? { fromOnboarding: '1' } : {}),
    } }} />;
  }
  // Unsupported deep links never mount the native status/permission owner.
  return <ApplePaySetupScreen />;
}

function ApplePaySetupScreen() {
  const language = useLanguage();
  const w = iosApplePayCopy(language);
  const d = detailsWords(language).applePay;
  const words = captureBandCopy(language);
  const band = useBand('home');
  const largeText = useLargeTextLayout();
  const router = useRouter();
  const params = useLocalSearchParams<{ fromOnboarding?: string; shortcutResult?: string }>();
  const { state, setCaptureOptOut, getStateGeneration, forgetApplePayCardLink } = useStore();
  const onboarding = params.fromOnboarding === '1' || (state.hydrated === true && !state.onboarded);
  // Wallet card → account choices remembered on this iPhone (never in a backup).
  const links = state.applePayCardLinks ?? [];
  const supported = Platform.OS === 'ios' && iosSupportsApplePayAutomation(Platform.Version);
  const [status, setStatus] = useState<WafraLiveCaptureStatus | null>(null);
  const [progress, setProgress] = useState<IosMessageSetupProgress | null>(null);
  const [cards, setCards] = useState<ApplePayCardObservation[]>([]);
  const [available, setAvailable] = useState(false);
  const [bundled, setBundled] = useState(false);
  // iOS 27: this iPhone is set up with Wafra Apple Pay v2, which carries its
  // own Wallet automation, so the owner turns one switch on instead of
  // building an automation by hand (resolveIosApplePayOneSwitch).
  const [oneSwitch, setOneSwitch] = useState(false);
  // One-switch only: this iPhone has been handed that Shortcut (saved marker).
  const [oneSwitchInstalled, setOneSwitchInstalled] = useState(false);
  // One-switch only: hand over the bundled file through the share sheet. The
  // route while Apple's link is switched off, after "Add it another way", and
  // when the link would not open.
  const [fromFile, setFromFile] = useState<boolean>(!IOS_ONE_SWITCH_LINK_FIRST);
  const [manual, setManual] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  const epoch = useRef(0);
  const operation = useRef(false);
  // Back from adding the Shortcut, the permission check runs without another
  // tap: once per add, and only after a real hand-over (the rules are in
  // ios-handover-return.ts). The return itself claims nothing. A permission
  // check recorded after this attempt began is what marks the Shortcut added
  // (refresh below) and lets the automation be confirmed.
  const autoCheck = useRef<IosHandoverWatch | null>(null);
  const autoCheckAction = useRef<(() => void) | null>(null);
  // When Wafra stopped being in front on its way out (see iosHandoverBackground).
  const inactiveAt = useRef<number | null>(null);
  // The one-switch marker, once it is known to be saved. Kept for this
  // screen's life, so a later failed read cannot move an iPhone that has the
  // one-switch Shortcut back to the older one.
  const oneSwitchStarted = useRef(false);
  const generation = getStateGeneration();
  // Apple Pay's own saved progress; another source's finished setup is untouched here.
  const savedFlow = resolveApplePaySetupState(status, progress ? progressForSource(progress, 'apple-pay') : {});
  // The Shortcut steps on screen are the one-switch ones (not the manual steps).
  const switchMode = oneSwitch && bundled && !manual;
  // One-switch starts at "add" until this iPhone has been handed that
  // Shortcut: an older Shortcut's "added" and its check say nothing about it.
  const needsAdd = switchMode && !oneSwitchInstalled;
  const flow = needsAdd ? { ...savedFlow, installed: false, checked: false, canConfirm: false } : savedFlow;
  // Apple's link is opened first; the bundled file is the other route.
  const linkRoute = switchMode && IOS_ONE_SWITCH_LINK_FIRST && !fromFile;
  // The Shortcut this iPhone uses: installed, checked and opened by this exact name.
  const shortcutName = switchMode ? IOS_APPLE_PAY_ONE_SWITCH_SHORTCUT_NAME : IOS_APPLE_PAY_SHORTCUT_NAME;

  const refresh = useCallback(async () => {
    if (operation.current || !supported) return;
    const sequence = ++epoch.current;
    const ledger = getStateGeneration();
    const current = () => alive.current && sequence === epoch.current && ledger === getStateGeneration();
    try {
      const native = getIosCaptureNativeModule();
      if (!native || native.applePayCaptureSupported !== true) {
        if (current()) { setAvailable(false); setStatus(null); }
        return;
      }
      // Observe-only card text: an older binary or a failed read shows none.
      const cardRows = native.listRecentApplePayCardObservations
        ? native.listRecentApplePayCardObservations().catch(() => [])
        : Promise.resolve([]);
      // One-switch needs iOS 27 and a binary that bundles both Shortcut files.
      // Storage is asked only when the answer can matter, and a failed read
      // means "not known" (it never throws).
      const oneSwitchBundled = typeof native.getApplePayShortcutURL === 'function' &&
        typeof native.getOneSwitchApplePayShortcutURL === 'function';
      const marker = oneSwitchBundled && iosShortcutsCarryAutomations(Platform.Version) && !oneSwitchStarted.current
        ? readIosApplePayOneSwitchInstalled(AsyncStorage) : Promise.resolve(false);
      const [next, saved, rows, marked] = await Promise.all([
        native.getCaptureStatus(), loadIosMessageSetupProgress(), cardRows, marker]);
      if (marked && current()) oneSwitchStarted.current = true;
      let shown = saved;
      const mine = progressForSource(saved, 'apple-pay');
      if (current() && mine.futureShortcutConfirmed !== true && mine.futureAttemptStartedAt !== undefined &&
        applePayCheckIsCurrent(next, mine)) {
        // The Shortcut ran after this attempt to add it began, so it is there:
        // it counts as added without the owner having to say so. The start
        // time is saved, so this holds if the screen is opened afresh.
        try {
          await dispatchIosMessageSetup({ type: 'future-shortcut-confirmed', source: 'apple-pay' });
          shown = await loadIosMessageSetupProgress();
        } catch {
          // Not saved: the next refresh tries again, and "I added the Shortcut" still works.
          shown = saved;
        }
      }
      if (current()) {
        // An iPhone whose Apple Pay automation was already confirmed keeps
        // the Shortcut it has, unless it started the one-switch one itself.
        const useOneSwitch = resolveIosApplePayOneSwitch({
          osVersion: Platform.Version, shortcutBundled: oneSwitchBundled, installed: oneSwitchStarted.current,
          olderAutomationConfirmed: progressForSource(shown, 'apple-pay').futureAutomationConfirmed === true,
          // A purchase that already reached this iPhone came through an automation the owner built.
          olderAutomationDelivered: resolveApplePaySetupState(next).received,
        });
        setStatus(next); setProgress(shown); setAvailable(true);
        setCards(parseApplePayCardObservations(rows));
        setBundled(typeof native.getApplePayShortcutURL === 'function');
        setOneSwitch(useOneSwitch); setOneSwitchInstalled(useOneSwitch && oneSwitchStarted.current);
      }
    } catch {
      if (current()) { setStatus(null); setAvailable(false); setError(w.error); }
    } finally { if (current()) setLoading(false); }
  }, [getStateGeneration, supported, w.error]);

  useEffect(() => {
    alive.current = true;
    // Erasing Wafra's data erases the one-switch marker too: read it afresh.
    oneSwitchStarted.current = false;
    setStatus(null); setProgress(null); setAvailable(false); setLoading(true);
    void refresh();
    const sequence = epoch;
    const listener = AppState.addEventListener('change', value => {
      if (value === 'inactive' && inactiveAt.current === null) inactiveAt.current = Date.now();
      if (value === 'background' && autoCheck.current) {
        autoCheck.current = iosHandoverBackground(autoCheck.current, inactiveAt.current ?? Date.now());
      }
      if (value === 'active') {
        inactiveAt.current = null;
        void refresh();
        if (autoCheck.current) {
          const step = iosHandoverActive(autoCheck.current, Date.now(), operation.current);
          autoCheck.current = step.watch;
          if (step.run) autoCheckAction.current?.();
        }
      } else sequence.current++;
    });
    const unsubscribe = subscribeIosCaptureStatusRefresh(() => { void refresh(); });
    return () => { alive.current = false; sequence.current++; listener.remove(); unsubscribe(); };
  }, [refresh, generation]);

  const run = async (action: (current: () => boolean) => Promise<void>) => {
    if (operation.current || !supported) return;
    // Any button on this screen means the owner is doing something else now:
    // no automatic check follows. Adding the Shortcut starts a new watch itself.
    autoCheck.current = null;
    operation.current = true; epoch.current++; setBusy(true); setError(null);
    const ledger = getStateGeneration();
    const current = () => alive.current && ledger === getStateGeneration();
    try { await action(current); }
    catch { if (current()) setError(w.error); }
    finally {
      operation.current = false;
      if (alive.current) {
        setBusy(false);
        // A return from Shortcuts that arrived while this operation was open is decided now.
        const step = autoCheck.current ? iosHandoverOperationEnded(autoCheck.current, Date.now()) : null;
        if (step) autoCheck.current = step.watch;
        if (step?.run) autoCheckAction.current?.();
        // Recover a refresh skipped during a sheet/Shortcuts return or data reset.
        else void refresh();
      }
    }
  };
  const enable = () => void run(async current => {
    const native = getIosCaptureNativeModule();
    if (!native || native.applePayCaptureSupported !== true) { if (current()) setError(w.update); return; }
    const before = await native.getCaptureStatus();
    if (!current()) return;
    if (!before.entitled) { setError(w.inactive); return; }
    await setCaptureOptOut(false);
    if (!current()) return;
    await native.setCaptureEnabled(true);
  });
  // `useFile`: the owner asked for the bundled file, whatever the route was.
  const install = (useFile = false) => void run(async current => {
    const native = getIosCaptureNativeModule();
    if (!native?.getApplePayShortcutURL || (switchMode && !native.getOneSwitchApplePayShortcutURL) ||
      native.applePayCaptureSupported !== true || !await Sharing.isAvailableAsync()) {
      if (current()) setError(w.missing);
      return;
    }
    if (!current()) return;
    // The file is fetched and checked on the link route too: it proves this
    // binary really bundles the Shortcut the link is about to add.
    const uri = switchMode ? await native.getOneSwitchApplePayShortcutURL!() : await native.getApplePayShortcutURL();
    if (!current()) return;
    if (!isBundledApplePayShortcutUri(uri, shortcutName)) throw new Error('invalid_apple_pay_asset');
    // The start time makes this a new attempt: only a permission check
    // recorded from now on answers for the copy being added.
    // A one-switch Shortcut added again arrives with Automation off, so an
    // earlier "Yes, it's on" has to be asked again (relink).
    const started = await dispatchIosMessageSetup({ type: 'future-shortcut-install-started', source: 'apple-pay',
      at: Date.now(), ...(switchMode ? { relink: true as const } : {}) });
    if (!current()) return;
    // Shown before the marker flips the steps to this Shortcut: an older
    // Shortcut's "added" and its check must not appear as this one's.
    setProgress(started);
    if (switchMode) {
      // Saved before anything is handed over. Both Shortcuts record the same
      // check, so without the marker a later visit could not tell which one
      // this iPhone has. A failed save fails the install: nothing is shared.
      // It follows the new attempt above, so a saved marker never stands
      // beside an older Shortcut's "added" or its check.
      await markIosApplePayOneSwitchInstalled(AsyncStorage);
      if (!current()) return;
      oneSwitchStarted.current = true;
      setOneSwitchInstalled(true);
    }
    autoCheck.current = { armedAt: Date.now(), wentBackground: false };
    let handedOver = false;
    if (linkRoute && !useFile) {
      // Apple's own share of the same file lands on Shortcuts' "Add Shortcut"
      // sheet directly. If it cannot be opened, the bundled file through the
      // share sheet is the same Shortcut, now and for the rest of this visit.
      try {
        await Linking.openURL(IOS_APPLE_PAY_ONE_SWITCH_SHORTCUT_LINK);
        handedOver = true;
      } catch {
        if (!current()) { autoCheck.current = null; return; }
        setFromFile(true);
      }
    }
    if (!handedOver) {
      try {
        await Sharing.shareAsync(uri, { UTI: 'com.apple.shortcut' });
      } catch (error) {
        // Nothing was handed over, so a later return must not run a check.
        autoCheck.current = null;
        throw error;
      }
    }
    if (autoCheck.current) autoCheck.current = iosHandoverSheetClosed(autoCheck.current, Date.now());
  });
  // "Add it another way": the bundled file through the share sheet, for this
  // and any later add on this screen.
  const installFromFile = () => { setFromFile(true); install(true); };
  const confirmInstalled = () => void run(async () => {
    await dispatchIosMessageSetup({ type: 'future-shortcut-confirmed', source: 'apple-pay' });
  });
  const open = () => void run(async current => {
    try { await Linking.openURL('shortcuts://'); }
    catch { if (current()) setError(w.missing); }
  });
  // One-switch: the automation already exists inside the Shortcut, so open
  // that Shortcut's own page, where its Automation switch is. Shortcuts itself
  // is the fallback if that route is refused.
  const showSwitch = () => void run(async current => {
    try { await Linking.openURL(iosOpenShortcutUrl(shortcutName)); }
    catch {
      if (!current()) return;
      try { await Linking.openURL('shortcuts://'); }
      catch { if (current()) setError(w.missing); }
    }
  });
  const runCheck = () => void run(async current => {
    router.setParams({ shortcutResult: undefined });
    // Run by the exact name of the Shortcut this iPhone uses.
    try { await Linking.openURL(iosApplePayCheckUrl(onboarding, shortcutName)); }
    catch { if (current()) setError(w.missing); }
  });
  // Back from adding the Shortcut, the same check runs by itself. It says
  // nothing for the owner: only its recorded proof marks the Shortcut added.
  autoCheckAction.current = bundled && !manual ? runCheck : null;
  // The card's next purchase asks in Review again.
  const forget = (cardOrPass: string) => void run(async () => {
    await forgetApplePayCardLink(cardOrPass);
  });
  // Leaving this screen for another one is not "back from adding the Shortcut".
  const disarmAutoCheck = () => { autoCheck.current = null; };
  const back = () => { disarmAutoCheck(); router.dismissTo({ pathname: '/ios-setup', params: {
    section: 'future', applePayReturn: String(Date.now()), ...(onboarding ? { fromOnboarding: '1' } : {}),
  } }); };
  const confirmAutomation = () => void run(async current => {
    const native = getIosCaptureNativeModule();
    if (!native || native.applePayCaptureSupported !== true) return;
    const [next, saved] = await Promise.all([native.getCaptureStatus(), loadIosMessageSetupProgress()]);
    if (!current()) return;
    setStatus(next); setProgress(saved);
    // One-switch: an older Shortcut's check never confirms this one.
    if (needsAdd || !resolveApplePaySetupState(next, progressForSource(saved, 'apple-pay')).canConfirm) { setError(w.confirmNeeded); return; }
    // Only now does Apple Pay become the recorded source; message progress is parked.
    await dispatchIosMessageSetup({ type: 'future-automation-confirmed', source: 'apple-pay', at: Date.now() });
    if (current()) back();
  });

  const ready = supported && available;
  const muted = { color: band.textSecondary };
  const bandContent = <View style={styles.bandBlock}>
    <ThemedText accessibilityRole="header" style={[styles.bandTitle, { color: band.onBand }]}>{w.title}</ThemedText>
    <ThemedText type="meta" style={{ color: band.onBandSecondary }}>{w.subtitle}</ThemedText>
    {ready ? <ThemedText type="default" style={{ color: band.onBandSecondary }}>{w.intro}</ThemedText> : null}
    {/* Marked as an example: no card identity is captured, and a real
        purchase goes to Review for the person to add. */}
    {ready ? <View testID="apple-pay-example" accessible accessibilityLabel={d.exampleA11y}
      style={[styles.example, largeText && styles.exampleStacked, { backgroundColor: band.tile }]}>
      <View style={[styles.exampleBadge, { borderColor: band.onBandSecondary }]}>
        <ThemedText type="meta" style={{ color: band.onBandSecondary }}>{d.example}</ThemedText>
      </View>
      <View style={styles.exampleRow}>
        <View style={[styles.exampleTile, { backgroundColor: band.bandRule }]}>
          <ThemedText type="smallBold" style={{ color: band.onBand }}>{d.exampleMerchant.slice(0, 1)}</ThemedText>
        </View>
        <View style={styles.stepCopy}>
          <ThemedText type="smallBold" style={{ color: band.onBand }}>{d.exampleMerchant}</ThemedText>
          <ThemedText type="meta" style={{ color: band.onBandSecondary }}>{d.exampleDestination}</ThemedText>
        </View>
      </View>
    </View> : null}
  </View>;

  return <BandScaffold band="home" testID="apple-pay-setup"
    nav={{ back: () => { if (!busy) back(); } }}
    bandContent={bandContent}
    scrollProps={{ showsVerticalScrollIndicator: false }}>
    <Stack.Screen options={{ gestureEnabled: !busy }} />
    <View style={styles.sheet}>
      {/* The guide walks through Wafra Apple Pay v1 and its hand-built
          automation, so it is not shown to an iPhone set up with one switch. */}
      {ready && bundled && iosShortcutsCarryAutomations(Platform.Version) && !oneSwitch &&
        <IosSetupVideoCard kind="apple-pay" language={language} compact disabled={busy} />}
      {!supported ? <ThemedText style={{ color: band.text }}>{w.unsupported}</ThemedText> : !available ?
        <ThemedText accessibilityLiveRegion="polite" style={{ color: band.text }}>{loading ? w.checking : error ?? w.update}</ThemedText> : <>
        {/* What turning it on covers, read before the button that turns it on. */}
        <ThemedText type="small" testID="apple-pay-scope" style={muted}>{w.scope}</ThemedText>
        {!status?.enabled && <EButton testID="apple-pay-enable" palette={band} label={w.enable} onPress={enable} disabled={busy} />}
        {status?.enabled && !status.entitled && <ThemedText accessibilityRole="alert" style={{ color: band.statusOver }}>{w.inactive}</ThemedText>}
        {flow.active && <>
          <Step index={1} title={d.step1} body={d.step1Body} done={flow.installed && flow.checked} palette={band}
            spoken={words.step(1, flow.installed && flow.checked)}>
            <View testID="apple-pay-step-install" style={styles.stepBody}>
              {bundled && !manual ? <>
                {/* One-switch lists the whole visit to Shortcuts, so one trip
                    adds the Shortcut and turns its automation on. */}
                <ThemedText type="small" style={{ color: band.text }}>
                  {!switchMode ? w.addHelp : linkRoute ? w.oneSwitchAddHelp : w.oneSwitchAddFileHelp}</ThemedText>
                <EButton palette={band} label={linkRoute ? w.oneSwitchAdd : w.add} onPress={() => install()} disabled={busy} />
                {linkRoute && <EButton testID="apple-pay-use-file" palette={band} variant="quiet" label={w.oneSwitchUseFile}
                  onPress={installFromFile} disabled={busy} />}
                <EButton palette={band} variant="quiet" label={w.manual} onPress={() => { disarmAutoCheck(); setManual(true); }} disabled={busy} />
              </> : w.manualHelp.map(step => <ThemedText key={step} type="small" style={{ color: band.text }}>{step}</ThemedText>)}
              <ThemedText type="small" accessibilityLiveRegion="polite"
                style={{ color: flow.installed ? band.statusOk : band.textSecondary }}>{flow.installed ? w.installed : w.notInstalled}</ThemedText>
              <EButton palette={band} variant="secondary" label={w.installedButton} onPress={confirmInstalled}
                disabled={busy || flow.installed || needsAdd} />
            </View>
            <View testID="apple-pay-step-check" style={styles.stepBody}>
              <ThemedText type="small" style={{ color: band.text }}>{w.checkHelp}</ThemedText>
              {bundled && !manual && <EButton palette={band} label={w.runCheck} onPress={runCheck} disabled={busy || !flow.installed} />}
              <ThemedText type="small" accessibilityLiveRegion="polite"
                style={{ color: flow.checked ? band.statusOk : band.textSecondary }}>{flow.checked ? w.checked : w.waitingCheck}</ThemedText>
              {params.shortcutResult === 'error' && <ThemedText testID="apple-pay-check-failed" accessibilityRole="alert"
                style={{ color: band.statusOver }}>{switchMode ? w.oneSwitchFailed : w.failed}</ThemedText>}
            </View>
          </Step>
          {/* One-switch: the automation is already inside the Shortcut and the
              add step said to turn it on in the same visit. So this step asks,
              and "show me" opens that Shortcut at its switch. */}
          <Step index={2} title={switchMode ? w.oneSwitchTitle : d.step2} body={switchMode ? w.oneSwitchBody : d.step2Body}
            done={flow.confirmed} palette={band} spoken={words.step(2, flow.confirmed)} last>
            <View testID="apple-pay-step-automation" style={styles.stepBody}>
              {(!manual && bundled && !switchMode) && (iosShortcutsCarryAutomations(Platform.Version) ? w.automationSteps : w.automationStepsLegacy).map(step => <ThemedText key={step} type="small" style={{ color: band.text }}>{step}</ThemedText>)}
              {switchMode
                ? <EButton testID="apple-pay-show-switch" palette={band} variant="secondary" label={w.oneSwitchOpen} onPress={showSwitch}
                  disabled={busy || needsAdd} />
                : <EButton palette={band} variant="secondary" label={w.open} onPress={open} disabled={busy} />}
              {flow.confirmed && <ThemedText type="small" style={{ color: band.statusOk }}>
                {switchMode ? w.oneSwitchConfirmed : w.confirmed}</ThemedText>}
              <EButton testID="apple-pay-confirm" palette={band} label={switchMode ? w.oneSwitchConfirm : w.confirm}
                onPress={confirmAutomation} disabled={busy || !flow.canConfirm} />
            </View>
          </Step>
          <ThemedText type="meta" style={muted}>{d.duplicate}</ThemedText>
        </>}
        <View testID="apple-pay-delivery" accessibilityLiveRegion="polite" style={styles.delivery}>
          <ThemedText type="smallBold" accessibilityRole="header" style={[styles.stepTitle, { color: band.text }]}>{w.actualTitle}</ThemedText>
          <ThemedText type="small" style={{ color: band.text }}>{flow.received ? w.received : w.waiting}</ThemedText>
          {flow.incomplete && <ThemedText accessibilityRole="alert" style={{ color: band.statusOver }}>
            {switchMode ? w.oneSwitchIncomplete : w.incomplete}</ThemedText>}
          {flow.pending > 0 && <ThemedText type="small" style={{ color: band.text }}>{w.pending}: {flow.pending}</ThemedText>}
          {flow.received && <ThemedText type="meta" style={muted}>{w.last}: {formatCaptureReceipt(status?.lastApplePayReceivedAt ?? null, language)}</ThemedText>}
          {(cards.length > 0 || links.length > 0) && <View testID="apple-pay-card-observations" style={styles.cards}>
            <ThemedText type="smallBold" accessibilityRole="header" style={{ color: band.text }}>{w.cardTitle}</ThemedText>
            {cards.map((card, index) => <ThemedText key={`${card.receivedAt}-${index}`} type="small" style={{ color: band.text }}>
              {formatCaptureReceipt(card.receivedAt, language)} · {card.cardOrPass ?? w.cardMissing}
            </ThemedText>)}
            <ThemedText type="meta" style={muted}>{w.cardHelp}</ThemedText>
            {links.length > 0 && <View testID="apple-pay-card-links" style={styles.cards}>
              <ThemedText type="smallBold" accessibilityRole="header" style={{ color: band.text }}>{w.linksTitle}</ThemedText>
              {links.map(link => {
                const account = state.accounts.find(row => row.id === link.accountId);
                const destination = link.ambiguous === true ? w.linkAmbiguous
                  : account && account.archived !== true ? account.name : w.linkGone;
                return <View key={link.cardOrPass} style={styles.linkRow}>
                  <ThemedText type="small" style={[styles.linkText, { color: band.text }]}>{link.cardOrPass} · {destination}</ThemedText>
                  <EButton testID="apple-pay-card-link-forget" palette={band} variant="quiet" label={w.forget}
                    accessibilityLabel={`${w.forget}: ${link.cardOrPass}`} onPress={() => forget(link.cardOrPass)} disabled={busy} />
                </View>;
              })}
              <ThemedText type="meta" style={muted}>{w.linksHelp}</ThemedText>
            </View>}
          </View>}
          {onboarding ? <ThemedText type="small" style={muted}>{w.reviewOnboarding}</ThemedText> :
            <EButton palette={band} variant="secondary" label={w.review} onPress={() => { disarmAutoCheck(); router.push('/review-alerts'); }} disabled={busy} />}
        </View>
        {error && <ThemedText accessibilityRole="alert" style={{ color: band.statusOver }}>{error}</ThemedText>}
        <ThemedText type="meta" style={muted}>{switchMode ? w.oneSwitchPrivacy : w.privacy}</ThemedText>
      </>}
      {supported && <EButton palette={band} variant="quiet" label={w.refresh} onPress={() => { setError(null); void refresh(); }} disabled={busy} />}
    </View>
  </BandScaffold>;
}

const styles = StyleSheet.create({
  bandBlock: { gap: 12, paddingTop: 4, paddingBottom: 8 },
  bandTitle: { fontFamily: Fonts.sansSemi, fontSize: 36, lineHeight: 42, letterSpacing: -1.2 },
  example: { marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 20 },
  exampleStacked: { flexDirection: 'column', alignItems: 'flex-start' },
  exampleBadge: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 },
  exampleRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  exampleTile: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  sheet: { gap: 14 },
  step: { gap: 14, paddingVertical: 14 },
  stepHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  stepBadge: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  stepNumber: { fontSize: 17, lineHeight: 22 },
  stepTitle: { fontSize: 16, lineHeight: 22 },
  stepCopy: { flex: 1, minWidth: 0, gap: 2 },
  stepBody: { gap: 10 },
  delivery: { gap: 8, paddingTop: 6 },
  cards: { gap: 4, paddingTop: 4 },
  linkRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  linkText: { flexShrink: 1, minWidth: 0 },
});
