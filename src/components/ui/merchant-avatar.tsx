import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';

import { MonogramAvatar } from '@/components/ui/monogram-avatar';
import { Radius } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { resolveRemoteMerchantLogo, type RemoteMerchantLogo } from '@/lib/merchant-logo-resolver';
import type { MerchantLogoLookup } from '@/lib/merchant-logo-scope';
import type { CategoryId } from '@/lib/types';
import { isSiteIconUrl, logoImageSource, MIN_SITE_ICON_PIXELS } from '@/lib/verified-logo-identities';
import { useOnlineLogosAllowed } from '@/lib/store';

interface MerchantAvatarProps {
  title: string;
  category: CategoryId;
  size?: number;
  /** A story poster uses the merchant's initial when artwork is unavailable. */
  fallback?: React.ReactElement;
  /**
   * Set on a dark band (the Spending band, Home's ink, a recap card): artwork
   * sits on a light plate, so a black logo (Apple, Zara, Uber) is not drawn
   * black on near-black.
   */
  plate?: boolean;
  /**
   * 'search' only from merchantLogoScope, billLogoScope or subscriptionLogoScope
   * (or an aggregate carrying their answer): spending at a merchant. Left out,
   * the logo comes from the reviewed on-device catalogue only.
   */
  lookup?: MerchantLogoLookup;
}

/** The light plate under artwork on a dark band, in both schemes. */
const LOGO_PLATE = '#F7F4EE';

/**
 * Online logos on every platform, on by default with no switch or consent
 * step. A reviewed brand is matched on device; for a purchase from any other
 * merchant the cleaned name is searched online. Local-only mode turns lookups
 * off. A miss, an error or no network leaves the letter in place.
 */
function MerchantAvatarInner({ title, size = 34, plate = false, lookup = 'on-device', fallback }: MerchantAvatarProps) {
  // False until the store has hydrated, and while local-only mode is on.
  const allowRemote = useOnlineLogosAllowed();
  // Keyed by title: a recycled row never shows the previous merchant's logo for a frame.
  const [remote, setRemote] = useState<{ title: string; logo: RemoteMerchantLogo } | null>(null);

  useEffect(() => {
    let alive = true;
    setRemote(null);
    if (!allowRemote) return () => { alive = false; };
    // Remote logo enrichment is presentation-only. Defer cache/network work
    // until the JS thread is idle so virtualized rows never compete with
    // scrolling, navigation, or opening a transaction. A row that unmounts
    // aborts, so a lookup for a row already scrolled away is dropped.
    const controller = new AbortController();
    const idle = requestIdleCallback(() => {
      void resolveRemoteMerchantLogo(title, controller.signal, lookup).then(value => {
        if (alive) setRemote(value ? { title, logo: value } : null);
      });
    });
    return () => {
      alive = false;
      controller.abort();
      cancelIdleCallback(idle);
    };
  }, [title, allowRemote, lookup]);

  const letter = fallback ?? <MerchantMonogram title={title} size={size} />;
  if (allowRemote && remote?.title === title) {
    return <LogoTile key={remote.logo.id} id={remote.logo.id} uri={remote.logo.logoUrl} fallbackUri={remote.logo.fallbackLogoUrl}
      letter={letter} size={size} plate={plate} />;
  }
  return letter;
}

export const MerchantAvatar = React.memo(MerchantAvatarInner);

function MerchantMonogram({ title, size }: { title: string; size: number }) {
  const ground = useBand('home').glyphGround;
  return <MonogramAvatar name={title} size={size} ground={ground} />;
}

/** One resolved logo in its tile. Exported for the widget previews, which draw the address their snapshot carries. */
export function LogoTile({ id, uri, fallbackUri, letter, size, plate = false, radius = size >= 40 ? Radius.control : Radius.tile }: {
  plate?: boolean;
  id: string;
  uri: string;
  fallbackUri?: string;
  letter: React.ReactElement;
  size: number;
  /** Only where the tiles beside it have their own corner. */
  radius?: number;
}) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  // The first artwork, then its fallback (Brandfetch's logo or the site's own icon), then the letter.
  const [attempt, setAttempt] = useState(0);
  const [loadedAttempt, setLoadedAttempt] = useState(-1);
  const loaded = loadedAttempt === attempt;
  const [retried, setRetried] = useState(false);
  const current = attempt === 0 ? uri : attempt === 1 ? fallbackUri : undefined;
  useEffect(() => {
    // Image hosts can redirect to HTML and never send a decode event.
    if (loaded || attempt !== 0 || !fallbackUri) return;
    const timer = setTimeout(() => setAttempt(1), 3000);
    return () => clearTimeout(timer);
  }, [attempt, fallbackUri, loaded]);
  useEffect(() => {
    if (current || retried) return;
    // Only mounted tiles that exhausted all sources listen for a return
    // from the background. Never poll a missing logo while scrolling.
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      setRetried(true);
      setLoadedAttempt(-1);
      setAttempt(0);
    });
    return () => listener.remove();
  }, [current, retried]);
  // A logo that cannot load (offline, CDN miss) shows the same letter as an unknown merchant.
  if (!current) return letter;
  const next = () => {
    setLoadedAttempt(-1);
    setAttempt(attempt + 1);
  };

  return (
    <View
      testID={`merchant-logo-${id.replace(/[^a-z0-9:-]/gi, '-')}`}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.tile,
        { width: size, height: size, borderRadius: radius },
        plate && { backgroundColor: LOGO_PLATE },
        // Off the plate, a hairline edge keeps a dark mark readable in dark mode, as on bank tiles.
        !plate && loaded && dark ? { borderWidth: StyleSheet.hairlineWidth, borderColor: theme.cardBorder } : null,
      ]}>
      {/* Resolution supplies a URL, not decoded artwork. Keep the letter
          visible while the image loads instead of showing an empty tile. */}
      {!loaded && <View style={StyleSheet.absoluteFill}>{letter}</View>}
      <Image
        key={current}
        // Hotlinked from Brandfetch's CDN (with the Referer its terms require), a
        // reviewed brand's fixed App Store icon, or the brand site's own icon.
        source={logoImageSource(current, size)}
        contentFit="contain"
        // Remote logos are decorative and can have very high cardinality on a
        // long ledger. On Android keep the durable disk cache but do not grow
        // Expo Image's process-wide decoded-image memory cache as the user
        // scrolls through new merchants.
        cachePolicy={Platform.OS === 'android' ? 'disk' : 'memory-disk'}
        // Android otherwise reports the downsampled bitmap's width, and the
        // size check below must see the site icon's own pixels.
        allowDownscaling={!isSiteIconUrl(current)}
        recyclingKey={`${id}:${attempt}`}
        transition={0}
        accessible={false}
        // A site may only have a 16px favicon: drawn at tile size it would be a blur.
        onLoad={event => {
          const source = event?.source;
          const minimum = isSiteIconUrl(current) ? MIN_SITE_ICON_PIXELS : 2;
          if (source && (source.width < minimum || source.height < minimum)) next();
          else setLoadedAttempt(attempt);
        }}
        onError={next}
        style={[
          plate ? { width: Math.round(size * 0.78), height: Math.round(size * 0.78) } : { width: size, height: size },
          { opacity: loaded ? 1 : 0 },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
