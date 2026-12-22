import { useLocalSearchParams } from 'expo-router';
import { useRouter } from '@/hooks/use-app-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { CardDetailSheet } from '@/components/card-detail-sheet';
import { CardStack } from '@/components/card-stack/card-stack';
import { LedgerCurrencySheet } from '@/components/ledger-currency-sheet';
import { ThemedText } from '@/components/themed-text';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { ChoiceSheet, type Choice } from '@/components/ui/choice-sheet';
import { ConfirmSheet } from '@/components/ui/confirm-sheet';
import { Button } from '@/components/ui/controls';
import { Row, Section, SectionHeader } from '@/components/ui/layout';
import { AmountField, Money } from '@/components/ui/money';
import { BandScaffold, type BandNav } from '@/components/ui/band-scaffold';
import { BandChip } from '@/components/ui/band/band-chip';
import { EButton } from '@/components/ui/band/e-button';
import { AccountTile } from '@/components/ui/tile';
import { Spacing } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useTheme } from '@/hooks/use-theme';
import { useToday } from '@/hooks/use-today';
import { useMoneyFormat } from '@/hooks/use-money-format';
import { moneyPlacesWords } from '@/lib/money-places-copy';
import { internalTransferIdsForState, isSpending } from '@/lib/ledger';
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
  const { formatAmount } = useMoneyFormat();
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

  // Opened from a due row: land straight on that card's history.
  const { card: cardParam } = useLocalSearchParams<{ card?: string }>();
  useEffect(() => {
    if (!cardParam) return;
    const target = state.accounts.find((a) => a.id === cardParam);
    if (target) setDetail(target);
  }, [cardParam, state.accounts]);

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
    for (const tx of state.transactions) {
      if (!isSpending(tx, undefined, internal) || monthKey(tx.date) !== key) continue;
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

  // The bank a card's row names, and its face in the stack above the rows.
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

    return (
      <Row
        key={card.id}
        onPress={() => setDetail(card)}
        onLongPress={() => { tapped(); setOptionsFor(card); }}
        last={i === list.length - 1}
        accessibilityLabel={tf('cardOpenHistoryA11y', { name: card.name })}
        style={inactive ? styles.inactiveRow : undefined}>
        <AccountTile account={card} />
        <View style={styles.rowText}>
          <ThemedText type="small" numberOfLines={largeText ? undefined : 1}>
            {cardLabel(card)}
          </ThemedText>
          <ThemedText type="meta" themeColor="textTertiary">
            {isCredit ? t('credit') : t('debit')} ·· {card.last4 ?? '????'}
            {due
              ? ` · ${tf('dueOn', { date: shortDate(due.due.dueDate) })}`
              : lastUsed
                ? ` · ${t('lastUsed').toLowerCase()} ${shortDate(lastUsed)}`
                : ''}
          </ThemedText>
        </View>
        <View style={[styles.rowFigure, largeText
          ? styles.rowFigureStacked
          : { alignItems: state.language === 'ar' ? 'flex-start' : 'flex-end' }]}>
          <Money
            fils={outstanding ?? spent}
            prefix={false}
            color={due && (due.status === 'overdue' || due.status === 'urgent') ? theme.expense : theme.text}
          />
          {/* The caption has to name the figure ABOVE it, and those are two
              independent facts: the bank may quote headroom without ever
              quoting an outstanding balance. When it does, the big figure
              falls back to this month's spend — and captioning that
              "15,000 left" read as a balance of 3,200 against an 18,200
              limit. The caption says which figure it is first, and headroom
              rides along after it.

              The invitation to set a limit rides along too, for the same
              reason: on its own, "Set limit" under AED 5,353 reads as the
              limit BEING 5,353, while Wallet captions the identical figure
              "spent this month" one tap away. */}
          <ThemedText type="meta" themeColor="textTertiary">
            {outstanding !== null ? t('outstandingTitle') : t('thisMonth')}
            {limitLeft !== null
              ? ` · ${tf('creditLeft', { amount: formatAmount(limitLeft, { decimals: false }) })}`
              : isCredit
                ? ` · ${t('setLimit')}`
                : ''}
          </ThemedText>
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
            {/* Decorative: which card is which and how much of each limit is
                used, beside the rows that say it (hidden from assistive tech). */}
            <CardStack cards={activeCreditCards} palette={band} labelFor={cardLabel} onOpen={setDetail} />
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
        onClose={() => setDetail(null)}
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
          <Button
            label={t('chooseLedgerCurrency')}
            variant="outline"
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
    maxWidth: '55%',
  },
  inactiveRow: {
    opacity: 0.6,
  },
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
