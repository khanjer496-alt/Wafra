import { createContext, useCallback, useContext, type RefObject } from 'react';
import type { ScrollView, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';

type Measured = { measureInWindow?: View['measureInWindow'] } | null | undefined;
/** React Native has it; its TypeScript types leave it out. */
type WithContent = { getInnerViewRef?: () => Measured };

/** The scroll view of the sheet around a control, given by BottomSheet; null outside one. */
export const SheetScroll = createContext<RefObject<ScrollView | null> | null>(null);

/** Where it is on screen. The new architecture answers at once, with the layout of the last commit. */
function placeOf(view: Measured): { top: number; bottom: number } | null {
  let place: { top: number; bottom: number } | null = null;
  view?.measureInWindow?.((_x, top, _width, height) => { place = { top, bottom: top + height }; });
  return place;
}

/**
 * Scrolls a sheet just far enough to show what has opened below its edge, such
 * as the month under a date at the end of a long sheet. In view already, or
 * outside a sheet, it does nothing.
 */
export function useRevealInSheet(): (view: View | null) => void {
  const sheet = useContext(SheetScroll);
  const reducedMotion = useReducedMotion();
  return useCallback((view: View | null) => {
    const scroll = sheet?.current;
    const frame = placeOf(scroll?.getNativeScrollRef?.());
    const content = placeOf((scroll as WithContent | null | undefined)?.getInnerViewRef?.());
    const opened = placeOf(view);
    if (!scroll || !frame || !content || !opened) return;
    const hidden = opened.bottom + Spacing.two - frame.bottom;
    if (hidden > 0) scroll.scrollTo({ y: frame.top - content.top + hidden, animated: !reducedMotion });
  }, [reducedMotion, sheet]);
}
