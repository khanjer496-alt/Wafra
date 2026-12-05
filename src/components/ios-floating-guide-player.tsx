import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';

import type { getIosSetupVideo } from '@/lib/ios-setup-video';

export interface IosFloatingGuideHandle {
  /**
   * Plays the guide and asks iOS to float it (Picture in Picture). Resolves
   * true once iOS reports it is floating, false when this iPhone or this
   * binary cannot float a video or iOS does not answer in time. Never
   * rejects: opening Shortcuts must not depend on it.
   */
  start(): Promise<boolean>;
  /** Takes the video off the screen: ends Picture in Picture and pauses. */
  stop(): void;
}

export interface IosFloatingGuidePlayerProps {
  video: ReturnType<typeof getIosSetupVideo>;
  /** Filled while mounted. A plain prop, so the setup screen needs no ref forwarding. */
  handle: { current: IosFloatingGuideHandle | null };
  accessibilityLabel: string;
}

/** iOS only floats a video that is already playing; do not wait longer than this for it. */
const PLAYING_TIMEOUT_MS = 1500;
/** How long iOS gets to report that the video is floating before Shortcuts opens without it. */
const FLOATING_TIMEOUT_MS = 1500;

type GuidePlayer = ReturnType<typeof useVideoPlayer>;

const untilPlaying = (player: GuidePlayer): Promise<void> => new Promise((resolve) => {
  if (player.playing) { resolve(); return; }
  let settled = false;
  const finish = () => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    subscription.remove();
    resolve();
  };
  const subscription = player.addListener('playingChange', (event) => { if (event.isPlaying) finish(); });
  const timer = setTimeout(finish, PLAYING_TIMEOUT_MS);
});

/**
 * The Message-automation recording as a small inline video that iOS can float
 * over the Shortcuts app, so the steps are in view while they are being done
 * instead of remembered. Loaded only behind the optional-native-module guard
 * in ios-setup-video-card.
 *
 * Muted and mixed with other audio: the captions carry the words and nothing
 * the owner is listening to is interrupted. It loops because the steps take
 * longer than one pass. Watching proves nothing about setup.
 */
export function IosFloatingGuidePlayer({ video, handle, accessibilityLabel }: IosFloatingGuidePlayerProps) {
  const view = useRef<VideoView>(null);
  const player = useVideoPlayer(video.recording?.source ?? null, (instance) => {
    instance.loop = true;
    instance.muted = true;
    instance.staysActiveInBackground = false;
    instance.allowsExternalPlayback = false;
    instance.audioMixingMode = 'mixWithOthers';
  });
  // Set while start() waits for iOS to report the video is floating.
  const floated = useRef<((started: boolean) => void) | null>(null);
  useEffect(() => {
    const pause = () => {
      // useVideoPlayer releases the player on unmount; a late pause may find it gone.
      try { player.pause(); } catch { /* already released */ }
    };
    const stop = () => {
      floated.current?.(false);
      // Not floating, or the view is already gone: nothing to stop.
      try { void view.current?.stopPictureInPicture().catch(() => undefined); } catch { /* already released */ }
      pause();
    };
    handle.current = {
      async start() {
        try {
          const target = view.current;
          if (!target) return false;
          player.currentTime = 0;
          player.play();
          await untilPlaying(player);
          // The request returning is not the video floating: iOS pauses a
          // player that is not yet floating when the app leaves the screen.
          // Wait for iOS to say it started, or give up and say so.
          const started = new Promise<boolean>((resolve) => {
            const timer = setTimeout(() => finish(false), FLOATING_TIMEOUT_MS);
            const finish = (value: boolean) => {
              if (floated.current !== finish) return;
              floated.current = null;
              clearTimeout(timer);
              resolve(value);
            };
            floated.current = finish;
          });
          // Throws where Picture in Picture is unsupported or the binary was
          // built without it.
          await target.startPictureInPicture();
          if (await started) return true;
          pause();
          return false;
        } catch {
          floated.current?.(false);
          pause();
          return false;
        }
      },
      stop,
    };
    return () => {
      handle.current = null;
      stop();
    };
  }, [handle, player]);
  const aspectRatio = video.recording ? video.recording.width / video.recording.height : 9 / 19.5;
  return (
    <View style={styles.frame} accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
      <VideoView ref={view} player={player} style={[styles.video, { aspectRatio }]} contentFit="contain"
        nativeControls={false} allowsPictureInPicture
        onPictureInPictureStart={() => floated.current?.(true)}
        // Closed with its own button, or stopped when Wafra is opened again.
        onPictureInPictureStop={() => { try { player.pause(); } catch { /* already released */ } }} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { height: 112, borderRadius: 8, overflow: 'hidden' },
  video: { height: 112 },
});
