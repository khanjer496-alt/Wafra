import { CategoryChips } from '@/components/ui/category-chips';
import { Pressable } from '@/components/ui/pressable';
import { useCategoryCatalog } from '@/hooks/use-category-catalog';
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { LedgerCurrencySheet } from '@/components/ledger-currency-sheet';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { DialLimit } from '@/components/ui/band/dial-limit';
import { EButton } from '@/components/ui/band/e-button';
import { GlyphTile } from '@/components/ui/band/glyph-tile';
import { LimitStatusBar, limitStatusColor } from '@/components/ui/band/status-bar';
import { ghostTone } from '@/components/ui/coins/coin-disc';
import { CoinStack } from '@/components/ui/coins/coin-stack';
import { SectionHeader } from '@/components/ui/period-pill';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { Radius, Spacing } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useLanguage } from '@/hooks/use-language';
import { useTheme } from '@/hooks/use-theme';
import { useMoneyFormat } from '@/hooks/use-money-format';
import { internalTransferIdsForState, isSpending, liveAccountIds } from '@/lib/ledger';

import { formatAmountForInput, ledgerNiceMinor, ledgerTypicalMinor, monthLabel, monthStartISO, parseAmountWithMoneySpec, shiftMonthKey } from '@/lib/format';
import { spentInMonthForCategory } from '@/lib/insights';
import { filledCoins, shareOf } from '@/lib/coin-math';
import { limitStatus } from '@/lib/limit-status';
import { daysLeftInPeriod, inPeriod } from '@/lib/period';
import { useStore } from '@/lib/store';
import type { CategoryId } from '@/lib/types';
import { alignEnd, t, tf } from '@/lib/i18n';
import { everydayBandCopy } from '@/lib/everyday-band-copy';
import { limitSheetCopy } from '@/lib/reference-copy';
import { usualMonthlyMinor } from '@/lib/reference-presentation';

/** How many merchants the sheet names before pooling the rest. */
const MERCHANT_ROWS = 4;
/** Coins in the spent-against-limit stack, and their width. */
const LIMIT_COINS = 10;
const LIMIT_COIN_WIDTH = 26;

interface LimitSheetProps {
  /** The category being edited, or null to create a new limit. */
  category: CategoryId | null;
  open: boolean;
  /** The month the "spent so far" figure is measured against. */
  monthKey: string;
  onClose: () => void;
}

/**
 * Set or change a monthly limit on one category.
 *
 * The old editor asked for a number in a vacuum. A limit is only meaningful
 * next to what you actually spend, so this leads with the current month, offers
 * the three-month average as a suggestion, and lists the merchants that make up
 * the figure — which is the question anyone types a number in here to answer.
 */
export function LimitSheet({ category, open, monthKey: key, onClose }: LimitSheetProps) {
  const { formatAED, say, exact } = useMoneyFormat();
  const { categoryLabel, getCategory, expenseCategories } = useCategoryCatalog();
  const theme = useTheme();
  // Limits belong to Spending: the Spending band's sheet, lifted.
  const band = useBand('spending');
  const largeText = useLargeTextLayout();
  const language = useLanguage();
  const words = limitSheetCopy[language === 'ar' ? 'ar' : 'en'];
  const bandWords = everydayBandCopy(language);
  const { state, getStateGeneration, getStateSnapshot, upsertBudget, deleteBudget, setLedgerMoney } = useStore();
  const toast = useToast();

  const [picked, setPicked] = useState<CategoryId | null>(category);
  const [text, setText] = useState('');
  const [currencySheetVisible, setCurrencySheetVisible] = useState(false);

  const existing = picked ? state.budgets.find((b) => b.category === picked) : undefined;

  // Re-seed each time the sheet opens rather than on every render, so typing
  // is not fought by the prop.
  useEffect(() => {
    if (!open) return;
    setPicked(category);
    const current = category ? state.budgets.find((b) => b.category === category) : undefined;
    setText(current ? formatAmountForInput(current.limitFils) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, category]);

  /**
   * The same two exclusions Flow's budget bar applies.
   *
   * Without them this sheet answered a different question from the screen that
   * opened it: Flow's bar drops hidden accounts and both halves of a move
   * between the user's own accounts, and this sheet counted them. One AED
   * 200,000 sweep between two of their own accounts is a category that reads
   * "0 spent" on Flow and "200,000 spent, limit exceeded" in the editor for
   * that very limit — and the three-month average it then suggests is built
   * from the same inflated months.
   */
  const liveAccounts = useMemo(() => liveAccountIds(state.accounts), [state.accounts]);
  const internal = internalTransferIdsForState(state);

  const spent = useMemo(
    () =>
      picked && open
        ? spentInMonthForCategory(state.transactions, key, picked, liveAccounts, internal)
        : 0,
    [state.transactions, key, picked, open, liveAccounts, internal],
  );

  /**
   * What this category has cost over the three COMPLETE months before `key`.
   *
   * It used to average the current month in and still divide by three. On the
   * 2nd of the month that is two days of spending dragging a three-month
   * average down by a third: dining steady at AED 2,000 a month suggested a
   * limit of 1,400, and the chip that says "your 3-month average" was offering
   * a number the user had never once spent under.
   */
  const lastMonths = useMemo(() => {
    if (!picked || !open) return [];
    const months: { key: string; fils: number }[] = [];
    for (let i = 3; i >= 1; i--) {
      months.push({
        key: shiftMonthKey(key, -i),
        fils: spentInMonthForCategory(
          state.transactions,
          shiftMonthKey(key, -i),
          picked,
          liveAccounts,
          internal,
        ),
      });
    }
    return months;
  }, [state.transactions, key, picked, open, liveAccounts, internal]);
  // Only months the ledger fully covers count: a ledger that began last month
  // has one month of history, and averaging it with two empty months
  // suggested a third of the real figure.
  const ledgerStartISO = useMemo(() => {
    if (!picked || !open) return null;
    let earliest: string | null = null;
    for (const transaction of state.transactions) {
      if (earliest === null || transaction.date < earliest) earliest = transaction.date;
    }
    return earliest;
  }, [state.transactions, picked, open]);
  const usual = usualMonthlyMinor(
    lastMonths.map((month) => ({ startISO: monthStartISO(month.key), fils: month.fils })),
    ledgerStartISO,
  );
  const threeMonthAverage = usual?.averageFils ?? 0;

  /**
   * Who the money went to, so the number has something behind it.
   *
   * Four rows, plus the remainder. The four biggest were shown on their own
   * under a "Spent this month" figure that covers every merchant in the
   * category, so with a fifth grocer the column simply did not add up: AED
   * 2,289 spent, four rows totalling 2,074, and nothing anywhere to say where
   * the other 215 went. Home's "leaving soon" list had the identical bug and
   * takes the identical cure — keep the total honest and state the rest.
   */
  const { merchants, restFils, restCount, shownTotalFils } = useMemo(() => {
    // Flow keeps this sheet mounted while closed; a closed sheet must not
    // walk the ledger on every import page behind the tab.
    if (!picked || !open) return { merchants: [], restFils: 0, restCount: 0, shownTotalFils: 0 };
    const map = new Map<string, { title: string; totalFils: number; count: number }>();
    for (const t of state.transactions) {
      // Same filter as `spent` above, or the rows listed here do not add up to
      // the total printed over them — the exact defect the comment above this
      // block describes, reintroduced through a different door.
      if (!isSpending(t, liveAccounts, internal)) continue;
      if (t.category !== picked || !inPeriod(t.date, key)) continue;
      const k = t.title.trim().toLowerCase();
      const cur = map.get(k);
      if (cur) {
        cur.totalFils += t.amountFils;
        cur.count += 1;
      } else {
        map.set(k, { title: t.title, totalFils: t.amountFils, count: 1 });
      }
    }
    // Keep the same exact minor units in the header, visible rows and remainder.
    const all = [...map.values()]
      .sort((a, b) => b.totalFils - a.totalFils);
    const shown = all.slice(0, MERCHANT_ROWS);
    const rest = all.slice(MERCHANT_ROWS);
    return {
      merchants: shown,
      restFils: rest.reduce((s, m) => s + m.totalFils, 0),
      restCount: rest.length,
      // The header is derived FROM the rows rather than computed alongside
      // them, so the two cannot drift apart however the rounding falls.
      shownTotalFils: all.reduce((s, m) => s + m.totalFils, 0),
    };
  }, [state.transactions, key, picked, open, liveAccounts, internal]);

  const limitFils = state.ledgerMoney
    ? parseAmountWithMoneySpec(text, state.ledgerMoney)
    : null;
  const ratio = limitFils ? spent / limitFils : 0;
  const over = ratio >= 1;
  // This month's spending as coins rising toward the limit, drawn as a line
  // over the stack in the limit's status colour. Moving the dial moves the
  // line's meaning, so the coins refill or drain to the new share.
  const limitCoins = limitFils && limitFils > 0 ? filledCoins(shareOf(spent, limitFils), LIMIT_COINS) : null;
  const limitTone = limitStatusColor(band, limitStatus(spent, limitFils ?? 0));
  // Only a live month has days left. `key` is whatever month Flow was
  // showing, so on a March period in July this counted down inside a month
  // that ended four months ago — "AED 400 left with 5 days still to go."
  //
  // Both halves are measured against the PERIOD, not the calendar: the old
  // `daysInMonth(key) - new Date().getDate()` ignored a salary-day month start
  // and cheerfully offered "13 days still to go" for a month already over.
  // elapsedDays gets the real ledger because a salary-day period's start is
  // inferred from it.
  // Today counts as a day still to go, as on Home's budget tile (daysLeftInPeriod).
  const now = useMemo(() => new Date(), []);
  const period = useMemo(() => ({ mode: 'month' as const, key }), [key]);
  const daysLeft = daysLeftInPeriod(period, now, state.transactions);

  const suggestions = useMemo(() => {
    const out: { fils: number; note: string; highlight: boolean }[] = [];
    // The chip says "3-month average", so it needs three covered months.
    if (threeMonthAverage > 0 && usual?.fullMonths === 3) {
      out.push({
        fils: roundToHundred(threeMonthAverage),
        note: t('threeMonthAverageNote'),
        highlight: true,
      });
    }
    // The fixed suggestions were de-duplicated against the computed ones and
    // the computed ones were not de-duplicated against each other, so a month
    // running close to its own three-month average offered "AED 2,100 · your
    // 3-month average" beside "AED 2,100 · 10% under this month" — the same
    // number twice, under two explanations that cannot both be the reason.
    const add = (fils: number, note: string, highlight = false) => {
      if (!out.some((s) => s.fils === fils)) out.push({ fils, note, highlight });
    };
    // Rounded for a small month, it came out above what was spent: "AED 100 ·
    // 10% under this month" beside AED 46.50. Then it is not offered.
    const tenPercentUnder = roundToHundred(spent * 0.9);
    if (tenPercentUnder < spent) add(tenPercentUnder, t('tenPercentUnderMonth'));
    // AED 500 / 1,000 / 2,000, sized to the ledger currency (¥50,000 for JPY,
    // KWD 50 for KWD) rather than read as fils of whatever the ledger holds.
    for (const major of [500, 1000, 2000]) add(ledgerTypicalMinor(major), '');
    return out.slice(0, 4);
    // The ledger currency changes the preset scale and rounding step.
  }, [threeMonthAverage, usual?.fullMonths, spent, state.ledgerMoney]);

  const available = expenseCategories.filter(
    (c) => !state.budgets.some((b) => b.category === c.id) || c.id === picked,
  );

  // Steppers move the limit by a currency-sized step (25 in AED/USD terms,
  // 2,500 for JPY), never below one step.
  const step = ledgerTypicalMinor(25);
  // The dial and its ± steppers move by that step and never set a limit
  // below one step (zero is "no limit", which is Remove, not a value).
  const setFromDial = (next: number) => setText(formatAmountForInput(Math.max(step, next)));
  // The last three full months and this month, against the limit line.
  const bars = picked ? [...lastMonths.map((month) => ({ ...month, current: false })), { key, fils: spent, current: true }] : [];
  const barMax = Math.max(1, limitFils ?? 0, ...bars.map((bar) => bar.fils));
  const usualAdvice = limitFils && threeMonthAverage > 0
    ? limitFils >= threeMonthAverage * 1.1 ? words.roomy
      : limitFils >= threeMonthAverage * 0.95 ? words.tight : words.below
    : null;

  const save = () => {
    if (!picked || !limitFils) return;
    upsertBudget({ category: picked, limitFils });
    onClose();
  };

  const removeExisting = () => {
    if (!existing) return;
    const removed = existing;
    const generation = getStateGeneration();
    deleteBudget(existing.category);
    onClose();
    toast.show(tf('limitRemoved', { category: categoryLabel(getCategory(removed.category)) }), {
      tone: 'success',
      actions: [{
        label: t('undo'),
        // A limit is only its category and amount, so this restores it exactly.
        // One set again since, or another ledger, is left as it is.
        onPress: () => {
          if (getStateGeneration() !== generation
            || getStateSnapshot().budgets.some((b) => b.category === removed.category)) return;
          upsertBudget(removed);
        },
      }],
    });
  };

  return (
    <>
    <BottomSheet
      visible={open}
      onClose={onClose}
      palette={band}
      headerLeading={picked ? <GlyphTile category={picked} palette={band} size={44} /> : undefined}
      title={picked ? categoryLabel(getCategory(picked)) : t('newLimitTitle')}
      subtitle={picked ? bandWords.monthlyLimit : undefined}
      testID="limit-sheet"
      footer={(
        <View style={styles.actions}>
          {existing ? (
            <EButton palette={{ ...band, tint: band.statusOver }} variant="quiet" label={t('remove')}
              onPress={removeExisting} style={styles.action} testID="limit-remove" />
          ) : null}
          <EButton palette={band} label={t('saveLimit')} disabled={!picked || !limitFils}
            onPress={save} style={styles.action} testID="limit-save" />
        </View>
      )}>
            {!category && (
              <View style={styles.picker}>
                <CategoryChips categories={available} selected={picked} onToggle={setPicked}
                  createType="expense" layout="wrap" />
              </View>
            )}

            {picked && limitFils !== null && (
              <View style={[styles.current, styles.currentRow, largeText && styles.currentStacked]}>
                <View style={styles.currentFigures}>
                  <View style={styles.currentTop}>
                    <ThemedText type="meta" themeColor="textSecondary">
                      {t('spentThisMonth')}
                    </ThemedText>
                    <ThemedText
                      type="smallBold"
                      tabular
                      style={{ color: over ? band.statusOver : band.text }}>
                      {formatAED(shownTotalFils)}
                      <ThemedText type="meta" themeColor="textTertiary" tabular>
                        {' / '}
                        {exact.formatAED(limitFils, { decimals: false })}
                      </ThemedText>
                    </ThemedText>
                  </View>
                  <LimitStatusBar spentMinor={spent} limitMinor={limitFils} palette={band} testID="limit-status-bar" />
                  <ThemedText type="meta" themeColor="textTertiary">
                    {over
                      ? tf('limitOverBy', { amount: formatAED(spent - limitFils) })
                      : tf('limitAmountLeft', { amount: formatAED(limitFils - spent) })}
                    {daysLeft > 0 ? tf('timeStillToGo', { days: daysLeft, s: daysLeft === 1 ? '' : 's' }) : '.'}
                  </ThemedText>
                </View>
                {limitCoins !== null ? (
                  <View testID="limit-coins" accessible={false} importantForAccessibility="no-hide-descendants"
                    accessibilityElementsHidden style={styles.coinColumn}>
                    <View testID="limit-coins-line" style={[styles.coinLine, { backgroundColor: limitTone }]} />
                    <CoinStack testID="limit-coin-stack" total={LIMIT_COINS} filled={limitCoins} width={LIMIT_COIN_WIDTH}
                      ghost={ghostTone(band.sheet, band.textSecondary)} />
                  </View>
                ) : null}
              </View>
            )}

            <View style={styles.amountBlock}>
              {!state.ledgerMoney && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('chooseLedgerCurrency')}
                  onPress={() => setCurrencySheetVisible(true)}
                  style={[styles.currencyChoice, { borderColor: theme.controlBorder, backgroundColor: theme.backgroundElement }]}>
                  <View style={styles.currencyChoiceCopy}>
                    <ThemedText type="smallBold">{t('chooseLedgerCurrency')}</ThemedText>
                    <ThemedText type="meta" themeColor="textTertiary">{t('ledgerCurrencyRequiredHint')}</ThemedText>
                  </View>
                  <ThemedText type="smallBold" themeColor="textSecondary">›</ThemedText>
                </Pressable>
              )}
              {state.ledgerMoney && picked ? <DialLimit testID="limit-dial" palette={band} moneySpec={state.ledgerMoney}
                label={categoryLabel(getCategory(picked))} valueMinor={limitFils ?? 0} stepMinor={step}
                onChange={setFromDial} /> : null}
              {/* The dial snaps to the step; an exact figure is typed here. */}
              <TextField
                numeric
                label={bandWords.monthlyLimit}
                value={text}
                onChangeText={setText}
                placeholder="0"
                placeholderTextColor={theme.textTertiary}
                selectionColor={band.tint}
                leading={(
                <ThemedText type="smallBold" themeColor="textSecondary" tabular style={styles.aed}>
                  {state.ledgerMoney?.currency ?? '—'}
                </ThemedText>
                )}
              />
            </View>

            {picked && threeMonthAverage > 0 && (
              <View style={styles.history} testID="limit-history">
                <SectionHeader title={words.lastMonths} />
                {limitFils ? <ThemedText type="meta" tabular maxFontSizeMultiplier={1.5} testID="limit-history-reference">
                  {words.limitLine}: {exact.formatAED(limitFils, { decimals: false })}
                </ThemedText> : null}
                <View style={styles.bars}>
                  {bars.map((bar) => <View key={bar.key} style={styles.barColumn} accessible accessibilityRole="text"
                    accessibilityLabel={words.month(bar.current ? `${monthLabel(bar.key)} ${words.thisMonth}` : monthLabel(bar.key), say.formatAED(bar.fils))}>
                    <View style={styles.historyHeading}>
                      <ThemedText type="meta" themeColor={bar.current ? 'text' : 'textSecondary'}>
                        {monthLabel(bar.key)}{bar.current ? ` · ${words.thisMonth}` : ''}
                      </ThemedText>
                      <ThemedText type="meta" tabular maxFontSizeMultiplier={1.5} style={styles.historyValue}>{formatAED(bar.fils)}</ThemedText>
                    </View>
                    <View style={[styles.historyTrack, { backgroundColor: band.card }]}>
                      <View style={[styles.bar, {
                        width: `${Math.max(0, bar.fils) / barMax * 100}%`,
                        // Past months in the tint at half strength: the rule tone
                        // all but vanished on the card track.
                        backgroundColor: limitFils && bar.fils > limitFils ? band.statusOver : band.tint,
                        opacity: limitFils && bar.fils > limitFils ? 1 : bar.current ? 1 : 0.5,
                      }]} />
                      {limitFils ? <View pointerEvents="none" testID="limit-line"
                        style={[styles.limitLine, { start: `${limitFils / barMax * 100}%`, borderColor: band.tint }]} /> : null}
                    </View>
                  </View>)}
                </View>
                <ThemedText type="meta" themeColor="textSecondary" testID="limit-usual">
                  {words.usual(formatAED(threeMonthAverage))}{usualAdvice ? ` ${usualAdvice}` : ''}
                </ThemedText>
              </View>
            )}

            {picked && (
              <View style={styles.suggestions}>
                {suggestions.map((s) => (
                  <Pressable
                    key={`${s.fils}-${s.note}`}
                    onPress={() => setText(formatAmountForInput(s.fils))}
                    accessibilityRole="button"
                    style={[
                      styles.chip,
                      {
                        backgroundColor: band.card,
                        borderColor: s.highlight ? band.tint : band.rule,
                      },
                    ]}>
                    <ThemedText inControl type="meta" tabular>
                      {exact.formatAED(s.fils, { decimals: false })}
                      {s.note ? (
                        <ThemedText type="meta" themeColor="textTertiary">
                          {` · ${s.note}`}
                        </ThemedText>
                      ) : null}
                    </ThemedText>
                  </Pressable>
                ))}
              </View>
            )}

            {merchants.length > 0 && (
              <View style={styles.where}>
                <SectionHeader title={t('whereItWent')} />
                {merchants.map((m, i) => (
                  <View
                    key={m.title}
                    style={[
                      styles.whereRow,
                      i > 0 && {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: theme.cardBorder,
                      },
                    ]}>
                    <ThemedText type="small" numberOfLines={1} style={styles.whereName}>
                      {m.title}
                    </ThemedText>
                    <ThemedText type="meta" themeColor="textTertiary" tabular>
                      {m.count}×
                    </ThemedText>
                    <ThemedText type="smallBold" tabular style={[styles.whereFigure, { textAlign: alignEnd() }]}>
                      {formatAED(m.totalFils)}
                    </ThemedText>
                  </View>
                ))}
                {restCount > 0 && (
                  <View
                    style={[
                      styles.whereRow,
                      { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.cardBorder },
                    ]}>
                    <ThemedText type="small" themeColor="textSecondary" style={styles.whereName}>
                      {tf('moreMerchants', { count: restCount, s: restCount === 1 ? '' : 's' })}
                    </ThemedText>
                    <ThemedText type="smallBold" tabular themeColor="textSecondary" style={[styles.whereFigure, { textAlign: alignEnd() }]}>
                      {formatAED(restFils)}
                    </ThemedText>
                  </View>
                )}
              </View>
            )}
    </BottomSheet>
    <LedgerCurrencySheet
      visible={currencySheetVisible}
      value={state.ledgerMoney?.currency ?? null}
      onClose={() => setCurrencySheetVisible(false)}
      onSelect={setLedgerMoney}
    />
    </>
  );
}

/**
 * Suggestions land on a round number — nobody budgets AED 1,247. The step is
 * AED 100 (unchanged), ¥10,000 for JPY, KWD 10 for KWD: see ledgerNiceMinor.
 */
function roundToHundred(fils: number): number {
  return ledgerNiceMinor(fils);
}

const styles = StyleSheet.create({
  picker: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    borderWidth: 1,
    borderRadius: Radius.full,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  current: { marginTop: Spacing.one, gap: Spacing.two },
  currentRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.three },
  currentStacked: { flexDirection: 'column', alignItems: 'stretch' },
  currentFigures: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: Spacing.two },
  // The limit is the line over a full stack; a little wider than the coins.
  coinColumn: { width: LIMIT_COIN_WIDTH + 8, alignItems: 'center', gap: 3, alignSelf: 'flex-end' },
  coinLine: { height: 2, width: '100%', borderRadius: 1 },
  currentTop: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  amountBlock: { marginTop: Spacing.one, gap: Spacing.two },
  currencyChoice: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  currencyChoiceCopy: { flex: 1, minWidth: 0, gap: 2 },
  aed: { fontSize: 15 },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  history: { marginTop: Spacing.two, gap: Spacing.two },
  bars: { gap: Spacing.two + 2 },
  barColumn: { gap: 6 },
  historyHeading: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 },
  historyValue: { writingDirection: 'ltr', flexShrink: 1 },
  historyTrack: { height: 8, width: '100%', position: 'relative', borderRadius: 4 },
  bar: { height: 8, borderRadius: 4 },
  limitLine: { position: 'absolute', top: -3, bottom: -3, borderStartWidth: 1, borderStyle: 'dashed' },
  where: { marginTop: Spacing.two },
  whereRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + 2,
    paddingVertical: 11,
  },
  whereName: { flex: 1 },
  whereFigure: { minWidth: 62 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  action: { flexGrow: 1, flexBasis: 0, alignSelf: 'auto', minWidth: 140 },
});
