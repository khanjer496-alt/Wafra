import { useCategoryCatalog } from '@/hooks/use-category-catalog';
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BillHistoryTiles } from '@/components/bills/bill-history-tiles';
import { MerchantSpendingLink } from '@/components/merchant-spending-link';
import { KeyValueRows } from '@/components/money-places/key-value-rows';
import { ThemedText } from '@/components/themed-text';
import { BandFigure } from '@/components/ui/band/band-figure';
import { EButton } from '@/components/ui/band/e-button';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { ConfirmSheet } from '@/components/ui/confirm-sheet';
import { Button } from '@/components/ui/controls';
import { MerchantAvatar } from '@/components/ui/merchant-avatar';
import { TextField } from '@/components/ui/text-field';
import { Radius, Spacing, type BandPalette } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useTheme } from '@/hooks/use-theme';
import { useResumeClock } from '@/hooks/use-today';
import type { BillWithStatus } from '@/lib/bills';

import {
  formatAED,
  formatAmount,
  formatAmountForInput,
  fullDateTime,
  monthKey,
  monthLabel,
  parseAmountWithMoneySpec,
  shiftISO,
  shiftMonthKey,
  shortDate,
  shortDateWithYear,
  toISODate,
  totalAsShown,
} from '@/lib/format';
import { daysPhrase } from '@/lib/leaving-soon';
import { internalTransferIdsForState, isSpending, liveAccountIds } from '@/lib/ledger';
import { applyBillEdit } from '@/lib/money-places';
import { moneyPlacesWords } from '@/lib/money-places-copy';
import { requestNotificationPermission, syncPaymentReminders } from '@/lib/notifications';
import { useStore } from '@/lib/store';
import {
  daysUntilNext,
  isCancelledByUser,
  isSubscriptionDismissed,
  matchesRecurringTransaction,
  subscriptionMatchesBill,
  subscriptionKey,
  subscriptionLabel,
  subscriptionCancellationDate,
  recurringPaymentAccount,
  type Subscription,
} from '@/lib/subscriptions';
import { t, tf } from '@/lib/i18n';

interface BillDetailSheetProps {
  /** A recurring charge Wafra detected, or null. */
  subscription?: Subscription | null;
  /** A reminder the user keeps (manual or tracked), with this month's status, or null. */
  bill?: BillWithStatus | null;
  onClose: () => void;
  /**
   * Screen-owned actions. Bills passes its own (they commit through its drawn
   * confirmations); Home passes none and gets the recurring defaults below.
   */
  footer?: React.ReactNode;
}

/**
 * The sheet's one figure, in the band figure's type (Geist SemiBold, tabular
 * digits) set in the sheet's text colours. An estimate carries "≈" and is
 * spoken as "About …".
 */
function SheetFigure({ fils, estimated, aboutWord, palette, testID }: {
  fils: number;
  estimated: boolean;
  aboutWord: string;
  palette: BandPalette;
  testID?: string;
}) {
  return <View testID={testID} style={styles.amountLine}>
    {estimated && <ThemedText type="heading" accessibilityLabel={aboutWord}
      style={{ color: palette.textSecondary }}>≈</ThemedText>}
    <BandFigure fils={fils} palette={palette} size="large" color={palette.text} secondaryColor={palette.textSecondary}
      fitInset={estimated ? 32 : 0} style={styles.figure} />
  </View>;
}

/**
 * One bill: a detected recurring charge, or a reminder the user keeps.
 *
 * Home and Bills open this same sheet. For a recurring charge the history is
 * the point — six equal bars mean the price has not moved, which is a finding,
 * not an empty state — and the amount ahead is an estimate from the latest
 * charges, said as one. For a reminder the user made, the name, amount and due
 * day can be edited here. Detected charges are never marked paid from this
 * sheet: the bank's own debit would count the same money twice.
 */
export function BillDetailSheet({ subscription = null, bill = null, onClose, footer }: BillDetailSheetProps) {
  const { categoryLabel, getCategory } = useCategoryCatalog();
  const theme = useTheme();
  // Bills' sheet: its figure, bars, links and primary button take the ochre
  // band's sheet tokens (ink fill on ochre's light scheme, ochre on dark).
  const band = useBand('bills');
  const language = useLanguage();
  const large = useLargeTextLayout();
  const w = moneyPlacesWords(language);
  const { state, setNotSubscription, setSubscriptionCancelled, editBill } = useStore();
  const now = useResumeClock();
  const todayISO = toISODate(now);

  const [confirming, setConfirming] = useState<'not-recurring' | 'cancelled' | null>(null);
  const [editing, setEditing] = useState(false);
  const [nameText, setNameText] = useState('');
  const [amountText, setAmountText] = useState('');
  const [dayText, setDayText] = useState('');
  /**
   * What "Remind me the day before" has to say, drawn in the sheet instead of
   * announced. Both outcomes — permission refused, reminder scheduled — went
   * through `Alert.alert`, which on react-native-web is `static alert() {}`:
   * the button scheduled the reminder and then said nothing whatsoever.
   */
  const [notice, setNotice] = useState<{ title: string; body: string } | null>(null);
  useEffect(() => {
    // A new charge is a new sheet: neither a confirmation, an open edit nor
    // the last reminder's answer belongs to it.
    setConfirming(null);
    setEditing(false);
    setNotice(null);
  }, [subscription, bill?.bill.id]);

  const cadenceLabel = (cadence: Subscription['cadence']): string =>
    cadence === 'weekly'
      ? t('cadenceWeekly')
      : cadence === 'biweekly'
        ? t('cadenceBiweekly')
        : cadence === 'monthly'
          ? t('cadenceMonthly')
          : cadence === 'quarterly'
            ? t('cadenceQuarterly')
            : cadence === 'yearly'
              ? t('cadenceYearly')
              : t('cadenceAsNeeded');
  const cadencePeriod = (cadence: Subscription['cadence']): string =>
    cadence === 'weekly'
      ? t('cadencePeriodWeek')
      : cadence === 'biweekly'
        ? t('cadencePeriodTwoWeeks')
        : cadence === 'monthly'
          ? t('cadencePeriodMonth')
          : cadence === 'quarterly'
            ? t('cadencePeriodQuarter')
            : t('cadencePeriodYear');

  const data = useMemo(() => {
    if (!subscription) return null;
    // The SAME predicate detectSubscriptions grouped these rows with, so the
    // counts here cannot exceed the figure the row that opened the sheet came
    // from (an archived card's charge or an own-account move is not a charge).
    const live = liveAccountIds(state.accounts);
    const internal = internalTransferIdsForState(state);
    const txs = state.transactions
      .filter((transaction) => isSpending(transaction, live, internal) && matchesRecurringTransaction(subscription, transaction))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    const nowKey = monthKey(now);
    const history = Array.from({ length: 6 }, (_, i) => shiftMonthKey(nowKey, i - 5)).map((m) => {
      let fils = 0;
      for (const transaction of txs) if (monthKey(transaction.date) === m) fils += transaction.amountFils;
      return { label: monthLabel(m, true).slice(0, 3), fils, current: m === nowKey };
    });
    const paymentAccounts = txs.map((transaction) => recurringPaymentAccount(transaction, state.accounts));
    const accounts = [...new Set(paymentAccounts.map((account) => account?.id).filter((id): id is string => Boolean(id)))]
      .map((id) => state.accounts.find((account) => account.id === id))
      .filter((account): account is NonNullable<typeof account> => account != null);
    const sorted = txs.map((transaction) => transaction.amountFils).sort((a, b) => a - b);
    return {
      txs,
      history,
      chargedMonths: history.filter((h) => h.fils > 0).length,
      firstISO: txs.length ? txs[txs.length - 1].date : null,
      accounts,
      unknownInstrumentCount: paymentAccounts.filter((account) => account === undefined).length,
      // Totalled as the rows below are shown, so the heading agrees with them.
      totalFils: totalAsShown(txs.map((transaction) => transaction.amountFils)),
      medianFils: sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0,
    };
  }, [subscription, state, now]);

  if (!subscription && !bill) return null;

  const subscribedFor = (firstISO: string): string => {
    const d = new Date(`${firstISO}T12:00:00`);
    const months = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
    if (months < 1) return t('subscriptionUnderMonth');
    if (months < 12) return tf('subscriptionMonths', { count: months, s: months === 1 ? '' : 's' });
    const y = Math.floor(months / 12);
    const m = months % 12;
    return m > 0 ? tf('subscriptionYearsMonths', { years: y, months: m }) : tf('subscriptionYears', { count: y, s: y === 1 ? '' : 's' });
  };

  const remindMe = async () => {
    try {
      const granted = await requestNotificationPermission();
      if (!granted) {
        setNotice({ title: t('notifsAreOff'), body: t('notifsForBill') });
        return;
      }
      await syncPaymentReminders(state);
    } catch {
      // The OS refused to schedule (storage full, a revoked permission, an
      // alarm limit). Saying "Reminder set" here would be a promise nothing
      // keeps, so say it plainly instead.
      setNotice({ title: t('reminderFailed'), body: t('reminderFailedBody') });
      return;
    }
    // The scheduler caps upcoming reminders. A successful refresh alone
    // cannot prove this particular renewal got a slot on the device.
    setNotice({
      title: language === 'ar' ? 'الإشعارات مفعّلة' : 'Notifications allowed',
      body: language === 'ar' ? 'تُجدول أقرب التذكيرات أولًا. راجع تاريخ التجديد في الفواتير.'
        : 'Wafra schedules the nearest reminders first. Check Bills for the renewal date.',
    });
  };

  const noticeView = notice && (
    <View accessibilityLiveRegion="polite" style={[styles.notice, { borderColor: band.rule, backgroundColor: band.card }]}>
      <ThemedText type="smallBold">{notice.title}</ThemedText>
      <ThemedText type="meta" themeColor="textSecondary">{notice.body}</ThemedText>
    </View>
  );

  if (subscription) {
    const daysLeft = daysUntilNext(subscription, now);
    const stopped = subscription.status === 'stopped';
    // Same rule as the Bills row: a figure not confirmed by a registered-biller
    // receipt, and not an on-demand top-up, is an estimate of the next charge.
    const estimated = !stopped && !subscription.paymentHistory && subscription.cadence !== 'as-needed';
    const sampled = Math.max(1, Math.min(3, subscription.chargeCount));
    const cancelledOn = subscriptionCancellationDate(subscription, state.cancelledSubscriptions);
    const cancelled = isCancelledByUser(subscription, state.cancelledSubscriptions);
    const cancellable = subscription.group === 'subscription';
    // "N months running, nothing to watch" is a claim about a charge still on
    // a schedule; a stopped, cancelled or on-demand one gets no verdict.
    const scheduledAndActive = !stopped && !cancelled && subscription.cadence !== 'as-needed';
    // The detector already rejects one-off spikes and separates concurrent
    // plans. For a decrease, require two charges at the prior price too.
    const before = subscription.priorTypicalFils;
    const latest = subscription.lastAmountFils;
    const lower = latest < before * 0.9 && data && data.txs[0]?.amountFils === latest &&
      data.txs.filter(row => row.amountFils === before).length >= 2;
    const change = scheduledAndActive && cancellable && (subscription.priceIncreased || lower)
      ? latest - before : 0;
    const delta = formatAED(Math.abs(change));
    const comparison = change > 0
      ? language === 'ar' ? `أكثر بمقدار ${delta}` : `${delta} more`
      : language === 'ar' ? `أقل بمقدار ${delta}` : `${delta} less`;
    const verdict = !scheduledAndActive ? null : change
      ? language === 'ar'
        ? `آخر خصم ${formatAED(latest)}، ${comparison} من المعتاد (${formatAED(before)}). راجع خطتك قبل التجديد.`
        : `The latest charge was ${formatAED(latest)}, ${comparison} than the usual ${formatAED(before)}. Check your plan before renewal.`
      : subscription.priceIncreased
      ? tf('recurringPriceUpVerdict', {
          last: formatAmount(subscription.lastAmountFils, { decimals: false }),
          usual: formatAmount(subscription.priorTypicalFils, { decimals: false }),
        })
      : tf('recurringStableVerdict', {
          amount: formatAmount(subscription.avgAmountFils, { decimals: false }),
          period: cadencePeriod(subscription.cadence),
          count: data?.chargedMonths ?? 0,
          s: data?.chargedMonths === 1 ? '' : 's',
        });

    // Match the renewal window in buildPaymentReminders. A bill already
    // tracking this service owns its own reminders.
    const tracked = state.bills.some(item => subscriptionMatchesBill(subscription, item));
    const renewable = scheduledAndActive && !isSubscriptionDismissed(subscription, state.notSubscriptions ?? []) &&
      (subscription.group !== 'commitment' || subscription.category === 'loan' || subscription.paymentHistory);
    const reminderDay = shiftISO(subscription.nextExpectedISO, -1);
    const tooLate = new Date(`${reminderDay}T09:00:00`).getTime() <= now.getTime();
    const eligible = renewable && !tracked && !tooLate && daysLeft >= 1 && daysLeft <= 30;
    const reminderText = !renewable ? null : tracked
      ? language === 'ar' ? 'توجد فاتورة تتابع هذا التجديد.' : 'A bill already tracks this renewal.'
      : tooLate
        ? language === 'ar' ? 'انقضى وقت التذكير لهذا التجديد.' : 'The reminder time for this renewal has passed.'
        : !eligible
          ? language === 'ar' ? 'راجع الفواتير خلال ٣٠ يومًا من التجديد لتفعيل التذكير.'
            : 'Check Bills within 30 days of renewal to enable a reminder.'
          : `${w.renewalReminder} · ${shortDateWithYear(reminderDay)}`;
    const reminderAction = eligible && (
      <EButton palette={band} label={t('remindDayBefore')} onPress={remindMe} testID="bill-detail-remind-day-before"
        style={styles.primaryAction} />
    );

    // One row: the primary at the end, the way out at the start (row-reverse);
    // when they cannot share a line the primary's line comes first.
    const defaultFooter = (
      <View style={styles.actions}>
        {reminderAction}
        <Button variant="ghost" labelColor={theme.expense} label={t('notRecurring')} style={styles.quietAction}
          onPress={() => setConfirming('not-recurring')} />
      </View>
    );

    return (
      <BottomSheet visible onClose={onClose} title={t('recurringDetected')} footer={footer ?? defaultFooter}>
        <View style={styles.head} testID="bill-detail-head">
          <MerchantAvatar title={subscription.title} category={subscription.category} size={48} />
          <View style={styles.headText}>
            <ThemedText type="heading" accessibilityRole="header">{subscriptionLabel(subscription)}</ThemedText>
            <ThemedText type="meta" themeColor="textSecondary">
              {stopped
                ? tf('stoppedLastCharged', { date: shortDateWithYear(subscription.lastChargedISO) })
                : subscription.cadence === 'as-needed'
                  ? cadenceLabel(subscription.cadence)
                  : tf('recurringMeta', {
                      cadence: cadenceLabel(subscription.cadence),
                      date: shortDate(subscription.nextExpectedISO),
                      when: daysPhrase(daysLeft),
                    })}
            </ThemedText>
          </View>
        </View>

        <View style={styles.hero} testID="bill-detail-amount">
          <SheetFigure fils={estimated ? subscription.avgAmountFils : subscription.lastAmountFils}
            estimated={estimated} aboutWord={w.about} palette={band} />
          <ThemedText type="meta" themeColor="textSecondary">
            {estimated ? w.estimateFrom(sampled) : t('recurringLastCharge')}
          </ThemedText>
          {subscription.priceIncreased && (
            <ThemedText type="meta" style={{ color: band.statusNear }} testID="bill-detail-price-up">
              {`${w.wasPrice(formatAED(subscription.priorTypicalFils))} · ${w.priceWentUp}`}
            </ThemedText>
          )}
        </View>

        {data && (
          <>
            <View style={styles.history}>
              <BillHistoryTiles testID="bill-detail-history" months={data.history} palette={band} label={w.lastSixMonths} />
              {verdict && <ThemedText testID="bill-detail-price-comparison" type="default" themeColor="textSecondary">{verdict}</ThemedText>}
            </View>

            <KeyValueRows
              palette={band}
              testID="bill-detail-facts"
              rows={[
                ...(data.firstISO ? [{
                  key: 'since',
                  label: subscription.category === 'loan'
                    ? t('payingFor')
                    : subscription.group === 'subscription' ? t('subscribedFor') : t('trackingSince'),
                  value: `${subscribedFor(data.firstISO)} · ${tf('walletSince', { date: shortDateWithYear(data.firstISO) })}`,
                }, {
                  key: 'count',
                  label: subscription.group === 'subscription' ? t('charges') : t('payments'),
                  value: String(data.txs.length),
                }, {
                  key: 'total',
                  label: t('totalPaid'),
                  value: formatAED(data.totalFils, { decimals: false }),
                }] : []),
                {
                  key: 'paid-with',
                  label: t('paidWith'),
                  value: [
                    data.accounts.map((account) => account.name).join(', ') || t('unknownAccount'),
                    data.unknownInstrumentCount > 0 && data.accounts.length > 0
                      ? tf('paymentInstrumentMissingCount', {
                          count: data.unknownInstrumentCount,
                          s: data.unknownInstrumentCount === 1 ? '' : 's',
                        })
                      : '',
                  ].filter(Boolean).join(' · '),
                },
                { key: 'category', label: t('category'), value: categoryLabel(getCategory(subscription.category)) },
              ]}
            />

            {data.txs.length > 0 && (
              <View style={styles.historyBlock}>
                <ThemedText type="heading" accessibilityRole="header" style={styles.sectionTitle}>
                  {subscription.group === 'subscription' ? t('history') : t('paymentHistory')}
                </ThemedText>
                <View testID="subscription-history-scroll">
                  {data.txs.slice(0, 36).map((transaction, i) => {
                    const account = recurringPaymentAccount(transaction, state.accounts);
                    const offMedian = data.medianFils > 0 && transaction.amountFils > data.medianFils * 1.1;
                    return (
                      <View key={transaction.id} style={[styles.historyRow, large && styles.stack,
                        i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: band.rule }]}>
                        <View style={styles.headText}>
                          <ThemedText type="small">{fullDateTime(transaction)}</ThemedText>
                          <ThemedText type="micro" themeColor="textSecondary" numberOfLines={2}>
                            {account?.name ?? t('paymentInstrumentNotStated')}
                          </ThemedText>
                        </View>
                        <ThemedText type="smallBold" tabular style={offMedian ? { color: band.statusNear } : undefined}>
                          {formatAED(transaction.amountFils, { decimals: false })}
                        </ThemedText>
                      </View>
                    );
                  })}
                  {data.txs.length > 36 && (
                    <ThemedText type="micro" themeColor="textSecondary" style={styles.historyMore}>
                      {tf('olderCharges', { count: data.txs.length - 36 })}
                    </ThemedText>
                  )}
                </View>
                {!subscription.billIdentity && <MerchantSpendingLink merchant={subscription.title} onClose={onClose} />}
              </View>
            )}
          </>
        )}

        {reminderText && <ThemedText testID="bill-detail-renewal" type="meta" themeColor="textSecondary">{reminderText}</ThemedText>}
        {/* Bills can turn monthly and yearly plans into tracked bills.
            Shorter plans use the direct notification action here instead. */}
        {footer && subscription.cadence !== 'monthly' && subscription.cadence !== 'yearly' && reminderAction}

        {cancellable && (cancelled && cancelledOn ? (
          <View style={[styles.cancelled, { borderColor: band.rule }]} testID="bill-detail-cancelled">
            <ThemedText type="small" themeColor="textSecondary" style={styles.headText}>
              {w.cancelledOn(shortDate(cancelledOn))}
            </ThemedText>
            <EButton palette={band} variant="secondary" label={w.stillPaying} testID="bill-detail-still-paying"
              style={styles.inlineButton} onPress={() => setSubscriptionCancelled(subscriptionKey(subscription), null)} />
          </View>
        ) : (
          <EButton palette={band} variant="secondary" label={w.markCancelled} testID="bill-detail-mark-cancelled"
            onPress={() => setConfirming('cancelled')} />
        ))}

        {noticeView}

        {/* Nested inside this sheet rather than beside it: a Modal presented
            from within the presented one stacks, where dismissing this sheet
            and presenting another in the same frame does not. */}
        {confirming === 'not-recurring' && (
          <ConfirmSheet
            visible
            onClose={() => setConfirming(null)}
            question={t('notRecurringQ')}
            body={tf('stopRecurringBody', { title: subscriptionLabel(subscription) })}
            confirmLabel={t('notRecurring')}
            onConfirm={() => {
              setNotSubscription(subscriptionKey(subscription), true);
              onClose();
            }}
          />
        )}
        {confirming === 'cancelled' && (
          <ConfirmSheet
            visible
            onClose={() => setConfirming(null)}
            question={w.markCancelledQuestion(subscriptionLabel(subscription))}
            body={w.markCancelledBody}
            confirmLabel={w.markCancelled}
            onConfirm={() => setSubscriptionCancelled(subscriptionKey(subscription), todayISO)}
          />
        )}
      </BottomSheet>
    );
  }

  // A reminder the user keeps.
  const row = bill!;
  const reminder = row.bill;
  const editable = !reminder.autoDetected;
  const money = state.ledgerMoney;
  const draftAmount = money ? parseAmountWithMoneySpec(amountText, money) : null;
  const draftDay = Number(dayText);
  const draftShapeValid = Boolean(nameText.trim()) && draftAmount !== null && draftAmount > 0 &&
    dayText.trim() !== '' && Number.isInteger(draftDay) && draftDay >= 1 && draftDay <= 31;
  // The store's own rule, asked before Save is offered: a yearly reminder
  // refuses a day its anniversary month does not have, and a refused edit
  // must not close the form as if it had saved.
  const draftValid = draftShapeValid && draftAmount !== null &&
    applyBillEdit(reminder, { title: nameText, amountFils: draftAmount, dueDay: draftDay }) !== null;
  const dayRefused = draftShapeValid && !draftValid;
  const openEdit = () => {
    setNameText(reminder.title);
    setAmountText(formatAmountForInput(reminder.amountFils));
    setDayText(String(reminder.dueDay));
    setEditing(true);
  };
  const saveEdit = () => {
    if (!draftValid || draftAmount === null) return;
    editBill(reminder.id, { title: nameText.trim(), amountFils: draftAmount, dueDay: draftDay });
    setEditing(false);
  };
  // The due date and days are the line under the figure; the head says only
  // what kind of bill it is, and Paid once it is.
  const status = row.status === 'paid' ? ` · ${t('paid')}` : '';

  return (
    <BottomSheet visible onClose={onClose} title={w.billTitle} footer={footer}>
      <View style={styles.head} testID="bill-detail-head">
        <MerchantAvatar title={reminder.title} category={reminder.category} size={48} />
        <View style={styles.headText}>
          <ThemedText type="heading" accessibilityRole="header">{subscriptionLabel({ title: reminder.title, billIdentity: reminder.importIdentity })}</ThemedText>
          <ThemedText type="meta" themeColor="textSecondary">
            {`${categoryLabel(getCategory(reminder.category))}${status}`}
          </ThemedText>
        </View>
      </View>
      <View style={styles.hero} testID="bill-detail-amount">
        <SheetFigure fils={reminder.amountFils} estimated={false} aboutWord={w.about} palette={band} />
        <ThemedText type="meta" style={{ color: row.status === 'overdue' ? band.statusOver : band.textSecondary }}>
          {`${w.dueOn(shortDate(row.dueISO))} · ${daysPhrase(row.daysLeft)}`}
        </ThemedText>
      </View>
      <KeyValueRows
        palette={band}
        testID="bill-detail-facts"
        rows={[
          {
            key: 'due-day',
            label: w.dueDayLabel,
            value: reminder.yearlyOnISO ? shortDate(reminder.yearlyOnISO) : w.dueDayEachMonth(reminder.dueDay),
          },
          { key: 'category', label: t('category'), value: categoryLabel(getCategory(reminder.category)) },
        ]}
      />
      <ThemedText type="meta" themeColor="textTertiary">{w.billReminder}</ThemedText>

      {editable ? (
        editing ? (
          <View style={styles.edit} testID="bill-detail-edit">
            <TextField label={w.billName} value={nameText} onChangeText={setNameText} placeholder={w.billName} />
            <TextField numeric label={w.billAmount} value={amountText} onChangeText={setAmountText} placeholder={w.billAmount}
              leading={<ThemedText type="smallBold" themeColor="textSecondary">{money?.currency ?? '—'}</ThemedText>} />
            <TextField numeric label={w.billDueDay} value={dayText} onChangeText={setDayText} placeholder="1-31" />
            {dayRefused && reminder.yearlyOnISO && (
              <ThemedText type="meta" accessibilityLiveRegion="polite" style={{ color: band.statusOver }}>
                {w.dayNotInMonth(shortDate(reminder.yearlyOnISO))}
              </ThemedText>
            )}
            <View style={[styles.actionsRow, large && styles.stack]}>
              <EButton palette={band} label={w.saveBill} disabled={!draftValid} onPress={saveEdit}
                testID="bill-detail-save" style={!large && styles.rowButton} />
              <EButton palette={band} variant="secondary" label={t('cancel')} onPress={() => setEditing(false)}
                testID="bill-detail-cancel-edit" style={!large && styles.rowButton} />
            </View>
          </View>
        ) : (
          // Secondary: the footer's Mark as paid is the sheet's one primary action.
          <EButton palette={band} variant="secondary" label={w.editBill} onPress={openEdit} testID="bill-detail-edit-button" />
        )
      ) : (
        <ThemedText type="meta" themeColor="textSecondary">{w.detectedCannotEdit}</ThemedText>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three - 2 },
  headText: { flex: 1, minWidth: 0, gap: Spacing.half },
  hero: { gap: Spacing.one },
  amountLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, flexWrap: 'wrap' },
  figure: { flexShrink: 1 },
  history: { gap: Spacing.three - 4 },
  stack: { flexDirection: 'column', alignItems: 'stretch' },
  historyBlock: { gap: Spacing.one },
  sectionTitle: { paddingTop: Spacing.two },
  inlineButton: { alignSelf: 'auto', minWidth: 140 },
  rowButton: { flex: 1, alignSelf: 'auto' },
  historyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: Spacing.two },
  historyMore: { paddingVertical: Spacing.two },
  cancelled: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two,
    paddingVertical: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth,
  },
  actions: { flexDirection: 'row-reverse', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  quietAction: { flexGrow: 1, flexShrink: 1, maxWidth: '100%', paddingHorizontal: Spacing.three },
  primaryAction: { flexGrow: 2, flexShrink: 1, flexBasis: 'auto', alignSelf: 'auto', maxWidth: '100%' },
  actionsRow: { flexDirection: 'row', gap: Spacing.two },
  edit: { gap: Spacing.two },
  notice: { borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.sheet, padding: Spacing.three, gap: Spacing.half },
});
