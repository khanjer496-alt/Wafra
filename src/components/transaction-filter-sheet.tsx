import DateTimePicker from '@react-native-community/datetimepicker';
import React, { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Chip } from '@/components/ui/controls';
import { EButton } from '@/components/ui/band/e-button';
import { CategoryChips } from '@/components/ui/category-chips';
import { Icon } from '@/components/ui/icon';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { useTheme } from '@/hooks/use-theme';
import { useCategoryCatalog } from '@/hooks/use-category-catalog';
import { formatAmount, ledgerTypicalMinor, shiftMonthKey, shortDate, toISODate } from '@/lib/format';
import { t, tf, type StringKey } from '@/lib/i18n';
import { UNASSIGNED_INCOME_ACCOUNT_ID } from '@/lib/ledger';
import { periodLabel } from '@/lib/period';
import { projectTransactionFilter, type TransactionFilters as Filters, type DatePreset, type SortMode } from '@/lib/transaction-filter';
import type { TransactionSourceKind } from '@/lib/transaction-source';
import { transactionsWords } from '@/lib/transactions-copy';
import type { Account, CategoryId, TransactionType } from '@/lib/types';

type FilterIndex = Parameters<typeof projectTransactionFilter>[0];
type FilterOptions = Parameters<typeof projectTransactionFilter>[2];
interface TransactionFilterSheetProps {
  initialFilters: Filters;
  resetFilters: Filters;
  accounts: readonly Account[];
  hasUnassignedIncome: boolean;
  index: FilterIndex;
  options: FilterOptions;
  /** Sources present in the ledger, in display order. Omitted: no Source section. */
  sourceKinds?: readonly TransactionSourceKind[];
  onClose: () => void;
  onApply: (filters: Filters, resetScope: boolean, dateEdited: boolean) => void;
}

function FilterSection({ title, summary, children }: { title: string; summary: string; children: React.ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const theme = useTheme();
  const band = useBand('home');
  return <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: band.rule }}>
    <Pressable accessibilityRole="button" accessibilityLabel={title + ': ' + summary}
      accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)}
      style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <ThemedText type="smallBold">{title}</ThemedText>
        <ThemedText type="meta" themeColor="textSecondary">{summary}</ThemedText>
      </View>
      <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={16} color={theme.textSecondary} />
    </Pressable>
    {expanded && <View style={{ paddingBottom: 12, gap: 8 }}>{children}</View>}
  </View>;
}

/** Draft controls own their state. Editing a chip cannot rebuild the ledger behind
 * the modal. Close discards the draft; Show results applies it once. */
export function TransactionFilterSheet({ initialFilters, resetFilters, accounts, hasUnassignedIncome, index, options, sourceKinds, onClose, onApply }: TransactionFilterSheetProps) {
  const theme = useTheme();
  const { expenseCategories, incomeCategories } = useCategoryCatalog();
  // Opens over Transactions: the ink band's sheet, lifted.
  const band = useBand('home');
  const language = useLanguage();
  const words = transactionsWords(language);
  const tr = useCallback((key: StringKey) => t(key, language), [language]);
  const trf = useCallback((key: StringKey, vars: Record<string, string | number>) => tf(key, vars, language), [language]);
  const [filters, setFilters] = useState<Filters>(() => ({ ...initialFilters, categories: new Set(initialFilters.categories),
    sources: new Set(initialFilters.sources ?? []) }));
  // Direction narrows suggestions, but an active filter must stay removable.
  // Builtin purchase categories can also appear on income refunds.
  const allCategories = [...expenseCategories, ...incomeCategories.filter(c => c.id !== 'other')];
  const suggestedCategories = filters.type === 'income' ? incomeCategories : filters.type === 'expense' ? expenseCategories : allCategories;
  const visibleCategories = [...suggestedCategories, ...allCategories.filter(c =>
    filters.categories.has(c.id) && !suggestedCategories.some(suggested => suggested.id === c.id))];
  const [resetScope, setResetScope] = useState(false);
  const [picking, setPicking] = useState<'dateFrom' | 'dateTo' | null>(null);
  const [rangeDraft, setRangeDraft] = useState({ dateFrom: initialFilters.dateFrom ?? '', dateTo: initialFilters.dateTo ?? '' });
  const [dateEdited, setDateEdited] = useState(false);
  const appliedFilters = useDeferredValue(filters);
  const preview = useMemo(() => projectTransactionFilter(index, appliedFilters,
    resetScope ? { ...options, merchant: null, smsOnly: false, bestEffortOnly: false } : options), [index, appliedFilters, options, resetScope]);
  const { filtered } = preview;
  const resultsPending = appliedFilters !== filters;
  const period = options.period;
  // The screen's period ("Oct 2026") often IS one of the fixed presets: this
  // month, last month, or all time. Two chips for one range read as two
  // choices, so the pair shows once: the preset's words with the month named
  // ("This month · Oct 2026"). Whichever of the pair is active stays.
  const sameAsSelected: DatePreset | null = period.mode === 'all' ? 'all'
    : period.mode !== 'month' ? null
      : period.key === options.currentKey ? 'month'
        : period.key === shiftMonthKey(options.currentKey, -1) ? 'lastMonth' : null;
  const hiddenPreset: DatePreset | null = sameAsSelected === null ? null
    : filters.datePreset === sameAsSelected ? 'selected' : sameAsSelected;
  const presetWords: Record<DatePreset, string> = {
    selected: period.mode === 'all' ? tr('selectedPeriod') : periodLabel(period),
    all: tr('allTime'), month: tr('thisMonth'), lastMonth: tr('lastMonth'),
    '3months': tr('lastThreeMonths'), custom: tr('dateRange'),
  };
  const mergedLabel = sameAsSelected === null ? null
    : sameAsSelected === 'all' ? presetWords.all : `${presetWords[sameAsSelected]} · ${presetWords.selected}`;
  const presetLabel: Record<DatePreset, string> = mergedLabel === null ? presetWords
    : { ...presetWords, selected: mergedLabel, [sameAsSelected!]: mergedLabel };
  const presets = (Object.keys(presetLabel) as DatePreset[]).filter((preset) => preset !== hiddenPreset);
  const toggleCategory = (id: CategoryId) => setFilters(current => {
    const categories = new Set(current.categories);
    if (categories.has(id)) categories.delete(id); else categories.add(id);
    return { ...current, categories };
  });
  const toggleSource = (kind: TransactionSourceKind) => setFilters(current => {
    const sources = new Set(current.sources ?? []);
    if (sources.has(kind)) sources.delete(kind); else sources.add(kind);
    return { ...current, sources };
  });
  const selectedSources = filters.sources ?? new Set<TransactionSourceKind>();
  const clearFilters = () => {
    setFilters({ ...resetFilters, categories: new Set(resetFilters.categories), sources: new Set(resetFilters.sources ?? []) });
    setRangeDraft({ dateFrom: '', dateTo: '' });
    setPicking(null);
    setResetScope(true);
    setDateEdited(false);
  };
  return (<BottomSheet
        visible
        title={tr('filtersTitle')}
        onClose={onClose}
        testID="transaction-filter-sheet"
        palette={band}
        footer={<EButton palette={band} disabled={resultsPending} testID="transaction-filter-apply"
          label={trf('showResults', { count: filtered.length, s: filtered.length === 1 ? '' : 's' })}
          onPress={() => onApply(filters, resetScope, dateEdited)} />}>
        {/* Reset clears the draft, including the restrictions the screen was
            opened with; nothing changes until Show is pressed. */}
        <Pressable accessibilityRole="button" accessibilityLabel={tr('reset')} onPress={clearFilters}
          testID="transaction-filter-reset" hitSlop={4} style={styles.reset}>
          <ThemedText type="smallBold" style={{ color: band.statusOver }}>{tr('reset')}</ThemedText>
        </Pressable>
        <View style={styles.filterGroup}>
          <ThemedText type="smallBold" style={{ color: band.textSecondary }}>
            {tr('typeFilter')}
          </ThemedText>
          <View style={styles.chipRow}>
            {([null, 'expense', 'income'] as (TransactionType | null)[]).map((type) => {
              const label =
                type === null
                  ? tr('allWord')
                  : type === 'expense'
                    ? `− ${tr('expenseLabel')}`
                    : `+ ${tr('incomeLabel')}`;
              return (
                <Chip
                  key={String(type)}
                  label={label}
                  active={filters.type === type && !(type === null && filters.kind)}
                  onPress={() => setFilters((current) => ({ ...current, type, kind: null }))}
                />
              );
            })}
          </View>
        </View>

        <View style={styles.filterGroup}>
          <ThemedText type="smallBold" style={{ color: band.textSecondary }}>
            {tr('periodFilter')}
          </ThemedText>
          <View style={styles.chipRow}>
            {presets.map((preset) => (
              <Chip
                key={preset}
                label={presetLabel[preset]}
                active={filters.datePreset === preset}
                onPress={() => {
                  setDateEdited(true);
                  setFilters((current) => ({ ...current, datePreset: preset }));
                }}
              />
            ))}
          </View>

          {filters.datePreset === 'custom' && (
            <View style={styles.rangeRow}>
              {(['dateFrom', 'dateTo'] as const).map((field) => {
                const label = field === 'dateFrom' ? tr('fromLabel') : tr('toLabel');
                return (
                  <View key={field} style={styles.rangeColumn}>
                    <ThemedText type="micro" themeColor="textSecondary">
                      {label}
                    </ThemedText>
                    {Platform.OS === 'web' ? (
                      // Typed, because there is no picker to open here. The
                      // bound only moves on a complete ISO date, so the list
                      // is not re-filtered against "2026-0".
                      <TextInput
                        accessibilityLabel={`${label}: ${
                          filters[field] ? shortDate(filters[field]!) : tr('anyLabel')
                        }`}
                        value={rangeDraft[field]}
                        onChangeText={(text) => {
                          setRangeDraft((current) => ({ ...current, [field]: text }));
                          const iso = text.trim();
                          const whole = /^\d{4}-\d{2}-\d{2}$/.test(iso);
                          if (whole || iso === '') {
                            setFilters((current) => ({ ...current, [field]: whole ? iso : null }));
                          }
                        }}
                        placeholder="YYYY-MM-DD"
                        placeholderTextColor={theme.textSecondary}
                        inputMode="numeric"
                        style={[
                          styles.rangeInput,
                          styles.rangeTextInput,
                          { backgroundColor: theme.backgroundSelected, color: theme.text },
                        ]}
                      />
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${label}: ${
                          filters[field] ? shortDate(filters[field]!) : tr('anyLabel')
                        }`}
                        onPress={() => setPicking(field)}
                        style={[styles.rangeInput, { backgroundColor: theme.backgroundSelected }]}>
                        <ThemedText
                          type="small"
                          themeColor={filters[field] ? 'text' : 'textSecondary'}>
                          {filters[field] ? shortDate(filters[field]!) : tr('anyLabel')}
                        </ThemedText>
                      </Pressable>
                    )}
                  </View>
                );
              })}
              {filters.dateFrom || filters.dateTo ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tr('clearFilter')}
                  onPress={() => {
                    setRangeDraft({ dateFrom: '', dateTo: '' });
                    setFilters((current) => ({
                      ...current,
                      dateFrom: null,
                      dateTo: null,
                    }));
                  }}
                  style={styles.rangeClear}
                  hitSlop={8}>
                  <ThemedText type="small" style={{ color: theme.primary }}>
                    {tr('clearFilter')}
                  </ThemedText>
                </Pressable>
              ) : null}
            </View>
          )}
          {/* Never mounted on web: the package has no web build, so this
              renders null after a console warning. The typed fields above are
              the web path. */}
          {picking !== null && Platform.OS !== 'web' && (
            <DateTimePicker
              mode="date"
              display="calendar"
              value={filters[picking] ? new Date(`${filters[picking]}T12:00:00`) : new Date()}
              minimumDate={
                picking === 'dateTo' && filters.dateFrom
                  ? new Date(`${filters.dateFrom}T12:00:00`)
                  : undefined
              }
              maximumDate={
                picking === 'dateFrom' && filters.dateTo
                  ? new Date(`${filters.dateTo}T12:00:00`)
                  : new Date()
              }
              onChange={(event, picked) => {
                const field = picking;
                setPicking(null);
                if (event.type !== 'set' || !picked || !field) return;
                setFilters((current) => ({ ...current, [field]: toISODate(picked) }));
              }}
            />
          )}
        </View>

<FilterSection title={tr('accountFilter')} summary={filters.accountId ? accounts.find(account => account.id === filters.accountId)?.name ?? tr('incomeAccountReview') : tr('allWord')}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRowScroll}>
            <Chip
              label={tr('allWord')}
              active={!filters.accountId}
              onPress={() => setFilters((current) => ({ ...current, accountId: null }))}
            />
            {hasUnassignedIncome && <Chip
              label={tr('incomeAccountReview')} active={filters.accountId === UNASSIGNED_INCOME_ACCOUNT_ID}
              onPress={() => setFilters(current => ({ ...current, accountId: UNASSIGNED_INCOME_ACCOUNT_ID }))} />}
            {accounts.map((account) => (
              <Chip
                key={account.id}
                label={account.name}
                active={filters.accountId === account.id}
                onPress={() =>
                  setFilters((current) => ({
                    ...current,
                    accountId: current.accountId === account.id ? null : account.id,
                  }))
                }
              />
            ))}
          </ScrollView>
</FilterSection>

<FilterSection title={tr('categoriesFilter')} summary={filters.categories.size > 0 ? String(filters.categories.size) : tr('allWord')}>
          <CategoryChips
            categories={visibleCategories}
            selected={filters.categories}
            onToggle={toggleCategory}
            layout="wrap"
          />
</FilterSection>

<FilterSection title={tr('minimumAmountFilter')} summary={filters.minFils ? `${formatAmount(filters.minFils, { decimals: false })}+` : tr('anyLabel')}>
          <View style={styles.chipRow}>
            {/* AED 100 / 500 / 1,000, sized to the ledger currency (¥10,000 /
                ¥50,000 / ¥100,000 for JPY) and printed at its exponent. */}
            {[null, ledgerTypicalMinor(100), ledgerTypicalMinor(500), ledgerTypicalMinor(1000)].map((value) => (
              <Chip
                key={String(value)}
                label={value === null ? tr('anyLabel') : `${formatAmount(value, { decimals: false })}+`}
                active={filters.minFils === value}
                onPress={() =>
                  setFilters((current) => ({ ...current, minFils: value }))
                }
              />
            ))}
          </View>
</FilterSection>

<FilterSection title={words.maxAmount} summary={filters.maxFils ? words.upTo(formatAmount(filters.maxFils, { decimals: false })) : words.noMax}>
          <View style={styles.chipRow} testID="transaction-filter-max">
            {[null, ledgerTypicalMinor(50), ledgerTypicalMinor(100), ledgerTypicalMinor(500), ledgerTypicalMinor(1000)].map((value) => (
              <Chip
                key={String(value)}
                label={value === null ? words.noMax : words.upTo(formatAmount(value, { decimals: false }))}
                active={(filters.maxFils ?? null) === value}
                onPress={() => setFilters((current) => ({ ...current, maxFils: value }))}
              />
            ))}
          </View>
</FilterSection>

{sourceKinds && sourceKinds.length > 1 ? <FilterSection title={words.sourceFilter}
  summary={selectedSources.size > 0 ? [...selectedSources].map((kind) => words.sourceTitle[kind]).join(', ') : tr('allWord')}>
          <View style={styles.chipRow} testID="transaction-filter-source">
            <Chip label={tr('allWord')} active={selectedSources.size === 0}
              onPress={() => setFilters((current) => ({ ...current, sources: new Set() }))} />
            {sourceKinds.map((kind) => (
              <Chip key={kind} label={words.sourceTitle[kind]} active={selectedSources.has(kind)} onPress={() => toggleSource(kind)} />
            ))}
          </View>
</FilterSection> : null}

<FilterSection title={tr('sortFilter')} summary={tr(filters.sort === 'newest' ? 'newest' : filters.sort === 'oldest' ? 'oldest' : 'largest')}>
          <View style={styles.chipRow}>
            {(['newest', 'oldest', 'largest'] as SortMode[]).map((sort) => (
              <Chip
                key={sort}
                label={
                  sort === 'newest'
                    ? tr('newest')
                    : sort === 'oldest'
                      ? tr('oldest')
                      : tr('largest')
                }
                active={filters.sort === sort}
                onPress={() => setFilters((current) => ({ ...current, sort }))}
              />
            ))}
          </View>
</FilterSection>

</BottomSheet>);
}

const styles = StyleSheet.create({
  filterGroup: {
    gap: Spacing.two,
  },
  rangeRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: Spacing.two,
  },
  rangeColumn: {
    flex: 1,
    gap: Spacing.one,
  },
  rangeInput: {
    minHeight: 44,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two + 2,
    justifyContent: 'center',
  },
  rangeTextInput: {
    fontSize: 14,
    fontFamily: Fonts.sansMedium,
  },
  rangeClear: {
    minHeight: 44,
    justifyContent: 'flex-end',
    paddingBottom: Spacing.two,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chipRowScroll: {
    gap: Spacing.two,
    paddingBottom: Spacing.one,
  },
  reset: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center', marginTop: -Spacing.two, marginBottom: -Spacing.two }
});
