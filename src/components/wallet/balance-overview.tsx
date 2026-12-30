import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { BandFigure } from '@/components/ui/band/band-figure';
import { EButton } from '@/components/ui/band/e-button';
import { Fonts, type BandPalette } from '@/constants/theme';
import { t } from '@/lib/i18n';
import { moneyPlacesWords } from '@/lib/money-places-copy';


type BalanceOverviewProps = {
  /** How many balances the figure covers, when it does not cover them all. */
  balanceCoverageText: string | null; balanceFils: number; knownBalanceCount: number;
  activeSourceCount: number;
  /** What the figure is and is not ("not a live bank connection…"). */
  sourceNote: string;
  language: string;
  /** The slate band it sits on. */
  palette: BandPalette;
  onAddAccount: () => void;
};

/**
 * Accounts' band (design language E, slate): the recorded balances as the
 * one figure — the latest each bank reported, plus cash kept by hand — and,
 * when some account has no balance yet, how many it covers. There is
 * deliberately no merged "net" figure: card dues are never subtracted from it.
 */
export function BalanceOverview(p: BalanceOverviewProps) {
  const w = moneyPlacesWords(p.language);
  const band = p.palette;
  return <View style={styles.root} testID="reference-account-balance">
    {p.knownBalanceCount > 0
      ? <BandFigure testID="wallet-balance-figure" label={t('availableBalances')} fils={p.balanceFils}
          qualifier={p.sourceNote} palette={band} />
      : <View accessible accessibilityRole="text" testID="wallet-balance-figure"
          accessibilityLabel={`${t('availableBalances')}. ${w.noBalanceFigure}.`} style={styles.empty}>
          <ThemedText type="small" style={{ color: band.onBandSecondary }}>{t('availableBalances')}</ThemedText>
          <ThemedText maxFontSizeMultiplier={1.5} style={[styles.dash, { color: band.onBand }]}>—</ThemedText>
          <ThemedText type="meta" style={{ color: band.onBandSecondary }}>{p.sourceNote}</ThemedText>
        </View>}
    {p.balanceCoverageText ? <ThemedText type="small" testID="wallet-coverage" style={{ color: band.onBand }}>
      {p.balanceCoverageText}</ThemedText> : null}
    {p.activeSourceCount === 0
      ? <EButton palette={band} label={t('newAccount')} icon="plus" onPress={p.onAddAccount} testID="wallet-add-first-account"
          color={{ fill: band.selected, text: band.onSelected }} />
      : null}
  </View>;
}
const styles = StyleSheet.create({
  root: { gap: 12 },
  empty: { gap: 4 },
  dash: { fontFamily: Fonts.sansSemi, fontSize: 56, lineHeight: 62 },
});
