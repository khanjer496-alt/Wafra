import { useWindowDimensions } from 'react-native';

/**
 * Layout breakpoint for the platform accessibility text-size categories.
 * `room` is the width the row needs, in points at the usual text size: a row
 * that holds a logo, a name and an amount runs out sooner than most.
 */
export function useLargeTextLayout(room = 260): boolean {
  const { fontScale, width } = useWindowDimensions();
  return fontScale >= 1.6 || width / Math.max(fontScale, 1) < room;
}
