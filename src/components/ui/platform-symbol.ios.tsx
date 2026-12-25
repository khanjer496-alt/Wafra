import { SymbolView } from 'expo-symbols';

import type { PlatformSymbolProps } from '@/components/ui/platform-symbol.types';

/**
 * iOS upgrades the same semantic glyph to its native SF Symbol. The glyph is
 * decoration. A button without a label of its own is read from what it holds,
 * and React Native then adds the symbol's system name ("plain text document,
 * Bills, Forward"): hiding the element does not stop that, a blank label does.
 */
export function PlatformSymbol({ name, fallback: _fallback, ...props }: PlatformSymbolProps) {
  return <SymbolView name={name} {...props} accessible={false} accessibilityElementsHidden
    accessibilityLabel=" " importantForAccessibility="no-hide-descendants" />;
}
