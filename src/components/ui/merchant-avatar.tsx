import { Image } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { MonogramAvatar } from '@/components/ui/monogram-avatar';
import { Radius } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { applyTogether, artworkSeen, noteArtwork } from '@/lib/logo-artwork';
import { knownMerchantLogo, resolveRemoteMerchantLogo, type RemoteMerchantLogo } from '@/lib/merchant-logo-resolver';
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

/** A picture kept on the phone draws well within this; one still on its way gets the letter meanwhile. */
const LETTER_AFTER_MS = 120;

/**
 * Online logos on every platform, on by default with no switch or consent
 * step. A reviewed brand is matched on device; for a purchase from any other
 * merchant the cleaned name is searched online. Local-only mode turns lookups
 * off. A miss, an error or no network leaves the letter in place.
 *
 * A logo the phone already knows is in the row's first frame. Every row used
 * to start as a letter and swap to its logo a moment later, so a scrolled or
 * searched list showed letters for most of the way.
 */
function MerchantAvatarInner({ title, size = 34, plate = false, lookup = 'on-device', fallback }: MerchantAvatarProps) {
  // False until the store has hydrated, and while local-only mode is on.
  const allowRemote = useOnlineLogosAllowed();
  const known = allowRemote ? knownMerchantLogo(title, lookup) : null;
  const unknown = known === undefined;
  // Keyed by title: a recycled row never shows the previous merchant's logo for a frame.
  const [found, setFound] = useState<{ title: string; logo: RemoteMerchantLogo } | null>(null);

  useEffect(() => {
    if (!allowRemote) setFound(null);
    if (!unknown) return;
    let alive = true;
    // Remote logo enrichment is presentation-only. Defer network work
    // until the JS thread is idle so virtualized rows never compete with
    // scrolling, navigation, or opening a transaction. A row that unmounts
    // aborts, so a lookup for a row already scrolled away is dropped.
    const controller = new AbortController();
    const idle = requestIdleCallback(() => {
      void resolveRemoteMerchantLogo(title, controller.signal, lookup).then(logo => {
        if (logo) applyTogether(() => { if (alive) setFound({ title, logo }); });
      });
    });
    return () => {
      alive = false;
      controller.abort();
      cancelIdleCallback(idle);
    };
  }, [title, allowRemote, lookup, unknown]);

  const letter = fallback ?? <MerchantMonogram title={title} size={size} />;
  const logo = unknown ? (found?.title === title ? found.logo : null) : known;
  if (!logo) return letter;
  return <LogoTile key={logo.id} id={logo.id} uri={logo.logoUrl} fallbackUri={logo.fallbackLogoUrl}
    letter={letter} letterShown={unknown} size={size} plate={plate} />;
}

export const MerchantAvatar = React.memo(MerchantAvatarInner);

function MerchantMonogram({ title, size }: { title: string; size: number }) {
  const ground = useBand('home').glyphGround;
  return <MonogramAvatar name={title} size={size} ground={ground} />;
}

/** One resolved logo in its tile. Exported for the widget previews, which draw the address their snapshot carries. */
export function LogoTile({ id, uri, fallbackUri, letter, letterShown = false, size, plate = false, radius = size >= 40 ? Radius.control : Radius.tile }: {
  plate?: boolean;
  id: string;
  uri: string;
  fallbackUri?: string;
  letter: React.ReactElement;
  /** The row has been showing its letter: keep it until the picture is there. */
  letterShown?: boolean;
  size: number;
  /** Only where the tiles beside it have their own corner. */
  radius?: number;
}) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  // The first artwork, then its fallback (Brandfetch's logo or the site's own icon), then the letter.
  const [{ attempt, show }, setTile] = useState<{ attempt: number; show: 'picture' | 'letter' | 'nothing' }>(() => {
    const before = artworkSeen(uri);
    if (before === 'drew') return { attempt: 0, show: 'picture' };
    // One that failed a moment ago is not asked again by every row that scrolls in, if the other one works.
    if (before === 'failed' && artworkSeen(fallbackUri) === 'drew') return { attempt: 1, show: 'picture' };
    if (before === 'failed' || letterShown) return { attempt: 0, show: 'letter' };
    // A site may only have a 16px favicon: drawn at tile size it would be a blur, so it is measured unseen.
    return { attempt: 0, show: isSiteIconUrl(uri) ? 'nothing' : 'picture' };
  });
  const current = attempt === 0 ? uri : attempt === 1 ? fallbackUri : undefined;
  // The attempts whose picture is there: one that appears by itself needs no update of its row.
  const drawn = useRef<boolean[]>([]);
  const [retried, setRetried] = useState(false);
  useEffect(() => {
    let timer = setTimeout(() => {
      if (drawn.current[attempt]) return;
      applyTogether(() => setTile(now => (drawn.current[attempt] || now.show === 'letter' ? now : { ...now, show: 'letter' })));
      // Image hosts can redirect to HTML and never send a decode event.
      if (attempt === 0 && fallbackUri) {
        timer = setTimeout(() => { if (!drawn.current[attempt]) setTile({ attempt: 1, show: 'letter' }); }, 3000);
      }
    }, LETTER_AFTER_MS);
    return () => clearTimeout(timer);
  }, [attempt, fallbackUri]);
  useEffect(() => {
    if (current || retried) return;
    // Only mounted tiles that exhausted all sources listen for a return
    // from the background. Never poll a missing logo while scrolling.
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      setRetried(true);
      setTile({ attempt: 0, show: 'letter' });
    });
    return () => listener.remove();
  }, [current, retried]);
  // A logo that cannot load (offline, CDN miss) shows the same letter as an unknown merchant.
  if (!current) return letter;
  // Each asks for its own attempt: a stalled first picture may still report after the second took over.
  const failed = () => {
    noteArtwork(current, false);
    drawn.current[attempt] = false;
    setTile(now => (now.attempt === attempt ? { attempt: attempt + 1, show: 'letter' } : now));
  };
  const drew = () => {
    noteArtwork(current, true);
    drawn.current[attempt] = true;
    applyTogether(() => setTile(now => (now.attempt === attempt && now.show !== 'picture' ? { attempt, show: 'picture' } : now)));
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
        !plate && show === 'picture' && dark ? { borderWidth: StyleSheet.hairlineWidth, borderColor: theme.cardBorder } : null,
      ]}>
      {/* Resolution supplies a URL, not decoded artwork. A picture that takes
          longer than a moment has the letter in its place meanwhile. */}
      {show === 'letter' && <View style={StyleSheet.absoluteFill}>{letter}</View>}
      {/* Covered and uncovered by a view of its own: on iPhone the image view
          starts its download over at any change to it, and also when the view
          around it is merged into the tile and taken out again. */}
      <View collapsable={false} style={{ opacity: show === 'picture' ? 1 : 0 }}>
        <Image
          key={current}
          // Hotlinked from Brandfetch's CDN (with the Referer its terms require), a
          // reviewed brand's fixed App Store icon, or the brand site's own icon.
          source={logoImageSource(current, size)}
          contentFit="contain"
          // The decoded picture is there when its row scrolls back in or a search
          // rebuilds the list. The image library bounds this memory itself (on
          // Android about two screens of pixels, some 20 MB).
          cachePolicy="memory-disk"
          // Android otherwise reports the downsampled bitmap's width, and the
          // size check below must see the site icon's own pixels.
          allowDownscaling={!isSiteIconUrl(current)}
          recyclingKey={`${id}:${attempt}`}
          transition={0}
          accessible={false}
          onLoad={event => {
            const source = event?.source;
            const minimum = isSiteIconUrl(current) ? MIN_SITE_ICON_PIXELS : 2;
            if (source && (source.width < minimum || source.height < minimum)) failed();
            else drew();
          }}
          onError={failed}
          style={plate ? { width: Math.round(size * 0.78), height: Math.round(size * 0.78) } : { width: size, height: size }}
        />
      </View>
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
