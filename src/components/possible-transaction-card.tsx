import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { universalMoneyLabel } from '@/components/universal-review-fields';
import { Radius, Spacing, type BandPalette } from '@/constants/theme';
import type { PossibleTransactionSource, UniversalReviewAlert } from '@/lib/alert-review-tray';
import { dateOrderForCountry } from '@/lib/country';
import { shortDate, toISODate } from '@/lib/format';
import { tapped } from '@/lib/haptics';
import { t, tf } from '@/lib/i18n';
import { detectLaunchMarketFromAlert, detectLaunchMarketFromSender, pinnedLedgerCurrencyCode } from '@/lib/markets';
import { readPossibleTransaction, type PossibleAmount, type PossibleReading } from '@/lib/possible-transaction';
import { readPrivateAlertFormat } from '@/lib/private-alert-format-runtime';
import { readTemplateInductionForReview } from '@/lib/template-induction-runtime';
import type { UniversalMoney } from '@/lib/universal-types';

/** What the person has chosen on the card. Ephemeral; the tray keeps only the message. */
export interface PossibleSelection {
  amountId: string | null;
  direction: 'debit' | 'credit' | null;
  merchant: { start: number; end: number } | null;
}

export interface PossibleConfirmation {
  money: UniversalMoney;
  direction: 'debit' | 'credit';
  merchant: string | null;
}

export type PossibleItem = UniversalReviewAlert & { possible: PossibleTransactionSource };

/** The figures a person may choose: the principal-like ones, never a balance or a limit. */
export const possibleChoices = (reading: PossibleReading | null): PossibleAmount[] =>
  reading?.amounts.filter((amount) => ['transaction', 'unknown', 'fee'].includes(amount.role)) ?? [];

/** The card's reading of its own message, recomputed on this phone (never stored). */
export function usePossibleReading(item: PossibleItem | null, ledgerCurrency: string | null, country: string | null): PossibleReading | null {
  const text = item?.possible.text ?? null;
  const sender = item?.possible.sender ?? null;
  return useMemo(() => text === null ? null : readPossibleTransaction(text, sender, { ledgerCurrency, country }),
    [text, sender, ledgerCurrency, country]);
}

/** A learned or model pre-fill fixes the direction its reading proved; the question cannot be flipped. */
export const lockedDirection = (item: PossibleItem | null): 'debit' | 'credit' | null =>
  item && (item.event.direction === 'debit' || item.event.direction === 'credit') ? item.event.direction : null;

const initialSelection = (reading: PossibleReading | null, locked: 'debit' | 'credit' | null = null): PossibleSelection => {
  const choices = possibleChoices(reading);
  return {
    amountId: reading?.amountId ?? (choices.length === 1 ? choices[0].id : null),
    direction: locked ?? (reading && reading.direction !== 'unknown' ? reading.direction : null),
    merchant: reading?.merchant?.span ?? null,
  };
};

/**
 * The selection for the item on screen, starting from the proposed figure,
 * direction and payee. A format the person taught on the Teach screen
 * (validated, prefill only) proposes its own reading, read again from the
 * message on this phone. A new item starts over; an answer never carries.
 */
export function usePossibleSelection(item: PossibleItem | null, reading: PossibleReading | null, country: string | null) {
  const id = item?.id ?? null;
  const [state, setState] = useState<{ id: string | null; reading: PossibleReading | null; selection: PossibleSelection; touched: boolean;
    proven: boolean }>(
    () => ({ id, reading, selection: initialSelection(reading, lockedDirection(item)), touched: false, proven: false }));
  const current = state.id === id && state.reading === reading ? state
    : { id, reading, selection: initialSelection(reading, lockedDirection(item)), touched: false, proven: false };
  if (current !== state) setState(current);
  const text = item?.possible.text ?? null;
  const sender = item?.possible.sender ?? null;
  const observedAt = item?.observedAt ?? 0;
  useEffect(() => {
    if (text === null || !reading) return;
    let live = true;
    const context = { country, dateOrder: dateOrderForCountry(country) ?? undefined,
      routedMarket: detectLaunchMarketFromAlert(text, sender ?? '') ?? detectLaunchMarketFromSender(sender ?? '') };
    readPrivateAlertFormat(text, sender, observedAt, context).then(async (match) => {
      // Only the person's own format proposes; a community shape never does,
      // because one tap here would teach it as theirs.
      if (live && (!match || !/^pf_[a-f0-9]{64}$/.test(match.templateId))) {
        // No format yet: this bank's running balances may already show which
        // figure moved, and which way (template-induction.ts).
        const induced = await readTemplateInductionForReview(text, sender, pinnedLedgerCurrencyCode()).catch(() => null);
        const amount = induced && possibleChoices(reading).find((choice) => choice.money?.currency === induced.currency &&
          choice.money.minorUnits === induced.amountMinor);
        if (!live || !induced || !amount) return;
        const merchantAt = induced.merchant ? text.indexOf(induced.merchant) : -1;
        const selection: PossibleSelection = { amountId: amount.id, direction: induced.verdict.direction,
          merchant: merchantAt >= 0 && text.indexOf(induced.merchant!, merchantAt + 1) < 0
            ? { start: merchantAt, end: merchantAt + induced.merchant!.length } : reading.merchant?.span ?? null };
        const proven = !induced.verdict.guessed;
        setState((prior) => prior.id === id && prior.reading === reading && !prior.touched ? { ...prior, selection, proven } : prior);
        return;
      }
      if (!live || !match || !/^pf_[a-f0-9]{64}$/.test(match.templateId)) return;
      const amount = possibleChoices(reading).find((choice) => choice.money?.currency === match.fields.currency &&
        choice.money.minorUnits === String(match.fields.amountMinor));
      if (!amount) return;
      const merchantAt = match.fields.merchant ? text.indexOf(match.fields.merchant) : -1;
      const selection: PossibleSelection = { amountId: amount.id, direction: match.fields.direction,
        merchant: merchantAt >= 0 ? { start: merchantAt, end: merchantAt + match.fields.merchant!.length } : null };
      // Never over a choice the person already made.
      setState((prior) => prior.id === id && prior.reading === reading && !prior.touched ? { ...prior, selection } : prior);
    }).catch(() => {});
    return () => { live = false; };
  }, [id, text, sender, observedAt, country, reading]);
  const update = (selection: PossibleSelection) =>
    setState((prior) => prior.id === id ? { ...prior, selection, touched: true } : prior);
  return [current.selection, update, current.proven && !current.touched] as const;
}

/**
 * Waiting Possible transactions whose template's balances proved the amount
 * and direction ('trusted'), with that reading, so Review can offer them
 * together ("Add 37 past transactions from this bank"). Never adds anything.
 */
export function useProvenPossibleBatch(items: readonly PossibleItem[], current: PossibleItem | null, ledgerCurrency: string | null) {
  const [batch, setBatch] = useState<Map<string, PossibleConfirmation>>(() => new Map());
  const key = items.map((item) => item.id).join('|');
  useEffect(() => {
    let live = true;
    void (async () => {
      const out = new Map<string, PossibleConfirmation>();
      for (const item of items) {
        const reading = await readTemplateInductionForReview(item.possible.text, item.possible.sender, ledgerCurrency).catch(() => null);
        if (!live) return;
        if (!reading || reading.verdict.state !== 'trusted' || !reading.verdict.direction || !reading.currency ||
          reading.exponent === null || !reading.amountMinor) continue;
        const merchant = reading.merchant && item.possible.text.indexOf(reading.merchant) >= 0 &&
          item.possible.text.indexOf(reading.merchant) === item.possible.text.lastIndexOf(reading.merchant) ? reading.merchant : null;
        out.set(item.id, { money: { currency: reading.currency, minorUnits: reading.amountMinor, exponent: reading.exponent } as UniversalMoney,
          direction: reading.verdict.direction, merchant });
      }
      if (live) setBatch(out);
    })();
    return () => { live = false; };
    // The ids name the items; the items themselves are re-created on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ledgerCurrency]);
  // The shown item's group: the same sender, each one proven.
  const sender = current?.possible.sender ?? '';
  const group = current && batch.has(current.id)
    ? items.filter((item) => batch.has(item.id) && (item.possible.sender ?? '') === sender) : [];
  return { items: group, confirmations: batch, from: sender || t('possibleTxSomeSender') };
}

/** The confirmed reading, or null while an amount or the direction is still open. */
export function possibleConfirmation(item: PossibleItem, reading: PossibleReading | null,
  selection: PossibleSelection): PossibleConfirmation | null {
  const amount = possibleChoices(reading).find((choice) => choice.id === selection.amountId);
  if (!amount?.money || !selection.direction) return null;
  const merchant = selection.merchant ? item.possible.text.slice(selection.merchant.start, selection.merchant.end).trim() : '';
  return { money: amount.money, direction: selection.direction, merchant: merchant || null };
}

interface Piece { start: number; end: number; kind: 'amount' | 'word' | 'gap'; amountId?: string }

/** Words, gaps and the money figures, in text order, so each can be tapped. */
function pieces(text: string, amounts: PossibleAmount[]): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  const words = (end: number) => {
    for (const match of text.slice(at, end).matchAll(/[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}&'’.\-]*|[^\p{L}\p{M}\p{N}]+/gu)) {
      const start = at + (match.index ?? 0);
      out.push({ start, end: start + match[0].length, kind: /^[\p{L}\p{M}\p{N}]/u.test(match[0]) ? 'word' : 'gap' });
    }
    at = end;
  };
  for (const amount of [...amounts].sort((a, b) => a.span.start - b.span.start)) {
    if (amount.span.start < at) continue;
    words(amount.span.start);
    out.push({ start: amount.span.start, end: amount.span.end, kind: 'amount', amountId: amount.id });
    at = amount.span.end;
  }
  words(text.length);
  return out;
}

/** Tapping a word next to the payee grows it; another word starts a new payee. */
function nextMerchant(text: string, current: PossibleSelection['merchant'], word: Piece): PossibleSelection['merchant'] {
  if (current && word.start >= current.start && word.end <= current.end) {
    // A tap inside the payee trims it back to that word's edge.
    return word.start === current.start ? (word.end === current.end ? null : { start: word.end, end: current.end })
      : { start: current.start, end: word.start };
  }
  const between = (a: number, b: number) => /^[^\p{L}\p{M}\p{N}]{0,3}$/u.test(text.slice(a, b));
  if (current && word.start >= current.end && between(current.end, word.start)) return { start: current.start, end: word.end };
  if (current && word.end <= current.start && between(word.end, current.start)) return { start: word.start, end: current.end };
  return { start: word.start, end: word.end };
}

/**
 * A Possible transaction: the bank message itself, with the money figures,
 * the payee and the direction highlighted. Tapping a different figure or
 * different words fixes the reading; the screen's one primary button adds it.
 */
export function PossibleTransactionCard({ item, reading, selection, onChange, palette, proven = false }: {
  item: PossibleItem;
  reading: PossibleReading | null;
  selection: PossibleSelection;
  onChange: (next: PossibleSelection) => void;
  palette: BandPalette;
  /** The pre-filled figure and direction are what this bank's running balance shows. */
  proven?: boolean;
}) {
  const text = item.possible.text;
  const choices = useMemo(() => possibleChoices(reading), [reading]);
  const parts = useMemo(() => pieces(text, choices), [text, choices]);
  const chosen = choices.find((choice) => choice.id === selection.amountId) ?? null;
  const merchant = selection.merchant ? text.slice(selection.merchant.start, selection.merchant.end).trim() : '';
  const meta = [item.possible.sender, shortDate(toISODate(new Date(item.observedAt)))].filter(Boolean).join(' · ');
  const setAmount = (id: string) => { tapped(); onChange({ ...selection, amountId: id }); };
  const setDirection = (direction: 'debit' | 'credit') => { tapped(); onChange({ ...selection, direction }); };
  const tapWord = (piece: Piece) => { tapped(); onChange({ ...selection, merchant: nextMerchant(text, selection.merchant, piece) }); };
  const inMerchant = (piece: Piece) => !!selection.merchant && piece.start >= selection.merchant.start && piece.end <= selection.merchant.end;

  return <View testID="possible-transaction-card" style={[styles.card, { backgroundColor: palette.sheet }]}>
    <View style={styles.head}>
      <View style={[styles.glyph, { backgroundColor: palette.glyphGround }]}>
        <Icon name="receipt" size={22} color={palette.text} />
      </View>
      <View style={styles.headCopy}>
        <ThemedText type="subtitle" style={{ color: palette.text }}>{t('possibleTxTitle')}</ThemedText>
        {meta ? <ThemedText type="meta" style={{ color: palette.textSecondary }}>{meta}</ThemedText> : null}
      </View>
    </View>
    <ThemedText type="small" style={{ color: palette.textSecondary }}>{t('possibleTxBody')}</ThemedText>
    {proven ? <ThemedText testID="possible-balance-proven" type="meta" style={{ color: palette.statusOk }}>
      {t('possibleTxBalanceProven')}</ThemedText> : null}

    <View testID="possible-transaction-message" accessible accessibilityLabel={`${t('possibleTxMessageLabel')}: ${text}`}
      accessibilityHint={t('possibleTxMessageHint')}
      style={[styles.message, { backgroundColor: palette.glyphGround }]}>
      <Text style={[styles.messageText, { color: palette.text }]}>
        {parts.map((piece) => {
          const value = text.slice(piece.start, piece.end);
          if (piece.kind === 'amount') {
            const selected = piece.amountId === selection.amountId;
            return <Text key={piece.start} testID={selected ? 'possible-amount-selected' : 'possible-amount'}
              onPress={() => setAmount(piece.amountId!)} suppressHighlighting
              style={[styles.amountMark, selected
                ? { backgroundColor: palette.fill, color: palette.onFill }
                : { color: palette.tint, textDecorationLine: 'underline' }]}>{value}</Text>;
          }
          if (piece.kind === 'word') {
            const marked = inMerchant(piece);
            return <Text key={piece.start} onPress={() => tapWord(piece)} suppressHighlighting
              style={marked ? [styles.merchantMark, { backgroundColor: palette.statusOkSoft, color: palette.text }] : undefined}>{value}</Text>;
          }
          return <Text key={piece.start} style={selection.merchant && piece.start >= selection.merchant.start &&
            piece.end <= selection.merchant.end ? { backgroundColor: palette.statusOkSoft } : undefined}>{value}</Text>;
        })}
      </Text>
    </View>

    {/* Accessible equivalents of tapping inside the message. */}
    <View style={styles.group}>
      <ThemedText type="smallBold" style={{ color: palette.text }}>{t('possibleTxAmount')}</ThemedText>
      {choices.length > 1 ? <ThemedText type="meta" style={{ color: palette.textSecondary }}>{t('possibleTxAmountHint')}</ThemedText> : null}
      <View accessibilityRole="radiogroup" style={styles.chips}>
        {choices.map((choice) => {
          const selected = choice.id === selection.amountId;
          const label = universalMoneyLabel(choice.money!);
          return <Pressable key={choice.id} testID="possible-amount-choice" accessibilityRole="radio" accessibilityLabel={label}
            accessibilityState={{ selected, checked: selected }} onPress={() => setAmount(choice.id)}
            style={({ pressed }) => [styles.chip, { borderColor: selected ? palette.tint : palette.rule,
              backgroundColor: selected ? palette.glyphGround : palette.card, opacity: pressed ? 0.7 : 1 }]}>
            <ThemedText inControl type="smallBold" tabular style={{ color: palette.text }}>{label}</ThemedText>
            {selected ? <Icon name="check" size={14} color={palette.tint} /> : null}
          </Pressable>;
        })}
      </View>
      {chosen?.currencyAssumed ? <ThemedText testID="possible-currency-assumed" type="meta" style={{ color: palette.statusNear }}>
        {tf('possibleTxCurrencyAssumed', { currency: chosen.money!.currency })}</ThemedText> : null}
    </View>

    <View style={styles.group}>
      <ThemedText type="smallBold" style={{ color: palette.text }}>{t('possibleTxDirection')}</ThemedText>
      <View accessibilityRole="radiogroup" style={styles.chips}>
        {(['debit', 'credit'] as const).map((direction) => {
          const selected = selection.direction === direction;
          const locked = lockedDirection(item);
          const disabled = !!locked && locked !== direction;
          const label = t(direction === 'debit' ? 'reviewAlertMoneyOut' : 'reviewAlertMoneyIn');
          return <Pressable key={direction} testID={`possible-direction-${direction}`} accessibilityRole="radio" accessibilityLabel={label}
            accessibilityState={{ selected, checked: selected, disabled }} disabled={disabled} onPress={() => setDirection(direction)}
            style={({ pressed }) => [styles.chip, styles.directionChip, { borderColor: selected ? palette.tint : palette.rule,
              backgroundColor: selected ? palette.glyphGround : palette.card, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}>
            <Icon name={direction === 'debit' ? 'arrow-up' : 'arrow-down'} size={15} color={palette.text} />
            <ThemedText inControl type="smallBold" style={{ color: palette.text }}>{label}</ThemedText>
          </Pressable>;
        })}
      </View>
    </View>

    <View style={styles.group}>
      {merchant ? <View style={styles.payeeRow}>
        <ThemedText testID="possible-payee" type="smallBold" style={[styles.payee, { color: palette.text }]}>
          {tf('possibleTxPayee', { name: merchant })}</ThemedText>
        <Pressable accessibilityRole="button" accessibilityLabel={t('possibleTxPayeeClear')} hitSlop={8}
          onPress={() => { tapped(); onChange({ ...selection, merchant: null }); }} style={styles.clear}>
          <ThemedText type="small" style={{ color: palette.tint }}>{t('possibleTxPayeeClear')}</ThemedText>
        </Pressable>
      </View> : null}
      <ThemedText type="meta" style={{ color: palette.textSecondary }}>{t('possibleTxPayeeHint')}</ThemedText>
    </View>
    <ThemedText type="meta" style={{ color: palette.textSecondary }}>{t('possibleTxTeachHint')}</ThemedText>
  </View>;
}

const styles = StyleSheet.create({
  card: { borderRadius: 26, padding: 20, gap: Spacing.three },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  headCopy: { flex: 1, minWidth: 0, gap: Spacing.half },
  glyph: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  message: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12 },
  messageText: { fontSize: 16, lineHeight: 24 },
  amountMark: { fontWeight: '600', borderRadius: 4 },
  merchantMark: { borderRadius: 4 },
  group: { gap: Spacing.one },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing.one, paddingHorizontal: 14,
    borderRadius: Radius.control, borderWidth: StyleSheet.hairlineWidth * 2 },
  directionChip: { flexGrow: 1, justifyContent: 'center' },
  payeeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  payee: { flexShrink: 1 },
  clear: { minHeight: 44, justifyContent: 'center' },
});
