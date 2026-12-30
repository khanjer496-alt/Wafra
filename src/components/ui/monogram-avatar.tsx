import React from 'react';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Fonts, Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Decorative identity only: the adjacent row supplies the accessible name. */
export function MonogramAvatar({ name, size = 36, ground, color }: {
  name: string; size?: number; ground?: string; color?: string;
}) {
  const theme = useTheme();
  // Skip invisible format characters and emoji; retain marks on the first letter.
  const initial = name.match(/[\p{L}\p{N}]\p{M}*/u)?.[0].toUpperCase() ?? '—';
  return <View testID="monogram-avatar" accessible={false} accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants" pointerEvents="none"
    style={{ width: size, height: size, borderRadius: size >= 40 ? Radius.control : Radius.tile,
      alignItems: 'center', justifyContent: 'center', backgroundColor: ground ?? theme.primarySoft }}>
    <ThemedText inControl allowFontScaling={false} style={{ color: color ?? theme.text, fontFamily: Fonts.sansSemi,
      fontSize: Math.round(size * 0.46), lineHeight: Math.round(size * 0.65), fontWeight: '700' }}>{initial}</ThemedText>
  </View>;
}
