import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { MonogramAvatar } from '@/components/ui/monogram-avatar';
import { BandPalettes, Radius } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { resolveBankLogo, type ResolvedBankLogo } from '@/lib/bank-logo-resolver';
import type { Account } from '@/lib/types';
import { useOnlineLogosAllowed } from '@/lib/store';
import { isSiteIconUrl, logoImageSource, MIN_SITE_ICON_PIXELS } from '@/lib/verified-logo-identities';

function BankAvatarInner({ account, size = 36 }: { account: Account; size?: number }) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  // On by default on every platform; false until hydration and in local-only mode.
  const allowRemote = useOnlineLogosAllowed();
  const [resolved, setResolved] = useState<{ bank: string; logo: ResolvedBankLogo } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loadedLogo, setLoadedLogo] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setResolved(null);
    setAttempt(0);
    setLoadedLogo(null);
    const bank = account.bankName;
    if (!allowRemote || !bank) return () => { alive = false; };
    // Wallet can render many discovered accounts at once. Artwork is optional;
    // defer its cache/network work until interaction has a chance to paint.
    // A tile that unmounts aborts, so its search is cancelled.
    const controller = new AbortController();
    const idle = requestIdleCallback(() => {
      void resolveBankLogo(bank, controller.signal).then(logo => {
        if (alive && logo) setResolved({ bank, logo });
      });
    });
    return () => {
      alive = false;
      controller.abort();
      cancelIdleCallback(idle);
    };
  }, [account.bankName, allowRemote]);

  // A card's tile wears the Accounts slate, never the expense red: a pink
  // tile beside every credit card read as an error on each of them.
  const card = account.kind === 'card' || account.cardType !== undefined;
  const slate = BandPalettes[dark ? 'dark' : 'light'].accounts;
  const letter = <MonogramAvatar name={account.bankName || account.name} size={size}
    ground={card ? slate.glyphGround : theme.primarySoft} color={card ? slate.tint : theme.primary} />;

  const logo = allowRemote && resolved?.bank === account.bankName ? resolved?.logo : undefined;
  useEffect(() => {
    if (!logo?.fallbackLogoUrl || attempt !== 0 || loadedLogo === `${logo.id}:0`) return;
    const timer = setTimeout(() => setAttempt(1), 3000);
    return () => clearTimeout(timer);
  }, [logo, attempt, loadedLogo]);
  if (!logo) return letter;
  const uri = attempt === 0 ? logo.logoUrl : attempt === 1 ? logo.fallbackLogoUrl : undefined;
  if (!uri) return letter;

  const logoIdentity = `${logo.id}:${attempt}`;
  const imageReady = loadedLogo === logoIdentity;
  const radius = size >= 40 ? Radius.control : Radius.tile;
  return <View
    pointerEvents="none"
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    testID={`bank-logo-${logo.domain.replace(/[^a-z0-9.-]/gi, '-')}`}
    // Loaded artwork sits on the surface itself: no white or brand tile behind
    // it. Artwork that carries its own square ground is clipped to the same
    // radius as every avatar. Only in dark mode does a hairline edge keep a
    // dark mark readable; light mode shows the artwork alone.
    style={[styles.tile, { width: size, height: size, borderRadius: radius, overflow: 'hidden' },
      imageReady && dark ? { borderWidth: StyleSheet.hairlineWidth, borderColor: theme.cardBorder } : null]}>
    {/* Resolution supplies a URL, not decoded artwork. Keep the letter
        visible while artwork loads instead of showing an empty tile. */}
    {!imageReady && letter}
    <Image
      key={logoIdentity}
      // Hotlinked from Brandfetch's CDN (with the Referer its terms require) or a brand's fixed App Store icon.
      source={logoImageSource(uri, size)}
      allowDownscaling={!isSiteIconUrl(uri)}
      contentFit="contain"
      cachePolicy={Platform.OS === 'android' ? 'disk' : 'memory-disk'}
      recyclingKey={logoIdentity}
      transition={0}
      accessible={false}
      onLoad={event => {
        const minimum = isSiteIconUrl(uri) ? MIN_SITE_ICON_PIXELS : 2;
        if (event?.source && (event.source.width < minimum || event.source.height < minimum)) setAttempt(attempt + 1);
        else setLoadedLogo(logoIdentity);
      }}
      onError={() => setAttempt(attempt + 1)}
      style={{ position: 'absolute', top: 0, start: 0, width: size, height: size, opacity: imageReady ? 1 : 0 }}
    />
  </View>;
}

export const BankAvatar = React.memo(BankAvatarInner);

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
