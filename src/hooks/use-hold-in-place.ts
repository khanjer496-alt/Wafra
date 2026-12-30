import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { Platform, type ScrollView, type View } from 'react-native';

type Measured = { measureInWindow?: View['measureInWindow'] } | null | undefined;
/** React Native has it; its TypeScript types leave it out. */
type WithContent = { getInnerViewRef?: () => Measured };

/** Where it is on screen. The new architecture answers at once, with the layout of the last commit. */
function placeOf(view: Measured): { top: number; height: number } | null {
  let place: { top: number; height: number } | null = null;
  view?.measureInWindow?.((_x, top, _width, height) => { place = { top, height }; });
  return place;
}

/**
 * Keeps a view where it is on screen when what lies above it in a scroll view
 * grows or shrinks. Call `hold` just before the change that `key` announces;
 * once the new layout is committed, the page is scrolled by the difference.
 *
 * Browsers do this themselves (and answer the measurement too late to use).
 */
export function useHoldInPlace(scroll: RefObject<ScrollView | null> | undefined, key: string) {
  const anchor = useRef<View>(null);
  const held = useRef<{ depth: number; length: number } | null>(null);
  /** How far down the page's content the view lies: the same wherever the page is scrolled to. */
  const measure = useCallback(() => {
    const view = placeOf(anchor.current);
    const content = placeOf((scroll?.current as WithContent | null | undefined)?.getInnerViewRef?.());
    return view && content ? { depth: view.top - content.top, length: content.height, contentTop: content.top } : null;
  }, [scroll]);
  const hold = useCallback(() => {
    if (Platform.OS !== 'web') held.current = measure();
  }, [measure]);
  useLayoutEffect(() => {
    const before = held.current;
    held.current = null;
    if (!before) return;
    const now = measure();
    const frame = placeOf(scroll?.current?.getNativeScrollRef?.());
    if (!now || !frame) return;
    const moved = now.depth - before.depth;
    if (Math.abs(moved) < 1) return;
    // From where the page is now: it may have been scrolled since `hold`.
    const y = Math.max(0, frame.top - now.contentTop + moved);
    const keep = () => scroll?.current?.scrollTo({ y, animated: false });
    keep();
    // Android runs that before the new layout is in place, so it stops at the
    // old page's end. Only when it would have: once more when the taller page
    // is there. The first frame can come before the layout is even queued.
    if (Platform.OS === 'android' && y > before.length - frame.height) {
      requestAnimationFrame(() => requestAnimationFrame(keep));
    }
  }, [key, measure, scroll]);
  return { anchor, hold };
}
