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
import { logoImageSource } from '@/lib/verified-logo-identities';

function BankAvatarInner({ account, size = 36 }: { account: Account; size?: number }) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  // On by default on every platform; false until hydration and in local-only mode.
  const allowRemote = useOnlineLogosAllowed();
  const [logo, setLogo] = useState<ResolvedBankLogo | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadedLogo, setLoadedLogo] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLogo(null);
    setFailed(false);
    setLoadedLogo(null);
    if (!allowRemote || !account.bankName) return () => { alive = false; };
    // Wallet can render many discovered accounts at once. Artwork is optional;
    // defer its cache/network work until interaction has a chance to paint.
    const idle = requestIdleCallback(() => {
      void resolveBankLogo(account.bankName).then(value => {
        if (alive) setLogo(value);
      });
    });
    return () => {
      alive = false;
      cancelIdleCallback(idle);
    };
  }, [account.bankName, allowRemote]);

  // A card's tile wears the Accounts slate, never the expense red: a pink
  // tile beside every credit card read as an error on each of them.
  const card = account.kind === 'card' || account.cardType !== undefined;
  const slate = BandPalettes[dark ? 'dark' : 'light'].accounts;
  const letter = <MonogramAvatar name={account.bankName || account.name} size={size}
    ground={card ? slate.glyphGround : theme.primarySoft} color={card ? slate.tint : theme.primary} />;

  if (!allowRemote || !logo || failed) return letter;

  const logoIdentity = `${account.bankName}:${logo.id}:${logo.logoUrl}`;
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
      source={logoImageSource(logo.logoUrl)}
      contentFit="contain"
      cachePolicy={Platform.OS === 'android' ? 'disk' : 'memory-disk'}
      recyclingKey={logo.id}
      transition={0}
      accessible={false}
      onLoad={() => setLoadedLogo(logoIdentity)}
      onError={() => setFailed(true)}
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
