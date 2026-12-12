import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { SpringPressable } from '@/components/ui/spring-pressable';
import { Radius, Spacing } from '@/constants/theme';
import { useLanguage } from '@/hooks/use-language';
import { useTheme } from '@/hooks/use-theme';
import { tapped } from '@/lib/haptics';
import { tf } from '@/lib/i18n';
import { periodLabel } from '@/lib/period';
import { usePeriod } from '@/lib/period-context';

/**
 * The reporting period, as a chip.
 *
 * Every screen reports on the same period, so it belongs in the same place on
 * each of them — top left, one tap from the picker — rather than as a chevron
 * navigator that only existed on Insights.
 */
export function PeriodPill({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  const language = useLanguage();
  const { period } = usePeriod();

  return (
    <SpringPressable
      onPress={() => {
        tapped();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={tf('reportingPeriod', { period: periodLabel(period) }, language)}
      style={[
        styles.pill,
        {
          backgroundColor: theme.backgroundElement,
          borderColor: theme.controlBorder,
        },
      ]}>
      <ThemedText type="meta" themeColor="textSecondary" style={styles.label}>
        {periodLabel(period)}
      </ThemedText>
      <Icon name="chevron-down" size={12} color={theme.textTertiary} />
    </SpringPressable>
  );
}

const styles = StyleSheet.create({
  label: { flexShrink: 1 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.full,
    paddingStart: 12,
    paddingEnd: 11,
    paddingVertical: 6,
    minHeight: 44,
  },
});
