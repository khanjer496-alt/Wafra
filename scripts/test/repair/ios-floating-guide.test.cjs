'use strict';
// The floating guide for the iOS 26 Message automation: the recording is
// started and handed to Picture in Picture just before Shortcuts opens, so the
// steps are in view while they are done. These tests run the shipped
// component code against stubbed native video; they do not prove iOS floats
// the video on a device (docs/ios-shortcut-spec.md lists that as unverified).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');
const jsx = (type, props) => ({ type, props: props ?? {} });
const walk = (node, out = []) => {
  if (Array.isArray(node)) node.forEach(child => walk(child, out));
  else if (node && typeof node === 'object') { out.push(node); walk(node.props?.children, out); walk(node.props?.fallback, out); }
  return out;
};
const video = { title: 'New messages', recording: { source: 123, poster: 456, width: 390, height: 844 } };

function player({ startsPlaying = true, pictureInPicture = async () => {}, mounted = true, timeoutFires = false, floats = true } = {}) {
  const calls = [];
  const listeners = new Set();
  let cleanup = null;
  // One ref per useRef call, in call order (the component renders once here).
  const refs = [];
  const fake = {
    playing: false,
    set currentTime(value) { calls.push(`seek:${value}`); },
    play() { calls.push('play'); if (startsPlaying) fake.playing = true; },
    pause() { calls.push('pause'); fake.playing = false; },
    addListener(name, fn) { calls.push(`listen:${name}`); listeners.add(fn); return { remove() { listeners.delete(fn); calls.push('unlisten'); } }; },
  };
  let videoView = null;
  const view = {
    // iOS reports the video floating a moment after the request returns.
    startPictureInPicture: async () => {
      calls.push('pip'); await pictureInPicture();
      if (floats) Promise.resolve().then(() => { calls.push('floating'); videoView.props.onPictureInPictureStart(); });
    },
    stopPictureInPicture: async () => { calls.push('stop-pip'); },
  };
  const deps = {
    react: {
      useRef: (value) => { const ref = { current: value }; refs.push(ref); return ref; },
      useEffect: (work) => { cleanup = work(); },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { StyleSheet: { create: styles => styles }, View: 'View' },
    'expo-video': { VideoView: 'VideoView', useVideoPlayer: (source, setup) => { fake.source = source; setup(fake); return fake; } },
  };
  // The loader's sandbox has no timers of its own; the 1.5 s waits are driven
  // here. A timer that "fires" does so after iOS has had its turn to answer.
  const globals = {
    setTimeout: (fn) => { if (timeoutFires) setImmediate(fn); return 1; },
    clearTimeout: () => { calls.push('clear-timeout'); },
  };
  const { IosFloatingGuidePlayer } = load(path.join(root, 'src/components/ios-floating-guide-player.tsx'), deps, globals);
  const handle = { current: null };
  const tree = IosFloatingGuidePlayer({ video, handle, accessibilityLabel: 'Video of the steps in Shortcuts' });
  videoView = walk(tree).find(node => node.type === 'VideoView');
  if (mounted) videoView.props.ref.current = view;
  return { calls, fake, handle, tree, videoView, unmount: () => cleanup?.(), emitPlaying: () => { for (const fn of [...listeners]) fn({ isPlaying: true }); } };
}

test('the guide is silent, loops, never takes over audio, and is a Picture in Picture view without its own controls', () => {
  const h = player();
  assert.deepEqual([h.fake.source, h.fake.loop, h.fake.muted, h.fake.staysActiveInBackground, h.fake.allowsExternalPlayback, h.fake.audioMixingMode],
    [123, true, true, false, false, 'mixWithOthers']);
  assert.equal(h.videoView.props.allowsPictureInPicture, true);
  assert.equal(h.videoView.props.nativeControls, false);
  assert.equal(h.videoView.props.player, h.fake);
  const frame = h.tree;
  assert.deepEqual([frame.props.accessible, frame.props.accessibilityRole, frame.props.accessibilityLabel],
    [true, 'image', 'Video of the steps in Shortcuts']);
  assert.deepEqual(h.calls, [], 'mounting plays nothing');
});

test('start plays from the beginning, waits until it is playing, asks iOS to float it, and answers only once iOS says it is floating', async () => {
  const h = player();
  assert.equal(await h.handle.current.start(), true);
  assert.deepEqual(h.calls, ['seek:0', 'play', 'pip', 'floating', 'clear-timeout']);
  // Playback that begins a moment later is awaited through the player's own event.
  const late = player({ startsPlaying: false });
  const started = late.handle.current.start();
  await Promise.resolve();
  assert.deepEqual(late.calls, ['seek:0', 'play', 'listen:playingChange']);
  late.emitPlaying();
  assert.equal(await started, true);
  assert.deepEqual(late.calls.slice(3), ['clear-timeout', 'unlisten', 'pip', 'floating', 'clear-timeout']);
  // Playback that never reports: the wait ends and iOS is still asked.
  const stuck = player({ startsPlaying: false, timeoutFires: true });
  assert.equal(await stuck.handle.current.start(), true);
  assert.ok(stuck.calls.includes('pip') && stuck.calls.includes('floating'));
});

test('a request iOS accepts but never acts on is not a floating video: start answers false and pauses', async () => {
  // The request returning is not the video floating. Shortcuts would open over
  // a paused player and the caption would have promised a video.
  const silent = player({ floats: false, timeoutFires: true });
  assert.equal(await silent.handle.current.start(), false);
  assert.deepEqual(silent.calls, ['seek:0', 'play', 'pip', 'clear-timeout', 'pause']);
});

test('start never rejects: no Picture in Picture, or no mounted view, resolves false and leaves nothing playing', async () => {
  const refused = player({ pictureInPicture: async () => { throw new Error('PictureInPictureUnsupportedException'); } });
  assert.equal(await refused.handle.current.start(), false);
  assert.deepEqual(refused.calls, ['seek:0', 'play', 'pip', 'clear-timeout', 'pause']);
  const unmounted = player({ mounted: false });
  assert.equal(await unmounted.handle.current.start(), false);
  assert.deepEqual(unmounted.calls, [], 'nothing starts without a view to float');
});

test('stop takes the video off the screen; closing it or leaving the setup step pauses it and clears the handle', async () => {
  const h = player();
  await h.handle.current.start();
  h.calls.length = 0;
  h.handle.current.stop();
  assert.deepEqual(h.calls, ['stop-pip', 'pause'], 'back in Wafra the guide ends Picture in Picture, not only playback');
  h.videoView.props.onPictureInPictureStop();
  assert.deepEqual(h.calls, ['stop-pip', 'pause', 'pause']);
  h.unmount();
  assert.equal(h.handle.current, null);
  assert.deepEqual(h.calls.slice(-2), ['stop-pip', 'pause']);
  // Stopping while start is still waiting answers that start with false.
  const waiting = player({ floats: false });
  const pending = waiting.handle.current.start();
  await new Promise(resolve => setImmediate(resolve));
  waiting.handle.current.stop();
  assert.equal(await pending, false);
  // A player or view the hook already released must not throw on the way out.
  const released = player();
  released.fake.pause = () => { throw new Error('released'); };
  released.videoView.props.ref.current = { stopPictureInPicture: () => { throw new Error('released'); } };
  released.videoView.props.onPictureInPictureStop();
  released.handle.current.stop();
  released.unmount();
});

function guide({ os = 'ios', version = '26.1', module = true, recorded = true, throwsOnRequire = false, pictureInPicture = true } = {}) {
  let imports = 0;
  const deps = {
    react: { Component: class { constructor(props) { this.props = props; } },
      useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
      useCallback: fn => fn, useEffect: () => {} },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': { Platform: { OS: os, Version: version }, AppState: { addEventListener: () => ({ remove() {} }) },
      Pressable: 'Pressable', View: 'View', StyleSheet: { create: styles => styles, hairlineWidth: 1 } },
    '@react-navigation/native': { useIsFocused: () => true },
    'expo-image': { Image: 'Image' },
    'expo-modules-core': { requireOptionalNativeModule: (name) => {
      // The capture module says whether THIS binary declares Picture in Picture.
      // null: no capture module at all; 'absent': an older module without the flag.
      if (name === 'WafraLiveCapture') {
        return pictureInPicture === null ? null : pictureInPicture === 'absent' ? {} : { floatingGuideSupported: pictureInPicture };
      }
      assert.equal(name, 'ExpoVideo'); return module ? {} : null;
    } },
    '@/components/themed-text': { ThemedText: 'Text' }, '@/components/ui/icon': { Icon: 'Icon' },
    '@/components/ui/bottom-sheet': { BottomSheet: 'BottomSheet' }, '@/components/ui/controls': { Button: 'Button' },
    '@/hooks/use-language': { useLanguage: () => 'en' }, '@/hooks/use-theme': { useTheme: () => ({}) },
    '@/lib/ios-setup-video': {
      isIosSetupVideoSupported: (osVersion, kind) => kind === 'capture' && /^26(?:\.\d+)*$/.test(String(osVersion)),
      getIosSetupVideo: () => ({ ...video, recording: recorded ? video.recording : null }),
      iosSetupVideoCopy: () => ({}),
    },
  };
  Object.defineProperty(deps, '@/components/ios-floating-guide-player', { get() {
    imports++;
    if (throwsOnRequire) throw new Error('native binding missing');
    return { IosFloatingGuidePlayer: 'FloatingPlayer' };
  } });
  const card = load(path.join(root, 'src/components/ios-setup-video-card.tsx'), deps);
  const handle = { current: null };
  const tree = card.IosCaptureGuide({ kind: 'capture', language: 'en', handle, caption: 'Floats over Shortcuts.', accessibilityLabel: 'Video of the steps' });
  return { tree, card, handle, get imports() { return imports; } };
}

test('where the recording matches this iOS and the video module is present, the guide is the floating video with its caption', () => {
  const h = guide();
  const floating = walk(h.tree).find(node => node.props?.testID === 'ios-floating-guide');
  assert.ok(floating);
  const playerNode = walk(h.tree).find(node => node.type === 'FloatingPlayer');
  assert.equal(playerNode.props.handle, h.handle, 'the setup screen starts it through this handle');
  assert.equal(playerNode.props.accessibilityLabel, 'Video of the steps');
  assert.ok(walk(h.tree).some(node => node.type === 'Text' && node.props.children === 'Floats over Shortcuts.'));
  assert.equal(h.imports, 1);
  // A render-time failure of the native player falls back to the watch card too.
  assert.equal(h.tree.props.fallback.type, h.card.IosSetupVideoCard);
});

test('everywhere else it is the ordinary watch card, and the native player is never loaded', () => {
  for (const options of [{ version: '27.0.1' }, { version: '25.4' }, { os: 'android', version: 36 }, { module: false }, { recorded: false },
    // A binary that does not declare Picture in Picture (every build until it is switched on), or has no capture module.
    { pictureInPicture: false }, { pictureInPicture: 'absent' }, { pictureInPicture: null }]) {
    const h = guide(options);
    assert.equal(h.tree.type, h.card.IosSetupVideoCard, JSON.stringify(options));
    assert.deepEqual([h.tree.props.kind, h.tree.props.compact], ['capture', true]);
    assert.equal(h.imports, 0, `no native video for ${JSON.stringify(options)}`);
    assert.equal(h.handle.current, null);
  }
  const broken = guide({ throwsOnRequire: true });
  assert.equal(broken.tree.type, broken.card.IosSetupVideoCard, 'an older binary that cannot load the player keeps the watch card');
});

test('the build does not declare Picture in Picture yet, so the floating guide stays off until it is proved on a device', () => {
  // Switching it on means declaring `audio` in ios.infoPlist.UIBackgroundModes
  // (where scripts/test/contracts.test.js can see it), after the guide has
  // been seen floating on an iOS 26 iPhone. App Review may ask about that mode.
  const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  assert.ok(app.expo.plugins.includes('expo-video'), 'expo-video stays a plain plugin: no option that adds a background mode');
  assert.equal(app.expo.plugins.some(entry => Array.isArray(entry) && entry[0] === 'expo-video'), false);
  assert.equal((app.expo.ios.infoPlist.UIBackgroundModes ?? []).includes('audio'), false);
  const swift = fs.readFileSync(path.join(root, 'modules/wafra-live-capture/ios/WafraLiveCaptureModule.swift'), 'utf8');
  assert.match(swift, /Constant\("floatingGuideSupported"\) \{\s*\(\(Bundle\.main\.object\(forInfoDictionaryKey: "UIBackgroundModes"\) as\? \[String\]\) \?\? \[\]\)\.contains\("audio"\)\s*\}/,
    'the flag is this binary\'s own Info.plist, so newer JS on an older binary cannot promise a floating video');
});
