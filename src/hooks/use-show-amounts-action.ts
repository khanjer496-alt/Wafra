import type { BandAction } from '@/components/ui/band-scaffold';
import { useLanguage } from '@/hooks/use-language';
import { useAmountsHidden } from '@/hooks/use-money-format';
import { setAmountsHidden } from '@/lib/amount-privacy';
import { homeCopy } from '@/lib/home-copy';

/**
 * While amounts are hidden, every tab's nav row carries the way back: Home's
 * eye is a tab away, and a tab of dots with nothing to tap reads as broken.
 * Empty while amounts are shown.
 */
export function useShowAmountsAction(): readonly BandAction[] {
  const words = homeCopy(useLanguage());
  return useAmountsHidden() ? [{
    icon: 'eye-off', label: words.showAmounts, testID: 'show-amounts', onPress: () => { void setAmountsHidden(false); },
  }] : [];
}
