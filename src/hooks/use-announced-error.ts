import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Speaks a form's error, or a question that appears away from what was tapped,
 * on iPhone when it appears, after whatever VoiceOver is saying. Android and
 * the web read it from the text's live region; iPhone has none, so without this
 * a refused field is silent there.
 */
export function useAnnouncedError(message: string | undefined): void {
  useEffect(() => {
    if (message && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });
    }
  }, [message]);
}
