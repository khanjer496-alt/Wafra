import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { getLocales } from 'expo-localization';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Icon, type IconName } from '@/components/ui/icon';
import { WafraMark } from '@/components/wafra-logo';
import { Colors, Fonts } from '@/constants/theme';
import { tapped } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { onboardingAlertExamples, type OnboardingAlertExample } from '@/lib/onboarding-alert-examples';
import { onboardingBankRegion, type OnboardingBankExample } from '@/lib/onboarding-bank-examples';
import { useOnlineLogosAllowed } from '@/lib/store';
import { logoImageSource, verifiedLogoUrl } from '@/lib/verified-logo-identities';
import { ALERT_DELIVERY_PRESETS, onboardingHistoryGap, onboardingNoAutomaticCapture } from '@/lib/onboarding';
import type { OnboardingAlertDelivery } from '@/lib/types';

const night = Colors.dark;
/**
 * The phone's own Region. One reader, shared with the gate's country control,
 * so the guess a scene draws and the guess the control offers to correct can
 * never come from two different sources and disagree on screen.
 */
export const onboardingDeviceRegion = (): string | null => {
  try { return getLocales()[0]?.regionCode ?? null; } catch { return null; }
};

/**
 * A country the user confirmed outranks the device Region, which is only ever
 * a guess — and for an expatriate routinely the wrong one. Every scene below
 * resolves its examples through here so one correction on the first screen
 * carries through the whole of setup.
 */
const previewRegion = (country?: string | null): string | null => country ?? onboardingDeviceRegion();

/** Quiet, full-screen ground shared by every onboarding step. */
export function OnboardingAtmosphere() {
  return <View style={StyleSheet.absoluteFillObject} pointerEvents="none" accessible={false}>
    <LinearGradient
      colors={['#17352C', '#10251F', '#0E1714', night.background]}
      locations={[0, 0.28, 0.62, 1]}
      style={StyleSheet.absoluteFillObject}
    />
    <LinearGradient
      colors={['rgba(83,196,151,0.07)', 'rgba(83,196,151,0)']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.atmosphereWash}
    />
  </View>;
}

/** The real Wafra mark, kept deliberately flatter than the surrounding UI. */
export function WafraTile({ size = 40 }: { size?: number }) {
  return <LinearGradient
    colors={['#67CBA4', '#43A77F']}
    locations={[0, 1]}
    start={{ x: 0.1, y: 0 }}
    end={{ x: 0.9, y: 1 }}
    style={[styles.wafraTile, { width: size, height: size, borderRadius: Math.round(size * 0.31) }]}>
    <WafraMark size={Math.round(size * 0.62)} color={night.onPrimary} />
  </LinearGradient>;
}

/* ------------------------------------------------------------------ */
/* Logos: the real brand when the CDN answers, an honest fallback otherwise */
/* ------------------------------------------------------------------ */

/**
 * A brand colour mixed toward white until it reads on the charcoal surface
 * (WCAG AA for these 10-14px initials), so a navy bank does not vanish.
 */
function lift(hex: string): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return night.text;
  const value = Number.parseInt(match[1], 16);
  const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  const luminance = (rgb: number[]) => {
    const [r, g, b] = rgb.map((c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ground = luminance([0x14, 0x12, 0x0f]);
  for (let mix = 0; mix <= 1.0001; mix += 0.1) {
    const rgb = channels.map((c) => Math.round(c + (255 - c) * mix));
    if ((luminance(rgb) + 0.05) / (ground + 0.05) >= 4.5) {
      return `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
    }
  }
  return night.text;
}

const initials = (name: string): string => name.split(/\s+/).filter(Boolean).slice(0, 3).map(word => word[0]!.toUpperCase()).join('');

function BrandLogo({ name, domain, color, fallbackIcon, size = 36 }: {
  name: string; domain?: string | null; color?: string; fallbackIcon?: IconName; size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // The same online-logo gate as ledger artwork (on by default, off in local-only
  // mode); without it these fictional examples show their initials locally.
  const allowRemote = useOnlineLogosAllowed();
  const uri = allowRemote && domain ? verifiedLogoUrl(domain) : null;
  const showImage = !!uri && !failed;
  const radius = Math.round(size * 0.32);
  // No brand-coloured or white tile: the logo sits on the night surface. The
  // hairline ring gives a dark mark (or the initials fallback) an edge on the
  // charcoal ground; artwork with its own square ground is clipped round.
  const initialsColor = color && color.toUpperCase() !== '#000000' ? lift(color) : night.text;
  return <View style={[styles.logo, { width: size, height: size, borderRadius: radius }]} accessible={false}>
    {!(showImage && loaded) && (fallbackIcon
      ? <Icon name={fallbackIcon} size={Math.round(size * 0.46)} color={night.primary} />
      : <ThemedText allowFontScaling={false}
        style={[styles.logoInitials, { color: initialsColor, fontSize: Math.max(9, Math.round(size * 0.28)) }]}>{initials(name)}</ThemedText>)}
    {showImage && <Image source={logoImageSource(uri)} contentFit="contain" cachePolicy="memory-disk" transition={0}
      onLoad={() => setLoaded(true)} onError={() => setFailed(true)}
      style={StyleSheet.absoluteFillObject} accessible={false} />}
  </View>;
}

function BankLogo({ bank, size = 36 }: { bank: OnboardingBankExample | null; size?: number }) {
  return <BrandLogo name={bank?.name ?? t('onboardRegionalBankGeneric')} domain={bank?.domain} color={bank?.color}
    fallbackIcon={bank ? undefined : 'bank'} size={size} />;
}

function Rise({ delay, reducedMotion, children, style }: { delay: number; reducedMotion: boolean; children: React.ReactNode; style?: object }) {
  const rise = useSharedValue(reducedMotion ? 1 : 0);
  useEffect(() => {
    if (reducedMotion) { rise.value = 1; return; }
    rise.value = 0;
    rise.value = withDelay(delay, withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) }));
  }, [delay, reducedMotion, rise]);
  const riseStyle = useAnimatedStyle(() => ({ opacity: rise.value, transform: [{ translateY: interpolate(rise.value, [0, 1], [6, 0]) }] }));
  return <Animated.View style={[style, riseStyle]}>{children}</Animated.View>;
}

function posterKindLabel(example: OnboardingAlertExample): string {
  return example.kind === 'purchase'
    ? t('onboardScenePurchase')
    : example.kind === 'bill'
      ? t('onboardSceneBill')
      : t('onboardSceneIncome');
}

/** One real-looking alert row. Motion explains arrival; styling stays product-like. */
function PosterAlertCard({ example, index, reducedMotion }: {
  example: OnboardingAlertExample;
  index: number;
  reducedMotion: boolean;
}) {
  const card = useSharedValue(reducedMotion ? 1 : 0);
  useEffect(() => {
    if (reducedMotion) {
      card.value = 1;
      return;
    }
    card.value = 0;
    card.value = withDelay(100 + index * 150, withTiming(1, {
      duration: 360,
      easing: Easing.out(Easing.cubic),
    }));
  }, [card, index, reducedMotion]);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: card.value,
    transform: [
      { translateY: interpolate(card.value, [0, 1], [18, 0]) },
      { scale: interpolate(card.value, [0, 1], [0.985, 1]) },
    ],
  }));
  const merchant = example.kind === 'salary' ? t('onboardSceneIncomeCategory') : example.merchant.name;
  const bankName = example.bank?.name ?? t('onboardRegionalBankGeneric');

  return <Animated.View style={[styles.posterAlert, cardStyle]}
    accessible accessibilityLabel={`${bankName}. ${posterKindLabel(example)}. ${merchant}. ${example.amount}`}>
    <View>
      <BankLogo bank={example.bank} size={40} />
    </View>
    <View style={styles.posterAlertCopy}>
      <ThemedText style={styles.posterBank}>{bankName}</ThemedText>
      <ThemedText style={styles.posterMerchant}>{merchant}</ThemedText>
      <View style={styles.posterKindLine}>
        <View style={[styles.posterKindDot, example.income && styles.posterKindDotIncome]} />
        <ThemedText style={styles.posterKind}>{posterKindLabel(example)}</ThemedText>
      </View>
    </View>
    <ThemedText style={[styles.posterAmount, example.income && styles.posterAmountIncome]} tabular>
      {example.amount}
    </ThemedText>
  </Animated.View>;
}

/** Three regional alerts resolve into one Wafra summary. Display-only. */
export function WelcomeMoneyScene({ marketId, country, reducedMotion }: { marketId: string; country?: string | null; reducedMotion: boolean }) {
  const region = useMemo(() => onboardingBankRegion(marketId, previewRegion(country)), [marketId, country]);
  const examples = useMemo(() => onboardingAlertExamples(region, {
    grocery: t('onboardSceneGroceryStore'),
    electricity: t('onboardSceneElectricity'),
    salary: t('onboardSceneIncomeCategory'),
  }), [region]);
  const net = region?.currency ? `+${region.currency} 7,062.00` : '+7,062.00';

  return <View style={styles.welcomeScene} testID="onboarding-market-money-scene">
    <View style={styles.posterStage}>
      {examples.map((example, index) => <PosterAlertCard
        key={example.kind}
        example={example}
        index={index}
        reducedMotion={reducedMotion}
      />)}
    </View>
    <Rise delay={720} reducedMotion={reducedMotion} style={styles.posterResult}>
      <View style={styles.grow}>
        <ThemedText type="micro" style={styles.posterResultKicker}>{t('onboardSceneAlertsToPicture')}</ThemedText>
        <View style={styles.posterNetLine}>
          <ThemedText style={styles.posterNet} tabular>{net}</ThemedText>
          <ThemedText style={styles.posterNetNote}>{t('onboardSceneNetWeek')}</ThemedText>
        </View>
      </View>
    </Rise>
    <View style={styles.posterFootnoteRow}>
      <Icon name="check" size={12} color={night.primary} />
      <ThemedText style={styles.posterFootnote}>{t('onboardRegionalExample')}</ThemedText>
    </View>
  </View>;
}

/**
 * The answer's consequence, drawn as reach rather than as a promise.
 *
 * Every other onboarding question is about taste, so its scene can be
 * aspirational. This one is about what Wafra can and cannot retrieve, and the
 * honest answer for a notification-only bank is that the past is missing. The
 * two rows say so plainly, which is also what makes the statement offer at the
 * end of setup read as a fix rather than an upsell.
 */
function AlertReach({ alerts }: { alerts: OnboardingAlertDelivery }) {
  const pastCovered = alerts === 'sms';
  const pastUnknown = alerts === 'unsure';
  // A bank that sends nothing is not covered "from now on" either. Drawing a
  // tick there would promise a capture that cannot happen, which is the exact
  // false reassurance this whole question exists to remove.
  const futureCovered = !onboardingNoAutomaticCapture(alerts);
  const rows: { key: string; label: string; detail: string; covered: boolean }[] = [
    {
      key: 'past',
      label: t('onboardAlertsReachPast'),
      detail: pastCovered
        ? t('onboardAlertsReachCovered')
        : pastUnknown ? t('onboardAlertsReachUnknown') : t('onboardAlertsReachStatement'),
      covered: pastCovered,
    },
    {
      key: 'future',
      label: t('onboardAlertsReachFuture'),
      detail: futureCovered ? t('onboardAlertsReachCovered') : t('onboardAlertsReachManual'),
      covered: futureCovered,
    },
  ];
  return <View style={styles.alertReach}>
    {rows.map(row => <View key={row.key} style={styles.alertReachRow}>
      <Icon
        name={row.covered ? 'check' : 'upload'}
        size={15}
        color={row.covered ? night.primary : night.textTertiary}
      />
      <ThemedText style={styles.alertReachLabel}>{row.label}</ThemedText>
      <ThemedText style={[styles.alertReachDetail, row.covered && styles.alertReachDetailCovered]}>
        {row.detail}
      </ThemedText>
    </View>)}
  </View>;
}

export function AlertDeliveryChooser({ value, onChange, reducedMotion = false }: {
  value: OnboardingAlertDelivery | null;
  onChange(value: OnboardingAlertDelivery): void;
  reducedMotion?: boolean;
}) {
  const current = value ?? 'sms';
  return <View style={styles.chooser} testID="onboarding-alerts-options">
    <Animated.View key={current} entering={reducedMotion ? undefined : FadeIn.duration(180)}
      style={styles.trackingScene} accessibilityLiveRegion="polite">
      <AlertReach alerts={current} />
      <View style={styles.outcome}>
        <Icon name={onboardingHistoryGap(value) ? 'upload' : 'check'} size={14} color={night.primary} />
        <ThemedText style={styles.outcomeText}>
          {t(ALERT_DELIVERY_PRESETS.find(preset => preset.id === current)!.detailKey)}
        </ThemedText>
      </View>
    </Animated.View>
    <View style={styles.optionList}>
      {ALERT_DELIVERY_PRESETS.map(preset => {
        const label = t(preset.titleKey);
        const selected = value === preset.id;
        return <Pressable key={preset.id} accessibilityRole="radio" accessibilityState={{ checked: selected }}
          aria-checked={selected} accessibilityLabel={label}
          onPress={() => { tapped(); onChange(preset.id); }}
          style={({ pressed }) => [styles.optionRow, selected && styles.optionRowSelected, { opacity: pressed ? 0.7 : 1 }]}>
          <Icon name={preset.icon} size={17} color={selected ? night.primary : night.textTertiary} />
          <ThemedText style={[styles.optionText, selected && styles.optionTextSelected]}>{label}</ThemedText>
          {selected && <Icon name="check" size={14} color={night.primary} />}
        </Pressable>;
      })}
    </View>
  </View>;
}

/* ------------------------------------------------------------------ */
/* Capture: which banks this phone will read                           */
/* ------------------------------------------------------------------ */

export function CaptureMarketScene({ marketId, country }: { marketId: string; country?: string | null }) {
  const region = useMemo(() => onboardingBankRegion(marketId, previewRegion(country)), [marketId, country]);
  const banks = region?.banks ?? [];
  return <View style={styles.captureScene} testID="onboarding-capture-market-scene">
    <View style={styles.bankRow}>
      {[0, 1, 2].map(index => <View key={index} style={styles.bankItem}>
        <BankLogo bank={banks[index] ?? null} size={40} />
        <ThemedText numberOfLines={1} style={styles.bankName}>{banks[index]?.name ?? t('onboardRegionalBankGeneric')}</ThemedText>
      </View>)}
    </View>
    <View style={styles.captureLedgerLine}>
      <Icon name="mail" size={18} color={night.textSecondary} />
      <View style={styles.grow}>
        <ThemedText style={styles.captureLedgerTitle}>{t('onboardCaptureSceneIncoming')}</ThemedText>
        <ThemedText style={styles.captureLedgerBody}>{t('onboardCaptureSceneOrganized')}</ThemedText>
      </View>
      <Icon name="chevron-right" size={18} color={night.primary} />
    </View>
  </View>;
}

/* ------------------------------------------------------------------ */

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  atmosphereWash: { position: 'absolute', top: -80, start: -40, end: -40, height: 330 },
  wafraTile: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 9, shadowOffset: { width: 0, height: 5 }, elevation: 4 },
  logo: {
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth, borderColor: night.cardBorderStrong,
  },
  logoInitials: { fontFamily: Fonts.sansSemi, letterSpacing: 0.3 },

  welcomeScene: { gap: 8 },
  posterStage: { minHeight: 204, justifyContent: 'center', gap: 6 },
  posterAlert: { minHeight: 64, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', backgroundColor: 'rgba(15,23,20,0.88)' },
  // Keep identity readable at large text sizes; the amount can use the next
  // line instead of squeezing bank and merchant names down to one character.
  posterAlertCopy: { flexGrow: 1, flexShrink: 1, flexBasis: 104, minWidth: 104, gap: 1 },
  posterBank: { color: night.text, fontFamily: Fonts.sansSemi, fontSize: 13, lineHeight: 17 },
  posterMerchant: { color: night.textSecondary, fontFamily: Fonts.sansMedium, fontSize: 12, lineHeight: 16 },
  posterKindLine: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingTop: 3 },
  posterKindDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: night.expense },
  posterKindDotIncome: { backgroundColor: night.income },
  posterKind: { color: night.textTertiary, fontSize: 10, lineHeight: 14, flexShrink: 1 },
  posterAmount: { color: night.text, fontFamily: Fonts.monoSemi, fontSize: 14, writingDirection: 'ltr', maxWidth: '100%' },
  posterAmountIncome: { color: night.income },
  posterResult: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: night.cardBorderStrong },
  posterResultKicker: { color: night.textTertiary, fontFamily: Fonts.monoMedium, letterSpacing: 0.9 },
  posterNetLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  posterNet: { color: night.text, fontFamily: Fonts.monoSemi, fontSize: 26, lineHeight: 32, letterSpacing: -0.6, writingDirection: 'ltr', flexShrink: 1, maxWidth: '100%' },
  posterNetNote: { color: night.textSecondary, fontSize: 12 },
  posterFootnoteRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  posterFootnote: { color: night.textTertiary, fontSize: 11, lineHeight: 15 },

  chooser: { gap: 10 },
  optionText: { flex: 1, minWidth: 0, color: night.textTertiary, fontFamily: Fonts.sansMedium, fontSize: 14, lineHeight: 19 },
  optionTextSelected: { color: night.text },
  optionList: { gap: 0 },
  optionRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: night.cardBorder },
  optionRowSelected: { borderBottomWidth: 1, borderColor: night.primary },
  trackingScene: { gap: 8, paddingVertical: 9, borderTopWidth: 1, borderBottomWidth: 1, borderColor: night.cardBorderStrong },
  alertReach: { minHeight: 70, justifyContent: 'center', gap: 4 },
  alertReachRow: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 9 },
  alertReachLabel: { flexShrink: 1, color: night.text, fontFamily: Fonts.sansMedium, fontSize: 13, lineHeight: 18 },
  alertReachDetail: { marginStart: 'auto', flexShrink: 1, color: night.textTertiary, fontSize: 12, lineHeight: 17 },
  alertReachDetailCovered: { color: night.textSecondary },
  bankRow: { flexDirection: 'row', gap: 12 },
  bankItem: { flex: 1, minWidth: 0, alignItems: 'center', gap: 7 },
  bankName: { color: night.textSecondary, fontSize: 10, textAlign: 'center', maxWidth: '100%' },
  outcome: { minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  outcomeText: { flexShrink: 1, color: night.textSecondary, fontFamily: Fonts.sansMedium, fontSize: 12, lineHeight: 18, textAlign: 'center' },

  captureScene: { gap: 8, marginTop: 6, paddingVertical: 8, borderTopWidth: 1, borderBottomWidth: 1, borderColor: night.cardBorderStrong },
  captureLedgerLine: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  captureLedgerTitle: { color: night.text, fontFamily: Fonts.sansSemi, fontSize: 13 },
  captureLedgerBody: { color: night.textTertiary, fontSize: 11, lineHeight: 15 },
});
