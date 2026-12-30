import { SpringPressable } from '@/components/ui/spring-pressable';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { storyColors } from '@/components/recap/story-art';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import type { BandPalette } from '@/constants/theme';
import { useLanguage } from '@/hooks/use-language';
import { monthLabel } from '@/lib/format';
import { recapWords } from '@/lib/recap-copy';
import type { RecapDescriptor } from '@/lib/recap';

export function StoryTicket({ descriptor, band, onPress }: {
  descriptor: RecapDescriptor;
  band: BandPalette;
  onPress: () => void;
}) {
  const w = recapWords(useLanguage());
  const annual = descriptor.kind === 'year';
  const label = annual ? w.yearStory(descriptor.label, !!descriptor.through) : descriptor.label;
  return <SpringPressable animatedFeedback tapHaptic scaleTo={0.96} opacityTo={0.78} testID={annual ? 'home-year-story' : 'home-month-story'} accessibilityRole="button"
    accessibilityLabel={`${w.viewStory}, ${label}`} onPress={onPress}
    style={[styles.ticket, { backgroundColor: band.card }]}>
    <View style={[styles.play, { backgroundColor: annual ? storyColors.sun : storyColors.lilac }]}>
      <Icon name="play" color={storyColors.ink} size={19} />
    </View>
    <ThemedText type="smallBold" style={[styles.title, { color: band.text }]}>
      {annual ? label : monthLabel(descriptor.key, true)}
    </ThemedText>
  </SpringPressable>;
}

const styles = StyleSheet.create({
  ticket: { flexGrow: 1, flexShrink: 1, flexBasis: '45%', minWidth: 0, minHeight: 48, padding: 8,
    flexDirection: 'row', gap: 7, justifyContent: 'center', alignItems: 'center', borderRadius: 16 },
  play: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 13 },
  title: { fontSize: 14, lineHeight: 19, flexShrink: 1 },
});
