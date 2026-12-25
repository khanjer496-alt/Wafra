import React, { useMemo, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { BandScaffold } from '@/components/ui/band-scaffold';
import { BandFigure } from '@/components/ui/band/band-figure';
import { EButton } from '@/components/ui/band/e-button';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { useRouter } from '@/hooks/use-app-router';
import { useBand } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useResumeClock } from '@/hooks/use-today';
import { useMoneyFormat } from '@/hooks/use-money-format';
import { shortDateWithYear, toISODate } from '@/lib/format';
import { formatMinorUnitsForInput } from '@/lib/ledger-money';
import { paydayCopy } from '@/lib/payday-copy';
import { lastSalaryDate, planAmount } from '@/lib/payday-input';
import { calculatePaydayPlan, nextPayday, repricePaydayPlan } from '@/lib/payday-plan';
import { useStoreActions, useStoreSelector } from '@/lib/store';

const DAYS = Array.from({ length: 31 }, (_, index) => index + 1);
/** Empty cells that keep the last row on the columns above it (at most seven a row). */
const GRID_FILL = [0, 1, 2, 3, 4, 5];

export default function PaydayScreen() {
  // A restored ledger must not inherit a purchase or inputs from a previous session.
  const session = useStoreSelector(({ state, getStateGeneration }) =>
    getStateGeneration() + '/' + (state.hydrated ? state.ledgerMoney?.currency ?? '' : ''));
  return <Planner key={session} />;
}

function Planner() {
  const { formatMoneyText } = useMoneyFormat();
  const band = useBand('accounts');
  const router = useRouter();
  const toast = useToast();
  const w = paydayCopy(useLanguage());
  const large = useLargeTextLayout();
  const today = useResumeClock();
  const iso = toISODate(today);
  const { setPaydayPlan } = useStoreActions();
  const state = useStoreSelector(({ state: s }) => ({
    accounts: s.accounts, transactions: s.transactions, bills: s.bills, cardDues: s.cardDues, hydrated: s.hydrated,
    ledgerMoney: s.ledgerMoney, historyImport: s.historyImport, transferInternalIds: s.transferInternalIds,
    transferNormalizationVersion: s.transferNormalizationVersion, saved: s.paydayPlan,
  }));
  const money = state.ledgerMoney;
  const saved = money && state.saved?.currency === money.currency ? state.saved : undefined;
  const [day, setDay] = useState<number | null>(saved?.day ?? null);
  const [choosing, setChoosing] = useState(!saved);
  const [reserve, setReserve] = useState(() => money && saved?.reserveFils ? formatMinorUnitsForInput(saved.reserveFils, money) : '');
  const [purchase, setPurchase] = useState('');
  const salary = useMemo(() => choosing
    ? lastSalaryDate(state.transactions, iso, new Set(state.accounts.filter(a => !a.archived).map(a => a.id))) : null,
    [choosing, state.transactions, state.accounts, iso]);
  // Computing balances and matching card payments can walk the entire ledger.
  // Keep the live purchase and reserve experiment independent of that work.
  const base = useMemo(() => day && money ? calculatePaydayPlan(state, { today, paydayDay: day }) : null,
    [day, money, state, today]);
  const reserveFils = money ? planAmount(reserve, money) : null;
  const purchaseFils = money ? planAmount(purchase, money) : null;
  const plan = base && reserveFils !== null && purchaseFils !== null
    ? repricePaydayPlan(base, reserveFils, purchaseFils) : null;
  const date = day ? nextPayday(iso, day) : '';
  const due = date ? shortDateWithYear(date, today) : '';
  const amount = (value: number) => money ? formatMoneyText(value, money) : '';
  const select = (n: number) => { setDay(n); setChoosing(false); };
  const dirty = !!day && (saved?.day !== day || saved.reserveFils !== reserveFils);
  const save = () => {
    if (!day || !money || reserveFils === null || !dirty) return;
    Keyboard.dismiss();
    setPaydayPlan({ day, reserveFils, currency: money.currency });
    toast.show(w.saved, { tone: 'success' });
  };
  const valueRow = (name: string, value: number, key = name, note?: string) => (
    <View key={key} style={[styles.line, large && styles.vertical, { borderColor: band.rule }]}>
      <View style={styles.label}>
        <ThemedText type="small">{name}</ThemedText>
        {note ? <ThemedText type="meta" style={{ color: band.textSecondary }}>{note}</ThemedText> : null}
      </View>
      <ThemedText type="smallBold" tabular style={styles.amount}>{amount(value)}</ThemedText>
    </View>
  );
  const noMoney = !state.hydrated || !money;
  const heading = noMoney ? w.missing : choosing ? w.when : w.check;
  const short = plan?.ready && plan.remainingFils < 0;
  const result = plan?.ready ? short ? w.under : w.daily(amount(plan.dailyFils), plan.days) : '';
  const blocked = !money ? 'missing-balance' : base && !base.ready ? base.reason : null;
  const leading = <ThemedText type="smallBold" style={{ color: band.textSecondary }}>{money?.currency}</ThemedText>;
  return (
    <BandScaffold testID="payday-screen" band="accounts" keyboardAware
      nav={{ back: () => router.back(), title: w.title }} contentStyle={styles.content}
      scrollProps={{ keyboardShouldPersistTaps: 'handled', keyboardDismissMode: 'on-drag' }}
      bandContent={<View style={styles.hero} accessibilityLiveRegion="polite">
        {plan?.ready && !choosing && money
          ? <BandFigure testID="payday-remaining" palette={band} moneySpec={money} size="hero"
              label={short ? w.short(due) : w.until(due)} fils={Math.abs(plan.remainingFils)} qualifier={result} />
          : <ThemedText accessibilityRole="header" type="title" style={{ color: band.onBand }}>{heading}</ThemedText>}
      </View>}>
      {choosing && !noMoney ? <>
        <ThemedText type="small" style={{ color: band.textSecondary }}>{w.schedule}</ThemedText>
        {salary && <EButton testID="payday-salary" palette={band} variant="secondary"
          label={w.lastPay(shortDateWithYear(salary, today))} onPress={() => select(Number(salary.slice(-2)))} />}
        <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel={w.pick}>
          {DAYS.map(n => <Pressable key={n} testID={`payday-day-${n}`} accessibilityRole="radio"
            accessibilityLabel={w.day(n)} accessibilityState={{ checked: n === day }} onPress={() => select(n)}
            style={({ pressed }) => [styles.date, large && styles.largeDate,
              { backgroundColor: n === day ? band.fill : pressed ? band.glyphGround : band.card }]}>
            <ThemedText type="smallBold" tabular style={{ color: n === day ? band.onFill : band.text }}>{n}</ThemedText>
          </Pressable>)}
          {GRID_FILL.map(n => <View key={`fill-${n}`} style={[styles.date, large && styles.largeDate, styles.fill]} />)}
        </View>
        {day !== null && <EButton variant="quiet" palette={band} label={w.cancel} onPress={() => setChoosing(false)} />}
      </> : <>
        {day && money ? <Pressable testID="payday-change" accessibilityRole="button" onPress={() => setChoosing(true)}
          style={({ pressed }) => [styles.change, { opacity: pressed ? 0.7 : 1 }]}>
          <Icon name="calendar" size={20} color={band.tint} />
          <ThemedText type="smallBold" style={styles.label}>{w.day(day)} · {due}</ThemedText>
          <ThemedText type="smallBold" style={{ color: band.tint }}>{w.change}</ThemedText>
        </Pressable> : null}
        {blocked ? <View testID="payday-unavailable" style={[styles.card, { backgroundColor: band.card }]}>
          <ThemedText type="small">{w.reason[blocked]}</ThemedText>
          <EButton palette={band} testID="payday-fix"
            label={blocked === 'missing-account' ? w.ledger : blocked === 'stale-due' ? w.billLink : w.accountLink}
            onPress={() => router.push(blocked === 'missing-account' ? '/transactions' :
              blocked === 'stale-due' ? '/bills' : '/wallet')} />
          {blocked === 'invalid-data' && <EButton palette={band} variant="quiet" label={w.openCapture}
            onPress={() => router.push('/capture-health')} />}
        </View> : null}
        {base?.ready && money ? <>
          <View style={[styles.card, { backgroundColor: band.card }]}>
            <TextField testID="payday-purchase" numeric label={w.test} leading={leading} value={purchase}
              onChangeText={setPurchase} placeholder={w.zero} helperText={w.payoff}
              invalid={purchaseFils === null} errorText={purchaseFils === null ? w.invalid : undefined} />
            {!!purchase && <EButton testID="payday-clear-purchase" palette={band} variant="quiet" size="compact"
              label={w.clear} onPress={() => setPurchase('')} />}
          </View>
          <View>
            <ThemedText accessibilityRole="header" type="smallBold">{w.math}</ThemedText>
            {valueRow(w.balance, base.cashFils)}
            {valueRow(w.bills, -base.billsFils)}
            {valueRow(w.cards, -base.cardsFils)}
            {purchaseFils ? valueRow(w.purchase, -purchaseFils) : null}
          </View>
        </> : null}
        {money && day ? <>
          <TextField testID="payday-reserve" numeric label={w.reserve} leading={leading} value={reserve}
            onChangeText={setReserve} placeholder={w.zero} helperText={w.intro} invalid={reserveFils === null}
            errorText={reserveFils === null ? w.invalid : undefined} />
          {plan && !plan.ready && plan.reason === 'invalid-data' && base?.ready
            ? <ThemedText type="small" accessibilityRole="alert" themeColor="expense">{w.invalid}</ThemedText> : null}
          {dirty && <EButton palette={band} testID="payday-save" label={w.save} onPress={save}
            disabled={reserveFils === null || (!!base?.ready && !plan?.ready)} />}
        </> : null}
        {base?.ready ? <View>
          <ThemedText type="smallBold" accessibilityRole="header">{w.due}</ThemedText>
          {base.commitments.length === 0
            ? <ThemedText type="small" style={{ color: band.textSecondary }}>{w.noDues}</ThemedText>
            : base.commitments.map(item => valueRow(item.title, item.amountFils, item.kind + item.id + item.dueISO,
              shortDateWithYear(item.dueISO, today)))}
          <EButton palette={band} variant="quiet" label={w.billLink} onPress={() => router.push('/bills')} />
          <ThemedText type="meta" style={{ color: band.textSecondary }}>{w.note}</ThemedText>
        </View> : null}
        {saved && <EButton testID="payday-remove" palette={band} variant="quiet" label={w.remove} onPress={() => {
          setPaydayPlan(undefined);
          setDay(null); setReserve(''); setPurchase(''); setChoosing(true);
          toast.show(w.removed);
        }} />}
      </>}
    </BandScaffold>
  );
}

const styles = StyleSheet.create({
  content: { gap: 18 },
  hero: { paddingVertical: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  date: { minWidth: 44, flexGrow: 1, flexBasis: 44, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
  largeDate: { minWidth: 64, flexBasis: 64 },
  fill: { minHeight: 0, height: 0 },
  card: { borderRadius: 20, padding: 16, gap: 8 },
  change: { minHeight: 48, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', gap: 10 },
  label: { flexGrow: 1, flexShrink: 1 },
  line: { minHeight: 48, paddingVertical: 12, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth, gap: 8 },
  amount: { flexShrink: 1 },
  vertical: { flexDirection: 'column', alignItems: 'flex-start', alignContent: 'flex-start' },
});
