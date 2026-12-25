import React, { type ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import { EButton } from '@/components/ui/band/e-button';
import { Spacing, type BandPalette } from '@/constants/theme';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';

type PairButton = Omit<ComponentProps<typeof EButton>, 'palette' | 'variant' | 'color' | 'size' | 'style'>;

/**
 * An action and the way out of it, in the app's one order. On one line the way
 * out is quiet at the start and the action fills the end. When they cannot
 * share a line (long labels, the accessibility text sizes) the action's line
 * comes first and the way out stands under it. Arabic mirrors the line.
 */
export function ActionPair({ palette, action, wayOut }: {
  palette: BandPalette;
  /** `destructive` fills it with the red of a loss: delete, remove, replace. */
  action: PairButton & { destructive?: boolean };
  /** Cancel, or what stays as it is ("Keep my data"). */
  wayOut: PairButton;
}) {
  const large = useLargeTextLayout();
  const { destructive, ...press } = action;
  return (
    <View style={[styles.pair, large && styles.stacked]}>
      <EButton {...press} palette={palette} style={!large && styles.action}
        color={destructive && !press.disabled ? { fill: palette.statusOver, text: palette.onFill } : undefined} />
      <EButton {...wayOut} palette={palette} variant="quiet" style={!large && styles.wayOut} />
    </View>
  );
}

const styles = StyleSheet.create({
  // Reversed, with the action first in the source: a wrapped line puts the action on top.
  pair: { flexDirection: 'row-reverse', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  stacked: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'stretch' },
  action: { flexGrow: 2, flexShrink: 1, flexBasis: 'auto', alignSelf: 'auto', maxWidth: '100%' },
  wayOut: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', alignSelf: 'auto', maxWidth: '100%', paddingHorizontal: Spacing.three },
});
