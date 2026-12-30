import { useNavigation } from '@react-navigation/native';
import { useEffect, type RefObject } from 'react';
import { Platform } from 'react-native';

import type { CoverTransitionNavigation } from '@/components/freeze-when-covered';

/** A push whose end is never reported still gets its keyboard. The web has no push to wait for. */
const LATEST_MS = Platform.OS === 'web' ? 0 : 900;

/**
 * Gives a field the keyboard once its page has finished arriving.
 *
 * Asked for during the push, the keyboard rises half way through the slide, and
 * on Android the field can be left focused with no keyboard at all. Once only:
 * the same event is sent again when the person comes back from a page opened
 * over this one, and the keyboard must not jump up then.
 */
export function useFocusOnArrival(field: RefObject<{ focus: () => void } | null>, wanted: boolean): void {
  const navigation = useNavigation<CoverTransitionNavigation>();
  useEffect(() => {
    if (!wanted) return undefined;
    let done = false;
    const focus = () => {
      if (done) return;
      done = true;
      field.current?.focus();
    };
    const stop = navigation.addListener('transitionEnd', (event) => { if (!event.data.closing) focus(); });
    const latest = setTimeout(focus, LATEST_MS);
    return () => {
      stop();
      clearTimeout(latest);
    };
  }, [field, navigation, wanted]);
}
