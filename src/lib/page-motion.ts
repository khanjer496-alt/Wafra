/**
 * How a pushed page arrives, for every page that does not choose its own way.
 *
 * Android only: a page with no choice gets the system's zoom or fade there,
 * which looked like a different app beside pages that slide. An iPhone's own
 * push is already the same everywhere, so nothing is chosen for it.
 *
 * The slide starts from the side the language reads towards. Android's slides
 * do not mirror themselves, so Arabic asks for the other one. With reduced
 * motion the page is simply there.
 */
export function pageAnimation({ os, rightToLeft, reducedMotion }: {
  os: string;
  rightToLeft: boolean;
  reducedMotion: boolean;
}): 'slide_from_right' | 'slide_from_left' | 'none' | undefined {
  if (os !== 'android') return undefined;
  if (reducedMotion) return 'none';
  return rightToLeft ? 'slide_from_left' : 'slide_from_right';
}
