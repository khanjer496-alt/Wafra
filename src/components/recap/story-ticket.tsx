import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { MonthCalendar, YearCoin, storyColors } from '@/components/recap/story-art';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { Fonts } from '@/constants/theme';
import { useLanguage } from '@/hooks/use-language';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { recapWords } from '@/lib/recap-copy';
import type { RecapDescriptor } from '@/lib/recap';

export function StoryTicket({ descriptor, onPress }: {
  descriptor: RecapDescriptor;
  onPress: () => void;
}) {
  const w = recapWords(useLanguage());
  const large = useLargeTextLayout();
  const annual = descriptor.kind === 'year';
  const label = annual ? w.yearStory(descriptor.label, !!descriptor.through) : descriptor.label;
  const Artwork = annual ? YearCoin : MonthCalendar;
  return <Pressable testID={annual ? "home-year-story" : "home-month-story"} accessibilityRole="button" accessibilityLabel={label}
    accessibilityHint={w.viewStory} onPress={onPress}
    style={({ pressed }) => [styles.ticket, { backgroundColor: annual ? storyColors.sun : storyColors.lilac, opacity: pressed ? 0.8 : 1 }]}>
    {!large && <Artwork width={annual ? 88 : 66} />}
    <View style={styles.copy}>
      <ThemedText type="heading" style={styles.title}>{label}</ThemedText>
      <ThemedText type="small" style={styles.action}>{w.viewStory}</ThemedText>
    </View>
    <Icon name="play" color={storyColors.ink} size={32} />
  </Pressable>;
}

const styles = StyleSheet.create({
  ticket: { paddingVertical: 12, paddingStart: 12, paddingEnd: 16,
    flexDirection: 'row', gap: 10, alignItems: 'center', borderRadius: 22 },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  title: { fontFamily: Fonts.sansSemi, color: storyColors.ink, fontSize: 21, lineHeight: 24, letterSpacing: -0.7 },
  action: { color: storyColors.ink },
});
