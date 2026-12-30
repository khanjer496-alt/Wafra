import { useLocalSearchParams } from 'expo-router';
import { Pressable } from '@/components/ui/pressable';
import { useRouter } from '@/hooks/use-app-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { CardDetailSheet } from '@/components/card-detail-sheet';
import { LedgerCurrencySheet } from '@/components/ledger-currency-sheet';
import { ThemedText } from '@/components/themed-text';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { ChoiceSheet, type Choice } from '@/components/ui/choice-sheet';
import { ConfirmSheet } from '@/components/ui/confirm-sheet';
import { Row, Section, SectionHeader } from '@/components/ui/layout';
import { AmountField, Money } from '@/components/ui/money';
import { BandScaffold, type BandNav } from '@/components/ui/band-scaffold';
import { BandChip } from '@/components/ui/band/band-chip';
import { EButton } from '@/components/ui/band/e-button';
import { LimitStatusBar } from '@/components/ui/band/status-bar';
import { AccountTile } from '@/components/ui/tile';
import { accountRowSpoken } from '@/components/wallet/account-groups';
import { Spacing } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useTheme } from '@/hooks/use-theme';
import { useToday } from '@/hooks/use-today';
import { useMoneyFormat } from '@/hooks/use-money-format';
import { cardUsage } from '@/lib/money-places';
import { moneyPlacesWords } from '@/lib/money-places-copy';
import { internalTransferIdsForState, isSpending } from '@/lib/ledger';
import { periodScanWindow } from '@/lib/period';
import { accountLastActivityISO, isInactiveAccount, openDues } from '@/lib/cards';
import { formatAmountForInput, monthKey, parseAmountWithMoneySpec, shortDate } from '@/lib/format';
import { reliableBalanceFils, useStore } from '@/lib/store';
import type { Account } from '@/lib/types';
import { bankPickerOptions } from '@/lib/known-banks';
import { tapped } from '@/lib/haptics';
import { t, tf } from '@/lib/i18n';

/**
 * A confirmation waiting on the user, or null.
 *
 * Deleting a card and its entries was gated by `Alert.alert`, nested inside a
 * second `Alert.alert` that offered the long-press options. On
 * react-native-web `Alert.alert` is `static alert() {}` — an empty method, no
 * dialog, no warning, no throw — so neither ever drew: the long press did
 * nothing at all, and `deleteAccount` sat as unreachable code inside a button
 * that was never rendered. Both halves are drawn now, the menu as a
 * `ChoiceSheet` and the confirmation as a `ConfirmSheet`.
 */
type Confirmation = {
  question: string;
  body: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
};

/** What card management offers after opening a row or using its shortcut. */
type CardAction = 'visibility' | 'bank' | 'delete';

/**
 * Every card as a row: bank, last four, and the one figure that is actually
 * known for it.
 *
 * Banks quote headroom, never the limit, so a card with no bank-quoted
 * outstanding figure says what it does know — this month's spend — rather
 * than inventing a balance out of a partial SMS history.
 */
export default function CardsScreen() {
  const { formatAED, say } = useMoneyFormat();
  const theme = useTheme();
  // Cards live under Accounts: the slate band.
  const band = useBand('accounts');
  const placeWords = moneyPlacesWords(useLanguage());
  const largeText = useLargeTextLayout();
  const router = useRouter();
  const { state, editAccount, deleteAccount, setLedgerMoney } = useStore();
  const now = useToday();

  const [showInactive, setShowInactive] = useState(false);
  const [detail, setDetail] = useState<Account | null>(null);
  const [limitFor, setLimitFor] = useState<Account | null>(null);
  const [limitText, setLimitText] = useState('');
  const [currencySheetVisible, setCurrencySheetVisible] = useState(false);
  // The card a long press is asking about, and the confirmation that the
  // destructive answer to it opens second.
  const [optionsFor, setOptionsFor] = useState<Account | null>(null);
  const [bankFor, setBankFor] = useState<Account | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  // Opened from a due row: land straight on that card's history, once. Saving
  // its limit, hiding it or a captured alert each replace the accounts list,
  // which used to open the sheet again. Closed, the sheet leaves the address
  // too, so a second reminder for the same card opens it again.
  const { card: cardParam } = useLocalSearchParams<{ card?: string }>();
  const openedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!cardParam) { openedFor.current = null; return; }
    if (openedFor.current === cardParam) return;
    const target = state.accounts.find((a) => a.id === cardParam);
    if (!target) return;
    openedFor.current = cardParam;
    setDetail(target);
  }, [cardParam, state.accounts]);
  const closeDetail = () => {
    setDetail(null);
    if (cardParam) router.setParams({ card: undefined });
  };

  const cards = useMemo(
    () => state.accounts.filter((a) => a.kind === 'card' || a.cardType),
    [state.accounts],
  );
  // Activity depends on account snapshots and transaction dates only; keyed
  // on those rather than the whole store so import progress does not rescan.
  const activeCards = useMemo(
    () => cards.filter((c) => !isInactiveAccount(state, c, now)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cards, state.accounts, state.transactions, now],
  );
  const inactiveCards = useMemo(
    () => cards.filter((c) => isInactiveAccount(state, c, now)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cards, state.accounts, state.transactions, now],
  );
  const inactiveDisclosureLabel = `${t('inactiveCards')} ${inactiveCards.length}. ${
    showInactive ? t('hide') : t('show')
  }`;
  const dues = useMemo(() => openDues(state, now),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.accounts, state.transactions, state.cardDues, now]);
  const dueByAccountId = useMemo(
    () => new Map(dues.map((d) => [d.due.accountId, d] as const)),
    [dues],
  );
  /**
   * The bank-quoted figure per card, computed once per ledger. This used to
   * be `reliableBalanceFils(state, card)` inside `renderCard` — a full
   * transaction walk per card on every render, including every keystroke in
   * the credit-limit field below.
   */
  const reliableByCardId = useMemo(
    () => new Map(cards.map((card) => [card.id, reliableBalanceFils(state, card)] as const)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cards, state.accounts, state.transactions],
  );
  const internal = internalTransferIdsForState(state);
  /**
   * This month's spend per card.
   *
   * Both halves of a move between the user's own accounts are excluded, the
   * same as on Home and Flow: a legacy sweep is stored with a structural title
   * and no transfer flag, so `isSpending` alone let AED 19,000 of the user's
   * own money read as a month's spending on the card it left.
   *
   * The live-account set is deliberately NOT applied. Every other total in the
   * app is a single figure that a hidden account must not contribute to; this
   * is a per-card figure printed on the card's own row, and this screen shows
   * hidden cards on purpose in the drawer below. Filtering by account here
   * would print "AED 0 this month" beside a card that plainly spent money —
   * hiding a card must stop it counting in the headline, not rewrite its own
   * history. Nothing sums this map, so no total can disagree with Home.
   */
  const monthSpend = useMemo(() => {
    const key = monthKey(now);
    const map = new Map<string, number>();
    const { start, end } = periodScanWindow(state.transactions, key);
    for (let i = start; i < end; i++) {
      const tx = state.transactions[i]!;
      if (monthKey(tx.date) !== key || !isSpending(tx, undefined, internal)) continue;
      map.set(tx.accountId, (map.get(tx.accountId) ?? 0) + tx.amountFils);
    }
    return map;
  }, [state.transactions, now, internal]);

  const askCreditLimit = (card: Account) => {
    setLimitText(card.creditLimitFils ? formatAmountForInput(card.creditLimitFils) : '');
    setLimitFor(card);
  };

  const saveCreditLimit = () => {
    const fils = state.ledgerMoney
      ? parseAmountWithMoneySpec(limitText, state.ledgerMoney)
      : null;
    if (limitFor && fils) editAccount(limitFor.id, { creditLimitFils: fils });
    setLimitFor(null);
  };
  const creditLimitFils = state.ledgerMoney
    ? parseAmountWithMoneySpec(limitText, state.ledgerMoney)
    : null;

  const cardActions = (card: Account): Choice<CardAction>[] => [
    { value: 'visibility', label: card.archived ? t('unhide') : t('hideCard') },
    { value: 'bank', label: t('accountSetBank'), detail: card.bankName },
    { value: 'delete', label: t('deleteCardAndEntries') },
  ];
  // The bank behind a card: the user's known banks first, then the market's.
  // "No bank" clears a wrong label; the badge and logo follow bankName.
  const bankChoices = (): Choice<string>[] => [
    ...bankPickerOptions(state.knownBanks, state.marketId).map((bank) => ({ value: bank.name, label: bank.name })),
    { value: 'none', label: t('accountNoBank') },
  ];
  const setBank = (card: Account, value: string) => {
    const bank = bankPickerOptions(state.knownBanks, state.marketId).find((candidate) => candidate.name === value);
    editAccount(card.id, bank ? { bankName: bank.name, color: bank.color } : { bankName: undefined });
    setBankFor(null);
  };

  // Hiding happens on the spot; deleting the card and its entries asks first,
  // exactly as the two stacked alerts did.
  const onCardAction = (card: Account, action: CardAction) => {
    if (action === 'visibility') editAccount(card.id, { archived: !card.archived });
    else if (action === 'bank') setBankFor(card);
    else
      setConfirmation({
        question: t('deleteCardTitle'),
        body: tf('deleteCardBody', { name: card.name }),
        confirmLabel: t('delete'),
        destructive: true,
        onConfirm: () => deleteAccount(card.id),
      });
  };

  // The bank a card's row names.
  const cardLabel = (card: Account) =>
    card.bankName ?? (card.name.replace(/\s*(?:credit|debit)?\s*card.*$/i, '').trim() || t('card'));
  const activeCreditCards = useMemo(() => activeCards.filter((c) => c.cardType === 'credit'), [activeCards]);

  const cardsNav: BandNav = {
    title: t('cardsTitle'),
    back: () => router.back(),
  };

  const renderCard = (card: Account, i: number, list: Account[], inactive: boolean) => {
    const isCredit = card.cardType === 'credit';
    // Only a bank-quoted outstanding figure is trustworthy.
    const reliable = reliableByCardId.get(card.id) ?? null;
    const outstanding = isCredit && reliable !== null ? Math.abs(reliable) : null;
    const quotedLeft =
      card.snapshotKind === 'limit' && card.snapshotFils !== undefined ? card.snapshotFils : null;
    // A bank quote wins; otherwise the user's own limit minus what is
    // outstanding gives the same answer without inventing anything.
    const limitLeft =
      quotedLeft ??
      (isCredit && card.creditLimitFils !== undefined && outstanding !== null
        ? Math.max(0, card.creditLimitFils - outstanding)
        : null);
    const spent = monthSpend.get(card.id) ?? 0;
    const due = dueByAccountId.get(card.id);
    const lastUsed = inactive ? accountLastActivityISO(state, card.id) : null;
    const when = due
      ? tf('dueOn', { date: shortDate(due.due.dueDate) })
      : lastUsed ? `${t('lastUsed').toLowerCase()} ${shortDate(lastUsed)}` : '';
    const caption = outstanding !== null ? t('outstandingTitle') : t('thisMonth');
    const missingLimit = isCredit && limitLeft === null;
    // How much of the limit is in use, only where it is known (money-places.ts).
    const usage = inactive ? null : cardUsage(card);
    // The row's own label replaces what is written in it, so it says all of it.
    const digits = card.last4 && !card.name.includes(card.last4)
      ? tf('reviewAlertCardEnding', { last4: card.last4 }) : '';
    const spoken = accountRowSpoken(
      [card.name, digits].filter(Boolean).join('. '), say.formatAED(outstanding ?? spent), caption, when,
      // With an outstanding figure, that figure already is what is used.
      usage && outstanding === null
        ? placeWords.usedOfLimit(say.formatAED(usage.usedFils), say.formatAED(usage.limitFils, { decimals: false })) : '',
      limitLeft !== null ? tf('creditLeft', { amount: say.formatAED(limitLeft) }) : missingLimit ? t('setLimit') : '',
    );

    return (
      <Row
        key={card.id}
        onPress={() => setDetail(card)}
        onLongPress={() => { tapped(); setOptionsFor(card); }}
        last={i === list.length - 1}
        accessibilityLabel={tf('cardOpenHistoryA11y', { name: spoken })}>
        {/* An inactive card's logo is faded and its words are secondary, never
            faded: a dimmed row took the text below 4.5:1. */}
        <View style={inactive ? styles.inactiveTile : undefined}>
          <AccountTile account={card} />
        </View>
        <View style={styles.rowBody} testID={`card-row-${card.id}`}>
          <View style={[styles.rowLine, largeText && styles.rowLineWrapped]}>
            <View style={styles.rowText}>
              <ThemedText type="small" themeColor={inactive ? 'textSecondary' : 'text'} numberOfLines={largeText ? undefined : 1}>
                {cardLabel(card)}
              </ThemedText>
              <ThemedText type="meta" themeColor="textTertiary">
                {isCredit ? t('credit') : t('debit')} ·· {card.last4 ?? '????'}
                {when ? ` · ${when}` : ''}
              </ThemedText>
            </View>
            <View style={[styles.rowFigure, largeText
              ? styles.rowFigureStacked
              : { alignItems: state.language === 'ar' ? 'flex-start' : 'flex-end' }]}>
              <Money
                fils={outstanding ?? spent}
                color={due && (due.status === 'overdue' || due.status === 'urgent') ? theme.expense
                  : inactive ? theme.textSecondary : theme.text}
              />
              {/* The caption has to name the figure ABOVE it: the bank may quote
                  headroom without ever quoting an outstanding balance, and then
                  the figure falls back to this month's spend. Captioning that
                  "15,000 left" read as a balance of 3,200 against an 18,200
                  limit, so what is left has its own line under the bar.

                  The invitation to set a limit rides along after the caption for
                  the same reason: on its own, "Set limit" under AED 5,353 reads
                  as the limit BEING 5,353, while Wallet captions the identical
                  figure "spent this month" one tap away. */}
              <ThemedText type="meta" themeColor="textTertiary">
                {caption}
                {missingLimit ? ` · ${t('setLimit')}` : ''}
              </ThemedText>
            </View>
          </View>
          {usage && (
            <LimitStatusBar spentMinor={usage.usedFils} limitMinor={usage.limitFils} palette={band} height={6}
              testID={`card-usage-${card.id}`} />
          )}
          {limitLeft !== null && (
            <ThemedText type="meta" themeColor="textTertiary">
              {tf('creditLeft', { amount: formatAED(limitLeft) })}
            </ThemedText>
          )}
        </View>
      </Row>
    );
  };

  return (
    <>
      <BandScaffold
        band="accounts"
        testID="cards-screen"
        nav={cardsNav}
        contentStyle={styles.content}
        scrollProps={{ showsVerticalScrollIndicator: false }}
        bandContent={(
          <View style={styles.bandChips}>
            {/* Counted the way Accounts lists them: credit cards and debit cards. */}
            <BandChip palette={band} testID="cards-count-chip"
              label={placeWords.cardsByKind(activeCreditCards.length, activeCards.length - activeCreditCards.length)} />
            {inactiveCards.length > 0
              ? <BandChip palette={band} label={`${t('inactiveCards')} · ${inactiveCards.length}`} />
              : null}
          </View>
        )}>
          <Section index={0}>
            {activeCards.map((c, i) => renderCard(c, i, activeCards, false))}
            {activeCards.length === 0 && (
              <ThemedText type="default" themeColor="textSecondary">
                {t('noCardsYet')}
              </ThemedText>
            )}
          </Section>

          {inactiveCards.length > 0 && (
            <Section index={1}>
              <SectionHeader
                title={`${t('inactiveCards')} · ${inactiveCards.length}`}
                trailing={(
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={inactiveDisclosureLabel}
                    accessibilityState={{ expanded: showInactive }}
                    onPress={() => setShowInactive((current) => !current)}
                    style={[styles.disclosureAction, Platform.OS === 'android' && styles.androidDisclosureAction]}>
                    <ThemedText type="micro" themeColor="primary">
                      {showInactive ? t('hide') : t('show')}
                    </ThemedText>
                  </Pressable>
                )}
              />
              {showInactive && inactiveCards.map((c, i) => renderCard(c, i, inactiveCards, true))}
            </Section>
          )}
      </BandScaffold>

      <CardDetailSheet
        account={detail}
        onClose={closeDetail}
        footer={detail ? (
          // One row (row-reverse: Manage at the start). When the pair cannot
          // fit, Set credit limit's line comes first, each label whole.
          <View style={styles.detailActions}>
            {detail.cardType === 'credit' && (
              <EButton
                palette={band}
                variant="secondary"
                testID="card-set-limit"
                label={t('setCreditLimit')}
                style={styles.detailMain}
                onPress={() => {
                  setDetail(null);
                  askCreditLimit(detail);
                }}
              />
            )}
            <EButton
              palette={band}
              variant="quiet"
              testID="card-manage"
              label={t('manage')}
              style={styles.detailQuiet}
              onPress={() => {
                setDetail(null);
                setOptionsFor(detail);
              }}
            />
          </View>
        ) : undefined}
      />

      <BottomSheet visible={limitFor !== null}
        onClose={() => setLimitFor(null)}
        title={t('creditLimitTitle')}
        footer={(
          <EButton palette={band} label={t('saveLimit')} onPress={saveCreditLimit} disabled={!creditLimitFils} testID="card-save-limit" />
        )}>
        <ThemedText type="default" themeColor="textSecondary">
          {tf('creditLimitBody', { name: limitFor?.name ?? t('card') })}
        </ThemedText>
        {!state.ledgerMoney && (
          <EButton
            palette={band}
            label={t('chooseLedgerCurrency')}
            variant="secondary"
            onPress={() => setCurrencySheetVisible(true)}
          />
        )}
        <AmountField label={t('totalCreditLimit')} value={limitText} onChangeText={setLimitText} fontSize={34} />
      </BottomSheet>

      <LedgerCurrencySheet
        visible={currencySheetVisible}
        value={state.ledgerMoney?.currency ?? null}
        onClose={() => setCurrencySheetVisible(false)}
        onSelect={setLedgerMoney}
      />

      {/* Outside the ScrollView: a sheet mounted inside a scrolling parent
          inherits its clipping and its scroll offset on web. */}
      {optionsFor && (
        <ChoiceSheet
          visible
          onClose={() => setOptionsFor(null)}
          title={optionsFor.name}
          body={optionsFor.archived ? t('hiddenFromLists') : undefined}
          options={cardActions(optionsFor)}
          onSelect={(action) => onCardAction(optionsFor, action)}
        />
      )}
      {bankFor && (
        <ChoiceSheet
          visible
          onClose={() => setBankFor(null)}
          title={t('accountSetBank')}
          question={t('accountBankQuestion')}
          options={bankChoices()}
          value={bankFor.bankName ?? 'none'}
          onSelect={(value) => setBank(bankFor, value)}
        />
      )}
      {/* Mounted only while there is something to confirm, so the entry
          animation runs on every open rather than once per screen. */}
      {confirmation && (
        <ConfirmSheet
          visible
          palette={band}
          onClose={() => setConfirmation(null)}
          question={confirmation.question}
          body={confirmation.body}
          confirmLabel={confirmation.confirmLabel}
          destructive={confirmation.destructive}
          onConfirm={confirmation.onConfirm}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: Spacing.four + 2,
  },
  bandChips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  // Beside the logo: the name and figure, then the limit's bar and what is left.
  rowBody: { flex: 1, minWidth: 0, gap: Spacing.one + Spacing.half },
  rowLine: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowLineWrapped: { flexWrap: 'wrap' },
  rowText: {
    flex: 1,
    minWidth: 0,
    gap: Spacing.half,
  },
  // Its own line under the name at the accessibility sizes, starting where
  // the text starts (the leading edge, mirrored in Arabic).
  rowFigureStacked: { flexBasis: '100%', maxWidth: '100%', alignItems: 'flex-start' },
  rowFigure: {
    alignItems: 'flex-end',
    gap: Spacing.half,
    // The caption under the figure wraps rather than squeezing the card name.
    flexShrink: 1,
    maxWidth: '60%',
  },
  inactiveTile: { opacity: 0.6 },
  disclosureAction: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  androidDisclosureAction: { minWidth: 48, minHeight: 48 },
  detailActions: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.two,
  },
  detailQuiet: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', alignSelf: 'auto', maxWidth: '100%' },
  detailMain: { flexGrow: 2, flexShrink: 1, flexBasis: 'auto', alignSelf: 'auto', maxWidth: '100%' },
});
