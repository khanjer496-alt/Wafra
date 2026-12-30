import DateTimePicker from '@react-native-community/datetimepicker';
import React, { useCallback, useRef, useState } from 'react';
import { Keyboard, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { TextField } from '@/components/ui/text-field';
import { DataViz, Radius, Spacing } from '@/constants/theme';
import { useAnnouncedError } from '@/hooks/use-announced-error';
import { useBandScheme } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useRevealInSheet } from '@/hooks/use-reveal-in-sheet';
import { useTheme } from '@/hooks/use-theme';
import { calendarDay, isEnteredDate, tidyTypedDate, typedDateProblem } from '@/lib/date-entry';
import { dateEntryCopy } from '@/lib/date-entry-copy';
import { systemCalendarLocale } from '@/lib/date-time-locale';
import { shortDateWithYear, toISODate } from '@/lib/format';

interface DateLimits {
  /** The earliest day that can be chosen, YYYY-MM-DD. */
  min?: string;
  /** No day after today: something that has already happened. */
  untilToday?: boolean;
}

interface DateInputProps extends DateLimits {
  label: string;
  /** The spoken name when it says more than the label ("From date" for "From"). */
  accessibilityLabel?: string;
  /** YYYY-MM-DD, or '' for no date. On the web also what has been typed so far: check it with `isEnteredDate`. */
  value: string;
  onChange: (value: string) => void;
  /** Shown while there is no date. */
  emptyLabel?: string;
  /** Marks the field when the problem is between two dates; the words stand under both. */
  invalid?: boolean;
  /** The entry form's smaller label and softer outline, so a date matches the amount beside it. */
  compact?: boolean;
  disabled?: boolean;
  testID?: string;
}

/** Local noon: no clock change or time zone can move it to the day before or after. */
const noon = (iso: string) => new Date(`${iso}T12:00:00`);
const todayISO = () => toISODate(new Date());

/** The field itself. On a phone it opens the calendar, on the web it is typed. */
function DateInput({ label, accessibilityLabel = label, value, onChange, emptyLabel, invalid = false, compact = false,
  disabled = false, testID, min, untilToday, open, onOpenChange }: DateInputProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const theme = useTheme();
  const words = dateEntryCopy[useLanguage()];
  const largeText = useLargeTextLayout();
  const [left, setLeft] = useState(false);
  const today = todayISO();

  if (Platform.OS === 'web') {
    const problem = typedDateProblem(value);
    return <TextField
      testID={testID}
      label={label}
      accessibilityLabel={accessibilityLabel}
      value={value}
      onChangeText={(text) => onChange(tidyTypedDate(text))}
      onFocus={() => setLeft(false)}
      onBlur={() => setLeft(true)}
      placeholder="YYYY-MM-DD"
      inputMode="numeric"
      maxFontSizeMultiplier={largeText ? 2 : 1.15}
      selectTextOnFocus
      // A date still being typed is not a mistake yet.
      errorText={problem === 'impossible' ? words.impossible
        : problem === 'unfinished' ? (left || value.length >= 10 ? words.unfinished : undefined)
          : untilToday && value > today ? words.tooLate : undefined}
      invalid={invalid}
      editable={!disabled}
      autoCorrect={false}
      autoCapitalize="none"
      style={styles.typed}
    />;
  }

  const shown = isEnteredDate(value) ? shortDateWithYear(value) : emptyLabel ?? words.choose;
  const toggle = () => {
    if (open) { onOpenChange(false); return; }
    Keyboard.dismiss();
    if (Platform.OS === 'ios') {
      // The iPhone calendar opens with a day already marked and says nothing
      // when that same day is tapped, so the field takes it at once.
      const marked = calendarDay(value, today, min, untilToday ? today : undefined);
      if (marked !== value) onChange(marked);
    }
    onOpenChange(true);
  };
  return <View style={styles.field}>
    <ThemedText type={compact ? 'meta' : 'small'} themeColor={invalid ? 'expense' : compact ? 'textTertiary' : 'textSecondary'}>{label}</ThemedText>
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${accessibilityLabel}: ${shown}`}
      accessibilityHint={words.calendarHint}
      accessibilityState={{ expanded: open, disabled }}
      disabled={disabled}
      onPress={toggle}
      style={[styles.box, disabled && styles.disabled, {
        backgroundColor: theme.backgroundElement,
        borderColor: invalid ? theme.expense : open ? theme.primary : compact ? theme.cardBorderStrong : theme.controlBorder,
      }]}>
      <ThemedText type="small" themeColor={isEnteredDate(value) ? 'text' : 'textTertiary'} style={[styles.value, compact && styles.compactValue]}>{shown}</ThemedText>
      <Icon name="calendar" size={18} color={theme.textSecondary} />
    </Pressable>
  </View>;
}

/** The phone's own calendar: a month under the field on iPhone, the system dialog on Android. */
function DateCalendar({ value, onChange, onClose, min, untilToday }: DateLimits & {
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
}) {
  const language = useLanguage();
  const scheme = useBandScheme();
  const reveal = useRevealInSheet();
  const month = useRef<View>(null);
  const revealed = useRef(false);
  // Android opens its dialog again, back on the first day, when the handler it
  // was given changes. It gets one that never does, and reads the current
  // callbacks from here.
  const callbacks = useRef({ onChange, onClose });
  callbacks.current = { onChange, onClose };
  const report = useCallback((event: { type: string }, picked?: Date) => {
    // Android's dialog has closed itself. The iPhone's month stays: its year
    // and month wheels report every day they pass, and the field closes it.
    if (Platform.OS !== 'ios') callbacks.current.onClose();
    if (event.type === 'set' && picked) callbacks.current.onChange(toISODate(picked));
  }, []);
  const today = todayISO();
  const max = untilToday ? today : undefined;
  const shared = {
    mode: 'date' as const,
    value: noon(calendarDay(value, today, min, max)),
    minimumDate: min ? noon(min) : undefined,
    maximumDate: max ? noon(max) : undefined,
    onChange: report,
  };
  // Each phone gets a style it has. "calendar" is Android's: an iPhone handed
  // that word closes the app.
  if (Platform.OS === 'ios') return <View ref={month} style={styles.calendar} onLayout={(event) => {
    // The month has its size a moment after it appears. It is brought into
    // view once; after that the sheet stays where the person leaves it.
    if (revealed.current || event.nativeEvent.layout.height < 1) return;
    revealed.current = true;
    reveal(month.current);
  }}>
    <DateTimePicker
      {...shared}
      display="inline"
      themeVariant={scheme}
      // Today, once chosen, is white on this colour, and other days are written in it.
      accentColor={DataViz[scheme].ramp[scheme === 'dark' ? 1 : 0]}
      locale={systemCalendarLocale(language)}
    />
  </View>;
  return <DateTimePicker {...shared} display="calendar" />;
}

/** Takes a date away again where a form may go without one. */
function ClearDate({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} style={styles.clear} onPress={onPress}>
    <ThemedText type="small" style={{ color: theme.primary }}>{label}</ThemedText>
  </Pressable>;
}

/**
 * One date. In a row beside another field, give the row `flexWrap: 'wrap'`:
 * the iPhone's month then opens full width under both.
 */
export function DateField({ style, optional = false, ...props }: DateInputProps & {
  /** The field's place in a row. */
  style?: StyleProp<ViewStyle>;
  /** The form can go without a date: one that was chosen can be removed. */
  optional?: boolean;
}) {
  const words = dateEntryCopy[useLanguage()];
  const [opened, setOpen] = useState(false);
  // The iPhone's month always has a day marked. When the form behind it is
  // cleared, the month goes with the date instead of marking one nobody chose.
  const open = opened && !props.disabled && (Platform.OS !== 'ios' || props.value !== '');
  return <>
    <View style={style}>
      <DateInput {...props} emptyLabel={props.emptyLabel ?? (optional ? words.none : undefined)} open={open} onOpenChange={setOpen} />
    </View>
    {open ? <DateCalendar value={props.value} onChange={props.onChange} onClose={() => setOpen(false)}
      min={props.min} untilToday={props.untilToday} /> : null}
    {optional && props.value && !props.disabled
      ? <ClearDate label={words.remove} onPress={() => { setOpen(false); props.onChange(''); }} /> : null}
  </>;
}

type RangeSide = 'from' | 'to';

/**
 * A first and a last day with one calendar between them. Days before the first
 * one cannot be chosen as the last. Moving the first day past the last is said
 * in words, so a whole range can be moved without a dead end.
 */
export function DateRangeFields({ from, to, onChange, labels, emptyLabel, untilToday, clear, testID }: {
  from: string;
  to: string;
  onChange: (side: RangeSide, value: string) => void;
  labels: Record<RangeSide, { label: string; accessibilityLabel: string }>;
  emptyLabel?: string;
  untilToday?: boolean;
  /** Where a range may stay open: takes both dates away once there is one. */
  clear?: { label: string; onPress: () => void };
  /** The two fields are `${testID}-from` and `${testID}-to`. */
  testID: string;
}) {
  const language = useLanguage();
  const largeText = useLargeTextLayout();
  const [open, setOpen] = useState<RangeSide | null>(null);
  const reversed = isEnteredDate(from) && isEnteredDate(to) && from > to;
  const error = reversed ? dateEntryCopy[language].reversed : undefined;
  useAnnouncedError(error);
  const side = (id: RangeSide) => ({
    value: id === 'from' ? from : to,
    onChange: (value: string) => onChange(id, value),
    min: id === 'to' && isEnteredDate(from) ? from : undefined,
    untilToday,
  });
  return <View style={styles.range}>
    <View style={[styles.rangeRow, largeText && styles.rangeRowLarge]}>
      {(['from', 'to'] as const).map((id) => <View key={id} style={!largeText && styles.rangeField}>
        <DateInput {...side(id)} {...labels[id]} testID={`${testID}-${id}`} emptyLabel={emptyLabel} invalid={reversed}
          open={open === id} onOpenChange={(next) => setOpen(next ? id : null)} />
      </View>)}
    </View>
    {open ? <DateCalendar key={open} {...side(open)} onClose={() => setOpen(null)} /> : null}
    {error ? <ThemedText type="meta" themeColor="expense" accessibilityLiveRegion="polite">{error}</ThemedText> : null}
    {clear && (from || to) ? <ClearDate label={clear.label} onPress={() => { setOpen(null); clear.onPress(); }} /> : null}
  </View>;
}

const styles = StyleSheet.create({
  field: { gap: Spacing.two },
  // The frame of a TextField, so a date stands beside one as its equal.
  box: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  disabled: { opacity: 0.6 },
  value: { flex: 1, minWidth: 0, fontSize: 17, lineHeight: 24 },
  compactValue: { fontSize: 16 },
  typed: { fontVariant: ['tabular-nums'], writingDirection: 'ltr', textAlign: 'center' },
  // The iPhone decides its month's size; a full-width line of its own keeps it centred.
  calendar: { width: '100%', alignItems: 'center' },
  range: { gap: Spacing.two },
  rangeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  rangeRowLarge: { flexDirection: 'column', flexWrap: 'nowrap' },
  rangeField: { flexGrow: 1, flexBasis: 146 },
  clear: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
