const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { compileModsAsync, IOSConfig } = require('@expo/config-plugins');
const ts = require('typescript');
const xcode = require('xcode');

let pass = 0;
let fail = 0;
const ok = (name, condition, detail = '') => {
  if (condition) {
    pass += 1;
    console.log(`✓ ${name}`);
    return;
  }
  fail += 1;
  console.log(`✗ ${name}\n    ${detail}`);
};
const eq = (name, actual, expected) => ok(
  name,
  JSON.stringify(actual) === JSON.stringify(expected),
  `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`,
);
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
const nextMicrotask = () => new Promise((resolve) => setTimeout(resolve, 0));
const createHookRuntime = () => {
  const slots = [];
  const pendingEffects = [];
  let cursor = 0;

  const sameDependencies = (left, right) =>
    Array.isArray(left) && Array.isArray(right) && left.length === right.length &&
    left.every((value, index) => Object.is(value, right[index]));
  const nextSlot = (kind, initial) => {
    const index = cursor++;
    if (!slots[index]) slots[index] = { kind, ...initial() };
    if (slots[index].kind !== kind) throw new Error(`hook slot ${index} changed kind`);
    return slots[index];
  };
  const useRef = (value) => nextSlot('ref', () => ({ value: { current: value } })).value;
  const useState = (initial) => {
    const slot = nextSlot('state', () => ({
      value: typeof initial === 'function' ? initial() : initial,
    }));
    const setValue = (next) => {
      slot.value = typeof next === 'function' ? next(slot.value) : next;
    };
    return [slot.value, setValue];
  };
  const memoizeHook = (factory, dependencies) => {
    const slot = nextSlot('memo', () => ({
      dependencies: undefined,
      value: undefined,
    }));
    if (!sameDependencies(slot.dependencies, dependencies)) {
      slot.dependencies = dependencies;
      slot.value = factory();
    }
    return slot.value;
  };
  const memoizeCallback = (callback, dependencies) =>
    memoizeHook(() => callback, dependencies);
  const useEffect = (effect, dependencies) => {
    const slot = nextSlot('effect', () => ({
      cleanup: undefined,
      dependencies: undefined,
      effect: undefined,
    }));
    slot.effect = effect;
    if (sameDependencies(slot.dependencies, dependencies)) return;
    slot.dependencies = dependencies;
    pendingEffects.push({ slot, effect });
  };
  const react = {
    useCallback: memoizeCallback,
    useEffect,
    useMemo: memoizeHook,
    useRef,
    useState,
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
  };

  return {
    react,
    render(operation) {
      cursor = 0;
      return operation();
    },
    async flush() {
      while (pendingEffects.length > 0) {
        const { slot, effect } = pendingEffects.shift();
        if (typeof slot.cleanup === 'function') slot.cleanup();
        const cleanup = effect();
        slot.cleanup = typeof cleanup === 'function' ? cleanup : undefined;
      }
      await nextMicrotask();
      await nextMicrotask();
    },
    async replayEffects() {
      const effects = slots.filter((slot) => slot?.kind === 'effect');
      for (const slot of effects) {
        if (typeof slot.cleanup === 'function') slot.cleanup();
      }
      for (const slot of effects) {
        const cleanup = slot.effect();
        slot.cleanup = typeof cleanup === 'function' ? cleanup : undefined;
      }
      await nextMicrotask();
      await nextMicrotask();
    },
    cleanup() {
      for (const slot of slots) {
        if (slot?.kind === 'effect' && typeof slot.cleanup === 'function') slot.cleanup();
      }
    },
  };
};
const rejects = async (operation, pattern) => {
  try {
    await operation();
    throw new Error('operation resolved');
  } catch (error) {
    if (!pattern.test(String(error))) throw error;
  }
};
const throws = (operation, pattern) => {
  try {
    operation();
    return false;
  } catch (error) {
    return pattern.test(String(error));
  }
};

const ROOT = path.join(__dirname, '../..');
const readTask3Source = (relative) => {
  const filename = path.join(ROOT, relative);
  if (!fs.existsSync(filename)) {
    ok(`Task 3 source exists: ${relative}`, false, `${filename} does not exist`);
    return '';
  }
  ok(`Task 3 source exists: ${relative}`, true);
  return fs.readFileSync(filename, 'utf8');
};
const executeFile = (filename, requireModule) => {
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: filename,
  }).outputText;
  const loaded = { exports: {} };
  Function('require', 'module', 'exports', '__filename', '__dirname', output)(
    (id) => id === './ios-capture-health' || id === '@/lib/ios-capture-health'
      ? execute('src/lib/ios-capture-health.ts', requireModule)
      : id === './ios-setup-availability' || id === '@/lib/ios-setup-availability'
        ? execute('src/lib/ios-setup-availability.ts', requireModule) : requireModule(id),
    loaded, loaded.exports, filename, path.dirname(filename),
  );
  return loaded.exports;
};
const execute = (relative, requireModule) => executeFile(path.join(ROOT, relative), requireModule);

const linkingUrls = [];
const linkingCanOpenUrls = [];
const receiverSensitiveLinking = {
  _validateURL(url) {
    if (typeof url !== 'string') throw new TypeError('URL must be a string');
  },
  async openURL(url) {
    this._validateURL(url);
    linkingUrls.push(url);
  },
  async canOpenURL(url) {
    this._validateURL(url);
    linkingCanOpenUrls.push(url);
    return true;
  },
};

const defaultNativeStatus = {
  enabled: false,
  entitled: true,
  pending: 0,
  dropped: 0,
  corrupt: false,
  warningId: null,
  setupProofVersion: null,
  setupProofAt: null,
  firstCapturedAt: null,
};
const defaultNativeModule = {
  async getCaptureStatus() { return { ...defaultNativeStatus }; },
  async setCaptureEnabled() {},
};
const protocolModule = execute('src/lib/ios-local-capture-protocol.ts', (id) => {
  throw new Error(`unexpected local capture protocol dependency ${id}`);
});

const setupModule = execute('src/lib/ios-capture-setup.ts', (id) => {
  if (id === 'expo-crypto') return { randomUUID: () => 'test-capture-attempt-1' };
  if (id === 'react-native') {
    return {
      Platform: { OS: 'ios', Version: '17.5' },
      Linking: receiverSensitiveLinking,
    };
  }
  if (id === '@/lib/capture') {
    return {
      getIosCaptureNativeModule: () => defaultNativeModule,
      subscribeIosCaptureStatusRefresh: () => () => {},
    };
  }
  if (id === '@/lib/ios-local-capture-protocol') return protocolModule;
  throw new Error(`unexpected dependency ${id}`);
});

(async () => {
  {
    const types = readTask3Source(
      'modules/wafra-live-capture/src/WafraLiveCapture.types.ts',
    );
    const nativeModule = readTask3Source(
      'modules/wafra-live-capture/src/WafraLiveCaptureModule.ts',
    );
    const webModule = readTask3Source(
      'modules/wafra-live-capture/src/WafraLiveCaptureModule.web.ts',
    );
    const swiftModule = readTask3Source(
      'modules/wafra-live-capture/ios/WafraLiveCaptureModule.swift',
    );
    const swiftStore = readTask3Source(
      'modules/wafra-live-capture/ios/WafraLiveCaptureStore.swift',
    );
    const resourceHelper = readTask3Source(
      'modules/wafra-live-capture/ios/WafraLiveCaptureResources.swift',
    );
    const podspec = readTask3Source(
      'modules/wafra-live-capture/ios/WafraLiveCapture.podspec',
    );
    const plugin = readTask3Source('modules/wafra-live-capture/plugin/index.js');
    const generatedIntent = readTask3Source('ios/Wafra/WafraLiveCaptureIntent.swift');
    const english = readTask3Source(
      'modules/wafra-live-capture/ios/Resources/en.lproj/WafraIntents.strings',
    );
    const arabic = readTask3Source(
      'modules/wafra-live-capture/ios/Resources/ar.lproj/WafraIntents.strings',
    );
    const moduleConfig = readTask3Source(
      'modules/wafra-live-capture/expo-module.config.json',
    );

    const normalizedTypes = types.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').trim();
    const exactStatus = `export interface WafraLiveCaptureStatus {
      enabled: boolean;
      entitled: boolean;
      pending: number;
      dropped: number;
      corrupt: boolean;
      warningId: string | null;
      setupProofVersion: number | null;
      setupProofAt: number | null;
      firstCapturedAt: number | null;
      lastReceivedAt?: number | null;
      lastHandledAt?: number | null;
      notificationSetupProofAt?: number | null;
      firstNotificationReceivedAt?: number | null;
      lastNotificationReceivedAt?: number | null;
      applePayPending?: number;
      lastApplePayIncompleteAt?: number | null;
      applePaySetupProofAt?: number | null;
      firstApplePayReceivedAt?: number | null;
      lastApplePayReceivedAt?: number | null;
    }`.replace(/\s+/g, ' ').trim();
    const exactNativeModule = `export interface WafraLiveCaptureNativeModule {
      readonly notificationCaptureSupported?: boolean;
      readonly applePayCaptureSupported?: boolean;
      readonly floatingGuideSupported?: boolean;
      readonly queueChangeEventsSupported?: boolean;
      addListener?(
        eventName: 'onQueueChanged',
        listener: () => void,
      ): { remove(): void };
      setLocalCaptureEntitlementLease(expiresAtMs: number | null, lifetime: boolean): Promise<boolean>;
      setStoreCaptureEntitlementLease(
        expiresAtMs: number | null,
        lifetime: boolean,
        verifiedAtMs: number,
      ): Promise<boolean>;
      setCaptureEnabled(enabled: boolean): Promise<void>;
      setNativeParserContext?(serialized: string | null): Promise<void>;
      getInstantAlertsEnabled?(): Promise<boolean>;
      setInstantAlertsEnabled?(enabled: boolean): Promise<void>;
      listPendingRecords(limit: number): Promise<string[]>;
      listPendingRecordsIncludingNotifications?(limit: number): Promise<string[]>;
      listPendingRecordsExcluding?(limit: number, excludeIds: string[]): Promise<string[]>;
      listPendingApplePayRecords?(limit: number): Promise<string[]>;
      listRecentApplePayCardObservations?(): Promise<string[]>;
      acknowledgeRecords(ids: string[]): Promise<void>;
      purgeExpired(): Promise<number>;
      getCaptureStatus(): Promise<WafraLiveCaptureStatus>;
      getNotificationShortcutURL?(): Promise<string>;
      getApplePayShortcutURL?(): Promise<string>;
      getOneSwitchApplePayShortcutURL?(): Promise<string>;
      getMessageShortcutURL?(): Promise<string>;
      getOneSwitchMessageShortcutURL?(): Promise<string>;
      getHistoryShortcutURL?(): Promise<string>;
      getAutomationInputProbeAt(): Promise<number | null>;
      acknowledgeCaptureWarning(warningId: string): Promise<boolean>;
      recordFirstCapturedAt(observedAt: number): Promise<void>;
      eraseAll(): Promise<void>;
    }`.replace(/\s+/g, ' ').trim();
    ok('live-capture TypeScript status surface is exact',
      normalizedTypes.includes(exactStatus), normalizedTypes);
    ok('live-capture TypeScript native-module surface is exact',
      normalizedTypes.includes(exactNativeModule), normalizedTypes);
    ok('native TypeScript binding requires the autolinked module by exact name',
      /requireNativeModule<WafraLiveCaptureNativeModule>\(['"]WafraLiveCapture['"]\)/
        .test(nativeModule), nativeModule);
    ok('web live-capture bridge fails closed instead of simulating success',
      /throw new Error\(/.test(webModule) &&
        !/return\s+(?:\[\]|0|false|null|undefined)\s*;/.test(webModule), webModule);

    const webBridge = execute(
      'modules/wafra-live-capture/src/WafraLiveCaptureModule.web.ts',
      (id) => { throw new Error(`unexpected live-capture web dependency ${id}`); },
    ).default;
    const webCalls = [
      ['setLocalCaptureEntitlementLease', [1_800_000_000_000, false]],
      ['setStoreCaptureEntitlementLease', [1_800_000_000_000, false, 1_700_000_000_000]],
      ['setCaptureEnabled', [true]],
      ['listPendingRecords', [7]],
      ['acknowledgeRecords', [['00000000-0000-0000-0000-000000000001']]],
      ['purgeExpired', []],
      ['getCaptureStatus', []],
      ['getAutomationInputProbeAt', []],
      ['acknowledgeCaptureWarning', ['00000000-0000-0000-0000-000000000001']],
      ['recordFirstCapturedAt', [1_234_567]],
      ['eraseAll', []],
    ];
    for (const [method, args] of webCalls) {
      const outcome = await Promise.resolve()
        .then(() => webBridge[method](...args))
        .then(() => 'resolved', () => 'rejected');
      eq(`web live-capture ${method} rejects instead of mutating or simulating success`,
        outcome, 'rejected');
    }

    const nativeMethods = [
      'setLocalCaptureEntitlementLease',
      'setStoreCaptureEntitlementLease',
      'setCaptureEnabled',
      'setNativeParserContext',
      'listPendingRecords',
      'listPendingRecordsIncludingNotifications',
      'listPendingApplePayRecords',
      'listRecentApplePayCardObservations',
      'acknowledgeRecords',
      'purgeExpired',
      'getCaptureStatus',
      'getNotificationShortcutURL',
      'getApplePayShortcutURL',
      'getOneSwitchApplePayShortcutURL',
      'getMessageShortcutURL',
      'getOneSwitchMessageShortcutURL',
      'getHistoryShortcutURL',
      'getAutomationInputProbeAt',
      'acknowledgeCaptureWarning',
      'recordFirstCapturedAt',
      'eraseAll',
    ];
    for (const method of nativeMethods) {
      ok(`Swift bridge exposes ${method} exactly once`,
        (swiftModule.match(new RegExp(`AsyncFunction\\(\\"${method}\\"`, 'g')) || []).length === 1,
        swiftModule);
    }
    ok('Swift bridge rejects non-integer/out-of-range JS limits before the store call',
      /limit\.isFinite/.test(swiftModule) && /Int\(exactly:\s*limit\)/.test(swiftModule) &&
        /0\.\.\.WafraLiveCaptureStore\.maxBridgeRecords/.test(swiftModule) &&
        swiftModule.indexOf('limit.isFinite') < swiftModule.indexOf('listPendingRecords(limit:'),
      swiftModule);
    ok('Swift bridge performs explicit finite milliseconds/seconds conversion',
      /milliseconds\.isFinite/.test(swiftModule) &&
        /milliseconds\s*\/\s*1_000(?:\.0)?/.test(swiftModule) &&
        /seconds\s*\*\s*1_000(?:\.0)?/.test(swiftModule), swiftModule);
    ok('Swift bridge maps every operation directly to the singleton store',
      nativeMethods.filter((method) => !['getNotificationShortcutURL', 'getApplePayShortcutURL', 'getOneSwitchApplePayShortcutURL', 'getMessageShortcutURL', 'getOneSwitchMessageShortcutURL', 'getHistoryShortcutURL'].includes(method)).every((method) => {
        const storeMethod = {
          getCaptureStatus: 'status',
          listPendingRecordsIncludingNotifications: 'listPendingRecords',
          getAutomationInputProbeAt: 'automationInputProbeAt',
          listRecentApplePayCardObservations: 'recentApplePayCardObservations',
          setLocalCaptureEntitlementLease: 'setLocalEntitlementLease',
          setStoreCaptureEntitlementLease: 'setStoreEntitlementLease',
        }[method] || method;
        return new RegExp(`WafraLiveCaptureStore\\.shared\\.${storeMethod}\\(`).test(swiftModule);
      }),
      swiftModule);

    ok('notification Shortcut asset bridge exposes only the fixed bundled local file',
      /AsyncFunction\("getNotificationShortcutURL"\)\s*\{\s*\(\) -> String in/.test(swiftModule) &&
        /WafraLiveCaptureResources\.bundle\(\)\.url\(\s*forResource: "Wafra Notifications v1",\s*withExtension: "shortcut"/.test(swiftModule) &&
        /url\.isFileURL/.test(swiftModule) &&
        /throw WafraLiveCaptureBridgeError\.notificationShortcutUnavailable/.test(swiftModule), swiftModule);

    ok('local module is autolinkable on Apple and web', (() => {
      try {
        const parsed = JSON.parse(moduleConfig);
        return JSON.stringify(parsed.platforms) === JSON.stringify(['apple', 'web']) &&
          JSON.stringify(parsed.apple?.modules) === JSON.stringify(['WafraLiveCaptureModule']);
      } catch {
        return false;
      }
    })(), moduleConfig);
    ok('podspec packages the exact CocoaPods localization resource bundle',
      /s\.resource_bundles\s*=\s*\{\s*['"]WafraLiveCaptureResources['"]\s*=>\s*\[['"]Resources\/\*\*\/\*['"]\]\s*\}/s
        .test(podspec), podspec);
    ok('podspec excludes executable Task 3 test support from production sources',
      /s\.exclude_files\s*=\s*['"]Tests\/\*\*\/\*['"]/.test(podspec), podspec);
    ok('resource helper searches both framework and main bundles and fails closed',
      /public enum WafraLiveCaptureResources/.test(resourceHelper) &&
        /Bundle\(for:\s*ResourceAnchor\.self\)/.test(resourceHelper) &&
        /Bundle\.main/.test(resourceHelper) &&
        /WafraLiveCaptureResources/.test(resourceHelper) &&
        /preconditionFailure|fatalError/.test(resourceHelper), resourceHelper);
    ok('resource helper uses the custom table and CocoaPods bundle URL without fallback text',
      /LocalizedStringResource\(/.test(resourceHelper) &&
        /table:\s*(?:Self\.)?tableName/.test(resourceHelper) &&
        /WafraIntents/.test(resourceHelper) &&
        /bundle:\s*\.atURL\(bundle\.bundleURL\)/.test(resourceHelper) &&
        !/defaultValue:/.test(resourceHelper), resourceHelper);

    const expectedLocalizationKeys = [
      'live.setup_proof.title',
      'live.setup_v3.title',
      'live.setup_proof.error',
      'live.automation_input_probe.title',
      'live.automation_input_probe.message.parameter',
      'live.automation_input_probe.error',
      'live.stage.title',
      'live.stage.sender.parameter',
      'live.stage.message.parameter',
      'live.stage.event_id.parameter',
      'live.stage.observed_at.parameter',
      'live.stage.error',
      'live.stage.disabled',
      'live.stage.invalid',
      'live.stage.capacity',
      'live.stage_text.title',
      'live.stage_text.message.parameter',
      'live.notification.title',
      'live.notification.text.parameter',
      'live.notification.invalid',
      'live.notification.error',
      'live.apple_pay.title',
      'live.apple_pay.amount.parameter',
      'live.apple_pay.merchant.parameter',
      'live.apple_pay.card_or_pass.parameter',
      'live.apple_pay.invalid',
      'live.apple_pay.error',
      'live.apple_pay.setup.title',
      'live.apple_pay.setup.error',
      'live.notice.off.title',
      'live.notice.off.body',
      'live.notice.paused.title',
      'live.notice.paused.body',
      'live.alert.title',
      'live.alert.title_named',
      'live.alert.title_credit',
      'live.alert.title_credit_named',
      'live.alert.title_sent',
      'live.alert.title_sent_named',
      'live.alert.title_review',
      'live.alert.title_review_named',
      'live.alert.title_refund',
      'live.alert.title_refund_named',
      'live.alert.title_withdrawal',
      'live.alert.title_withdrawal_named',
      'live.alert.title_paid',
      'live.alert.title_paid_named',
      'live.alert.card',
      'live.alert.fallback',
      'live.apple_pay.alert.body_card',
      'live.apple_pay.alert.body',
    ];
    const localizationKeys = (source) => [...source.matchAll(/^\s*"([^"]+)"\s*=/gm)]
      .map((match) => match[1]).sort();
    eq('English intent table contains the closed key set',
      localizationKeys(english), [...expectedLocalizationKeys].sort());
    eq('Arabic intent table contains the same closed key set',
      localizationKeys(arabic), [...expectedLocalizationKeys].sort());
    ok('Arabic intent table contains real Arabic values rather than English/key fallbacks',
      /[\u0600-\u06ff]/.test(arabic) && arabic !== english, arabic);

    eq('config plugin generates the exact app-target source path once',
      plugin.match(/filePath:\s*['"]WafraLiveCaptureIntent\.swift['"]/g)?.length || 0, 1);
    ok('config plugin uses the idempotent build-source helper with overwrite enabled',
      /IOSConfig\.XcodeProjectFile\.withBuildSourceFile/.test(plugin) &&
        /overwrite:\s*true/.test(plugin), plugin);
    const appPlugins = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8')).expo.plugins;
    const livePlugin = './modules/wafra-live-capture/plugin';
    eq('app config registers the live-capture plugin exactly once',
      appPlugins.filter((entry) => entry === livePlugin).length, 1);
    ok('live-capture plugin runs after the existing local native module integration',
      appPlugins.indexOf(livePlugin) > appPlugins.indexOf('./modules/wafra-message-history/plugin'),
      JSON.stringify(appPlugins));

    eq('generated source declares all eight app-discoverable intents once', [
      generatedIntent.match(/struct RecordWafraCaptureSetupProofIntent:\s*AppIntent/g)?.length || 0,
      generatedIntent.match(/struct RecordWafraCaptureV3SetupProofIntent:\s*AppIntent/g)?.length || 0,
      generatedIntent.match(/struct ProbeWafraAutomationInputIntent:\s*AppIntent/g)?.length || 0,
      generatedIntent.match(/struct StageWafraLiveMessageIntent:\s*AppIntent/g)?.length || 0,
      generatedIntent.match(/struct StageWafraLiveTextIntent:\s*AppIntent/g)?.length || 0,
      generatedIntent.match(/struct CaptureWafraNotificationIntent:\s*AppIntent/g)?.length || 0,
      generatedIntent.match(/struct CaptureWafraApplePayIntent:\s*AppIntent/g)?.length || 0,
      generatedIntent.match(/struct RecordWafraApplePaySetupProofIntent:\s*AppIntent/g)?.length || 0,
    ], [1, 1, 1, 1, 1, 1, 1, 1]);
    eq('all intents are always allowed and do not launch Wafra', [
      generatedIntent.match(/authenticationPolicy:\s*IntentAuthenticationPolicy\s*=\s*\.alwaysAllowed/g)?.length || 0,
      generatedIntent.match(/openAppWhenRun\s*=\s*false/g)?.length || 0,
    ], [8, 8]);
    ok('setup-proof intent has no parameters and records proof version 1', (() => {
      const match = generatedIntent.match(
        /struct RecordWafraCaptureSetupProofIntent:\s*AppIntent\s*\{([\s\S]*?)\n\}/,
      );
      return Boolean(match) && !/@Parameter/.test(match[1]) &&
        /recordSetupProof\(version:\s*1,\s*at:\s*Date\(\)\)/.test(match[1]);
    })(), generatedIntent);
    ok('probe intent auto-connects one String and records only exact-match proof', (() => {
      const match = generatedIntent.match(
        /struct ProbeWafraAutomationInputIntent:\s*AppIntent\s*\{([\s\S]*?)\n\}\n\n@available\(iOS 26\.0, \*\)\s*extension ProbeWafraAutomationInputIntent/,
      );
      return Boolean(match) && (match[1].match(/@Parameter\(/g) || []).length === 1 &&
        /inputConnectionBehavior:\s*\.connectToPreviousIntentResult/.test(match[1]) &&
        /var message:\s*String/.test(match[1]) &&
        /recordAutomationInputProbe\(\s*body:\s*message,\s*at:\s*Date\(\)\s*\)/.test(match[1]) &&
        /return \.result\(value:\s*matched\)/.test(match[1]) &&
        !/\.stage\(|recordSetupProof/.test(match[1]);
    })(), generatedIntent);
    ok('diagnostic probe intent is compiled only in Debug builds',
      /#if DEBUG\s*@available\(iOS 16\.0, \*\)\s*struct ProbeWafraAutomationInputIntent:[\s\S]*?extension ProbeWafraAutomationInputIntent[\s\S]*?#endif/
        .test(generatedIntent), generatedIntent);
    ok('diagnostic probe write capability is compiled only in Debug builds',
      /#if DEBUG\s*public static let automationInputProbePayload[\s\S]*?#endif/.test(swiftStore) &&
        /#if DEBUG\s*public func recordAutomationInputProbe[\s\S]*?#endif/.test(swiftStore),
      swiftStore);
    ok('stage intent keeps its exact four parameters, posts only the Wafra notice while capture is off and never fails the Message automation', (() => {
      const match = generatedIntent.match(
        /struct StageWafraLiveMessageIntent:\s*AppIntent\s*\{([\s\S]*?)\n\}\n\n@available\(iOS 26\.0, \*\)\s*extension StageWafraLiveMessageIntent/,
      );
      return Boolean(match) && (match[1].match(/@Parameter\(/g) || []).length === 4 &&
        /var sender:\s*String/.test(match[1]) && /var body:\s*String/.test(match[1]) &&
        /var eventId:\s*String/.test(match[1]) && /var observedAt:\s*Date/.test(match[1]) &&
        /case \.disabled:\s*await WafraLiveCaptureNotice\.postIfDue\(\)\s*return \.result\(value: result\.rawValue\)/.test(match[1]) &&
        !/captureDisabled/.test(match[1]) &&
        /case \.invalid, \.capacityReached:[\s\S]*?return \.result\(value: WafraLiveStageResult\.ignored\.rawValue\)/.test(match[1]) &&
        !/\bthrow\b/.test(match[1].slice(match[1].indexOf('func perform')));
    })(), generatedIntent);
    ok('plain-text fallback auto-connects one String and uses the protected local queue', (() => {
      const match = generatedIntent.match(
        /struct StageWafraLiveTextIntent:\s*AppIntent\s*\{([\s\S]*?)\n\}\n\n@available\(iOS 26\.0, \*\)\s*extension StageWafraLiveTextIntent/,
      );
      return Boolean(match) && (match[1].match(/@Parameter\(/g) || []).length === 1 &&
        /inputConnectionBehavior:\s*\.connectToPreviousIntentResult/.test(match[1]) &&
        /var body:\s*String/.test(match[1]) &&
        /sender:\s*"Wafra Automation"/.test(match[1]) &&
        /eventId:\s*UUID\(\)\.uuidString/.test(match[1]) &&
        /observedAt:\s*Date\(\)/.test(match[1]) &&
        /case \.disabled:\s*await WafraLiveCaptureNotice\.postIfDue\(\)\s*return \.result\(value: result\.rawValue\)/.test(match[1]) &&
        !/captureDisabled/.test(match[1]) &&
        !/\bthrow\b/.test(match[1].slice(match[1].indexOf('func perform')));
    })(), generatedIntent);
    ok('notification action accepts one required auto-connected String through the protected queue', (() => {
      const match = generatedIntent.match(
        /struct CaptureWafraNotificationIntent:\s*AppIntent\s*\{([\s\S]*?)\n\}\n\n@available\(iOS 26\.0, \*\)\s*extension CaptureWafraNotificationIntent/,
      );
      return Boolean(match) && (match[1].match(/@Parameter\(/g) || []).length === 1 &&
        /var text:\s*String\s*\n/.test(match[1]) &&
        /inputConnectionBehavior:\s*\.connectToPreviousIntentResult/.test(match[1]) &&
        /stageNotification\(\s*text:\s*text,\s*eventId:\s*UUID\(\)\.uuidString,\s*observedAt:\s*Date\(\)/.test(match[1]) &&
        /case \.invalid:[\s\S]*invalidNotification/.test(match[1]) &&
        /case \.disabled:\s*await WafraLiveCaptureNotice\.postIfDue\(\)\s*return \.result\(value: result\.rawValue\)/.test(match[1]) &&
        /catch WafraLiveCaptureStore\.StoreError\.entitlementRequired \{\s*throw WafraLiveCaptureIntentError\.captureDisabled/.test(match[1]) &&
        /case \.capacityReached:[\s\S]*captureCapacityReached/.test(match[1]);
    })(), generatedIntent);
    ok('Apple Pay automation posts only the Wafra notice while capture is off', (() => {
      const match = generatedIntent.match(
        /struct CaptureWafraApplePayIntent:\s*AppIntent\s*\{([\s\S]*?)\n\}\n\n@available\(iOS 26\.0, \*\)\s*extension CaptureWafraApplePayIntent/,
      );
      return Boolean(match) &&
        /case \.disabled:\s*await WafraLiveCaptureNotice\.postIfDue\(\)\s*return \.result\(value: false\)/.test(match[1]) &&
        !/captureDisabled/.test(match[1]);
    })(), generatedIntent);
    ok('intent errors bridge a readable reason into the Shortcuts failure banner',
      /enum WafraLiveCaptureIntentError: LocalizedError, CustomLocalizedStringResourceConvertible/.test(generatedIntent) &&
        /var errorDescription: String\? \{ String\(localized: localizedStringResource\) \}/.test(generatedIntent),
      generatedIntent);
    const alertSource = fs.readFileSync(
      path.join(ROOT, 'modules/wafra-live-capture/ios/WafraInstantAlert.swift'), 'utf8');
    ok('the charge banner uses the closed alert keys and shared parser, checks current preferences and permission',
      expectedLocalizationKeys.filter((key) => key.startsWith('live.alert.'))
        .every((key) => alertSource.includes(`"${key.replace(/_named$/, '')}"`)) &&
        /guard !WafraInstantAlertReader\.isSensitive\(body\),\s*let context = try\? store\.nativeParserContextSnapshot\(\)/.test(alertSource) &&
        /await WafraBackgroundAlertParser\.read\(/.test(alertSource) &&
        // Two gates for the bank-text preview, one for the Apple Pay notice.
        (alertSource.match(/store\.mayEmitParserPreview\(context: context\)/g) || []).length === 3 &&
        /public static func postApplePay\([\s\S]*?mayEmitParserPreview\(context: context\)\) == true else \{ return \}[\s\S]*?case \.authorized, \.provisional, \.ephemeral:/.test(alertSource) &&
        /"live\.apple_pay\.alert\.body_card"/.test(alertSource) && /"live\.apple_pay\.alert\.body"/.test(alertSource) &&
        alertSource.lastIndexOf('store.mayEmitParserPreview') > alertSource.indexOf('await WafraBackgroundAlertParser.read') &&
        alertSource.indexOf('await center.notificationSettings()') < alertSource.indexOf('await WafraBackgroundAlertParser.read') &&
        !/WafraInstantAlertReader\.read\(/.test(alertSource) &&
        /case \.authorized, \.provisional, \.ephemeral:/.test(alertSource) &&
        !/listPendingRecords|StoredRecord|contentsOf/.test(alertSource),
      alertSource);
    // The payload beside a banner is one fixed word, where a tap goes.
    eq('the charge banner carries only the page a tap opens', alertSource.match(/userInfo.*/g), [
      'userInfo = ["wafraOpen": "transactions"]',
      'userInfo = ["wafraOpen": read.style == "review" ? "review" : "transactions"]',
    ]);
    eq('every automation that queues text posts the charge banner only after acceptance', [
      generatedIntent.match(/case \.accepted:\s*if let body \{ await WafraInstantAlert\.postIfReadable\(sender: sender, body: body, observedAt: observedAt \?\? Date\(\)\) \}/g)?.length || 0,
      generatedIntent.match(/case \.accepted:\s*await WafraInstantAlert\.postIfReadable\(body: body\)/g)?.length || 0,
      generatedIntent.match(/case \.accepted:\s*await WafraInstantAlert\.postIfReadable\(body: text\)/g)?.length || 0,
      generatedIntent.match(/postIfReadable/g)?.length || 0,
    ], [1, 1, 1, 3]);
    ok('Apple Pay posts Wafra\'s notice only after acceptance and never fails the Wallet automation', (() => {
      const match = generatedIntent.match(/struct CaptureWafraApplePayIntent:\s*AppIntent\s*\{([\s\S]*?)\n\}\n/);
      if (!match) return false;
      const perform = match[1].slice(match[1].indexOf('func perform'));
      return /case \.accepted:\s*if let value = amount\?\.amount \{\s*await WafraInstantAlert\.postApplePay\(/.test(perform) &&
        /case \.invalid, \.capacityReached:[\s\S]*?return \.result\(value: false\)/.test(perform) &&
        !/\bthrow\b/.test(perform);
    })(), generatedIntent);
    ok('legacy bridge excludes notifications and the additive reader explicitly opts in',
      /AsyncFunction\("listPendingRecords"\)[\s\S]*?listPendingRecords\(limit: nativeLimit, includeNotifications: false\)/.test(swiftModule) &&
        /AsyncFunction\("listPendingRecordsIncludingNotifications"\)[\s\S]*?listPendingRecords\(limit: nativeLimit, includeNotifications: true\)/.test(swiftModule), swiftModule);
    eq('probe plus live paths expose the exact ten parameters',
      generatedIntent.match(/@Parameter\(/g)?.length || 0, 10);
    eq('Apple-extracted titles and parameters initialize LocalizedStringResource directly', [
      generatedIntent.match(/static let title\s*=\s*LocalizedStringResource\(/g)?.length || 0,
      generatedIntent.match(/@Parameter\(\s*title:\s*LocalizedStringResource\(/g)?.length || 0,
      generatedIntent.match(
        /(?:static let title\s*=|@Parameter\(title:)\s*WafraLiveCaptureResources\.localized\(/g,
      )?.length || 0,
    ], [8, 10, 0]);
    eq('all live metadata uses the WafraIntents table and the implicit main bundle', [
      generatedIntent.match(/LocalizedStringResource\(\s*"live\.[^"]+",\s*table:\s*"WafraIntents"\s*\)/g)?.length || 0,
      generatedIntent.match(/\bbundle\s*:/g)?.length || 0,
    ], [18, 0]);
    ok('every intent title, parameter, and source-free error uses the closed localization keys',
      expectedLocalizationKeys.filter((key) => !/^live\.(?:notice|alert|apple_pay\.alert)\./.test(key))
        .every((key) => generatedIntent.includes(`"${key}"`)) &&
        !/static let title[^\n]*=\s*"|@Parameter\(title:\s*"/.test(generatedIntent), generatedIntent);
    const noticeSource = fs.readFileSync(
      path.join(ROOT, 'modules/wafra-live-capture/ios/WafraLiveCaptureNotice.swift'), 'utf8');
    ok('the capture-off notice uses the closed notice keys, carries no message text and respects permission',
      expectedLocalizationKeys.filter((key) => key.startsWith('live.notice.'))
        .every((key) => noticeSource.includes(`"${key}"`)) &&
        /claimCaptureOffNotice\(\)/.test(noticeSource) &&
        /case \.authorized, \.provisional, \.ephemeral:/.test(noticeSource) &&
        /UNNotificationRequest\(identifier: identifier, content: content, trigger: nil\)/.test(noticeSource) &&
        !/listPendingRecords|StoredRecord|contentsOf/.test(noticeSource),
      noticeSource);
    ok('the capture notice carries only the page a tap opens: capture settings, or Pro when access needs confirming',
      JSON.stringify(noticeSource.match(/userInfo.*/g)) === JSON.stringify(['userInfo = ["wafraOpen": keys.place]']) &&
        /case \.off: keys = \("live\.notice\.off\.title", "live\.notice\.off\.body", "capture"\)/.test(noticeSource) &&
        /case \.paused: keys = \("live\.notice\.paused\.title", "live\.notice\.paused\.body", "pro"\)/.test(noticeSource),
      noticeSource);
    ok('iOS 26 supportedModes references occur only in availability extensions', (() => {
      const modes = generatedIntent.match(/supportedModes:\s*IntentModes\s*\{\s*\.background\s*\}/g) || [];
      const extensions = generatedIntent.match(
        /@available\(iOS 26\.0, \*\)\s*extension (?:RecordWafraCaptureSetupProofIntent|RecordWafraCaptureV3SetupProofIntent|ProbeWafraAutomationInputIntent|StageWafraLiveMessageIntent|StageWafraLiveTextIntent|CaptureWafraNotificationIntent|CaptureWafraApplePayIntent|RecordWafraApplePaySetupProofIntent)\s*\{\s*static var supportedModes:\s*IntentModes\s*\{\s*\.background\s*\}\s*\}/g,
      ) || [];
      return modes.length === 8 && extensions.length === 8;
    })(), generatedIntent);
    ok('generated intents contain no direct network, file, clipboard, log, notification-center or dialog APIs',
      !/(?:https?:|URLSession|URLRequest|NWConnection|FileManager|FileHandle|NSFile|(?:Data|NSData)\(contentsOf:|\.write\(to:|UIPasteboard|clipboard|\bprint\s*\(|os_log|Logger\s*\(|import\s+UserNotifications|UNUserNotificationCenter|UNNotificationRequest|NotificationCenter\s*\.|ProvidesDialog|dialog:)/i
        .test(generatedIntent), generatedIntent);
    const pluginIntentSource = plugin.match(/const intentSource = `([\s\S]*?)`;\s*\n/)?.[1] || '';
    eq('generated intent source exactly matches the deterministic plugin template',
      generatedIntent, pluginIntentSource);

    const unquoteProjectValue = (value) => String(value ?? '').replace(/^"|"$/g, '');
    const intentResourcePaths = [
      'en.lproj/WafraIntents.strings',
      'ar.lproj/WafraIntents.strings',
    ];
    const intentLocalizations = ['en', 'ar'];
    const parseXcodeProject = (filename) => {
      const project = xcode.project(filename);
      project.parseSync();
      return project;
    };
    const nativeTargetUuid = (project, targetName) => Object.entries(project.pbxNativeTargetSection())
      .find(([key, entry]) => !key.endsWith('_comment') &&
        entry?.isa === 'PBXNativeTarget' &&
        unquoteProjectValue(entry.name) === targetName)?.[0];
    const wafraTargetUuid = (project) => nativeTargetUuid(project, 'Wafra');
    const exactReferencePaths = (project) => Object.entries(project.pbxFileReferenceSection())
      .filter(([key, entry]) => !key.endsWith('_comment') &&
        intentResourcePaths.includes(unquoteProjectValue(entry?.path)))
      .map(([, entry]) => unquoteProjectValue(entry.path))
      .sort();
    const phaseResourceCounts = (project, phase) => {
      const fileReferences = project.pbxFileReferenceSection();
      const buildFiles = project.pbxBuildFileSection();
      const phaseFiles = phase?.files || [];
      return intentResourcePaths.map((resourcePath) => phaseFiles.filter((membership) => {
        const buildFile = buildFiles[membership.value];
        return unquoteProjectValue(fileReferences[buildFile?.fileRef]?.path) === resourcePath;
      }).length);
    };
    const task3ReferenceUuids = (project) => new Set(
      Object.entries(project.pbxFileReferenceSection())
        .filter(([key, entry]) => !key.endsWith('_comment') && [
          ...intentResourcePaths,
          'Wafra/WafraLiveCaptureIntent.swift',
        ].includes(unquoteProjectValue(entry?.path)))
        .map(([key]) => key),
    );
    const groupAtPath = (project, components) => {
      let group = project.getPBXGroupByKey(project.getFirstProject().firstProject.mainGroup);
      for (const component of components) {
        const child = group?.children.find(({ comment }) => comment === component);
        group = child ? project.getPBXGroupByKey(child.value) : null;
      }
      return group;
    };
    const removeTask3XcodeState = (project) => {
      const fileReferences = project.pbxFileReferenceSection();
      const removedReferences = task3ReferenceUuids(project);
      const buildFiles = project.pbxBuildFileSection();
      const removedBuildFiles = new Set(
        Object.entries(buildFiles)
          .filter(([key, entry]) => !key.endsWith('_comment') &&
            removedReferences.has(entry?.fileRef))
          .map(([key]) => key),
      );

      for (const [sectionName, section] of Object.entries(project.hash.project.objects)) {
        if (!sectionName.endsWith('BuildPhase')) continue;
        for (const [key, phase] of Object.entries(section)) {
          if (key.endsWith('_comment') || !Array.isArray(phase?.files)) continue;
          phase.files = phase.files.filter(({ value }) => !removedBuildFiles.has(value));
        }
      }
      for (const [key, group] of Object.entries(project.hash.project.objects.PBXGroup)) {
        if (key.endsWith('_comment') || !Array.isArray(group?.children)) continue;
        group.children = group.children.filter(({ value }) => !removedReferences.has(value));
      }
      for (const uuid of removedBuildFiles) {
        delete buildFiles[uuid];
        delete buildFiles[`${uuid}_comment`];
      }
      for (const uuid of removedReferences) {
        delete fileReferences[uuid];
        delete fileReferences[`${uuid}_comment`];
      }
      const firstProject = project.getFirstProject().firstProject;
      firstProject.knownRegions = (firstProject.knownRegions || [])
        .filter((region) => unquoteProjectValue(region) !== 'ar');

      const supportingGroup = groupAtPath(project, ['Wafra', 'Supporting']);
      const groups = project.hash.project.objects.PBXGroup;
      for (const localization of intentLocalizations) {
        const child = supportingGroup?.children.find(
          ({ comment }) => comment === `${localization}.lproj`,
        );
        const localeGroup = child ? project.getPBXGroupByKey(child.value) : null;
        if (!child || (localeGroup?.children || []).length > 0) continue;
        supportingGroup.children = supportingGroup.children.filter(
          ({ value }) => value !== child.value,
        );
        delete groups[child.value];
        delete groups[`${child.value}_comment`];
      }
    };
    const addOrphanedTask3References = (project) => {
      const fileReferences = project.pbxFileReferenceSection();
      const buildFiles = project.pbxBuildFileSection();
      const wrongTarget = project.addTarget(
        'FixtureWrongTarget',
        'bundle',
        'FixtureWrongTarget',
        'app.wafra.fixture',
      );
      project.addBuildPhase(
        [],
        'PBXResourcesBuildPhase',
        'Resources',
        wrongTarget.uuid,
      );
      const wrongResources = project.pbxResourcesBuildPhaseObj(wrongTarget.uuid);

      for (const [index, resourcePath] of intentResourcePaths.entries()) {
        const localization = resourcePath.split('.')[0];
        IOSConfig.XcodeUtils.ensureGroupRecursively(
          project,
          `Wafra/Supporting/${localization}.lproj`,
        );
        const group = groupAtPath(
          project,
          ['Wafra', 'Supporting', `${localization}.lproj`],
        );
        if (!group) throw new Error(`fixture group missing for ${localization}`);
        const fileRef = project.generateUuid();
        fileReferences[fileRef] = {
          isa: 'PBXFileReference',
          name: '"WafraIntents.strings"',
          path: `"${resourcePath}"`,
          sourceTree: '"<group>"',
          fileEncoding: 4,
          lastKnownFileType: 'text.plist.strings',
          explicitFileType: 'undefined',
          includeInIndex: 0,
        };
        fileReferences[`${fileRef}_comment`] = 'WafraIntents.strings';
        group.children.push({ value: fileRef, comment: 'WafraIntents.strings' });

        if (index === 0) {
          const buildFile = project.generateUuid();
          buildFiles[buildFile] = {
            isa: 'PBXBuildFile',
            fileRef,
            fileRef_comment: 'WafraIntents.strings',
          };
          buildFiles[`${buildFile}_comment`] = 'WafraIntents.strings in Resources';
          wrongResources.files.push({
            value: buildFile,
            comment: 'WafraIntents.strings in Resources',
          });
        }
      }
      project.getFirstProject().firstProject.knownRegions.push('ar', '"ar"');
    };
    const buildSettings = (project) => Object.entries(project.pbxXCBuildConfigurationSection())
      .filter(([key, value]) => !key.endsWith('_comment') && value?.isa === 'XCBuildConfiguration')
      .map(([key, value]) => [key, value.name, value.buildSettings])
      .sort(([left], [right]) => left.localeCompare(right));
    const applyLivePlugin = async (projectRoot) => {
      const configured = require(path.join(ROOT, 'modules/wafra-live-capture/plugin'))({
        name: 'Wafra',
        slug: 'wafra',
        ios: { bundleIdentifier: 'app.wafra' },
      });
      await compileModsAsync(configured, {
        projectRoot,
        platforms: ['ios'],
      });
    };

    const pluginProjectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-live-plugin-'));
    try {
      const temporaryIosRoot = path.join(pluginProjectRoot, 'ios');
      const temporaryAppRoot = path.join(temporaryIosRoot, 'Wafra');
      const temporaryProjectRoot = path.join(temporaryIosRoot, 'Wafra.xcodeproj');
      const temporaryProjectFile = path.join(temporaryProjectRoot, 'project.pbxproj');
      fs.mkdirSync(temporaryAppRoot, { recursive: true });
      fs.cpSync(path.join(ROOT, 'ios/Wafra.xcodeproj'), temporaryProjectRoot, { recursive: true });
      fs.copyFileSync(
        path.join(ROOT, 'ios/Wafra/AppDelegate.swift'),
        path.join(temporaryAppRoot, 'AppDelegate.swift'),
      );
      const emptyFixture = parseXcodeProject(temporaryProjectFile);
      removeTask3XcodeState(emptyFixture);
      fs.writeFileSync(temporaryProjectFile, emptyFixture.writeSync());
      const parseProject = () => parseXcodeProject(temporaryProjectFile);
      const baselineParsedProject = parseProject();
      const baselineBuildSettings = buildSettings(baselineParsedProject);
      eq('empty plugin fixture starts without Task 3 resource references or memberships', [
        exactReferencePaths(baselineParsedProject),
        phaseResourceCounts(
          baselineParsedProject,
          baselineParsedProject.pbxResourcesBuildPhaseObj(wafraTargetUuid(baselineParsedProject)),
        ),
        baselineParsedProject.getFirstProject().firstProject.knownRegions
          .map(unquoteProjectValue).filter((region) => region === 'ar').length,
        // The Arabic group itself may remain: app.json's `locales` gives Expo
        // an InfoPlist.strings of its own in ar.lproj (the Face ID prompt).
        // Nothing else may be left in either group.
        intentLocalizations.map((localization) => (groupAtPath(
          baselineParsedProject,
          ['Wafra', 'Supporting', `${localization}.lproj`],
        )?.children || []).map(({ comment }) => comment).filter((name) => name !== 'InfoPlist.strings')),
      ], [[], [0, 0], 0, [[], []]]);

      await applyLivePlugin(pluginProjectRoot);
      const firstSource = fs.readFileSync(
        path.join(temporaryAppRoot, 'WafraLiveCaptureIntent.swift'),
      );
      const firstEnglishResource = path.join(
        temporaryAppRoot, 'Supporting/en.lproj/WafraIntents.strings',
      );
      const firstArabicResource = path.join(
        temporaryAppRoot, 'Supporting/ar.lproj/WafraIntents.strings',
      );
      ok('actual live-capture plugin packages exact English intent bytes in the app target',
        fs.existsSync(firstEnglishResource) &&
          fs.readFileSync(firstEnglishResource, 'utf8') === english,
        firstEnglishResource);
      ok('actual live-capture plugin packages exact Arabic intent bytes in the app target',
        fs.existsSync(firstArabicResource) &&
          fs.readFileSync(firstArabicResource, 'utf8') === arabic,
        firstArabicResource);
      const firstProject = fs.readFileSync(temporaryProjectFile);
      const firstParsedProject = parseProject();
      eq('actual live-capture plugin preserves unrelated Xcode build settings',
        buildSettings(firstParsedProject), baselineBuildSettings);
      // Expo writes the Arabic Face ID prompt into the same ar.lproj group the
      // plugin uses. The plugin must add to that group, never replace it.
      const arabicGroupFiles = (project) => (groupAtPath(
        project, ['Wafra', 'Supporting', 'ar.lproj'],
      )?.children || []).map(({ comment }) => comment).sort();
      const infoPlistStringsInResources = (project) => (project.pbxResourcesBuildPhaseObj(
        wafraTargetUuid(project),
      )?.files || []).filter(({ comment }) => comment === 'InfoPlist.strings in Resources').length;
      eq('actual live-capture plugin keeps Expo\'s localised Info.plist strings beside its own',
        [arabicGroupFiles(firstParsedProject), infoPlistStringsInResources(firstParsedProject)],
        [
          [...arabicGroupFiles(baselineParsedProject).filter((name) => name === 'InfoPlist.strings'),
            'WafraIntents.strings'].sort(),
          infoPlistStringsInResources(baselineParsedProject),
        ]);

      await applyLivePlugin(pluginProjectRoot);
      const secondSource = fs.readFileSync(
        path.join(temporaryAppRoot, 'WafraLiveCaptureIntent.swift'),
      );
      const secondProject = fs.readFileSync(temporaryProjectFile);
      const secondParsedProject = parseProject();
      ok('actual live-capture plugin writes deterministic source bytes across two passes',
        firstSource.equals(secondSource) && secondSource.equals(Buffer.from(generatedIntent)),
        secondSource.toString('utf8'));
      ok('actual live-capture plugin is byte-idempotent for the Xcode project',
        firstProject.equals(secondProject), 'project.pbxproj changed on the second plugin pass');
      eq('actual live-capture plugin preserves build settings on the second pass',
        buildSettings(secondParsedProject), baselineBuildSettings);

      const targetEntry = Object.entries(secondParsedProject.pbxNativeTargetSection())
        .find(([key, entry]) => !key.endsWith('_comment') &&
          entry?.isa === 'PBXNativeTarget' && entry.name === 'Wafra');
      const targetSources = targetEntry
        ? secondParsedProject.pbxSourcesBuildPhaseObj(targetEntry[0])?.files || []
        : [];
      const targetResources = targetEntry
        ? secondParsedProject.pbxResourcesBuildPhaseObj(targetEntry[0])?.files || []
        : [];
      const allSources = Object.values(
        secondParsedProject.hash.project.objects.PBXSourcesBuildPhase,
      ).filter((entry) => entry?.isa === 'PBXSourcesBuildPhase')
        .flatMap((entry) => entry.files || []);
      const fileReferences = Object.entries(secondParsedProject.pbxFileReferenceSection())
        .filter(([key, entry]) => !key.endsWith('_comment') &&
          entry?.path?.replaceAll('"', '') === 'Wafra/WafraLiveCaptureIntent.swift');
      eq('actual live-capture plugin targets Wafra Sources exactly once', [
        targetSources.filter((entry) => entry.comment === 'WafraLiveCaptureIntent.swift in Sources').length,
        allSources.filter((entry) => entry.comment === 'WafraLiveCaptureIntent.swift in Sources').length,
        fileReferences.length,
      ], [1, 1, 1]);
      eq('actual live-capture plugin preserves the existing history-intent membership',
        targetSources.filter((entry) => entry.comment === 'WafraMessageHistoryIntent.swift in Sources').length,
        1);
      eq('actual live-capture plugin adds both localized tables to Wafra Resources exactly once',
        targetResources.filter(
          (entry) => entry.comment === 'WafraIntents.strings in Resources',
        ).length,
        2);
      eq('actual live-capture plugin keeps one exact app-target file reference per locale',
        Object.entries(secondParsedProject.pbxFileReferenceSection())
          .filter(([key, entry]) => !key.endsWith('_comment') &&
            /(?:en|ar)\.lproj\/WafraIntents\.strings/.test(entry?.path?.replaceAll('"', '') || ''))
          .map(([, entry]) => entry.path.replaceAll('"', ''))
          .sort(),
        ['ar.lproj/WafraIntents.strings', 'en.lproj/WafraIntents.strings']);
      eq('actual live-capture plugin registers English and Arabic as app localizations',
        secondParsedProject.getFirstProject().firstProject.knownRegions
          .map((region) => String(region).replaceAll('"', ''))
          .filter((region) => region === 'ar' || region === 'en')
          .sort(),
        ['ar', 'en']);
    } finally {
      fs.rmSync(pluginProjectRoot, { recursive: true, force: true });
    }

    const repairProjectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-live-repair-'));
    try {
      const temporaryIosRoot = path.join(repairProjectRoot, 'ios');
      const temporaryAppRoot = path.join(temporaryIosRoot, 'Wafra');
      const temporaryProjectRoot = path.join(temporaryIosRoot, 'Wafra.xcodeproj');
      const temporaryProjectFile = path.join(temporaryProjectRoot, 'project.pbxproj');
      fs.mkdirSync(temporaryAppRoot, { recursive: true });
      fs.cpSync(path.join(ROOT, 'ios/Wafra.xcodeproj'), temporaryProjectRoot, { recursive: true });
      fs.copyFileSync(
        path.join(ROOT, 'ios/Wafra/AppDelegate.swift'),
        path.join(temporaryAppRoot, 'AppDelegate.swift'),
      );
      const orphanFixture = parseXcodeProject(temporaryProjectFile);
      removeTask3XcodeState(orphanFixture);
      addOrphanedTask3References(orphanFixture);
      fs.writeFileSync(temporaryProjectFile, orphanFixture.writeSync());

      const parseRepairProject = () => parseXcodeProject(temporaryProjectFile);
      const beforeRepair = parseRepairProject();
      const targetUuid = wafraTargetUuid(beforeRepair);
      const wrongTargetUuid = nativeTargetUuid(beforeRepair, 'FixtureWrongTarget');
      const baselineBuildSettings = buildSettings(beforeRepair);
      eq('repair fixture independently starts with orphan/wrong-target references only', [
        exactReferencePaths(beforeRepair),
        phaseResourceCounts(beforeRepair, beforeRepair.pbxResourcesBuildPhaseObj(targetUuid)),
        phaseResourceCounts(
          beforeRepair,
          beforeRepair.pbxResourcesBuildPhaseObj(wrongTargetUuid),
        ),
        beforeRepair.getFirstProject().firstProject.knownRegions
          .map(unquoteProjectValue).filter((region) => region === 'ar').length,
      ], [intentResourcePaths.slice().sort(), [0, 0], [1, 0], 2]);

      await applyLivePlugin(repairProjectRoot);
      const firstProject = fs.readFileSync(temporaryProjectFile);
      const firstParsedProject = parseRepairProject();
      const firstTargetUuid = wafraTargetUuid(firstParsedProject);
      eq('plugin repairs exact Wafra Resources membership without duplicate file references', [
        exactReferencePaths(firstParsedProject),
        phaseResourceCounts(
          firstParsedProject,
          firstParsedProject.pbxResourcesBuildPhaseObj(firstTargetUuid),
        ),
      ], [intentResourcePaths.slice().sort(), [1, 1]]);
      const firstWrongTargetUuid = nativeTargetUuid(firstParsedProject, 'FixtureWrongTarget');
      eq('plugin preserves the pre-existing wrong-target membership while adding Wafra Resources',
        phaseResourceCounts(
          firstParsedProject,
          firstParsedProject.pbxResourcesBuildPhaseObj(firstWrongTargetUuid),
        ), [1, 0]);
      eq('plugin repairs Arabic knownRegions registration exactly once',
        firstParsedProject.getFirstProject().firstProject.knownRegions
          .map(unquoteProjectValue).filter((region) => region === 'ar').length, 1);
      eq('repair pass preserves unrelated Xcode build settings',
        buildSettings(firstParsedProject), baselineBuildSettings);
      ok('repair pass still copies exact English and Arabic resource bytes',
        fs.readFileSync(
          path.join(temporaryAppRoot, 'Supporting/en.lproj/WafraIntents.strings'),
          'utf8',
        ) === english && fs.readFileSync(
          path.join(temporaryAppRoot, 'Supporting/ar.lproj/WafraIntents.strings'),
          'utf8',
        ) === arabic);

      await applyLivePlugin(repairProjectRoot);
      const secondProject = fs.readFileSync(temporaryProjectFile);
      const secondParsedProject = parseRepairProject();
      const secondTargetUuid = wafraTargetUuid(secondParsedProject);
      const secondWrongTargetUuid = nativeTargetUuid(secondParsedProject, 'FixtureWrongTarget');
      ok('repaired Xcode project is byte-idempotent on the second plugin pass',
        firstProject.equals(secondProject), 'project.pbxproj changed on the second repair pass');
      eq('repaired memberships, references, and region stay duplicate-free', [
        exactReferencePaths(secondParsedProject),
        phaseResourceCounts(
          secondParsedProject,
          secondParsedProject.pbxResourcesBuildPhaseObj(secondTargetUuid),
        ),
        phaseResourceCounts(
          secondParsedProject,
          secondParsedProject.pbxResourcesBuildPhaseObj(secondWrongTargetUuid),
        ),
        secondParsedProject.getFirstProject().firstProject.knownRegions
          .map(unquoteProjectValue).filter((region) => region === 'ar').length,
      ], [intentResourcePaths.slice().sort(), [1, 1], [1, 0], 1]);
    } finally {
      fs.rmSync(repairProjectRoot, { recursive: true, force: true });
    }

    const xcodeProject = fs.readFileSync(
      path.join(ROOT, 'ios/Wafra.xcodeproj/project.pbxproj'), 'utf8',
    );
    const sourcesPhase = xcodeProject.match(
      /\/\* Begin PBXSourcesBuildPhase section \*\/([\s\S]*?)\/\* End PBXSourcesBuildPhase section \*\//,
    )?.[1] || '';
    eq('generated live-capture intent appears exactly once in the Wafra Sources phase',
      sourcesPhase.match(/WafraLiveCaptureIntent\.swift in Sources/g)?.length || 0, 1);
    eq('generated live-capture intent has exactly one file reference',
      xcodeProject.match(/\/\* WafraLiveCaptureIntent\.swift \*\/ = \{isa = PBXFileReference/g)?.length || 0,
      1);
    eq('existing history intent remains exactly once in the Wafra Sources phase',
      sourcesPhase.match(/WafraMessageHistoryIntent\.swift in Sources/g)?.length || 0, 1);
  }

  {
    const generatorPath = path.join(ROOT, 'scripts/generate-ios-instant-alert.mjs');
    const checkedIn = path.join(ROOT, 'modules/wafra-live-capture/ios/WafraInstantAlertPatterns.generated.swift');
    const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-instant-alert-'));
    try {
      const output = path.join(tempDirectory, 'WafraInstantAlertPatterns.generated.swift');
      const run = spawnSync(process.execPath, [generatorPath, output], { encoding: 'utf8' });
      ok('charge-banner pattern generator runs', run.status === 0, run.stderr || run.stdout);
      eq('checked-in iPhone charge-banner patterns are regenerated from InstantAlert.kt',
        fs.readFileSync(checkedIn, 'utf8'), fs.readFileSync(output, 'utf8'));
    } finally {
      fs.rmSync(tempDirectory, { recursive: true, force: true });
    }
  }

  {
    const registryPath = path.join(ROOT, 'config/ios-bank-senders.json');
    const generatorPath = path.join(ROOT, 'scripts/generate-ios-bank-senders.mjs');
    const generatedTypeScriptPath = path.join(ROOT, 'src/lib/ios-bank-senders.generated.ts');
    const generatedSwiftPath = path.join(
      ROOT, 'modules/wafra-live-capture/ios/WafraBankSenderRegistry.generated.swift',
    );
    const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-ios-bank-senders-'));

    try {
      const generatedTypeScript = path.join(tempDirectory, 'ios-bank-senders.generated.ts');
      const generatedSwift = path.join(tempDirectory, 'WafraBankSenderRegistry.generated.swift');
      const runGenerator = (input, typeScriptOutput = generatedTypeScript, swiftOutput = generatedSwift) => spawnSync(process.execPath, [
        generatorPath, input, typeScriptOutput, swiftOutput,
      ], { encoding: 'utf8' });

      const generated = runGenerator(registryPath);
      ok('sender registry generator accepts the checked-in registry',
        generated.status === 0, generated.stderr || generated.stdout);
      eq('production sender registry remains empty without physical evidence',
        JSON.parse(fs.readFileSync(registryPath, 'utf8')), { v: 1, aliases: [] });

      const generatedAliases = execute('src/lib/ios-bank-senders.generated.ts', (id) => {
        throw new Error(`unexpected generated sender dependency ${id}`);
      });
      const senderRegistry = execute('src/lib/ios-bank-senders.ts', (id) => {
        if (id === '@/lib/ios-bank-senders.generated') return generatedAliases;
        throw new Error(`unexpected sender registry dependency ${id}`);
      });
      const { normalizeIosBankSender, iosBankSenderIdentity } = senderRegistry;
      const senderCases = [
        ['EMIRATES NBD', 'emiratesnbd'],
        ['Emirates-NBD', 'emiratesnbd'],
        ['Al_Rajhi.Bank', 'alrajhibank'],
        ['AB\u202eCD', null],
        ['', null],
        ['x'.repeat(81), null],
      ];
      for (const [input, expected] of senderCases) {
        eq(`sender normalization: ${JSON.stringify(input)}`,
          normalizeIosBankSender(input), expected);
      }
      const registryFixture = {
        v: 1,
        aliases: [{
          alias: 'EMIRATES NBD', market: 'AE', bankId: 'emirates-nbd', evidence: 'test-fixture',
        }],
      };
      ok('exact fixture sender is accepted',
        iosBankSenderIdentity('Emirates-NBD', registryFixture)?.bankId === 'emirates-nbd');
      ok('substring sender is refused',
        iosBankSenderIdentity('FAKE-EMIRATES-NBD-OFFER', registryFixture) === null);

      const duplicateRegistry = path.join(tempDirectory, 'duplicate.json');
      fs.writeFileSync(duplicateRegistry, JSON.stringify({
        v: 1,
        aliases: [
          { alias: 'EMIRATES NBD', market: 'AE', bankId: 'emirates-nbd', evidence: 'first' },
          { alias: 'Emirates-NBD', market: 'SA', bankId: 'al-rajhi', evidence: 'second' },
        ],
      }));
      const duplicate = runGenerator(duplicateRegistry);
      ok('generator rejects aliases that collide across bank identities',
        duplicate.status !== 0, duplicate.stderr || duplicate.stdout);

      const missingEvidenceRegistry = path.join(tempDirectory, 'missing-evidence.json');
      fs.writeFileSync(missingEvidenceRegistry, JSON.stringify({
        v: 1,
        aliases: [{ alias: 'EMIRATES NBD', market: 'AE', bankId: 'emirates-nbd' }],
      }));
      const missingEvidence = runGenerator(missingEvidenceRegistry);
      ok('generator rejects aliases without physical-message evidence',
        missingEvidence.status !== 0, missingEvidence.stderr || missingEvidence.stdout);

      const extraFieldRegistry = path.join(tempDirectory, 'extra-field.json');
      fs.writeFileSync(extraFieldRegistry, JSON.stringify({
        v: 1,
        aliases: [{
          alias: 'EMIRATES NBD', market: 'AE', bankId: 'emirates-nbd', evidence: 'fixture', note: 'no',
        }],
      }));
      const extraField = runGenerator(extraFieldRegistry);
      ok('generator rejects fields outside the closed alias contract',
        extraField.status !== 0, extraField.stderr || extraField.stdout);

      const extraRootFieldRegistry = path.join(tempDirectory, 'extra-root-field.json');
      fs.writeFileSync(extraRootFieldRegistry, JSON.stringify({ v: 1, aliases: [], unknown: true }));
      const extraRootField = runGenerator(extraRootFieldRegistry);
      ok('generator rejects fields outside the closed root contract',
        extraRootField.status !== 0, extraRootField.stderr || extraRootField.stdout);

      const blankEvidenceRegistry = path.join(tempDirectory, 'blank-evidence.json');
      fs.writeFileSync(blankEvidenceRegistry, JSON.stringify({
        v: 1,
        aliases: [{ alias: 'EMIRATES NBD', market: 'AE', bankId: 'emirates-nbd', evidence: '   ' }],
      }));
      const blankEvidence = runGenerator(blankEvidenceRegistry);
      ok('generator rejects blank physical-message evidence',
        blankEvidence.status !== 0, blankEvidence.stderr || blankEvidence.stdout);

      const invalidUnicodeRegistry = path.join(tempDirectory, 'invalid-unicode.json');
      fs.writeFileSync(invalidUnicodeRegistry, JSON.stringify({
        v: 1,
        aliases: [{
          alias: `BANK${String.fromCharCode(0xD800)}`, market: 'AE', bankId: 'bank-id', evidence: 'fixture',
        }],
      }));
      const invalidUnicode = runGenerator(invalidUnicodeRegistry);
      ok('generator rejects strings that cannot be represented in Swift literals',
        invalidUnicode.status !== 0, invalidUnicode.stderr || invalidUnicode.stdout);

      const unsortedRegistry = path.join(tempDirectory, 'unsorted.json');
      const sortedTypeScript = path.join(tempDirectory, 'sorted.generated.ts');
      const sortedSwift = path.join(tempDirectory, 'Sorted.generated.swift');
      fs.writeFileSync(unsortedRegistry, JSON.stringify({
        v: 1,
        aliases: [
          { alias: 'Z Bank', market: 'SA', bankId: 'z-bank', evidence: 'z' },
          { alias: 'A.Bank', market: 'AE', bankId: 'a-bank', evidence: 'a' },
        ],
      }));
      const unsorted = runGenerator(unsortedRegistry, sortedTypeScript, sortedSwift);
      ok('generator accepts a physically evidenced alias fixture',
        unsorted.status === 0, unsorted.stderr || unsorted.stdout);
      const sortedAliases = executeFile(sortedTypeScript, (id) => {
        throw new Error(`unexpected sorted sender dependency ${id}`);
      });
      eq('generator sorts aliases by normalized sender',
        sortedAliases.IOS_BANK_SENDER_ALIASES.map((entry) => entry.alias), ['A.Bank', 'Z Bank']);

      const parityRegistry = path.join(tempDirectory, 'parity.json');
      const parityTypeScript = path.join(tempDirectory, 'parity.generated.ts');
      const paritySwift = path.join(tempDirectory, 'Parity.generated.swift');
      fs.writeFileSync(parityRegistry, JSON.stringify({
        v: 1,
        aliases: [
          { alias: 'A \u0301B', market: 'AE', bankId: 'combining-bank', evidence: 'combining' },
          { alias: 'Quote"\\Bank', market: 'SA', bankId: 'bank-id"\\value', evidence: 'escaped' },
        ],
      }));
      const parity = runGenerator(parityRegistry, parityTypeScript, paritySwift);
      ok('generator accepts combining-mark and escaped-literal aliases',
        parity.status === 0, parity.stderr || parity.stdout);
      const parityAliases = executeFile(parityTypeScript, (id) => {
        throw new Error(`unexpected parity sender dependency ${id}`);
      });
      const paritySenderRegistry = execute('src/lib/ios-bank-senders.ts', (id) => {
        if (id === '@/lib/ios-bank-senders.generated') return parityAliases;
        throw new Error(`unexpected parity registry dependency ${id}`);
      });
      eq('TypeScript admits a combining mark after a removed separator',
        paritySenderRegistry.iosBankSenderIdentity('A \u0301B'),
        { market: 'AE', bankId: 'combining-bank' });
      eq('TypeScript preserves quote and backslash sender identity',
        paritySenderRegistry.iosBankSenderIdentity('Quote"\\Bank'),
        { market: 'SA', bankId: 'bank-id"\\value' });

      const paritySwiftTest = path.join(tempDirectory, 'WafraBankSenderRegistryParityTests.swift');
      const paritySwiftBinary = path.join(tempDirectory, 'WafraBankSenderRegistryParityTests');
      fs.writeFileSync(paritySwiftTest, `
import Foundation

@main
struct WafraBankSenderRegistryParityTests {
  static func main() {
    guard WafraBankSenderRegistry.identity(for: "A \\u{0301}B") == WafraBankSenderIdentity(market: "AE", bankId: "combining-bank"),
          WafraBankSenderRegistry.identity(for: #"Quote"\\Bank"#) == WafraBankSenderIdentity(market: "SA", bankId: #"bank-id"\\value"#) else {
      Foundation.exit(1)
    }
  }
}
`);
      const paritySwiftBuild = spawnSync('swiftc', [paritySwift, paritySwiftTest, '-o', paritySwiftBinary], { encoding: 'utf8' });
      const paritySwiftRun = paritySwiftBuild.status === 0
        ? spawnSync(paritySwiftBinary, [], { encoding: 'utf8' })
        : { status: -1, stderr: paritySwiftBuild.stderr || paritySwiftBuild.stdout };
      ok('Swift matches TypeScript for combining-mark and escaped sender aliases',
        paritySwiftRun.status === 0,
        paritySwiftBuild.error?.code || paritySwiftRun.error?.code ||
          paritySwiftBuild.stderr || paritySwiftBuild.stdout || paritySwiftRun.stderr || paritySwiftRun.stdout);

      const swiftTest = path.join(tempDirectory, 'WafraBankSenderRegistryTests.swift');
      const swiftBinary = path.join(tempDirectory, 'WafraBankSenderRegistryTests');
      fs.writeFileSync(swiftTest, `
import Foundation

@main
struct WafraBankSenderRegistryTests {
  static func main() {
    guard WafraBankSenderRegistry.identity(for: "A-Bank") == WafraBankSenderIdentity(market: "AE", bankId: "a-bank"),
          WafraBankSenderRegistry.identity(for: "FAKE-A-BANK-OFFER") == nil,
          WafraBankSenderRegistry.normalize("AB\\u{202E}CD") == nil else {
      Foundation.exit(1)
    }
  }
}
`);
      const swiftBuild = spawnSync('swiftc', [sortedSwift, swiftTest, '-o', swiftBinary], { encoding: 'utf8' });
      const swiftRun = swiftBuild.status === 0
        ? spawnSync(swiftBinary, [], { encoding: 'utf8' })
        : { status: -1, stderr: swiftBuild.stderr || swiftBuild.stdout };
      ok('generated Swift exactly admits and refuses sender aliases', swiftRun.status === 0,
        swiftBuild.error?.code || swiftRun.error?.code ||
          swiftBuild.stderr || swiftBuild.stdout || swiftRun.stderr || swiftRun.stdout);

      eq('generated Swift is current', fs.readFileSync(generatedSwift, 'utf8'),
        fs.readFileSync(generatedSwiftPath, 'utf8'));
      eq('generated TypeScript is current', fs.readFileSync(generatedTypeScript, 'utf8'),
        fs.readFileSync(generatedTypeScriptPath, 'utf8'));
      const swiftTypecheck = spawnSync('swiftc', ['-typecheck', generatedSwift], { encoding: 'utf8' });
      ok('generated Swift sender registry type-checks', swiftTypecheck.status === 0,
        swiftTypecheck.error?.code || swiftTypecheck.stderr || swiftTypecheck.stdout);
    } finally {
      fs.rmSync(tempDirectory, { recursive: true, force: true });
    }
  }

  {
    const identities = new Map([
      ['EMIRATESNBD', { market: 'AE', bankId: 'emirates-nbd' }],
      ['FAB', { market: 'AE', bankId: 'fab' }],
      ['FAB\n', { market: 'AE', bankId: 'fab' }],
      ['FAB\u202E', { market: 'AE', bankId: 'fab' }],
      ['ALRAJHI', { market: 'SA', bankId: 'al-rajhi' }],
      ['ENBDSPOOF', { market: 'AE', bankId: 'fab' }],
    ]);
    const identityInputs = [];
    const senderIdentity = (sender) => identities.get(
      (() => {
        identityInputs.push(sender);
        return sender.normalize('NFKC').toUpperCase().replace(/[ ._-]/g, '');
      })(),
    ) ?? null;
    const requireBuild = (id) => {
      if (id.startsWith('@/lib/')) {
        return require(path.join(ROOT, 'scripts/test/build', `${id.slice('@/lib/'.length)}.js`));
      }
      throw new Error(`unexpected local capture dependency ${id}`);
    };
    const localMessage = execute('src/lib/local-message-record.ts', (id) => {
      if (id === '@/lib/ios-bank-senders') return { iosBankSenderIdentity: senderIdentity };
      return requireBuild(id);
    });
    const localCapture = execute('src/lib/ios-local-capture.ts', (id) => {
      if (id === '@/lib/ios-bank-senders') return { iosBankSenderIdentity: senderIdentity };
      if (id === '@/lib/local-message-record') return localMessage;
      return requireBuild(id);
    });
    const productionLocalMessage = require('./build/local-message-record.js');
    const productionLocalCapture = require('./build/ios-local-capture.js');
    ok('every production alias agrees with the parser attribution bank ID',
      require('./build/ios-bank-senders.generated.js').IOS_BANK_SENDER_ALIASES.every((alias) => {
        const attributed = productionLocalMessage.attributeIosBankSender(alias.alias);
        return attributed?.market === alias.market && attributed.bankId === alias.bankId;
      }));
    const { createLaunchAlertSession } = require('./build/launch-alert-parser.js');
    const markets = require('./build/markets.js');
    const NOW = Date.parse('2026-08-25T12:00:00.000Z');
    const qualificationTypes = require('./build/types.js');
    const normalizeQualifications = qualificationTypes.normalizeLocalCaptureQualifications ??
      (() => []);
    const mergeQualifications = qualificationTypes.mergeLocalCaptureQualifications ??
      ((current) => current);
    const QUALIFICATION_TTL = 30 * 24 * 60 * 60 * 1000;
    const qualification = (id, kind, observedAt, expiresAt, extra = {}) => ({
      v: 1, id, kind, observedAt, expiresAt, ...extra,
    });
    {
      const reviewId = '20000000-0000-4000-8000-000000000001';
      const declineId = '20000000-0000-4000-8000-000000000002';
      const digestReviewId = 'a'.repeat(64);
      const merged = mergeQualifications([], [
        { id: reviewId, kind: 'review', observedAt: NOW - 2_000 },
        { id: declineId, kind: 'decline', observedAt: NOW - 1_000 },
        { id: digestReviewId, kind: 'review', observedAt: NOW - 500 },
      ], NOW);
      ok('qualification receipts contain only the closed source-free replay schema',
        merged.length === 3 && merged.every((receipt) =>
          JSON.stringify(Object.keys(receipt).sort()) ===
            JSON.stringify(['expiresAt', 'id', 'kind', 'observedAt', 'v']) &&
          receipt.expiresAt === NOW + QUALIFICATION_TTL) &&
          merged.some((receipt) => receipt.id === digestReviewId) &&
          !/(sender|body|text|merchant|amount|account|bank)/i.test(JSON.stringify(merged)),
        JSON.stringify(merged));
    }
    {
      const validId = '20000000-0000-4000-8000-000000000003';
      const duplicateId = '20000000-0000-4000-8000-000000000004';
      const normalized = normalizeQualifications([
        qualification(validId, 'review', NOW - 1_000, NOW + 1_000),
        qualification('b'.repeat(64), 'decline', NOW - 500, NOW + 1_000),
        qualification('B'.repeat(64), 'decline', NOW - 400, NOW + 1_000),
        qualification(duplicateId, 'review', NOW - 2_000, NOW + 2_000),
        qualification(duplicateId, 'decline', NOW - 2_000, NOW + 2_000),
        qualification('20000000-0000-4000-8000-000000000005', 'review', NOW - 1_000, NOW + 1_000,
          { sender: 'must-not-survive' }),
        qualification('not-a-uuid', 'review', NOW - 1_000, NOW + 1_000),
        qualification('20000000-0000-4000-8000-000000000006', 'review', NOW - 1_000, NOW),
      ], NOW);
      eq('hydration drops malformed, expired, closed-schema, and duplicate qualification identities',
        normalized.map((receipt) => receipt.id), [validId, 'b'.repeat(64)]);
    }
    {
      const oversized = Array.from({ length: 2001 }, (_, index) => qualification(
        `30000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
        'review', NOW - 10_000 + index, NOW + QUALIFICATION_TTL,
      ));
      const normalized = normalizeQualifications(oversized, NOW);
      ok('qualification hydration caps receipts at 2,000 and prunes the oldest observation',
        normalized.length === 2000 && normalized[0]?.id.endsWith('000000000002') &&
          !normalized.some((receipt) => receipt.id.endsWith('000000000001')),
        JSON.stringify({ length: normalized.length, first: normalized[0]?.id }));
    }
    {
      const newlyPersistedId = '50000000-0000-4000-8000-000000000001';
      const stale = Array.from({ length: 2000 }, (_, index) => qualification(
        `40000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
        'review', NOW - 1_000 + index, NOW + 1_000,
      ));
      const merged = mergeQualifications(stale, [{
        id: newlyPersistedId,
        kind: 'review',
        observedAt: NOW - 1_000_000,
      }], NOW);
      ok('receipt cap retains newly persisted evidence even when its observation is older',
        merged.length === 2000 && merged.some((receipt) => receipt.id === newlyPersistedId),
        JSON.stringify({ length: merged.length, retained: merged.some(
          (receipt) => receipt.id === newlyPersistedId,
        ) }));
    }
    {
      const incomingId = '70000000-0000-4000-8000-000000000001';
      const frozenClockReceipts = Array.from({ length: 2000 }, (_, index) => qualification(
        `60000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
        'review', NOW - 1_000 + index, NOW + QUALIFICATION_TTL,
      ));
      const merged = mergeQualifications(frozenClockReceipts, [{
        id: incomingId, kind: 'review', observedAt: NOW - 1_000_000,
      }], NOW);
      ok('a frozen clock reserves same-expiry capacity for an older observed incoming receipt',
        merged.length === 2000 && merged.some((receipt) => receipt.id === incomingId),
        JSON.stringify({ retained: merged.some((receipt) => receipt.id === incomingId) }));
    }
    {
      const incomingIds = [
        '70000000-0000-4000-8000-000000000002',
        '70000000-0000-4000-8000-000000000003',
      ];
      const full = Array.from({ length: 2000 }, (_, index) => qualification(
        `71000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
        'decline', NOW + index, NOW + QUALIFICATION_TTL,
      ));
      const merged = mergeQualifications(full, incomingIds.map((id, index) => ({
        id, kind: 'decline', observedAt: NOW - 2_000 - index,
      })), NOW);
      ok('capacity reservation retains every incoming receipt before pruning prior evidence',
        merged.length === 2000 && incomingIds.every((id) =>
          merged.some((receipt) => receipt.id === id)), JSON.stringify(incomingIds));
    }
    {
      const duplicateId = '72000000-0000-4000-8000-000000000001';
      ok('duplicate incoming receipt identities are rejected instead of partially retained',
        throws(() => mergeQualifications([], [
          { id: duplicateId, kind: 'review', observedAt: NOW - 1 },
          { id: duplicateId, kind: 'review', observedAt: NOW - 1 },
        ], NOW), /identity/i));
      const duplicatePrior = [
        qualification(duplicateId, 'review', NOW - 1, NOW + QUALIFICATION_TTL),
        qualification(duplicateId, 'review', NOW - 1, NOW + QUALIFICATION_TTL),
        ...Array.from({ length: 1999 }, (_, index) => qualification(
          `73000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
          'review', NOW + index, NOW + QUALIFICATION_TTL,
        )),
      ];
      const repaired = mergeQualifications(duplicatePrior, [{
        id: duplicateId, kind: 'review', observedAt: NOW - 1,
      }], NOW);
      ok('an incoming identity replaces ambiguous duplicate prior evidence and is reserved',
        repaired.length === 2000 &&
          repaired.filter((receipt) => receipt.id === duplicateId).length === 1,
        JSON.stringify({ length: repaired.length }));
    }
    {
      const tooMany = Array.from({ length: 2001 }, (_, index) => ({
        id: `74000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
        kind: 'review', observedAt: NOW + index,
      }));
      ok('a cap-plus-one incoming receipt set is rejected before partial retention',
        throws(() => mergeQualifications([], tooMany, NOW), /identity|capacity|cap/i));
    }
    const AE_BODY = 'Purchase of AED 120.00 with Debit Card ending 1234 at CARREFOUR, DUBAI. Avl Balance is AED 5,000.00.';
    const SA_BODY = 'POS purchase of SAR 125.50 at JARIR BOOKSTORE using Mada Card ending 1234. Available balance SAR 2,500.00.';
    // Distinct purchases have distinct running balances. Byte-identical bodies
    // that share one balance figure within ten minutes are ONE SMS delivered
    // twice, and the drain folds them exactly as Android's carrier fold does,
    // so a filler queue of separate events must not reuse one balance.
    const saBodyAt = (index) => SA_BODY.replace('2,500.00', `${2500 - index}.00`);
    const balanceBodyAt = (index) => `Your available balance is AED ${5000 + index}.00.`;
    // Both ends by name, and the digits of one: whose account that is, only the person knows.
    const REVIEW_BODY = 'AED 2,500.00 has been transferred to ADAM NOUR A/C XXX1111 from HANA YUSUF';
    const DECLINE_BODY = 'Your transaction of AED 1,108.00 at NOON was declined due to insufficient funds.';
    let idSequence = 1;
    const nextId = () => `00000000-0000-4000-8000-${String(idSequence++).padStart(12, '0')}`;
    const envelope = ({
      v = 1,
      id = nextId(), text = AE_BODY, sender = 'EMIRATES NBD',
      observedAt = '2026-08-25T11:00:00.000Z', source = 'message', extra,
    } = {}) => JSON.stringify({ v, id, text, sender, observedAt, source, ...extra });
    const session = (market) => createLaunchAlertSession({
      overrides: {}, activeMarket: market, pinnedCurrency: market === 'AE' ? 'AED' : 'SAR',
    });

    markets.setActiveMarket('AE');
    const parsedId = nextId();
    const parsed = localMessage.parseLocalMessageRecord(
      envelope({ id: parsedId }), new Date(NOW), 'AE', session('AE'),
    );
    ok('local parser decodes an exact v1 envelope into a financial result',
      parsed.kind === 'parsed' && parsed.market === 'AE' && parsed.row.amountFils === 12000,
      JSON.stringify(parsed));
    ok('local parser removes raw text and sender before returning a row',
      parsed.kind === 'parsed' && !Object.hasOwn(parsed.row, 'raw') &&
        !Object.hasOwn(parsed.row, 'sender') && !JSON.stringify(parsed).includes(AE_BODY),
      JSON.stringify(parsed));
    // A queue UUID names one observation, not a retained Apple Message: it
    // carries no history identity, so the ledger's same-event rule can pair it
    // with the History import copy (SHA-256(GUID)) of the same Message.
    ok('local parser gives a queue-UUID Message row no history identity',
      parsed.kind === 'parsed' && !Object.hasOwn(parsed.row, 'sourceEventId'),
      JSON.stringify(parsed));
    ok('local sender attribution agrees with the exact registry bank identity',
      parsed.kind === 'parsed' && parsed.row.bankHint === 'Emirates NBD', JSON.stringify(parsed));

    const unknownSenderEnvelope = envelope({ sender: 'UNKNOWN', text: AE_BODY });
    const unknownPreflight = localMessage.preflightLocalMessageRecord(
      unknownSenderEnvelope,
      new Date(NOW),
    );
    ok('sender-agnostic preflight keeps a valid unknown sender for the shared parser',
      unknownPreflight?.valid === true && unknownPreflight.attribution === null &&
        unknownPreflight.market === 'AE',
      JSON.stringify(unknownPreflight));
    const unknownParsed = localMessage.parseLocalMessageRecord(
      unknownSenderEnvelope,
      new Date(NOW),
      'AE',
      session('AE'),
    );
    ok('the shared parser—not the sender registry—accepts a supported unknown-sender alert',
      unknownParsed.kind === 'parsed' && unknownParsed.market === 'AE' &&
        unknownParsed.row.amountFils === 12000,
      JSON.stringify(unknownParsed));

    const digestId = '9'.repeat(64);
    const digestEnvelope = envelope({ id: digestId });
    const digestPreflight = localMessage.preflightLocalMessageRecord(
      digestEnvelope,
      new Date(NOW),
    );
    const digestParsed = localMessage.parseLocalMessageRecord(
      digestEnvelope,
      new Date(NOW),
      'AE',
      session('AE'),
    );
    ok('local capture accepts and preserves the canonical SHA-256 Message identity',
      digestPreflight?.valid === true && digestPreflight.id === digestId &&
        digestParsed.kind === 'parsed' && digestParsed.row.sourceEventId === digestId,
      JSON.stringify({ digestPreflight, digestParsed }));

    const productionSaudiEnvelope = envelope({ sender: 'ALRAJHI', text: SA_BODY });
    const productionSaudiPreflight = productionLocalMessage.preflightLocalMessageRecord(
      productionSaudiEnvelope,
      new Date(NOW),
    );
    ok('an unknown registry sender still routes from explicit Saudi launch evidence',
      productionSaudiPreflight?.valid === true &&
        productionSaudiPreflight.attribution === null &&
        productionSaudiPreflight.market === 'SA',
      JSON.stringify(productionSaudiPreflight));
    const ambiguousPreflight = productionLocalMessage.preflightLocalMessageRecord(
      envelope({ sender: 'UNKNOWN', text: 'AED 10.00 and SAR 10.00 card purchase' }),
      new Date(NOW),
    );
    ok('conflicting unknown-sender money systems fail closed at preflight',
      ambiguousPreflight?.valid === true && ambiguousPreflight.market === null,
      JSON.stringify(ambiguousPreflight));

    const invalidCases = [
      ['unknown envelope keys', envelope({ extra: { futureKey: true } })],
      ['malformed Unicode high surrogate', envelope({
        text: `AED 1.00 ${String.fromCharCode(0xD800)}`,
      })],
      ['malformed Unicode low surrogate', envelope({
        text: `AED 1.00 ${String.fromCharCode(0xDC00)}`,
      })],
      ['sender control characters', envelope({ sender: 'FAB\n' })],
      ['sender bidi controls', envelope({ sender: 'FAB\u202E' })],
      ['empty UTF-8 text', envelope({ text: '' })],
      ['oversized UTF-8 text', envelope({ text: '💳'.repeat(4097) })],
      ['negative observedAt', envelope({ observedAt: '1969-12-31T23:59:59.999Z' })],
      ['noncanonical observedAt without milliseconds', envelope({
        observedAt: '2026-08-25T11:00:00Z',
      })],
      ['noncanonical observedAt with an offset', envelope({
        observedAt: '2026-08-25T15:00:00.000+04:00',
      })],
      ['future observedAt', envelope({ observedAt: '2026-08-25T12:05:00.001Z' })],
      ['string envelope version', envelope({ v: '1' })],
      ['numeric envelope id', envelope({ id: 1 })],
      ['numeric envelope text', envelope({ text: 1 })],
      ['numeric envelope sender', envelope({ sender: 1 })],
      ['numeric envelope observedAt', envelope({ observedAt: 1 })],
      ['numeric envelope source', envelope({ source: 1 })],
      ['wrong source', envelope({ source: 'relay' })],
      ['invalid UUID', envelope({ id: 'not-a-uuid' })],
      ['uppercase SHA-256 identity', envelope({ id: 'A'.repeat(64) })],
    ];
    for (const [name, serialized] of invalidCases) {
      const result = localMessage.parseLocalMessageRecord(
        serialized, new Date(NOW), 'AE', session('AE'),
      );
      eq(`local parser rejects ${name} without source data`, result, { kind: 'invalid', milestone: 'none' });
    }
    const legacyEmptyGuidHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
    const legacyPreflight = localMessage.preflightLocalMessageRecord(
      envelope({ id: legacyEmptyGuidHash }), new Date(NOW),
    );
    const legacyParsed = localMessage.parseLocalMessageRecord(
      envelope({ id: legacyEmptyGuidHash }), new Date(NOW), 'AE', session('AE'),
    );
    ok('previously staged empty-GUID record retains the established import/review path',
      legacyPreflight?.id === legacyEmptyGuidHash && legacyPreflight.valid === true &&
      legacyParsed.kind !== 'invalid',
      JSON.stringify(legacyPreflight));
    const exactFutureBoundary = localMessage.parseLocalMessageRecord(
      envelope({ observedAt: '2026-08-25T12:05:00.000Z' }),
      new Date(NOW), 'AE', session('AE'),
    );
    ok('local parser accepts the exact configured future-skew boundary',
      exactFutureBoundary.kind !== 'invalid', JSON.stringify(exactFutureBoundary));

    let inspectedSender = null;
    let parsedMarket = null;
    const forced = localMessage.parseLocalMessageRecord(
      envelope(), new Date(NOW), 'AE', {
        inspect: (_text, sender) => { inspectedSender = sender; return null; },
        parse: (_text, _sender, _inspection, market) => {
          parsedMarket = market;
          return {
            kind: 'transaction', type: 'expense', amountFils: 100, currency: 'AED',
            merchant: 'Test', categoryGuess: 'other', categoryDeliberate: true,
          };
        },
        interpret: () => null,
        detectedMarket: () => null,
      },
    );
    ok('local parser passes exact sender to inspection and forces the registry market',
      forced.kind === 'parsed' && inspectedSender === 'EMIRATES NBD' && parsedMarket === 'AE',
      JSON.stringify({ forced, inspectedSender, parsedMarket }));

    markets.setActiveMarket('SA');
    const saParsed = localMessage.parseLocalMessageRecord(
      envelope({ text: SA_BODY, sender: 'ALRAJHI' }), new Date(NOW), 'SA', session('SA'),
    );
    ok('local parser reads a Saudi sender under the forced Saudi money system',
      saParsed.kind === 'parsed' && saParsed.market === 'SA' &&
        saParsed.row.currency === 'SAR' && saParsed.row.amountFils === 12550,
      JSON.stringify(saParsed));
    const unicode = localMessage.parseLocalMessageRecord(
      envelope({
        text: 'رصيد حسابك المتاح ٢٥٠٠ ريال',
        sender: 'ALRAJHI',
      }),
      new Date(NOW), 'SA', session('SA'),
    );
    ok('local parser accepts well-formed UTF-8 Arabic without relabelling it invalid',
      unicode.kind !== 'invalid', JSON.stringify(unicode));
    markets.setActiveMarket('AE');

    const ignored = localMessage.parseLocalMessageRecord(
      envelope({ text: 'Get 20% off at CARREFOUR when you use your card.' }),
      new Date(NOW), 'AE', session('AE'),
    );
    eq('local parser preserves Android promotion refusal semantics', ignored,
      { kind: 'ignored', market: 'AE', milestone: 'none' });
    const declined = localMessage.parseLocalMessageRecord(
      envelope({ text: DECLINE_BODY }), new Date(NOW), 'AE', session('AE'),
    );
    ok('local parser emits only source-free decline evidence',
      declined.kind === 'declined' && declined.row.reason === 'declined' &&
        !Object.hasOwn(declined.row, 'sender') && !JSON.stringify(declined).includes(DECLINE_BODY),
      JSON.stringify(declined));
    const review = localMessage.parseLocalMessageRecord(
      envelope({ text: REVIEW_BODY, sender: 'FAB' }), new Date(NOW), 'AE', session('AE'),
    );
    ok('local parser uses the shared review admission policy without returning source fields',
      review.kind === 'review' && review.item.market === 'AE' &&
        !Object.hasOwn(review.item, 'sender') && !Object.hasOwn(review.item, 'raw') &&
        !JSON.stringify(review).includes(REVIEW_BODY), JSON.stringify(review));

    const historicalParser = require('./build/historical-import.js');
    const parityFields = (row) => ({
      kind: row.kind,
      type: row.type,
      amountFils: row.amountFils,
      merchant: row.merchant,
      categoryGuess: row.categoryGuess,
      categoryDeliberate: row.categoryDeliberate,
      currency: row.currency,
      card: row.card,
      originalCurrency: row.originalCurrency,
      originalAmountMinor: row.originalAmountMinor,
      fxSource: row.fxSource,
      bankHint: row.bankHint,
      snapshotFils: row.snapshotFils,
      snapshotKind: row.snapshotKind,
    });
    const parityFixtures = [
      {
        name: 'ENBD foreign-currency purchase',
        sender: 'EMIRATES NBD',
        text: 'Purchase of USD 20.00 with Debit Card ending 4733 at CURSOR, AI POWERED IDE, +9715504. Avl Balance is AED 13,933.26.',
        overrides: {},
        kind: 'parsed',
      },
      {
        name: 'ADIB kindless Card',
        sender: 'ADIB',
        text: 'Your ADIB Card ending 4417 has been used for AED 250.00 at CARREFOUR. Your available limit is AED 8,240.00',
        overrides: {},
        kind: 'parsed',
      },
      {
        name: 'category override',
        sender: 'EMIRATES NBD',
        text: 'Purchase of AED 55.00 at MYSTERY VENDOR with card ending 1111',
        overrides: { 'mystery vendor': 'health' },
        kind: 'parsed',
      },
      {
        name: 'a transfer between two names',
        sender: 'FAB',
        text: REVIEW_BODY,
        overrides: {},
        kind: 'review',
      },
      {
        name: 'money in without a purpose',
        sender: 'FAB',
        text: 'AED 2,500.00 has been transferred to your FAB account from HANA YUSUF',
        overrides: {},
        kind: 'parsed',
      },
      {
        name: 'promotion',
        sender: 'EMIRATES NBD',
        text: 'Get 20% off at CARREFOUR when you use your card.',
        overrides: {},
        kind: 'ignored',
      },
      {
        name: 'decline',
        sender: 'EMIRATES NBD',
        text: DECLINE_BODY,
        overrides: {},
        kind: 'declined',
      },
    ];
    for (let index = 0; index < parityFixtures.length; index += 1) {
      const fixture = parityFixtures[index];
      const eventId = (index + 10).toString(16).padStart(64, '0');
      const local = localMessage.parseLocalMessageRecord(
        envelope({ id: eventId, sender: fixture.sender, text: fixture.text }),
        new Date(NOW),
        'AE',
        createLaunchAlertSession({
          overrides: fixture.overrides,
          activeMarket: 'AE',
          pinnedCurrency: 'AED',
        }),
      );
      markets.setLedgerCurrency(null);
      markets.setActiveMarket('AE');
      const historyResult = historicalParser.parseHistoricalMessageRecords([
        JSON.stringify({
          v: 1,
          id: eventId,
          text: fixture.text,
          sender: fixture.sender,
          observedAt: undefined,
          receivedAt: '2026-08-25T11:00:00.000Z',
        }),
      ], fixture.overrides, new Date(NOW));
      const parity = fixture.kind === 'parsed'
        ? local.kind === 'parsed' && historyResult.parsed.length === 1 &&
          JSON.stringify(parityFields(local.row)) ===
            JSON.stringify(parityFields(historyResult.parsed[0]))
        : fixture.kind === 'review'
          ? local.kind === 'review' && historyResult.reviewCandidates.length === 1 &&
            local.item.id === historyResult.reviewCandidates[0].id &&
            local.item.sourceKey === historyResult.reviewCandidates[0].sourceKey &&
            JSON.stringify({
              market: local.item.market,
              amount: local.item.amount,
              direction: local.item.direction,
              family: local.item.family,
            }) === JSON.stringify({
              market: historyResult.reviewCandidates[0].market,
              amount: historyResult.reviewCandidates[0].amount,
              direction: historyResult.reviewCandidates[0].direction,
              family: historyResult.reviewCandidates[0].family,
            })
          : fixture.kind === 'declined'
            ? local.kind === 'declined' && historyResult.declined.length === 1 &&
              local.row.reason === historyResult.declined[0].reason
            : local.kind === 'ignored' && historyResult.ignoredCount === 1;
      ok(`Android-equivalent parser semantics match history and local: ${fixture.name}`,
        parity,
        JSON.stringify({ local, historyResult }));
    }

    {
      // Android routes the launch grammar from the sender alone, so an
      // unlisted real sender is never parsed as a Saudi bank; iPhone capture
      // now refuses it the same way. A record with no sender (the store's
      // placeholder) keeps the body route and matches a senderless History row.
      const unlisted = localMessage.preflightLocalMessageRecord(
        envelope({ id: '8'.repeat(64), sender: 'UNLISTED-SENDER', text: SA_BODY }),
        new Date(NOW),
      );
      ok('an unlisted real sender routes no launch market, as on Android',
        unlisted?.valid === true && unlisted.market === null, JSON.stringify(unlisted));
      const eventId = '7'.repeat(64);
      const sender = 'Wafra Automation';
      const preflight = localMessage.preflightLocalMessageRecord(
        envelope({ id: eventId, sender, text: SA_BODY }),
        new Date(NOW),
      );
      const local = localMessage.parseLocalMessageRecord(
        envelope({ id: eventId, sender, text: SA_BODY }),
        new Date(NOW),
        'SA',
        createLaunchAlertSession({
          overrides: {},
          activeMarket: 'SA',
          pinnedCurrency: 'SAR',
        }),
      );
      markets.setLedgerCurrency(null);
      markets.setActiveMarket('SA');
      const history = historicalParser.parseHistoricalMessageRecords([
        JSON.stringify({
          v: 1,
          id: eventId,
          text: SA_BODY,
          receivedAt: '2026-08-25T11:00:00.000Z',
        }),
      ], {}, new Date(NOW));
      ok('all-Saudi senderless semantics match history and local',
        preflight?.market === 'SA' && local.kind === 'parsed' &&
          history.parsed.length === 1 &&
          JSON.stringify(parityFields(local.row)) ===
            JSON.stringify(parityFields(history.parsed[0])),
        JSON.stringify({ preflight, local, history }));
      markets.setActiveMarket('AE');
    }

    const BASE_STATE = {
      hydrated: true,
      marketId: 'AE',
      reviewTray: { schemaVersion: 1, pending: [], tombstones: [], templateRules: [] },
      localCaptureQualifications: [],
      accounts: [], transactions: [], budgets: [], bills: [], cardDues: [], goals: [],
      accountHints: {}, merchantOverrides: {}, lastScanTs: 0, parserVersion: 0,
      onboardingPlan: null, onboardingCurrencyEvidence: null,
    };
    const nativeQueue = (initial, firstCapturedAt = null) => {
      let rows = [...initial];
      const calls = [];
      let milestone = firstCapturedAt;
      // Mirrors WafraLiveCaptureStore.purgeExpiredUnlocked: an unacknowledged
      // record past recordTTL is deleted, counted in `dropped` and given a warning.
      let dropped = 0;
      let warningId = null;
      let expiring = new Set();
      return {
        calls,
        acknowledged: [],
        milestones: [],
        pending: () => [...rows],
        expire(ids) { expiring = new Set(ids); },
        async purgeExpired() {
          calls.push('purge');
          const before = rows.length;
          rows = rows.filter((serialized) => !expiring.has(JSON.parse(serialized).id));
          const expired = before - rows.length;
          expiring = new Set();
          if (expired > 0) { dropped += expired; warningId = `warning-${dropped}`; }
          return expired;
        },
        async listPendingRecords(limit) {
          calls.push(`list:${limit}`);
          return rows.slice(0, limit);
        },
        async acknowledgeRecords(ids) {
          calls.push('ack');
          this.acknowledged.push(...ids);
          const named = new Set(ids);
          rows = rows.filter((serialized) => !named.has(JSON.parse(serialized).id));
        },
        async getCaptureStatus() {
          return {
            enabled: true, pending: rows.length, dropped, corrupt: false,
            warningId,
            setupProofVersion: 1, setupProofAt: NOW, firstCapturedAt: milestone,
          };
        },
        async recordFirstCapturedAt(value) {
          calls.push('milestone');
          this.milestones.push(value);
          milestone = milestone === null ? value : Math.min(milestone, value);
        },
        async setCaptureEnabled() {}, async acknowledgeCaptureWarning() { return true; },
        async eraseAll() {},
      };
    };
    const ledgerAdapter = (extra = {}) => {
      let state = { ...BASE_STATE };
      let generation = 0;
      const calls = [];
      let nextTx = 1;
      const value = {
        calls,
        getState: () => state,
        getStateGeneration: () => generation,
        setState: (next) => { state = next; },
        replaceState: (next) => {
          state = next;
          generation += 1;
        },
        setMarket(id) {
          calls.push(`market:${id}`);
          state = { ...state, marketId: id };
          markets.setActiveMarket(id);
          return true;
        },
        stageReviewAlerts(items, reviewQualifications = []) {
          calls.push(`review:${items.length}`);
          const pendingIds = new Set(state.reviewTray.pending.map((item) => item.id));
          const admittedItems = items.filter((item) => !pendingIds.has(item.id));
          const admittedReviewIds = new Set(admittedItems.map((item) => item.id));
          const qualifications = reviewQualifications
            .filter((candidate) => admittedReviewIds.has(candidate.reviewId))
            .map((candidate) => candidate.qualification);
          state = {
            ...state,
            reviewTray: {
              ...state.reviewTray,
              pending: [...state.reviewTray.pending, ...admittedItems],
            },
            localCaptureQualifications: mergeQualifications(
              // The store merges at the real clock, as the coordinator's
              // expiry check does; the fixed NOW expired on 2026-09-24.
              state.localCaptureQualifications, qualifications, Date.now(),
            ),
          };
          return {
            admitted: admittedItems.length,
            qualificationIds: qualifications.map((candidate) => candidate.id),
            durable: Promise.resolve(),
            retention: () => requireBuild('@/lib/alert-review-tray')
              .reviewRetentionReceipts(state.reviewTray, items, Date.now()),
          };
        },
        importBatch(batch, qualificationMappings = []) {
          calls.push('import');
          const qualifications = qualificationMappings.map((mapping) => mapping.qualification);
          const transactions = batch.transactions.map((row) => ({ ...row, id: `local-${nextTx++}` }));
          state = {
            ...state,
            transactions: [
              ...state.transactions.filter((row) =>
                !batch.updates.some((update) => update.id === row.id && update.remove)),
              ...transactions,
            ],
            accounts: [
              ...state.accounts,
              ...batch.newAccounts.map((row, index) => ({ ...row, id: `account-${index + 1}` })),
            ],
            cardDues: [
              ...state.cardDues,
              ...batch.newDues.map((row, index) => ({ ...row, id: `due-${index + 1}` })),
            ],
            lastScanTs: Math.max(state.lastScanTs, batch.lastScanTs),
            localCaptureQualifications: mergeQualifications(
              // The store merges at the real clock, as the coordinator's
              // expiry check does; the fixed NOW expired on 2026-09-24.
              state.localCaptureQualifications, qualifications, Date.now(),
            ),
          };
          return {
            ids: transactions.map((row) => row.id),
            qualificationIds: qualifications.map((candidate) => candidate.id),
            durable: Promise.resolve(),
          };
        },
        async ensureDurable() { calls.push('ensure'); },
        ...extra,
      };
      return value;
    };
    const coordinator = (native, ledger, retireShortcutCapture = async () => 'not-needed') =>
      localCapture.createIosLocalCaptureCoordinator({ native, ledger, retireShortcutCapture });
    const coordinatorWithPlan = (native, ledger, changePlan) => {
      const importPlan = requireBuild('@/lib/import-plan');
      const captureWithPlan = execute('src/lib/ios-local-capture.ts', (id) => {
        if (id === '@/lib/ios-bank-senders') return { iosBankSenderIdentity: senderIdentity };
        if (id === '@/lib/local-message-record') return localMessage;
        if (id === '@/lib/import-plan') {
          return {
            ...importPlan,
            buildImportPlan: (...args) => changePlan(importPlan.buildImportPlan(...args)),
          };
        }
        return requireBuild(id);
      });
      return captureWithPlan.createIosLocalCaptureCoordinator({
        native,
        ledger,
        retireShortcutCapture: async () => 'not-needed',
      });
    };

    // Frozen universal-extractor probe, admitted only as an unqualified suggestion.
    {
      const eventId = 'e'.repeat(64);
      const text = 'Card purchase CAD 24.90 at MAPLE CAFE on 2026-09-05. Available balance CAD 500.00.';
      const genericEnvelope = envelope({ id: eventId, sender: 'UNLISTED-BANK', text });
      const local = productionLocalMessage.parseLocalMessageRecord(
        genericEnvelope, new Date(NOW), null, createLaunchAlertSession({ overrides: {} }),
      );
      ok('unregistered native financial alerts reach generic review without bank qualification',
        local.kind === 'review' && local.item.kind === 'universal' && local.milestone === 'none' &&
          local.item.sourceKey === `apple_message_review_source_${eventId}`, JSON.stringify(local));
      const native = nativeQueue([genericEnvelope]);
      const ledger = ledgerAdapter();
      ledger.setState({ ...BASE_STATE, marketId: 'SA' });
      const outcome = await coordinator(native, ledger).drain();
      ok('universal native review persists and acknowledges without importing or changing ledger market',
        outcome.reviews === 1 && outcome.imported === 0 && ledger.getState().marketId === 'SA' &&
          native.acknowledged.includes(eventId) && !ledger.calls.some((call) => call.startsWith('market:')),
        JSON.stringify({ outcome, calls: ledger.calls }));
      ok('universal native review cannot establish firstCapturedAt or a known-bank receipt',
        outcome.firstCapturedAt === null && native.milestones.length === 0 &&
          ledger.getState().localCaptureQualifications.length === 0);
      const failedNative = nativeQueue([genericEnvelope]);
      const failedLedger = ledgerAdapter({ stageReviewAlerts: () => ({ admitted: 1,
        durable: Promise.reject(new Error('review storage failed')) }) });
      await rejects(() => coordinator(failedNative, failedLedger).drain(), /review storage failed/);
      ok('failed universal review staging leaves the native source unacknowledged',
        failedNative.acknowledged.length === 0 && failedNative.pending().length === 1 &&
          failedNative.milestones.length === 0);
      const mixedNative = nativeQueue([
        envelope({ id: eventId, sender: 'UNLISTED-BANK', text, observedAt: '2026-08-25T10:00:00.000Z' }),
        envelope(),
      ]);
      const mixed = await coordinator(mixedNative, ledgerAdapter()).drain();
      ok('mixed native pages retain valid automatic rows without borrowing a generic review milestone',
        mixed.imported === 1 && mixed.reviews === 1 && mixedNative.acknowledged.length === 2 &&
          mixed.firstCapturedAt === Date.parse('2026-08-25T11:00:00.000Z'));
    }

    {
      const native = nativeQueue([envelope()]);
      const ledger = ledgerAdapter({ getStateGeneration: undefined });
      await rejects(() => coordinator(native, ledger).drain(), /generation/i);
      ok('a coordinator without a ledger generation accessor fails closed before mutation',
        ledger.calls.length === 0 && native.acknowledged.length === 0,
        JSON.stringify({ ledger: ledger.calls, native: native.calls }));
    }

    {
      const ae = envelope();
      const unknown = envelope({ sender: 'UNKNOWN' });
      const native = nativeQueue([ae, unknown]);
      identityInputs.length = 0;
      let identitiesBeforeMutation = [];
      const ledger = ledgerAdapter({
        importBatch: () => {
          identitiesBeforeMutation = [...identityInputs];
          return { ids: ['preflight'], durable: Promise.resolve() };
        },
      });
      await coordinator(native, ledger).drain();
      ok('the complete page identity preflight runs before any ledger mutation',
        identitiesBeforeMutation.includes('EMIRATES NBD') &&
          identitiesBeforeMutation.includes('UNKNOWN') && native.acknowledged.length === 2,
        JSON.stringify({ identitiesBeforeMutation, native: native.calls }));
    }

    {
      const aeId = nextId();
      const saId = nextId();
      const native = nativeQueue([
        envelope({ id: aeId, sender: 'EMIRATES NBD' }),
        envelope({ id: saId, sender: 'ALRAJHI', text: SA_BODY }),
      ]);
      const ledger = ledgerAdapter();
      const outcome = await coordinator(native, ledger).drain();
      // Once the AED row lands, the ledger's money is AED. The Saudi purchase
      // can never import into it, so it becomes a durable SAR Review item
      // (acknowledged only behind it) instead of switching the market,
      // wedging the queue, or being dropped.
      const saReview = ledger.getState().reviewTray.pending
        .find((item) => item.kind === 'universal' && item.event.amount.value?.currency === 'SAR');
      ok('a mixed-market page drains without wedging or switching an AED ledger to SAR',
        outcome.scanned === 2 && outcome.imported === 1 && outcome.reviews === 1 &&
          !outcome.currencyConflicts && !!saReview &&
          native.acknowledged.includes(aeId) && native.acknowledged.includes(saId) &&
          !ledger.calls.includes('market:SA') && ledger.getState().marketId === 'AE' &&
          ledger.getState().transactions.length === 1,
        JSON.stringify({ outcome, ledger: ledger.calls, native: native.calls }));
    }

    for (const [name, setter] of [
      ['missing', undefined],
      ['refused', () => false],
    ]) {
      const native = nativeQueue([envelope({ sender: 'ALRAJHI', text: SA_BODY })]);
      const ledger = ledgerAdapter({ setMarket: setter });
      await rejects(() => coordinator(native, ledger).drain(), /ledger currency/);
      ok(`${name} setMarket leaves the complete Saudi page queued`,
        native.acknowledged.length === 0 && !ledger.calls.includes('import'),
        JSON.stringify({ ledger: ledger.calls, native: native.calls }));
    }

    const recentIso = (ageMs) => new Date(Date.now() - ageMs).toISOString();
    const trayModule = requireBuild('@/lib/alert-review-tray');
    const AED_MONEY = { schemaVersion: 2, currency: 'AED', exponent: 2 };
    // Occupancy only: admission never re-validates entries already in the tray.
    // Registered reviews always describe a possible money movement.
    const BASE_REVIEW_FILLER = { kind: 'registered', parserVersion: 1 };

    {
      // H1: a real stored AED ledgerMoney with a full page of Saudi rows at
      // the head. The old coordinator set marketId SA, then the planner threw
      // ImportMoneyError on every drain and nothing behind the page moved.
      trayModule.reviewCaptureBacklog.reset();
      const saIds = Array.from({ length: 51 }, () => nextId());
      const aeId = nextId();
      const native = nativeQueue([
        ...saIds.map((id, index) => envelope({
          id, sender: 'ALRAJHI', text: saBodyAt(index), observedAt: recentIso(3_600_000 - index * 1000),
        })),
        envelope({ id: aeId, observedAt: recentIso(60_000) }),
      ]);
      const ledger = ledgerAdapter();
      ledger.setState({ ...BASE_STATE, ledgerMoney: AED_MONEY });
      const outcome = await coordinator(native, ledger).drain();
      ok('an AED ledger never switches to SAR and keeps capturing AED behind a Saudi page',
        !ledger.calls.some((call) => call.startsWith('market:')) &&
          ledger.getState().marketId === 'AE' && ledger.getState().ledgerMoney === AED_MONEY &&
          outcome.imported === 1 && ledger.getState().transactions.length === 1 &&
          native.acknowledged.includes(aeId),
        JSON.stringify({ outcome, calls: ledger.calls, pending: native.pending().length }));
      // B1: a conflicting-currency purchase is never acknowledged without a
      // durable, user-visible record. Strict retention: the foreign-currency
      // lane keeps fifty and the overflow waits at its native source instead of
      // evicting a kept purchase; nothing is lost and AED capture is not blocked.
      const tray = ledger.getState().reviewTray;
      const sarReviews = tray.pending.filter((item) => item.kind === 'universal' &&
        item.event.amount.value?.currency === 'SAR' && item.event.amount.value.exponent === 2);
      const acknowledgedSa = saIds.filter((id) => native.acknowledged.includes(id));
      ok('conflicting-currency purchases become durable SAR Review items, never silent acknowledgements',
        outcome.reviews === 50 && sarReviews.length === 50 && acknowledgedSa.length === 50 &&
          sarReviews.every((item) => item.currencyConflict === true) &&
          outcome.deferredReviews === 1 && native.pending().length === 1 &&
          saIds.every((id) => native.acknowledged.includes(id) || native.pending().some((record) => JSON.parse(record).id === id)) &&
          !tray.tombstones.some((item) => item.outcome === 'currency-evicted') &&
          trayModule.reviewCaptureBacklog.get().waiting === 1,
        JSON.stringify({ outcome, backlog: trayModule.reviewCaptureBacklog.get(), sar: sarReviews.length }));
      const hydrated = trayModule.normalizeAlertReviewTray(JSON.parse(JSON.stringify(tray)), Date.now());
      ok('SAR currency-conflict Review items survive persistence and hydration',
        hydrated.pending.length === 50 && trayModule.recentlyLostReviewCount(hydrated, Date.now(), 'currency-evicted') === 0 &&
          hydrated.pending.every((item) => item.kind === 'universal' &&
            item.event.amount.value?.currency === 'SAR' && item.channel === 'inbox' &&
            /^(?:apple_message_review_source_[0-9a-f]{64}|local_review_source_[0-9a-f]{32})$/.test(item.sourceKey)),
        JSON.stringify(hydrated.pending.slice(0, 1)));
      const promotion = requireBuild('@/lib/review-promotion');
      const sampleReview = sarReviews.at(-1);
      const plan = promotion.planReviewPromotion({
        ...ledger.getState(),
        reviewTray: hydrated,
        accounts: [{ id: 'acct-aed', name: 'Card', kind: 'card', balanceFils: 0 }],
      }, {
        reviewId: sampleReview.id, type: 'expense', accountId: 'acct-aed', title: 'Coffee',
        category: 'food', date: '2026-08-25',
        universal: {
          confirmed: true, postingStatus: 'posted',
          amount: sampleReview.event.amount.value, instrument: null,
          expectedSourceKey: sampleReview.sourceKey, expectedObservedAt: sampleReview.observedAt,
        },
      }, 'tx-promoted', Date.now());
      // Without a dated SAR→AED rate nothing is posted or relabelled; the
      // item stays in Review until the host obtains one.
      ok('an SAR Review item cannot be posted into the AED ledger without a rate',
        plan.outcome === 'refused' && plan.reason === 'fx-rate-unavailable',
        JSON.stringify(plan));
      // M2(i): identity, not only counts: the fifty first-admitted purchases are
      // kept and the newer fifty-first is the one waiting.
      ok('the kept fifty are the first admitted and the newer purchase is the one waiting',
        saIds.slice(0, 50).every((id) => native.acknowledged.includes(id)) &&
          native.pending().length === 1 && JSON.parse(native.pending()[0]).id === saIds[50] &&
          !native.acknowledged.includes(saIds[50]),
        JSON.stringify({ pending: native.pending().map((record) => JSON.parse(record).id) }));
      // M4(i): a fresh session (persisted and hydrated tray, a new coordinator,
      // an empty in-memory backlog) re-derives the waiting count once.
      const keysBefore = hydrated.pending.map((item) => item.sourceKey).sort();
      ledger.setState({ ...ledger.getState(), reviewTray: hydrated });
      trayModule.reviewCaptureBacklog.reset();
      const drainAgain = await coordinator(native, ledger).drain();
      const trayAgain = ledger.getState().reviewTray;
      ok('a second drain keeps the waiting foreign purchase queued, unduplicated and unlost',
        native.pending().length === 1 && drainAgain.imported === 0 && drainAgain.reviews === 0 &&
          trayAgain.pending.length === 50 && drainAgain.deferredReviews === 1 &&
          trayModule.reviewCaptureBacklog.get().waiting === 1 &&
          new Set(trayAgain.pending.map((item) => item.sourceKey)).size === 50 &&
          JSON.stringify(trayAgain.pending.map((item) => item.sourceKey).sort()) === JSON.stringify(keysBefore),
        JSON.stringify({ drainAgain, pending: native.pending().length, backlog: trayModule.reviewCaptureBacklog.get() }));
      // TTL: a purchase still waiting when its native record passes recordTTL
      // (30 days) is purged by the store and counted as `dropped` with a warning
      // (pinned natively in native-live-capture-store.swift). The drain must not
      // keep reporting it as waiting, acknowledge it, or invent a tray loss.
      const waitingId = JSON.parse(native.pending()[0]).id;
      native.expire([waitingId]);
      const afterExpiry = await coordinator(native, ledger).drain();
      const expiryStatus = await native.getCaptureStatus();
      ok('a waiting foreign purchase that expires natively is counted as dropped, never silently lost',
        native.pending().length === 0 && !native.acknowledged.includes(waitingId) &&
          expiryStatus.dropped === 1 && expiryStatus.warningId !== null &&
          trayModule.reviewCaptureBacklog.get().waiting === 0 && !afterExpiry.deferredReviews &&
          afterExpiry.imported === 0 && ledger.getState().reviewTray.pending.length === 50 &&
          !ledger.getState().reviewTray.tombstones.some((item) => item.outcome === 'currency-evicted'),
        JSON.stringify({ afterExpiry, expiryStatus, backlog: trayModule.reviewCaptureBacklog.get() }));
      trayModule.reviewCaptureBacklog.reset();
    }

    {
      // Convert instead of review: with a dated SAR→AED reference rate the
      // same Saudi purchase is imported into the AED ledger, keeping SAR
      // 125.50 as its original with the rate, its date and its source. Its
      // SAR balance is not relabelled as an AED balance.
      trayModule.reviewCaptureBacklog.reset();
      const saId = nextId();
      const native = nativeQueue([envelope({ id: saId, sender: 'ALRAJHI', text: SA_BODY, observedAt: recentIso(60_000) })]);
      const ledger = ledgerAdapter();
      ledger.setState({ ...BASE_STATE, ledgerMoney: AED_MONEY });
      const asked = [];
      const outcome = await localCapture.createIosLocalCaptureCoordinator({
        native, ledger, retireShortcutCapture: async () => 'not-needed',
        fxQuote: async (base, quote, date) => {
          asked.push(`${base}|${quote}|${date}`);
          return { base, quote, rate: 0.9793, date };
        },
      }).drain();
      const row = ledger.getState().transactions[0];
      ok('a Saudi purchase on an AED ledger converts with the dated rate instead of waiting in Review',
        outcome.imported === 1 && outcome.reviews === 0 && native.acknowledged.includes(saId) &&
          row?.amountFils === 12290 && row.originalCurrency === 'SAR' && row.originalMinorUnits === 12550 &&
          row.fxSource === 'reference' && row.fxRate === 0.9793 && typeof row.fxRateDate === 'string' &&
          ledger.getState().ledgerMoney === AED_MONEY && asked.length === 1 && /^SAR\|AED\|\d{4}-\d{2}-\d{2}$/.test(asked[0]),
        JSON.stringify({ outcome, row, asked, calls: ledger.calls }));
      const offlineNative = nativeQueue([envelope({ id: nextId(), sender: 'ALRAJHI', text: SA_BODY, observedAt: recentIso(30_000) })]);
      const offlineLedger = ledgerAdapter();
      offlineLedger.setState({ ...BASE_STATE, ledgerMoney: AED_MONEY });
      const offlineOutcome = await localCapture.createIosLocalCaptureCoordinator({
        native: offlineNative, ledger: offlineLedger, retireShortcutCapture: async () => 'not-needed',
        fxQuote: async () => null,
      }).drain();
      ok('offline, the same purchase keeps its original in Review and posts nothing',
        offlineOutcome.imported === 0 && offlineOutcome.reviews === 1 &&
          offlineLedger.getState().transactions.length === 0 &&
          offlineLedger.getState().reviewTray.pending[0]?.currencyConflict === true,
        JSON.stringify(offlineOutcome));
      trayModule.reviewCaptureBacklog.reset();
    }

    {
      // B1: a record with no market of its own on a conflicting page is never
      // converted by the currency conflict; only its own market can conflict.
      trayModule.reviewCaptureBacklog.reset();
      const saId = nextId();
      const genericId = nextId();
      const native = nativeQueue([
        envelope({ id: saId, sender: 'ALRAJHI', text: SA_BODY, observedAt: recentIso(120_000) }),
        envelope({ id: genericId, sender: 'UNLISTED-BANK', text: 'Card purchase CAD 24.90 at MAPLE CAFE on 2026-09-05. Available balance CAD 500.00.',
          observedAt: recentIso(60_000) }),
      ]);
      const ledger = ledgerAdapter();
      ledger.setState({ ...BASE_STATE, ledgerMoney: AED_MONEY });
      const outcome = await coordinator(native, ledger).drain();
      const pending = ledger.getState().reviewTray.pending;
      const genericReview = pending.find((item) => item.kind === 'universal' &&
        item.event.amount.value?.currency === 'CAD');
      const sarReview = pending.find((item) => item.kind === 'universal' &&
        item.event.amount.value?.currency === 'SAR');
      ok('a market-null record on a conflicting page keeps its own outcome and is not converted',
        !!sarReview && !!genericReview && outcome.imported === 0 && !outcome.currencyConflicts &&
          !ledger.calls.some((call) => call.startsWith('market:')),
        JSON.stringify({ outcome, pending: pending.map((item) => item.kind === 'universal'
          ? item.event.amount.value : item.amount) }));
      trayModule.reviewCaptureBacklog.reset();
    }

    {
      // A global review-only ledger (INR) cannot hold AED either; the row
      // becomes a durable AED Review item instead of throwing ImportMoneyError
      // forever or being dropped.
      const aeId = nextId();
      const native = nativeQueue([envelope({ id: aeId, observedAt: recentIso(60_000) })]);
      const ledger = ledgerAdapter();
      ledger.setState({ ...BASE_STATE, ledgerMoney: { schemaVersion: 2, currency: 'INR', exponent: 2 } });
      const outcome = await coordinator(native, ledger).drain();
      ok('a non-launch ledger currency stages launch-market rows for Review without importing',
        outcome.imported === 0 && outcome.reviews === 1 && !outcome.currencyConflicts &&
          ledger.getState().reviewTray.pending.some((item) => item.kind === 'universal' &&
            item.event.amount.value?.currency === 'AED') &&
          native.acknowledged.includes(aeId) && ledger.getState().marketId === 'AE' &&
          !ledger.calls.includes('import') && native.milestones.length === 0,
        JSON.stringify({ outcome, calls: ledger.calls }));
      trayModule.reviewCaptureBacklog.reset();
    }

    {
      // A market switch is undone when planning throws after it.
      const native = nativeQueue([envelope({ sender: 'ALRAJHI', text: SA_BODY })]);
      const ledger = ledgerAdapter();
      await rejects(() => coordinatorWithPlan(native, ledger, () => {
        throw new Error('synthetic plan failure');
      }).drain(), /synthetic plan failure/);
      ok('a planning failure after alignment restores the previous market and acknowledges nothing',
        ledger.getState().marketId === 'AE' &&
          ledger.calls.indexOf('market:SA') >= 0 &&
          ledger.calls.indexOf('market:AE') > ledger.calls.indexOf('market:SA') &&
          native.acknowledged.length === 0 && !ledger.calls.includes('import'),
        JSON.stringify({ calls: ledger.calls, native: native.calls }));
      markets.setActiveMarket('AE');
    }

    const withNotificationLane = (native) => Object.assign(native, {
      notificationCaptureSupported: true,
      async listPendingRecordsIncludingNotifications(limit) {
        native.calls.push(`listAll:${limit}`);
        return native.pending().slice(0, limit);
      },
      async listPendingRecords(limit) {
        native.calls.push(`listMessages:${limit}`);
        return native.pending().filter((serialized) =>
          JSON.parse(serialized).source !== 'notification').slice(0, limit);
      },
    });
    const admittingLedger = (pending) => {
      const ledger = ledgerAdapter();
      ledger.setState({ ...BASE_STATE, reviewTray: { ...BASE_STATE.reviewTray, pending } });
      // Real admission, including the protected-lane capacity refusal.
      ledger.stageReviewAlerts = (items, reviewQualifications = [], _bindings, mode) => {
        ledger.calls.push(`review:${items.length}`);
        let tray = ledger.getState().reviewTray;
        const admittedIds = new Set();
        for (const item of items) {
          const result = trayModule.admitPreparedReviewAlert(tray, item, Date.now(), mode);
          tray = result.state;
          if (result.outcome === 'admitted') admittedIds.add(item.id);
        }
        const qualifications = reviewQualifications
          .filter((candidate) => admittedIds.has(candidate.reviewId))
          .map((candidate) => candidate.qualification);
        ledger.setState({ ...ledger.getState(), reviewTray: tray,
          localCaptureQualifications: mergeQualifications(
            ledger.getState().localCaptureQualifications, qualifications, Date.now()) });
        return { admitted: admittedIds.size,
          qualificationIds: qualifications.map((candidate) => candidate.id),
          durable: Promise.resolve(),
          retention: () => trayModule.reviewRetentionReceipts(ledger.getState().reviewTray, items, Date.now()) };
      };
      return ledger;
    };
    const fillerHex = (prefix, index) => `${prefix}${String(index).padStart(8, '0')}`.padStart(32, 'f');
    const protectedFiller = (index) => ({
      ...BASE_REVIEW_FILLER,
      id: `local_review_id_${fillerHex('a', index)}`,
      sourceKey: `local_review_source_${fillerHex('a', index)}`,
      channel: 'push', observedAt: Date.now() - 10_000 + index,
      expiresAt: Date.now() + 5 * 86_400_000,
    });
    const legacyFiller = (index) => ({
      ...BASE_REVIEW_FILLER,
      id: `legacy_review_id_${String(index).padStart(8, '0')}`,
      sourceKey: `legacy_review_source_${String(index).padStart(8, '0')}`,
      channel: 'inbox', observedAt: Date.now() - 10_000 + index,
      expiresAt: Date.now() + 5 * 86_400_000,
    });

    {
      // H3(a): fifty held notification reviews at the head of the native
      // queue used to stop every later SMS page forever.
      trayModule.reviewCaptureBacklog.reset();
      const notificationIds = Array.from({ length: 50 }, () => nextId());
      const aeId = nextId();
      const native = withNotificationLane(nativeQueue([
        ...notificationIds.map((id, index) => envelope({
          id, source: 'notification', sender: 'Wafra Notification',
          text: 'Your available balance is AED 5,000.00.',
          observedAt: recentIso(3_600_000 - index * 1000),
        })),
        envelope({ id: aeId, observedAt: recentIso(60_000) }),
      ]));
      const ledger = admittingLedger(Array.from({ length: 50 }, (_, index) => protectedFiller(index)));
      const outcome = await coordinator(native, ledger).drain();
      ok('held notification reviews no longer block SMS behind them',
        outcome.imported === 1 && native.acknowledged.includes(aeId) &&
          native.calls.indexOf('listMessages:50') > native.calls.indexOf('listAll:50'),
        JSON.stringify({ outcome, calls: native.calls }));
      ok('held notification reviews stay native and are reported once as waiting for Review',
        outcome.deferredReviews === 50 && notificationIds.every((id) => !native.acknowledged.includes(id)) &&
          native.pending().length === 50 && trayModule.reviewCaptureBacklog.get().waiting === 50,
        JSON.stringify({ outcome, backlog: trayModule.reviewCaptureBacklog.get() }));
      trayModule.reviewCaptureBacklog.reset();
    }

    {
      // Orchestrator rule: informational reviews keep the evicting policy and
      // never block capture, however many arrive.
      trayModule.reviewCaptureBacklog.reset();
      const balanceIds = Array.from({ length: 60 }, () => nextId());
      const purchaseId = nextId();
      const native = nativeQueue([
        ...balanceIds.map((id, index) => envelope({
          id, text: balanceBodyAt(index), observedAt: recentIso(3_600_000 - index * 1000),
        })),
        envelope({ id: purchaseId, observedAt: recentIso(60_000) }),
      ]);
      const ledger = admittingLedger([]);
      const outcome = await coordinator(native, ledger).drain();
      const legacy = ledger.getState().reviewTray.pending;
      ok('sixty balance alerts never block a later purchase SMS',
        outcome.imported === 1 && native.acknowledged.includes(purchaseId) &&
          native.pending().length === 0 && !outcome.deferredReviews,
        JSON.stringify({ outcome, pending: native.pending().length }));
      ok('the informational lane keeps its newest fifty by eviction',
        legacy.length === 50 && legacy.every((item) => item.kind === 'universal') &&
          trayModule.reviewCaptureBacklog.get().waiting === 0, JSON.stringify(legacy.length));
      trayModule.reviewCaptureBacklog.reset();
    }

    {
      // A lane full of possible money movements drops a new informational
      // review instead of waiting or evicting a money movement.
      const balanceId = nextId();
      const native = nativeQueue([envelope({
        id: balanceId, text: 'Your available balance is AED 5,000.00.', observedAt: recentIso(60_000),
      })]);
      const fillers = Array.from({ length: 50 }, (_, index) => legacyFiller(index));
      const ledger = admittingLedger(fillers);
      const outcome = await coordinator(native, ledger).drain();
      ok('a new informational review cannot block or displace fifty pending money reviews',
        native.acknowledged.includes(balanceId) && native.pending().length === 0 &&
          !outcome.deferredReviews &&
          fillers.every((item) => ledger.getState().reviewTray.pending.includes(item)) &&
          ledger.getState().reviewTray.pending.length === 50,
        JSON.stringify({ outcome, pending: ledger.getState().reviewTray.pending.length }));
      trayModule.reviewCaptureBacklog.reset();
    }

    {
      // M2: the Message review lane used to evict its oldest entry after the
      // native record had already been acknowledged.
      trayModule.reviewCaptureBacklog.reset();
      const reviewId = nextId();
      const aeId = nextId();
      const native = nativeQueue([
        envelope({ id: reviewId, text: REVIEW_BODY, sender: 'FAB', observedAt: recentIso(120_000) }),
        envelope({ id: aeId, observedAt: recentIso(60_000) }),
      ]);
      const fillers = Array.from({ length: 50 }, (_, index) => legacyFiller(index));
      const ledger = admittingLedger(fillers);
      const outcome = await coordinator(native, ledger).drain();
      ok('a full Message review lane refuses admission and keeps the record queued',
        outcome.reviews === 0 && outcome.deferredReviews === 1 &&
          !native.acknowledged.includes(reviewId) && native.pending().length === 1 &&
          !ledger.calls.some((call) => call.startsWith('review:')) &&
          fillers.every((item) => ledger.getState().reviewTray.pending.includes(item)),
        JSON.stringify({ outcome, calls: ledger.calls }));
      ok('Message backpressure does not stop automatic capture on the same page',
        outcome.imported === 1 && native.acknowledged.includes(aeId) &&
          trayModule.reviewCaptureBacklog.get().waiting === 1);
      ledger.setState({ ...ledger.getState(), reviewTray: {
        ...ledger.getState().reviewTray, pending: fillers.slice(1),
      } });
      const retry = await coordinator(native, ledger).drain();
      ok('the deferred Message review is admitted and acknowledged once Review has room',
        retry.reviews === 1 && native.acknowledged.includes(reviewId) && native.pending().length === 0 &&
          ledger.getState().reviewTray.pending.length === 50 &&
          trayModule.reviewCaptureBacklog.get().waiting === 0,
        JSON.stringify({ retry, calls: ledger.calls }));
      trayModule.reviewCaptureBacklog.reset();
    }

    {
      // Gap A: fifty unresolved foreign-currency reviews plus a full queue
      // page of further foreign rows used to stop the Message reader, so an
      // AED purchase (and an AED review) behind them waited indefinitely.
      trayModule.reviewCaptureBacklog.reset();
      const seedIds = Array.from({ length: 50 }, () => nextId());
      const seedNative = nativeQueue(seedIds.map((id, index) => envelope({
        id, sender: 'ALRAJHI', text: saBodyAt(index), observedAt: recentIso(7_200_000 - index * 1000),
      })));
      const ledger = admittingLedger([]);
      ledger.setState({ ...ledger.getState(), ledgerMoney: AED_MONEY });
      const seeded = await coordinator(seedNative, ledger).drain();
      const seededPending = ledger.getState().reviewTray.pending;
      ok('fifty foreign-currency purchases fill their own Review lane',
        seeded.reviews === 50 && seedNative.pending().length === 0 && seededPending.length === 50 &&
          seededPending.every(trayModule.isCurrencyConflictReview) &&
          trayModule.reviewTrayCapacity(ledger.getState().reviewTray, Date.now()).legacyFull === false,
        JSON.stringify({ seeded, pending: seededPending.length }));
      const moreSa = Array.from({ length: 50 }, () => nextId());
      const aeId = nextId();
      const aeReviewId = nextId();
      // The shipped bridge (WafraLiveCaptureModule.swift) pages past held
      // records; under the fingerprint runtime policy this JS never runs on a
      // binary without it. Fifty waiting purchases fill a whole page.
      const native = withNotificationLane(nativeQueue([
        ...moreSa.map((id, index) => envelope({
          id, sender: 'ALRAJHI', text: saBodyAt(50 + index), observedAt: recentIso(3_600_000 - index * 1000),
        })),
        envelope({ id: aeReviewId, text: REVIEW_BODY, sender: 'FAB', observedAt: recentIso(120_000) }),
        envelope({ id: aeId, observedAt: recentIso(60_000) }),
      ]));
      native.listPendingRecordsExcluding = async (limit, excludeIds) => {
        native.calls.push(`listExcluding:${limit}:${excludeIds.length}`);
        const excluded = new Set(excludeIds);
        return native.pending().filter((serialized) => !excluded.has(JSON.parse(serialized).id)).slice(0, limit);
      };
      const outcome = await coordinator(native, ledger).drain();
      const tray = ledger.getState().reviewTray;
      ok('fifty unresolved foreign-currency reviews never block a later AED purchase or AED review',
        outcome.imported === 1 && native.acknowledged.includes(aeId) &&
          native.acknowledged.includes(aeReviewId) &&
          tray.pending.some((item) => !trayModule.isCurrencyConflictReview(item)) &&
          // M1: the AED purchase is a real ledger row and no AED record stays queued.
          ledger.getState().transactions.length === 1 &&
          !native.pending().some((record) => [aeId, aeReviewId].includes(JSON.parse(record).id)),
        JSON.stringify({ outcome, pending: native.pending().length, calls: native.calls,
          transactions: ledger.getState().transactions.length }));
      // M2(i): the kept fifty are exactly the first-admitted purchases.
      const seededKeys = seededPending.map((item) => item.sourceKey).sort();
      ok('the kept foreign-currency fifty are the originally admitted purchases',
        JSON.stringify(tray.pending.filter(trayModule.isCurrencyConflictReview).map((item) => item.sourceKey).sort()) ===
          JSON.stringify(seededKeys));
      ok('the foreign-currency overflow waits at its source, visible as waiting, never a silent acknowledgement',
        moreSa.every((id) => !native.acknowledged.includes(id)) && native.pending().length === moreSa.length &&
          tray.pending.filter(trayModule.isCurrencyConflictReview).length === 50 &&
          trayModule.recentlyLostReviewCount(tray, Date.now(), 'currency-evicted') === 0 &&
          trayModule.recentlyLostReviewCount(tray, Date.now(), 'evicted') === 0 &&
          outcome.deferredReviews === moreSa.length &&
          trayModule.reviewCaptureBacklog.get().waiting === moreSa.length,
        JSON.stringify({ outcome, pending: native.pending().length, tombstones: tray.tombstones.slice(0, 2),
          backlog: trayModule.reviewCaptureBacklog.get() }));
      const reloaded = trayModule.normalizeAlertReviewTray(JSON.parse(JSON.stringify(tray)), Date.now());
      ok('reloading the tray keeps the foreign-currency lane exactly and counts no loss',
        trayModule.recentlyLostReviewCount(reloaded, Date.now(), 'currency-evicted') === 0 &&
          reloaded.pending.length === tray.pending.length);
      // M2(ii): once the user resolves one foreign review, the next drain admits
      // exactly one waiting purchase, acknowledges it once and keeps the rest.
      const resolved = trayModule.resolveReviewAlert(tray, seededPending[0].id, 'dismissed', Date.now());
      ledger.setState({ ...ledger.getState(), reviewTray: resolved });
      trayModule.reviewCaptureBacklog.reset();
      const ackedBefore = native.acknowledged.length;
      const retry = await coordinator(native, ledger).drain();
      const retryTray = ledger.getState().reviewTray;
      const newlyAcked = native.acknowledged.slice(ackedBefore);
      ok('resolving one foreign review lets exactly one waiting purchase in, once',
        newlyAcked.length === 1 && newlyAcked[0] === moreSa[0] &&
          native.pending().length === moreSa.length - 1 &&
          retryTray.pending.filter(trayModule.isCurrencyConflictReview).length === 50 &&
          new Set(retryTray.pending.map((item) => item.sourceKey)).size === retryTray.pending.length &&
          retry.deferredReviews === moreSa.length - 1 &&
          trayModule.reviewCaptureBacklog.get().waiting === moreSa.length - 1 &&
          trayModule.recentlyLostReviewCount(retryTray, Date.now(), 'currency-evicted') === 0,
        JSON.stringify({ retry, newlyAcked, pending: native.pending().length, backlog: trayModule.reviewCaptureBacklog.get() }));
      trayModule.reviewCaptureBacklog.reset();

      // M3: the held-record bound (MAX_EXCLUDED_RECORDS 2000) stays. Records
      // beyond it are not read in this drain, but they remain queued natively,
      // are never acknowledged or dropped, and are counted in the capture
      // status's pending count ("Waiting to process" in Capture health).
      const boundSa = Array.from({ length: 2000 }, () => nextId());
      const boundAe = nextId();
      const boundNative = withNotificationLane(nativeQueue([
        ...boundSa.map((id, index) => envelope({
          id, sender: 'ALRAJHI', text: saBodyAt(100 + index), observedAt: recentIso(7_200_000 - index * 1000),
        })),
        envelope({ id: boundAe, observedAt: recentIso(60_000) }),
      ]));
      boundNative.listPendingRecordsExcluding = async (limit, excludeIds) => {
        boundNative.calls.push(`listExcluding:${limit}:${excludeIds.length}`);
        const excluded = new Set(excludeIds);
        return boundNative.pending().filter((serialized) => !excluded.has(JSON.parse(serialized).id)).slice(0, limit);
      };
      const boundLedger = admittingLedger(retryTray.pending);
      boundLedger.setState({ ...boundLedger.getState(), ledgerMoney: AED_MONEY });
      const bounded = await coordinator(boundNative, boundLedger).drain();
      const boundStatus = await boundNative.getCaptureStatus();
      ok('beyond the 2,000 held-record bound, records stay queued and counted, never dropped or acknowledged',
        boundNative.acknowledged.length === 0 && boundNative.pending().length === 2001 &&
          boundNative.pending().some((record) => JSON.parse(record).id === boundAe) &&
          bounded.deferredReviews === 2000 && trayModule.reviewCaptureBacklog.get().waiting === 2000 &&
          bounded.imported === 0 && boundStatus.pending === 2001 && boundStatus.dropped === 0 &&
          boundLedger.getState().reviewTray.pending.length === retryTray.pending.length,
        JSON.stringify({ bounded, status: boundStatus, acked: boundNative.acknowledged.length,
          calls: boundNative.calls.slice(-3) }));
      trayModule.reviewCaptureBacklog.reset();
    }

    {
      // Held rows: sixty same-currency money reviews waiting for Review space
      // at the head of the queue used to stop the reader, so a newer purchase
      // behind them was never captured.
      trayModule.reviewCaptureBacklog.reset();
      const heldIds = Array.from({ length: 60 }, () => nextId());
      const purchaseId = nextId();
      const native = withNotificationLane(nativeQueue([
        ...heldIds.map((id, index) => envelope({
          id, text: REVIEW_BODY, sender: 'FAB', observedAt: recentIso(3_600_000 - index * 1000),
        })),
        envelope({ id: purchaseId, observedAt: recentIso(60_000) }),
      ]));
      native.listPendingRecordsExcluding = async (limit, excludeIds) => {
        native.calls.push(`listExcluding:${limit}:${excludeIds.length}`);
        const excluded = new Set(excludeIds);
        return native.pending().filter((serialized) => !excluded.has(JSON.parse(serialized).id)).slice(0, limit);
      };
      const fillers = Array.from({ length: 50 }, (_, index) => legacyFiller(index));
      const ledger = admittingLedger(fillers);
      const outcome = await coordinator(native, ledger).drain();
      ok('sixty held money reviews at the head no longer stop capture of a newer purchase',
        outcome.imported === 1 && native.acknowledged.includes(purchaseId) && native.acknowledged.length === 1,
        JSON.stringify({ outcome, calls: native.calls }));
      ok('held money reviews stay queued, unacknowledged and untouched',
        heldIds.every((id) => !native.acknowledged.includes(id)) && native.pending().length === 60 &&
          outcome.deferredReviews === 60 && trayModule.reviewCaptureBacklog.get().waiting === 60 &&
          ledger.getState().reviewTray.pending.length === 50 &&
          fillers.every((item) => ledger.getState().reviewTray.pending.includes(item)) &&
          ledger.getState().reviewTray.tombstones.length === 0,
        JSON.stringify({ outcome, pending: native.pending().length }));
      ok('the reader pages past held records by naming them instead of re-reading one page',
        native.calls.includes('listExcluding:50:50') && native.calls.includes('listExcluding:50:60'),
        JSON.stringify(native.calls));
      ok('a page of only held records skips the encrypted write it does not need',
        !ledger.calls.includes('ensure'), JSON.stringify(ledger.calls));
      trayModule.reviewCaptureBacklog.reset();
    }

    {
      const native = nativeQueue([envelope({ sender: 'ALRAJHI', text: SA_BODY })]);
      const ledger = ledgerAdapter();
      const outcome = await coordinator(native, ledger).drain();
      ok('a SAR page aligns an initially AED ledger before parsing and planning',
        ledger.getState().marketId === 'SA' && ledger.getState().transactions[0]?.amountFils === 12550 &&
          ledger.calls.indexOf('market:SA') < ledger.calls.indexOf('import') && outcome.imported === 1,
        JSON.stringify({ state: ledger.getState(), calls: ledger.calls, outcome }));
    }

    {
      markets.setLedgerCurrency(null);
      markets.setActiveMarket('AE');
      const native = nativeQueue([productionSaudiEnvelope]);
      const ledger = ledgerAdapter();
      const outcome = await productionLocalCapture.createIosLocalCaptureCoordinator({
        native,
        ledger,
        retireShortcutCapture: async () => 'not-needed',
      }).drain();
      ok('production unknown-sender capture aligns an AED ledger from explicit Saudi evidence',
        ledger.getState().marketId === 'SA' &&
          ledger.getState().transactions[0]?.amountFils === 12550 &&
          ledger.calls.indexOf('market:SA') < ledger.calls.indexOf('import') &&
          outcome.imported === 1,
        JSON.stringify({ state: ledger.getState(), calls: ledger.calls, outcome }));
    }

    {
      const reviewEventId = '6'.repeat(64);
      const native = nativeQueue([
        envelope({ id: reviewEventId, text: REVIEW_BODY, sender: 'FAB' }),
      ]);
      const ledger = ledgerAdapter();
      const outcome = await coordinator(native, ledger).drain();
      ok('SHA-256 local review identity survives the source-free durability receipt',
        outcome.reviews === 1 &&
          ledger.getState().localCaptureQualifications.some((receipt) =>
            receipt.id === reviewEventId && receipt.kind === 'review') &&
          native.acknowledged.includes(reviewEventId),
        JSON.stringify({ outcome, state: ledger.getState(), native: native.calls }));
    }

    {
      const firstId = nextId();
      const secondId = nextId();
      const firstAt = '2026-08-25T11:00:00.000Z';
      const secondAt = '2026-08-25T11:05:00.000Z';
      // Two genuine purchases: the second leaves a lower balance. (Identical
      // text with one balance five minutes apart is a carrier re-delivery.)
      const first = envelope({ id: firstId, observedAt: firstAt });
      const second = envelope({ id: secondId, observedAt: secondAt, text: AE_BODY.replace('5,000.00', '4,880.00') });
      const native = nativeQueue([first, second]);
      const ledger = ledgerAdapter();
      const outcome = await coordinator(native, ledger).drain();
      const smsKeys = new Set(ledger.getState().transactions.map((row) => row.smsKey));
      ok('queue-UUID purchases minutes apart remain distinct events under live-row keys',
        ledger.getState().transactions.length === 2 && outcome.scanned === 2 &&
          outcome.imported === 2 && smsKeys.size === 2 &&
          smsKeys.has(`s${Date.parse(firstAt)}-12000`) && smsKeys.has(`s${Date.parse(secondAt)}-12000`),
        JSON.stringify({ state: ledger.getState(), outcome }));
      eq('acknowledgement names the exact page snapshot IDs', native.acknowledged, [firstId, secondId]);
    }

    {
      // The Saudi page above moved the ledger to Saudi Arabia. Emirates NBD texts people in both countries, and there it
      // would be the Saudi bank: this message belongs to a ledger in the UAE.
      markets.setLedgerCurrency(null);
      markets.setActiveMarket('AE');
      const sharedId = '8'.repeat(64);
      const localOutcome = productionLocalMessage.parseLocalMessageRecord(
        envelope({ id: sharedId, sender: 'EMIRATES NBD', text: AE_BODY }),
        new Date(NOW),
        'AE',
        session('AE'),
      );
      const historyOutcome = historicalParser.parseHistoricalMessageRecords([
        JSON.stringify({
          v: 1,
          id: sharedId,
          text: AE_BODY,
          sender: 'EMIRATES NBD',
          receivedAt: '2026-08-25T11:00:00.000Z',
        }),
      ], {}, new Date(NOW));
      const ledger = ledgerAdapter();
      const planner = require('./build/import-plan.js').buildImportPlan;
      const localPlan = localOutcome.kind === 'parsed'
        ? planner([localOutcome.row], ledger.getState(), 0, new Date(NOW))
        : null;
      if (localPlan) ledger.importBatch(localPlan.batch);
      const historyPlan = planner(
        historyOutcome.parsed,
        ledger.getState(),
        0,
        new Date(NOW),
        historyOutcome.declined,
      );
      ok('local and history ingestion share the exact Message identity and dedupe once',
        localOutcome.kind === 'parsed' && localPlan?.txCount === 1 &&
          ledger.getState().transactions[0]?.smsKey === `h${sharedId}` &&
          historyOutcome.parsed[0]?.sourceEventId === sharedId &&
          historyPlan.txCount === 0 && ledger.getState().transactions.length === 1,
        JSON.stringify({ localOutcome, historyOutcome, localPlan, historyPlan }));
    }

    {
      const replayId = '7'.repeat(64);
      const ledger = ledgerAdapter();
      const first = await coordinator(
        nativeQueue([envelope({ id: replayId })]),
        ledger,
      ).drain();
      ledger.calls.length = 0;
      const secondNative = nativeQueue([envelope({ id: replayId })]);
      const second = await coordinator(secondNative, ledger).drain();
      ok('an exact local Message replay is idempotent after encrypted durability',
        first.imported === 1 && second.imported === 0 &&
          ledger.getState().transactions.length === 1 &&
          ledger.getState().transactions[0]?.smsKey === `h${replayId}` &&
          ledger.calls.includes('ensure') && secondNative.acknowledged.includes(replayId),
        JSON.stringify({ first, second, state: ledger.getState(), calls: ledger.calls }));
    }

    {
      const id = nextId();
      const native = nativeQueue([envelope({ id })]);
      const existing = ledgerAdapter();
      const { sourceEventId: _sourceEventId, ...relayParsed } = parsed.row;
      const relayRow = {
        ...relayParsed,
        channel: undefined,
        captureSource: 'shortcut',
      };
      const firstPlan = require('./build/import-plan.js').buildImportPlan(
        [relayRow], existing.getState(), relayRow.smsTs,
      );
      existing.importBatch(firstPlan.batch);
      existing.calls.length = 0;
      const outcome = await coordinator(native, existing).drain();
      ok('a relay/local semantic duplicate still qualifies only after ensureDurable',
        outcome.imported === 0 && existing.calls.includes('ensure') && native.milestones.length === 1,
        JSON.stringify({ outcome, calls: existing.calls, milestones: native.milestones }));
    }

    {
      const lateLedger = ledgerAdapter();
      const seeded = ledgerAdapter();
      const seedPlan = require('./build/import-plan.js').buildImportPlan(
        [parsed.row], seeded.getState(), parsed.row.smsTs,
      );
      seeded.importBatch(seedPlan.batch);
      const lateState = seeded.getState();
      lateLedger.stageReviewAlerts = (items, qualifications = []) => ({
        admitted: items.length,
        retention: () => requireBuild('@/lib/alert-review-tray')
          .reviewRetentionReceipts(lateLedger.getState().reviewTray, items, Date.now()),
        qualificationIds: qualifications.map((candidate) => candidate.qualification.id),
        durable: Promise.resolve().then(() => {
          lateLedger.setState({
            ...lateState,
            reviewTray: { ...lateState.reviewTray, pending: items },
            localCaptureQualifications: mergeQualifications(
              lateState.localCaptureQualifications,
              qualifications.map((candidate) => candidate.qualification),
              NOW,
            ),
          });
        }),
      });
      const native = nativeQueue([
        envelope({ id: parsedId }),
        envelope({ text: REVIEW_BODY, sender: 'FAB' }),
      ]);
      const outcome = await coordinator(native, lateLedger).drain();
      ok('planning rereads ledger state after the durable review receipt',
        outcome.imported === 0 && lateLedger.calls.includes('ensure') &&
          lateLedger.getState().transactions.length === 1,
        JSON.stringify({ outcome, calls: lateLedger.calls, state: lateLedger.getState() }));
    }

    {
      const durable = deferred();
      const id = nextId();
      const native = nativeQueue([envelope({ id })]);
      let exposedPage = [];
      native.listPendingRecords = async (limit) => {
        native.calls.push(`list:${limit}`);
        exposedPage = native.pending().slice(0, limit);
        return exposedPage;
      };
      const ledger = ledgerAdapter({
        importBatch: () => ({ ids: ['tx-1'], durable: durable.promise }),
      });
      const drain = coordinator(native, ledger);
      const pending = drain.drain();
      await nextMicrotask();
      ok('raw page strings are cleared from the JavaScript bridge buffer before durability waits',
        exposedPage.length === 1 && exposedPage[0] === '', JSON.stringify(exposedPage));
      eq('source is not acknowledged before durable save', native.acknowledged, []);
      durable.resolve();
      await pending;
      eq('source is acknowledged after durable save', native.acknowledged, [id]);
    }

    {
      const native = nativeQueue([envelope()]);
      const ledger = ledgerAdapter({
        importBatch: () => ({ ids: ['tx-1'], durable: Promise.reject(new Error('disk')) }),
      });
      await rejects(() => coordinator(native, ledger).drain(), /disk/);
      eq('failed storage leaves the whole source page queued', native.acknowledged, []);
    }

    for (const replacement of ['restore', 'clear', 'load-demo']) {
      for (const kind of ['review', 'financial']) {
        const durable = deferred();
        const native = nativeQueue([
          kind === 'review'
            ? envelope({ text: REVIEW_BODY, sender: 'FAB' })
            : envelope(),
        ]);
        const ledger = kind === 'review'
          ? ledgerAdapter({
              stageReviewAlerts: (items, qualifications = []) => ({
                admitted: items.length,
                qualificationIds: qualifications.map((entry) => entry.qualification.id),
                durable: durable.promise,
              }),
            })
          : ledgerAdapter({
              importBatch: () => ({
                ids: ['old-ledger-row'], qualificationIds: [], durable: durable.promise,
              }),
            });
        const pending = coordinator(native, ledger).drain();
        await nextMicrotask();
        ledger.replaceState({
          ...BASE_STATE,
          accounts: [{ id: `${replacement}-${kind}-ledger` }],
        });
        durable.resolve();
        await rejects(() => pending, /generation|replaced/i);
        ok(`${replacement} during ${kind} durability leaves the complete native page queued`,
          native.acknowledged.length === 0 && native.milestones.length === 0,
          JSON.stringify({ acknowledged: native.acknowledged, milestones: native.milestones }));
      }
    }

    {
      const releaseMilestone = deferred();
      const milestoneStarted = deferred();
      const native = nativeQueue([envelope()]);
      const recordMilestone = native.recordFirstCapturedAt.bind(native);
      native.recordFirstCapturedAt = async (value) => {
        milestoneStarted.resolve();
        await releaseMilestone.promise;
        await recordMilestone(value);
      };
      const ledger = ledgerAdapter();
      const pending = coordinator(native, ledger).drain();
      await milestoneStarted.promise;
      ledger.replaceState({ ...BASE_STATE, accounts: [{ id: 'milestone-replacement' }] });
      releaseMilestone.resolve();
      await rejects(() => pending, /generation|replaced/i);
      ok('a replacement across the native milestone boundary prevents acknowledgement',
        native.milestones.length === 1 && native.acknowledged.length === 0,
        JSON.stringify({ acknowledged: native.acknowledged, milestones: native.milestones }));
    }

    for (const [name, record] of [
      ['financial', envelope()],
      ['review', envelope({ text: REVIEW_BODY, sender: 'FAB' })],
    ]) {
      const native = nativeQueue([record]);
      const ledger = ledgerAdapter();
      await coordinator(native, ledger).drain();
      ok(`an unchanged generation admits the ordinary ${name} durability path`,
        native.acknowledged.length === 1,
        JSON.stringify({ acknowledged: native.acknowledged, generation: ledger.getStateGeneration() }));
    }

    for (const [name, reviewStage, expectedMilestone] of [
      ['admitted', (items, qualifications = []) => ({
        admitted: items.length,
        qualificationIds: qualifications.map((candidate) => candidate.qualification.id),
        durable: Promise.resolve(),
        retention: () => items.map((item) => ({
          sourceKey: requireBuild('@/lib/alert-review-tray').reviewSourceKeyOf(item), outcome: 'pending' })),
      }), 1],
      ['refused', () => ({ admitted: 0, qualificationIds: [], durable: Promise.resolve() }), 0],
      ['rejected', (_items, qualifications = []) => ({
        admitted: 1,
        qualificationIds: qualifications.map((candidate) => candidate.qualification.id),
        durable: Promise.reject(new Error('review disk')),
      }), null],
    ]) {
      const native = nativeQueue([envelope({ text: REVIEW_BODY, sender: 'FAB' })]);
      const ledger = ledgerAdapter({ stageReviewAlerts: reviewStage });
      if (name === 'rejected') {
        await rejects(() => coordinator(native, ledger).drain(), /review disk/);
        ok('a rejected review durability receipt leaves its page queued', native.acknowledged.length === 0);
      } else {
        const outcome = await coordinator(native, ledger).drain();
        ok(`${name} review receipt controls review qualification`,
          native.milestones.length === expectedMilestone &&
            outcome.reviews === (name === 'admitted' ? 1 : 0),
          JSON.stringify({ outcome, milestones: native.milestones }));
      }
    }

    {
      const earlierId = nextId();
      const laterId = nextId();
      const earlierAt = '2026-08-25T10:00:00.000Z';
      const laterAt = '2026-08-25T10:30:00.000Z';
      const native = nativeQueue([
        envelope({ id: earlierId, text: REVIEW_BODY, sender: 'FAB', observedAt: earlierAt }),
        envelope({ id: laterId, text: REVIEW_BODY, sender: 'FAB', observedAt: laterAt }),
      ]);
      const ledger = ledgerAdapter();
      ledger.stageReviewAlerts = (items, qualifications = []) => {
        const admittedItem = items[1];
        const admitted = qualifications.find((candidate) => candidate.reviewId === admittedItem.id) ?? {
          reviewId: admittedItem.id,
          qualification: { id: laterId, kind: 'review', observedAt: Date.parse(laterAt) },
        };
        ledger.setState({
          ...ledger.getState(),
          reviewTray: {
            ...ledger.getState().reviewTray,
            pending: [admittedItem],
          },
          localCaptureQualifications: mergeQualifications(
            ledger.getState().localCaptureQualifications, [admitted.qualification], NOW,
          ),
        });
        return {
          admitted: 1,
          qualificationIds: [admitted.qualification.id],
          durable: Promise.resolve(),
          retention: () => requireBuild('@/lib/alert-review-tray')
            .reviewRetentionReceipts(ledger.getState().reviewTray, items, Date.now()),
        };
      };
      const outcome = await coordinator(native, ledger).drain();
      ok('an earlier rejected review cannot outrank the exact later admitted identity',
        outcome.reviews === 1 && native.milestones[0] === Date.parse(laterAt) &&
          ledger.getState().localCaptureQualifications[0]?.id === laterId,
        JSON.stringify({ outcome, milestones: native.milestones,
          receipts: ledger.getState().localCaptureQualifications }));
    }

    for (const [name, qualificationIds] of [
      ['duplicate', (id) => [id, id]],
      ['malformed', () => [null]],
      ['candidate mismatch', () => ['ffffffff-ffff-4fff-8fff-ffffffffffff']],
    ]) {
      const id = nextId();
      const native = nativeQueue([envelope({ id, text: REVIEW_BODY, sender: 'FAB' })]);
      const ledger = ledgerAdapter({
        stageReviewAlerts: (_items, qualifications = []) => ({
          admitted: 1,
          qualificationIds: qualificationIds(qualifications[0]?.qualification.id ?? id),
          durable: Promise.resolve(),
        }),
      });
      await rejects(() => coordinator(native, ledger).drain(), /review receipt|qualification/i);
      ok(`${name} review qualification identities fail closed before milestone and ack`,
        native.milestones.length === 0 && native.acknowledged.length === 0,
        JSON.stringify({ milestones: native.milestones, acknowledged: native.acknowledged }));
    }

    {
      const firstId = nextId();
      const secondId = nextId();
      const native = nativeQueue([
        envelope({ id: firstId, text: REVIEW_BODY, sender: 'FAB' }),
        envelope({ id: secondId, text: REVIEW_BODY, sender: 'FAB' }),
      ]);
      const ledger = ledgerAdapter({
        stageReviewAlerts: (_items, qualifications = []) => ({
          admitted: 2,
          qualificationIds: [
            qualifications[0]?.qualification.id,
            qualifications[0]?.qualification.id,
          ],
          durable: Promise.resolve(),
        }),
      });
      await rejects(() => coordinator(native, ledger).drain(), /review receipt|qualification/i);
      ok('duplicate review identities fail even when receipt count matches admission count',
        native.milestones.length === 0 && native.acknowledged.length === 0,
        JSON.stringify({ milestones: native.milestones, acknowledged: native.acknowledged }));
    }

    {
      const id = nextId();
      const native = nativeQueue([envelope({ id, text: REVIEW_BODY, sender: 'FAB' })]);
      const ledger = ledgerAdapter();
      let durableAttempts = 0;
      ledger.ensureDurable = async () => {
        durableAttempts += 1;
        if (durableAttempts === 1) throw new Error('later ledger fence');
      };
      const drain = coordinator(native, ledger);
      await rejects(() => drain.drain(), /later ledger fence/);
      ok('durable review admission keeps an atomic source-free qualification after a later fence fails',
        ledger.getState().localCaptureQualifications.some((receipt) => receipt.id === id) &&
          native.milestones.length === 0 && native.acknowledged.length === 0,
        JSON.stringify({ state: ledger.getState(), native }));
      await nextMicrotask();
      const retried = await drain.drain();
      ok('a retry qualifies the duplicate review from its persisted receipt',
        retried.reviews === 0 && native.milestones.length === 1 &&
          native.acknowledged[0] === id,
        JSON.stringify({ retried, milestones: native.milestones }));
    }

    {
      const id = nextId();
      const native = nativeQueue([envelope({ id, text: REVIEW_BODY, sender: 'FAB' })]);
      const recordMilestone = native.recordFirstCapturedAt.bind(native);
      let milestoneAttempts = 0;
      native.recordFirstCapturedAt = async (value) => {
        milestoneAttempts += 1;
        if (milestoneAttempts === 1) throw new Error('milestone disk');
        return recordMilestone(value);
      };
      const firstLedger = ledgerAdapter();
      await rejects(() => coordinator(native, firstLedger).drain(), /milestone disk/);
      const persistedState = JSON.parse(JSON.stringify(firstLedger.getState()));
      ok('review qualification is durable before a milestone failure',
        persistedState.localCaptureQualifications.some((receipt) => receipt.id === id) &&
          native.acknowledged.length === 0, JSON.stringify(persistedState));
      const recreatedLedger = ledgerAdapter();
      recreatedLedger.setState(persistedState);
      const retried = await coordinator(native, recreatedLedger).drain();
      ok('coordinator and ledger recreation replay the persisted review qualification',
        retried.reviews === 0 && native.milestones.length === 1 &&
          native.acknowledged[0] === id && milestoneAttempts === 2,
        JSON.stringify({ retried, milestones: native.milestones, milestoneAttempts }));
    }

    {
      const declinedId = nextId();
      const native = nativeQueue([envelope({ id: declinedId, text: DECLINE_BODY })]);
      const ledger = ledgerAdapter();
      const outcome = await coordinator(native, ledger).drain();
      ok('a no-op decline is acknowledged without claiming a milestone',
        outcome.declined === 0 && native.milestones.length === 0 &&
          native.acknowledged[0] === declinedId,
        JSON.stringify({ outcome, native }));
    }

    {
      const observedAt = '2026-08-25T10:30:00.000Z';
      const ts = Date.parse(observedAt);
      const native = nativeQueue([envelope({ text: DECLINE_BODY, observedAt })]);
      const ledger = ledgerAdapter();
      ledger.setState({
        ...ledger.getState(),
        transactions: [{
          id: 'prior-decline', type: 'expense', amountFils: 110800, category: 'other',
          accountId: 'main', title: 'Noon', date: '2026-08-25', source: 'sms',
          ts, smsKey: `h00000000-0000-4000-8000-${String(idSequence - 1).padStart(12, '0')}`,
        }],
      });
      const outcome = await coordinator(native, ledger).drain();
      ok('an admitted decline reconciliation qualifies from the planner receipt only',
        outcome.declined === 1 && native.milestones[0] === ts,
        JSON.stringify({ outcome, calls: ledger.calls, milestones: native.milestones }));
    }

    {
      const id = nextId();
      const observedAt = '2026-08-25T10:30:00.000Z';
      const ts = Date.parse(observedAt);
      const native = nativeQueue([envelope({ id, text: DECLINE_BODY, observedAt })]);
      const ledger = ledgerAdapter();
      ledger.setState({
        ...ledger.getState(),
        transactions: [{
          id: 'planner-attested-row', type: 'expense', amountFils: 110800,
          category: 'other', accountId: 'main', title: 'Noon', date: '2026-08-25',
          source: 'sms', ts, smsKey: `s${ts}-110800`,
        }],
      });
      const drain = coordinatorWithPlan(native, ledger, (plan) => ({
        ...plan,
        declineReconciliations: [{
          localRecordId: id,
          removedTransactionId: 'different-ledger-row',
        }],
      }));
      await rejects(() => drain.drain(), /decline|qualification|mapping/i);
      ok('a planner removal mapping mismatch fails before import, milestone, or ack',
        !ledger.calls.includes('import') && native.milestones.length === 0 &&
          native.acknowledged.length === 0,
        JSON.stringify({ ledger: ledger.calls, native }));
    }

    {
      const earlierId = nextId();
      const laterId = nextId();
      const earlierAt = '2026-08-25T10:00:00.000Z';
      const laterAt = '2026-08-25T10:30:00.000Z';
      const laterTs = Date.parse(laterAt);
      const native = nativeQueue([
        envelope({ id: earlierId, text: DECLINE_BODY, observedAt: earlierAt }),
        envelope({ id: laterId, text: DECLINE_BODY, observedAt: laterAt }),
      ]);
      const recordMilestone = native.recordFirstCapturedAt.bind(native);
      let milestoneAttempts = 0;
      native.recordFirstCapturedAt = async (value) => {
        milestoneAttempts += 1;
        if (milestoneAttempts === 1) throw new Error('decline milestone disk');
        return recordMilestone(value);
      };
      const ledger = ledgerAdapter();
      ledger.setState({
        ...ledger.getState(),
        transactions: [{
          id: 'later-prior-decline', type: 'expense', amountFils: 110800, category: 'other',
          accountId: 'main', title: 'Noon', date: '2026-08-25', source: 'sms',
          ts: laterTs, smsKey: `s${laterTs}-110800`,
        }],
      });
      const drain = coordinator(native, ledger);
      await rejects(() => drain.drain(), /decline milestone disk/);
      ok('only the later reconciled decline identity is persisted atomically with removal',
        ledger.getState().transactions.length === 0 &&
          JSON.stringify(ledger.getState().localCaptureQualifications.map((receipt) => receipt.id)) ===
            JSON.stringify([laterId]) && native.acknowledged.length === 0,
        JSON.stringify({ state: ledger.getState(), native }));
      await nextMicrotask();
      const retried = await drain.drain();
      ok('a retry qualifies a now-no-op decline from its persisted exact receipt',
        retried.declined === 0 && native.milestones[0] === laterTs &&
          native.acknowledged.length === 2,
        JSON.stringify({ retried, milestones: native.milestones }));
    }

    for (const [name, qualificationIds] of [
      ['duplicate', (id) => [id, id]],
      ['malformed', () => [null]],
      ['candidate mismatch', () => ['eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee']],
    ]) {
      const id = nextId();
      const observedAt = '2026-08-25T10:30:00.000Z';
      const ts = Date.parse(observedAt);
      const native = nativeQueue([envelope({ id, text: DECLINE_BODY, observedAt })]);
      const ledger = ledgerAdapter({
        importBatch: (_batch, qualificationMappings = []) => ({
          ids: [],
          qualificationIds: qualificationIds(
            qualificationMappings[0]?.qualification.id ?? id,
          ),
          durable: Promise.resolve(),
        }),
      });
      ledger.setState({
        ...ledger.getState(),
        transactions: [{
          id: `receipt-${name}`, type: 'expense', amountFils: 110800, category: 'other',
          accountId: 'main', title: 'Noon', date: '2026-08-25', source: 'sms',
          ts, smsKey: `s${ts}-110800`,
        }],
      });
      await rejects(() => coordinator(native, ledger).drain(), /decline receipt|qualification/i);
      ok(`${name} decline qualification identities fail closed before milestone and ack`,
        native.milestones.length === 0 && native.acknowledged.length === 0,
        JSON.stringify({ milestones: native.milestones, acknowledged: native.acknowledged }));
    }

    {
      const firstId = nextId();
      const secondId = nextId();
      const firstAt = '2026-08-25T10:20:00.000Z';
      const secondAt = '2026-08-25T10:30:00.000Z';
      const firstTs = Date.parse(firstAt);
      const secondTs = Date.parse(secondAt);
      const native = nativeQueue([
        envelope({ id: firstId, text: DECLINE_BODY, observedAt: firstAt }),
        envelope({ id: secondId, text: DECLINE_BODY, observedAt: secondAt }),
      ]);
      const ledger = ledgerAdapter({
        importBatch: (_batch, qualificationMappings = []) => ({
          ids: [],
          qualificationIds: [
            qualificationMappings[0]?.qualification.id,
            qualificationMappings[0]?.qualification.id,
          ],
          durable: Promise.resolve(),
        }),
      });
      ledger.setState({
        ...ledger.getState(),
        transactions: [firstTs, secondTs].map((ts, index) => ({
          id: `duplicate-decline-${index}`, type: 'expense', amountFils: 110800,
          category: 'other', accountId: 'main', title: 'Noon', date: '2026-08-25',
          source: 'sms', ts, smsKey: `s${ts}-110800`,
        })),
      });
      await rejects(() => coordinator(native, ledger).drain(), /decline receipt|qualification/i);
      ok('duplicate decline identities fail even when receipt count matches reconciliation count',
        native.milestones.length === 0 && native.acknowledged.length === 0,
        JSON.stringify({ milestones: native.milestones, acknowledged: native.acknowledged }));
    }

    {
      const financialId = nextId();
      const noOpDeclineId = nextId();
      const native = nativeQueue([
        envelope({ id: financialId }),
        envelope({ id: noOpDeclineId, text: DECLINE_BODY }),
      ]);
      const ledger = ledgerAdapter({
        importBatch: () => ({
          ids: ['financial-row'],
          qualificationIds: [noOpDeclineId],
          durable: Promise.resolve(),
        }),
      });
      await rejects(() => coordinator(native, ledger).drain(), /decline receipt|qualification/i);
      ok('an import receipt cannot qualify a planner-refused no-op decline',
        native.milestones.length === 0 && native.acknowledged.length === 0,
        JSON.stringify({ milestones: native.milestones, acknowledged: native.acknowledged }));
    }

    {
      const id = nextId();
      const native = nativeQueue([envelope({ id })]);
      const acknowledge = native.acknowledgeRecords.bind(native);
      let acknowledgements = 0;
      native.acknowledgeRecords = async (ids) => {
        acknowledgements += 1;
        if (acknowledgements === 1) throw new Error('native ack disk');
        return acknowledge(ids);
      };
      const ledger = ledgerAdapter();
      const drain = coordinator(native, ledger);
      await rejects(() => drain.drain(), /native ack disk/);
      ok('milestone success survives a later acknowledgement failure',
        native.milestones.length === 1 && native.pending().length === 1,
        JSON.stringify({ milestones: native.milestones, pending: native.pending().length }));
      await nextMicrotask();
      await drain.drain();
      ok('ack retry preserves the one native milestone and drains the exact queued record',
        native.milestones.length === 1 && native.acknowledged[0] === id &&
          native.pending().length === 0,
        JSON.stringify({ milestones: native.milestones, acknowledged: native.acknowledged }));
    }

    // First capture is evidence of recognized bank information, not evidence
    // that a new expense was added. Use the production sender registry,
    // parser, planner and qualification policy; only storage durability waits.
    for (const fixture of [
      {
        name: 'ADCB credit-card statement', kind: 'cardStatement',
        text: 'Cr.Card XXX9426 Billing alert: Total due to avoid fin. charges: AED9249.64. Due date Sep 30 2026; Pay min. AED462.48 by due date to avoid AED241.50 late fees.',
        observedAt: '2026-09-29T08:00:00.000Z',
      },
      {
        name: 'ADCB credit-card payment receipt', kind: 'cardPayment',
        text: 'Your payment of AED 9251 against Credit Card no. XXX9426 was received at 12:10 PM on 30/09/2026. Thank you.',
        observedAt: '2026-09-30T08:10:00.000Z',
      },
    ]) {
      const id = nextId();
      const now = Date.parse('2026-09-30T08:30:00.000Z');
      const serialized = envelope({ id, sender: 'ADCB', text: fixture.text, observedAt: fixture.observedAt });
      const parsed = productionLocalMessage.parseLocalMessageRecord(serialized, new Date(now), 'AE', session('AE'));
      ok(`${fixture.name} is recognized by the production parser as its own financial kind`,
        parsed.kind === 'parsed' && parsed.row.kind === fixture.kind &&
          parsed.row.card?.last4 === '9426', JSON.stringify(parsed));
      if (parsed.kind !== 'parsed' || parsed.row.kind !== fixture.kind) {
        throw new Error(`${fixture.name} did not reach the financial parser path`);
      }
      const native = nativeQueue([serialized]);
      const ledger = ledgerAdapter();
      ledger.setState({ ...ledger.getState(), ledgerMoney: AED_MONEY,
        accounts: [{ id: 'adcb-9426', name: 'ADCB Credit Card', kind: 'card', cardType: 'credit',
          bankName: 'ADCB', last4: '9426', openingFils: 0, color: '#000000' }],
      });
      const staged = deferred();
      const durable = deferred();
      const importBatch = ledger.importBatch.bind(ledger);
      ledger.importBatch = (batch, mappings) => {
        const receipt = importBatch(batch, mappings);
        staged.resolve();
        return { ...receipt, durable: durable.promise };
      };
      const pending = productionLocalCapture.createIosLocalCaptureCoordinator({
        native, ledger, now: () => now, retireShortcutCapture: async () => 'not-needed',
      }).drain();
      await Promise.race([staged.promise, pending.then(() => {
        throw new Error(`${fixture.name} finished without a financial import`);
      })]);
      ok(`${fixture.name} cannot qualify or acknowledge before its financial write is durable`,
        native.milestones.length === 0 && native.acknowledged.length === 0 && native.pending().length === 1,
        JSON.stringify({ milestones: native.milestones, acknowledged: native.acknowledged }));
      durable.resolve();
      const outcome = await pending;
      const stored = ledger.getState();
      ok(`${fixture.name} qualifies the first bank capture after durable processing`,
        outcome.firstCapturedAt === Date.parse(fixture.observedAt) && outcome.reviews === 0 &&
          native.milestones.length === 1 && native.milestones[0] === Date.parse(fixture.observedAt) &&
          native.acknowledged.length === 1 && native.acknowledged[0] === id && native.pending().length === 0,
        JSON.stringify({ outcome, milestones: native.milestones, acknowledged: native.acknowledged }));
      if (fixture.kind === 'cardStatement') {
        const due = stored.cardDues[0];
        ok('statement-only first capture records the stated due and minimum without inventing a transaction',
          outcome.imported === 0 && stored.transactions.length === 0 && stored.cardDues.length === 1 &&
            due.accountId === 'adcb-9426' && due.totalDueFils === 924964 && due.minDueFils === 46248 &&
            due.minDueEstimated !== true && due.dueDate === '2026-09-30' &&
            ledger.calls.indexOf('ensure') > ledger.calls.indexOf('import'),
          JSON.stringify({ outcome, dues: stored.cardDues, calls: ledger.calls }));
      } else {
        const payment = stored.transactions[0];
        const { isIncome, isSpending } = requireBuild('@/lib/ledger');
        ok('payment-receipt first capture records a settlement rather than spending or earned income',
          outcome.imported === 1 && stored.transactions.length === 1 && stored.cardDues.length === 0 &&
            payment.accountId === 'adcb-9426' && payment.amountFils === 925100 && payment.type === 'income' &&
            payment.isTransfer === true && payment.cardPaymentSide === 'receipt' &&
            !isSpending(payment) && !isIncome(payment),
          JSON.stringify({ outcome, payment }));
      }
    }

    {
      const native = nativeQueue([envelope({ text: 'Your available balance is AED 5,000.00.' })]);
      const ledger = ledgerAdapter();
      const outcome = await coordinator(native, ledger).drain();
      ok('a balance-only page stays informational review and crosses durability before acknowledgement',
        outcome.reviews === 1 && outcome.imported === 0 && outcome.firstCapturedAt === null &&
          ledger.calls.includes('ensure') && native.acknowledged.length === 1,
        JSON.stringify({ outcome, calls: ledger.calls }));
    }

    {
      const native = nativeQueue([envelope({ text: 'Get 20% off at CARREFOUR when you use your card.' })]);
      const ledger = ledgerAdapter();
      const outcome = await coordinator(native, ledger).drain();
      ok('an all-ignored promotion page still crosses ensureDurable before acknowledgement',
        outcome.ignored === 1 && outcome.reviews === 0 && ledger.calls.includes('ensure') &&
          native.acknowledged.length === 1, JSON.stringify({ outcome, calls: ledger.calls }));
    }

    {
      // Informational balance reviews never wait for Review space, so the
      // page bound alone stops this drain.
      const rows = Array.from({ length: 2050 }, (_, index) => envelope({
        id: `10000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
        text: 'Your available balance is AED 5,000.00.',
      }));
      const native = nativeQueue(rows);
      const ledger = ledgerAdapter();
      const pending = coordinator(native, ledger).drain();
      await nextMicrotask();
      ok('multi-page draining yields instead of consuming all pages in one turn',
        native.acknowledged.length < 2000, native.acknowledged.length);
      const outcome = await pending;
      ok('drain stops at the exact 40-by-50 queue capacity bound',
        outcome.scanned === 2000 && native.acknowledged.length === 2000 &&
          native.pending().length === 50,
        JSON.stringify({ outcome, remaining: native.pending().length }));
    }

    {
      const latest = envelope({ observedAt: '2026-08-25T11:00:00.000Z' });
      const earliest = envelope({ observedAt: '2026-08-25T10:00:00.000Z' });
      const native = nativeQueue([latest, earliest]);
      await coordinator(native, ledgerAdapter()).drain();
      eq('the earliest qualifying observedAt becomes the one local milestone',
        native.milestones, [Date.parse('2026-08-25T10:00:00.000Z')]);
    }

    {
      const durable = deferred();
      const native = nativeQueue([envelope()]);
      const ledger = ledgerAdapter({
        importBatch: () => ({ ids: ['joined'], durable: durable.promise }),
      });
      const drain = coordinator(native, ledger);
      const first = drain.drain();
      const second = drain.drain();
      ok('concurrent drain calls join the exact one in-flight promise', first === second);
      durable.resolve();
      await Promise.all([first, second]);
      ok('joined drains execute native purge and acknowledgement only once',
        native.calls.filter((call) => call === 'purge').length === 1 &&
          native.calls.filter((call) => call === 'ack').length === 1,
        JSON.stringify(native.calls));
    }

    {
      const firstDurable = deferred();
      const firstNative = nativeQueue([envelope()]);
      const secondNative = nativeQueue([envelope()]);
      const firstLedger = ledgerAdapter({
        importBatch: () => ({ ids: ['first-instance'], durable: firstDurable.promise }),
      });
      const secondLedger = ledgerAdapter();
      const firstCoordinator = coordinator(firstNative, firstLedger);
      const secondCoordinator = coordinator(secondNative, secondLedger);
      const first = firstCoordinator.drain();
      await nextMicrotask();
      const second = secondCoordinator.drain();
      ok('different coordinator instances receive distinct drain promises', first !== second);
      await nextMicrotask();
      ok('a second coordinator instance waits behind the first without using its dependencies',
        secondNative.calls.length === 0 && firstNative.calls.includes('purge'),
        JSON.stringify({ first: firstNative.calls, second: secondNative.calls }));
      firstDurable.resolve();
      await Promise.all([first, second]);
      ok('the queued coordinator runs afterward with only its own native and ledger dependencies',
        firstNative.acknowledged.length === 1 && secondNative.acknowledged.length === 1 &&
          secondLedger.getState().transactions.length === 1,
        JSON.stringify({ first: firstNative.calls, second: secondNative.calls }));
    }

    {
      const failedDurable = deferred();
      const failedNative = nativeQueue([envelope()]);
      const recoveryNative = nativeQueue([envelope()]);
      const failed = coordinator(failedNative, ledgerAdapter({
        importBatch: () => ({ ids: ['failed-instance'], durable: failedDurable.promise }),
      })).drain();
      await nextMicrotask();
      const recovered = coordinator(recoveryNative, ledgerAdapter()).drain();
      failedDurable.reject(new Error('first coordinator disk'));
      const results = await Promise.allSettled([failed, recovered]);
      ok('a rejected coordinator does not poison the FIFO or reject the next instance',
        results[0].status === 'rejected' && results[1].status === 'fulfilled' &&
          failedNative.acknowledged.length === 0 && recoveryNative.acknowledged.length === 1,
        JSON.stringify(results.map((result) => result.status)));
    }

    {
      const firstNative = nativeQueue([envelope()]);
      const secondNative = nativeQueue([envelope()]);
      let firstRetirements = 0;
      let secondRetirements = 0;
      await coordinator(firstNative, ledgerAdapter(), async () => {
        firstRetirements += 1;
        return 'complete';
      }).drain();
      await coordinator(secondNative, ledgerAdapter(), async () => {
        secondRetirements += 1;
        return 'complete';
      }).drain();
      ok('coordinator recreation uses the replacement dependency set',
        firstRetirements === 1 && secondRetirements === 1 &&
          firstNative.acknowledged.length === 1 && secondNative.acknowledged.length === 1,
        JSON.stringify({ firstRetirements, secondRetirements }));
    }

    for (const [name, retire, expected] of [
      ['success', false, 'complete'],
      ['failure', true, 'retry-needed'],
    ]) {
      const native = nativeQueue([envelope()]);
      const drain = coordinator(native, ledgerAdapter(), async () => {
        native.calls.push('retire');
        if (retire) throw new Error('relay');
        return 'complete';
      });
      const outcome = await drain.drain();
      ok(`retirement ${name} occurs after durable acknowledgement without rejecting`,
        outcome.retirement === expected &&
          native.calls.indexOf('ack') < native.calls.indexOf('retire'),
        JSON.stringify({ outcome, calls: native.calls }));
    }

    {
      const native = nativeQueue([envelope()]);
      const readStatus = native.getCaptureStatus.bind(native);
      let statusReads = 0;
      native.getCaptureStatus = async () => {
        statusReads += 1;
        if (statusReads > 1) throw new Error('native status unavailable');
        return readStatus();
      };
      const outcome = await coordinator(
        native, ledgerAdapter(), async () => 'complete',
      ).drain();
      ok('a retirement status-read failure cannot reject an already durable acknowledgement',
        outcome.retirement === 'retry-needed' && native.acknowledged.length === 1,
        JSON.stringify({ outcome, calls: native.calls }));
    }

    {
      const prior = Date.parse('2026-08-24T10:00:00.000Z');
      const native = nativeQueue([envelope()], prior);
      const outcome = await coordinator(native, ledgerAdapter()).drain();
      ok('an existing earlier native milestone is preserved without a second record call',
        outcome.firstCapturedAt === prior && native.milestones.length === 0,
        JSON.stringify({ outcome, milestones: native.milestones }));
    }

    {
      const prior = Date.parse('2026-08-25T11:30:00.000Z');
      const earlier = Date.parse('2026-08-25T10:00:00.000Z');
      const native = nativeQueue([
        envelope({ observedAt: new Date(earlier).toISOString() }),
      ], prior);
      const outcome = await coordinator(native, ledgerAdapter()).drain();
      ok('a queued earlier qualification corrects an existing later native milestone',
        outcome.firstCapturedAt === earlier && native.milestones.length === 1 &&
          native.milestones[0] === earlier,
        JSON.stringify({ outcome, milestones: native.milestones }));
    }

    for (const [name, observedAt] of [
      ['equal', '2026-08-25T10:00:00.000Z'],
      ['later', '2026-08-25T11:00:00.000Z'],
    ]) {
      const prior = Date.parse('2026-08-25T10:00:00.000Z');
      const native = nativeQueue([envelope({ observedAt })], prior);
      const outcome = await coordinator(native, ledgerAdapter()).drain();
      ok(`an ${name} queued qualification does not rewrite the native milestone`,
        outcome.firstCapturedAt === prior && native.milestones.length === 0,
        JSON.stringify({ outcome, milestones: native.milestones }));
    }

    {
      const prior = Date.parse('2026-08-25T10:30:00.000Z');
      const later = envelope({ observedAt: '2026-08-25T11:00:00.000Z' });
      const earlier = envelope({ observedAt: '2026-08-25T10:00:00.000Z' });
      const native = nativeQueue([later, earlier], prior);
      const listPage = native.listPendingRecords.bind(native);
      native.listPendingRecords = async (limit) => (await listPage(limit)).slice(0, 1);
      const outcome = await coordinator(native, ledgerAdapter()).drain();
      ok('a later page can correct the native milestone after an earlier page did not',
        outcome.scanned === 2 &&
          outcome.firstCapturedAt === Date.parse('2026-08-25T10:00:00.000Z') &&
          native.milestones.length === 1 &&
          native.milestones[0] === Date.parse('2026-08-25T10:00:00.000Z'),
        JSON.stringify({ outcome, milestones: native.milestones }));
    }

    {
      let attempts = 0;
      const native = nativeQueue([], NOW - 1_000);
      const drain = coordinator(native, ledgerAdapter(), async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('retry');
        return 'complete';
      });
      eq('coordinator-owned retirement retry reports a source-free pending state',
        await drain.retryRetirementIfNeeded(), 'retry-needed');
      eq('coordinator-owned retirement retry can later complete',
        await drain.retryRetirementIfNeeded(), 'complete');
      ok('only the coordinator-owned retry invokes scoped relay retirement', attempts === 2, attempts);
    }

    {
      const durable = deferred();
      const id = nextId();
      const native = nativeQueue([envelope({ id })]);
      const localLedger = ledgerAdapter();
      localLedger.importBatch = () => {
        localLedger.calls.push('import');
        return { ids: ['privacy-fence'], durable: durable.promise };
      };
      let retirements = 0;
      const localCoordinator = coordinator(native, localLedger, async () => {
        retirements += 1;
        return 'complete';
      });
      const pending = localCoordinator.drain();
      for (let attempt = 0; attempt < 5 && !localLedger.calls.includes('import'); attempt += 1) {
        await nextMicrotask();
      }
      localLedger.setState({ ...localLedger.getState(), captureOptOut: true });
      durable.resolve();
      await pending;
      ok('local privacy fence: opt-out during durability leaves native evidence queued',
        localLedger.calls.includes('import') && native.acknowledged.length === 0 &&
          native.milestones.length === 0 && retirements === 0,
        JSON.stringify({ ledger: localLedger.calls, native: native.calls, retirements }));
    }

    {
      const id = nextId();
      const native = nativeQueue([envelope({ id })]);
      const localLedger = ledgerAdapter();
      const list = native.listPendingRecords.bind(native);
      native.listPendingRecords = async (limit) => {
        const page = await list(limit);
        localLedger.setState({ ...localLedger.getState(), captureOptOut: true });
        return page;
      };
      await coordinator(native, localLedger).drain();
      ok('local privacy fence: opt-out after a native read blocks every ledger mutation and ACK',
        localLedger.calls.length === 0 && native.acknowledged.length === 0 &&
          native.milestones.length === 0,
        JSON.stringify({ ledger: localLedger.calls, native: native.calls }));
    }

    {
      const sharedFactory = localCapture.getSharedIosLocalCaptureCoordinator;
      if (typeof sharedFactory !== 'function') {
        ok('shared local service: stable ledger adapters receive one coordinator identity', false,
          'getSharedIosLocalCaptureCoordinator is missing');
        ok('shared local service: concurrent retirement retries join one operation', false,
          'getSharedIosLocalCaptureCoordinator is missing');
      } else {
        const retirementGate = deferred();
        const native = nativeQueue([], NOW - 1_000);
        const stableLedger = ledgerAdapter();
        let retirements = 0;
        const retireShortcutCapture = async () => {
          retirements += 1;
          await retirementGate.promise;
          return 'complete';
        };
        const first = sharedFactory({
          native,
          ledger: { ...stableLedger },
          retireShortcutCapture,
        });
        const second = sharedFactory({
          native,
          ledger: { ...stableLedger },
          retireShortcutCapture,
        });
        ok('shared local service: stable ledger adapters receive one coordinator identity',
          first === second);
        const firstRetry = first.retryRetirementIfNeeded();
        const secondRetry = second.retryRetirementIfNeeded();
        await nextMicrotask();
        ok('shared local service: concurrent retirement retries join one operation',
          firstRetry === secondRetry && retirements === 1,
          JSON.stringify({ samePromise: firstRetry === secondRetry, retirements }));
        retirementGate.resolve();
        eq('shared local service: every retirement waiter receives the completed result',
          await Promise.all([firstRetry, secondRetry]), ['complete', 'complete']);
      }
    }
  }

  /* Task 6: source-free local-capture lifecycle and surface state. */
  {
    const hookModule = execute('src/hooks/use-auto-import.ts', (id) => {
      if (id === 'react') return require('react');
      if (id === 'expo-router' || id === '@/hooks/use-app-router') {
        return {
          useFocusEffect: () => {},
          useRouter: () => ({ push: () => {} }),
        };
      }
      if (id === 'react-native') {
        return {
          AppState: { addEventListener: () => ({ remove: () => {} }) },
          Platform: { OS: 'ios', Version: 16 },
        };
      }
      return {};
    });
    const resolveSurface = hookModule.resolveIosCaptureSurfaceState;
    const surfaceCases = [
      ['Wallet selection cannot reuse a Message proof or financial milestone', {
        enabled: true, setupProofVersion: 3, firstCapturedAt: 1, pending: 0, dropped: 0,
        corrupt: false, retirementPending: false, futureAutomationConfirmed: true, captureSource: 'apple-pay',
      }, 'needs-automation'],
      ['Wallet setup proof waits for a real tap without claiming posted money', {
        enabled: true, setupProofVersion: null, firstCapturedAt: null, pending: 0, dropped: 0,
        corrupt: false, retirementPending: false, futureAutomationConfirmed: true, captureSource: 'apple-pay', sourceSetupProofAt: 1,
      }, 'waiting-for-alert'],
      ['bundled Message v3 proof is recognized by the Home capture surface', {
        enabled: true, setupProofVersion: 3, firstCapturedAt: null, pending: 0, dropped: 0,
        corrupt: false, retirementPending: false, futureAutomationConfirmed: true,
      }, 'waiting-for-alert'],
      ['checking outranks every unread fact', {
        hydrated: false, supported: true, proActive: true, captureOptOut: false,
        enabled: true, setupProofVersion: 1, firstCapturedAt: 1, dropped: 1,
        corrupt: true, retirementPending: true,
      }, 'checking'],
      ['unsupported outranks entitlement and setup', {
        hydrated: true, supported: false, proActive: false, captureOptOut: false,
        enabled: true, setupProofVersion: 1, firstCapturedAt: 1, dropped: 0,
        corrupt: false, retirementPending: false,
      }, 'unsupported'],
      ['explicit opt-out is off even with a durable warning', {
        hydrated: true, supported: true, proActive: true, captureOptOut: true,
        enabled: true, setupProofVersion: 1, firstCapturedAt: 1, dropped: 2,
        corrupt: true, retirementPending: true,
      }, 'off'],
      ['disabled native admission is off', {
        hydrated: true, supported: true, proActive: true, captureOptOut: false,
        enabled: false, setupProofVersion: null, firstCapturedAt: null, dropped: 0,
        corrupt: false, retirementPending: false,
      }, 'off'],
      ['inactive entitlement is paused after consent and support', {
        hydrated: true, supported: true, proActive: false, captureOptOut: false,
        enabled: true, setupProofVersion: 1, firstCapturedAt: null, dropped: 0,
        corrupt: false, retirementPending: false,
      }, 'paused'],
      ['inactive entitlement remains paused after native admission is disabled', {
        hydrated: true, supported: true, proActive: false, captureOptOut: false,
        enabled: false, setupProofVersion: 1, firstCapturedAt: null, dropped: 0,
        corrupt: false, retirementPending: false,
      }, 'paused'],
      ['durable dropped evidence stays recoverable after entitlement ends', {
        hydrated: true, supported: true, proActive: false, captureOptOut: false,
        enabled: false, setupProofVersion: 1, firstCapturedAt: null, dropped: 2,
        corrupt: false, retirementPending: false,
      }, 'queue-warning'],
      ['durable corruption stays recoverable after entitlement ends', {
        hydrated: true, supported: true, proActive: false, captureOptOut: false,
        enabled: false, setupProofVersion: 1, firstCapturedAt: null, dropped: 0,
        corrupt: true, retirementPending: false,
      }, 'queue-warning'],
      ['pending-only backlog stays recoverable after entitlement ends', {
        hydrated: true, supported: true, proActive: false, captureOptOut: false,
        enabled: false, setupProofVersion: 1, firstCapturedAt: null, pending: 1,
        dropped: 0, corrupt: false, retirementPending: false,
      }, 'queue-warning'],
      ['durable dropped evidence outranks healthy milestones', {
        hydrated: true, supported: true, proActive: true, captureOptOut: false,
        enabled: true, setupProofVersion: 1, firstCapturedAt: 1, dropped: 2,
        corrupt: false, retirementPending: true,
      }, 'queue-warning'],
      ['durable corruption evidence produces the same recovery state', {
        hydrated: true, supported: true, proActive: true, captureOptOut: false,
        enabled: true, setupProofVersion: 1, firstCapturedAt: 1, dropped: 0,
        corrupt: true, retirementPending: true,
      }, 'queue-warning'],
      ['retirement retry outranks the healthy captured milestone', {
        hydrated: true, supported: true, proActive: true, captureOptOut: false,
        enabled: true, setupProofVersion: 1, firstCapturedAt: 1, dropped: 0,
        corrupt: false, retirementPending: true,
      }, 'migration-retry'],
      ['missing setup proof needs Message automation', {
        hydrated: true, supported: true, proActive: true, captureOptOut: false,
        enabled: true, setupProofVersion: null, firstCapturedAt: null, dropped: 0,
        corrupt: false, retirementPending: false,
      }, 'needs-automation'],
      ['proof alone still needs Message automation confirmation', {
        hydrated: true, supported: true, proActive: true, captureOptOut: false,
        enabled: true, setupProofVersion: 1, firstCapturedAt: null, dropped: 0,
        corrupt: false, retirementPending: false, futureAutomationConfirmed: false,
      }, 'needs-automation'],
      ['missing confirmation defaults to unfinished automation', {
        hydrated: true, supported: true, proActive: true, captureOptOut: false,
        enabled: true, setupProofVersion: 1, firstCapturedAt: null, dropped: 0,
        corrupt: false, retirementPending: false,
      }, 'needs-automation'],
      ['confirmed automation and native proof wait for the first real alert', {
        hydrated: true, supported: true, proActive: true, captureOptOut: false,
        enabled: true, setupProofVersion: 1, firstCapturedAt: null, dropped: 0,
        corrupt: false, retirementPending: false, futureAutomationConfirmed: true,
      }, 'waiting-for-alert'],
      ['automation confirmation cannot replace missing native proof', {
        hydrated: true, supported: true, proActive: true, captureOptOut: false,
        enabled: true, setupProofVersion: null, firstCapturedAt: null, dropped: 0,
        corrupt: false, retirementPending: false, futureAutomationConfirmed: true,
      }, 'needs-automation'],
      ['an actual captured milestone survives absent self-confirmation', {
        hydrated: true, supported: true, proActive: true, captureOptOut: false,
        enabled: true, setupProofVersion: 1, firstCapturedAt: 1, dropped: 0,
        corrupt: false, retirementPending: false, futureAutomationConfirmed: false,
      }, 'first-alert-captured'],
      ['a qualifying durable milestone is first-alert-captured', {
        hydrated: true, supported: true, proActive: true, captureOptOut: false,
        enabled: true, setupProofVersion: 1, firstCapturedAt: 1, dropped: 0,
        corrupt: false, retirementPending: false,
      }, 'first-alert-captured'],
    ];
    for (const [name, input, expected] of surfaceCases) {
      ok(`local surface: ${name}`,
        typeof resolveSurface === 'function' && resolveSurface(input) === expected,
        typeof resolveSurface === 'function'
          ? JSON.stringify({ actual: resolveSurface(input), expected })
          : 'resolveIosCaptureSurfaceState is missing');
    }

    ok('local entitlement: expiry never erases Message automation consent in JS',
      !/setCaptureEnabled\(false\)/.test(
        fs.readFileSync(path.join(ROOT, 'src/hooks/use-auto-import.ts'), 'utf8').match(
          /if \(!isProActive\(state\)\)[\s\S]*?return 'not-pro';/,
        )?.[0] || '',
      ));

    const runCycle = hookModule.runIosLocalCaptureCycle;
    const warningId = '00000000-0000-0000-0000-00000000000A';
    const status = (overrides = {}) => {
      const value = {
        enabled: true,
        entitled: true,
        pending: 0,
        dropped: 0,
        corrupt: false,
        warningId: null,
        setupProofVersion: 1,
        setupProofAt: 1,
        firstCapturedAt: null,
        ...overrides,
      };
      if ((value.dropped > 0 || value.corrupt) && !value.warningId) {
        value.warningId = warningId;
      }
      return value;
    };
    const cycleHarness = ({ state = {}, nativeStatus = status(), durable } = {}) => {
      const events = [];
      const ledgerState = {
        hydrated: true,
        captureOptOut: false,
        privateMode: false,
        ...state,
      };
      const coordinator = {
        drain: async () => {
          events.push('drain');
          return {
            scanned: 0, imported: 0, reviews: 0, declined: 0, ignored: 0,
            invalid: 0, firstCapturedAt: nativeStatus.firstCapturedAt,
            retirement: 'not-needed',
          };
        },
        retryRetirementIfNeeded: async () => {
          events.push('retry-retirement');
          return 'not-needed';
        },
      };
      return {
        events,
        dependencies: {
          getStateSnapshot: () => ledgerState,
          native: {
            getCaptureStatus: async () => {
              events.push('status');
              return nativeStatus;
            },
          },
          coordinator,
          recordWarning: (warning) => {
            events.push(`warning:${warning.dropped}:${warning.corrupt}`);
            return { durable: durable ?? Promise.resolve() };
          },
          publishStatusRefresh: () => { events.push('publish'); },
          now: () => 1_800_000_000_000,
        },
      };
    };

    if (typeof runCycle !== 'function') {
      for (const name of [
        'hydration gates native status and drain',
        'private mode still drains local capture',
        'disabled native admission blocks drain',
        'status refresh retries retirement without draining',
        'warning durability precedes drain without acknowledgement',
        'failed warning persistence leaves native evidence untouched',
      ]) {
        ok(`local lifecycle: ${name}`, false, 'runIosLocalCaptureCycle is missing');
      }
    } else {
      {
        const harness = cycleHarness({ state: { hydrated: false } });
        await runCycle(harness.dependencies, 'drain');
        eq('local lifecycle: hydration gates native status and drain', harness.events, []);
      }
      {
        const harness = cycleHarness({ state: { privateMode: true } });
        await runCycle(harness.dependencies, 'drain');
        eq('local lifecycle: private mode still drains local capture',
          harness.events, ['status', 'drain', 'publish']);
      }
      {
        const harness = cycleHarness({ nativeStatus: status({ enabled: false }) });
        await runCycle(harness.dependencies, 'drain');
        eq('local lifecycle: disabled native admission blocks drain',
          harness.events, ['status']);
      }
      {
        const harness = cycleHarness();
        await runCycle(harness.dependencies, 'status');
        eq('local lifecycle: status refresh retries retirement without draining',
          harness.events, ['status', 'retry-retirement']);
      }
      {
        const harness = cycleHarness({
          state: {
            iosCaptureWarning: {
              dropped: 4,
              corrupt: true,
              recordedAt: 10,
              nativeWarningId: warningId,
            },
          },
          nativeStatus: status({ dropped: 2, corrupt: true }),
        });
        await runCycle(harness.dependencies, 'status');
        eq('local lifecycle: in-memory warning state never substitutes for a fresh durability receipt',
          harness.events,
          ['status', 'warning:2:true', 'publish', 'retry-retirement']);
      }
      {
        const harness = cycleHarness({ nativeStatus: status({ corrupt: true }) });
        harness.dependencies.recordWarning = (warning) => {
          harness.events.push(`warning:${warning.dropped}:${warning.corrupt}`);
          harness.dependencies.getStateSnapshot().iosCaptureWarning = warning;
          return { durable: Promise.resolve() };
        };
        await runCycle(harness.dependencies, 'status');
        await runCycle(harness.dependencies, 'status');
        eq('local lifecycle: a repeated durable corruption observation cannot bounce status signals',
          harness.events, [
            'status', 'warning:0:true', 'publish', 'retry-retirement',
            'status', 'warning:0:true', 'retry-retirement',
          ]);
      }
      {
        const gate = deferred();
        const harness = cycleHarness({
          nativeStatus: status({ dropped: 3, corrupt: true }),
          durable: gate.promise,
        });
        const running = runCycle(harness.dependencies, 'drain');
        await nextMicrotask();
        eq('local lifecycle: warning durability starts before drain',
          harness.events, ['status', 'warning:3:true']);
        gate.resolve();
        await running;
        eq('local lifecycle: warning durability precedes drain without acknowledgement',
          harness.events,
          ['status', 'warning:3:true', 'publish', 'drain', 'publish']);
      }
      {
        const harness = cycleHarness({
          nativeStatus: status({ dropped: 2 }),
          durable: Promise.reject(new Error('write failed')),
        });
        await rejects(() => runCycle(harness.dependencies, 'drain'), /write failed/);
        eq('local lifecycle: failed warning persistence leaves native evidence untouched',
          harness.events, ['status', 'warning:2:false']);
      }
      {
        const harness = cycleHarness({ nativeStatus: status({ dropped: 2 }) });
        harness.dependencies.native.acknowledgeCaptureWarning = async () => {
          harness.events.push('unexpected-ack');
          return true;
        };
        await runCycle(harness.dependencies, 'status');
        eq('local lifecycle: an ordinary status read never clears native warning evidence',
          harness.events,
          ['status', 'warning:2:false', 'publish', 'retry-retirement']);
      }
      {
        const harness = cycleHarness({ nativeStatus: status({ dropped: 2 }) });
        let writes = 0;
        harness.dependencies.recordWarning = (warning) => {
          harness.events.push(`warning:${warning.dropped}:${warning.corrupt}`);
          harness.dependencies.getStateSnapshot().iosCaptureWarning = warning;
          writes += 1;
          return {
            durable: writes === 1
              ? Promise.reject(new Error('first warning write failed'))
              : Promise.resolve(),
          };
        };
        await rejects(
          () => runCycle(harness.dependencies, 'status'),
          /first warning write failed/,
        );
        await runCycle(harness.dependencies, 'status');
        eq('local lifecycle: a failed warning write is persisted again on retry',
          harness.events, [
            'status', 'warning:2:false',
            'status', 'warning:2:false', 'publish', 'retry-retirement',
          ]);
      }
      {
        const harness = cycleHarness({ nativeStatus: status({ corrupt: true }) });
        harness.dependencies.coordinator.drain = async () => {
          harness.events.push('drain');
          throw new Error('drain failed');
        };
        await rejects(() => runCycle(harness.dependencies, 'drain'), /drain failed/);
        eq('local lifecycle: a durable warning refreshes other surfaces even when drain fails',
          harness.events, ['status', 'warning:0:true', 'publish', 'drain', 'publish']);
      }
      {
        const harness = cycleHarness();
        harness.dependencies.coordinator.drain = async () => {
          harness.events.push('drain');
          throw new Error('partial drain failed');
        };
        await rejects(() => runCycle(harness.dependencies, 'drain'), /partial drain failed/);
        eq('local lifecycle: every attempted drain publishes status even after partial failure',
          harness.events, ['status', 'drain', 'publish']);
      }
    }

    const recoverQueue = hookModule.recoverIosCaptureQueue;
    if (typeof recoverQueue !== 'function') {
      ok('local recovery: disabled or unpaid admission still drains the bounded backlog', false,
        'recoverIosCaptureQueue is missing');
      ok('local recovery: a racing warning ID cannot be cleared', false,
        'recoverIosCaptureQueue is missing');
    } else {
      {
        const events = [];
        const state = {
          hydrated: true,
          captureOptOut: false,
          privateMode: false,
          iosCaptureWarning: null,
        };
        let nativeStatus = status({ enabled: false, pending: 1 });
        const recovered = await recoverQueue({
          getStateSnapshot: () => state,
          native: {
            getCaptureStatus: async () => {
              events.push('status');
              return nativeStatus;
            },
            acknowledgeCaptureWarning: async () => {
              events.push('unexpected-warning-ack');
              return false;
            },
          },
          coordinator: {
            drain: async () => {
              events.push('drain');
              nativeStatus = status({ enabled: false, pending: 0 });
              return {
                scanned: 1, imported: 1, reviews: 0, declined: 0, ignored: 0,
                invalid: 0, firstCapturedAt: 1, retirement: 'not-needed',
              };
            },
          },
          recordWarning: () => {
            events.push('unexpected-warning-record');
            return { durable: Promise.resolve() };
          },
          clearWarning: () => {
            events.push('unexpected-warning-clear');
            return { cleared: false, durable: Promise.resolve() };
          },
          publishStatusRefresh: () => { events.push('publish'); },
          now: () => 2,
        });
        ok('local recovery: a paused pending-only backlog drains without warning ACK',
          recovered && JSON.stringify(events) === JSON.stringify([
            'drain', 'status', 'status', 'publish',
          ]), JSON.stringify({ recovered, events }));
      }
      {
        const events = [];
        const state = {
          hydrated: true,
          captureOptOut: false,
          privateMode: false,
          iosCaptureWarning: {
            dropped: 2,
            corrupt: true,
            recordedAt: 1,
            nativeWarningId: warningId,
          },
        };
        let nativeStatus = status({ enabled: false, dropped: 2, corrupt: true });
        const recovered = await recoverQueue({
          getStateSnapshot: () => state,
          native: {
            getCaptureStatus: async () => {
              events.push('status');
              return nativeStatus;
            },
            acknowledgeCaptureWarning: async (id) => {
              events.push(`ack:${id}`);
              if (id !== nativeStatus.warningId) return false;
              nativeStatus = status({ enabled: false });
              return true;
            },
          },
          coordinator: {
            drain: async () => {
              events.push('drain');
              return {
                scanned: 0, imported: 0, reviews: 0, declined: 0, ignored: 0,
                invalid: 0, firstCapturedAt: null, retirement: 'not-needed',
              };
            },
          },
          recordWarning: (warning) => {
            events.push(`record:${warning.nativeWarningId}`);
            state.iosCaptureWarning = warning;
            return {
              durable: Promise.resolve().then(() => { events.push('record-durable'); }),
            };
          },
          clearWarning: (expected) => {
            events.push(`clear:${expected}`);
            if (state.iosCaptureWarning?.nativeWarningId !== expected) {
              return { cleared: false, durable: Promise.resolve() };
            }
            state.iosCaptureWarning = null;
            return {
              cleared: true,
              durable: Promise.resolve().then(() => { events.push('clear-durable'); }),
            };
          },
          publishStatusRefresh: () => { events.push('publish'); },
          now: () => 2,
        });
        ok('local recovery: disabled or unpaid admission still drains the bounded backlog',
          recovered && state.iosCaptureWarning === null &&
            JSON.stringify(events) === JSON.stringify([
              'drain', 'status', `record:${warningId}`, 'record-durable',
              `ack:${warningId}`, `clear:${warningId}`, 'clear-durable',
              'status', 'publish',
            ]),
          JSON.stringify({ recovered, events, state }));
      }
      {
        const nextWarningId = '00000000-0000-0000-0000-00000000000B';
        const events = [];
        const state = {
          hydrated: true,
          captureOptOut: false,
          privateMode: false,
          iosCaptureWarning: null,
        };
        let reads = 0;
        const recovered = await recoverQueue({
          getStateSnapshot: () => state,
          native: {
            getCaptureStatus: async () => {
              reads += 1;
              events.push(`status:${reads}`);
              return status({
                dropped: reads === 1 ? 1 : 2,
                warningId: reads === 1 ? warningId : nextWarningId,
              });
            },
            acknowledgeCaptureWarning: async (id) => {
              events.push(`ack:${id}`);
              return false;
            },
          },
          coordinator: {
            drain: async () => ({
              scanned: 0, imported: 0, reviews: 0, declined: 0, ignored: 0,
              invalid: 0, firstCapturedAt: null, retirement: 'not-needed',
            }),
          },
          recordWarning: (warning) => {
            events.push(`record:${warning.nativeWarningId}`);
            state.iosCaptureWarning = warning;
            return { durable: Promise.resolve() };
          },
          clearWarning: () => {
            events.push('unexpected-clear');
            return { cleared: true, durable: Promise.resolve() };
          },
          publishStatusRefresh: () => { events.push('publish'); },
          now: () => reads,
        });
        ok('local recovery: a racing warning ID cannot be cleared',
          !recovered && state.iosCaptureWarning?.nativeWarningId === nextWarningId &&
            !events.includes('unexpected-clear'),
          JSON.stringify({ recovered, events, state }));
      }
    }

    {
      const createStatusRefresh = hookModule.createCoalescingStatusRefresh;
      if (typeof createStatusRefresh !== 'function') {
        ok('local status signal: an in-flight read coalesces one pending rerun', false,
          'createCoalescingStatusRefresh is missing');
      } else {
        const firstRead = deferred();
        const events = [];
        let reads = 0;
        const scheduler = createStatusRefresh(async (isCurrent) => {
          const read = ++reads;
          events.push(`read:${read}`);
          if (read === 1) await firstRead.promise;
          if (isCurrent()) events.push(`commit:${read}`);
        });
        const first = scheduler.request();
        await nextMicrotask();
        events.push('drain-published');
        const joined = scheduler.request();
        firstRead.resolve();
        await Promise.all([first, joined]);
        eq('local status signal: an in-flight read coalesces one pending rerun',
          events, ['read:1', 'drain-published', 'read:2', 'commit:2']);
      }
    }

    const chooseRelayIntent = hookModule.iosRelayIntentFor;
    eq('local lifecycle: an existing relay is supplemental only',
      typeof chooseRelayIntent === 'function'
        ? chooseRelayIntent({ hasRelayConfig: true, privateMode: false })
        : 'missing',
      'supplemental');
    eq('local lifecycle: no relay config means no network executor',
      typeof chooseRelayIntent === 'function'
        ? chooseRelayIntent({ hasRelayConfig: false, privateMode: false })
        : 'missing',
      null);
    eq('local lifecycle: Private Mode keeps local capture but blocks supplemental relay',
      typeof chooseRelayIntent === 'function'
        ? chooseRelayIntent({ hasRelayConfig: true, privateMode: true })
        : 'missing',
      null);
    const shouldReplayJoined = hookModule.shouldReplayJoinedAutoImport;
    eq('local lifecycle: an interactive iOS refresh joins an up-to-date foreground drain',
      typeof shouldReplayJoined === 'function'
        ? shouldReplayJoined({ platform: 'ios', outcome: 'up-to-date' })
        : 'missing',
      false);
    eq('local lifecycle: Android reports a successful joined scan without doing it twice',
      typeof shouldReplayJoined === 'function'
        ? shouldReplayJoined({ platform: 'android', outcome: 'up-to-date' })
        : 'missing',
      false);
    eq('local lifecycle: an imported join never runs a duplicate scan on either platform',
      typeof shouldReplayJoined === 'function'
        ? shouldReplayJoined({ platform: 'ios', outcome: 'imported' })
        : 'missing',
      false);

    const mountedHydrationCase = async ({
      label,
      expected,
      nativeStatus,
      captureOptOut,
      supported,
      publishToSelf = false,
      replayEffectsBeforeHydration = false,
      warningAckFails = false,
      automationConfirmed = false,
      progressReadFails = false,
      nextFocusProgress,
      expectedAfterFocus,
    }) => {
      const runtime = createHookRuntime();
      const statusListeners = new Set();
      let confirmed = automationConfirmed;
      let progressReadFailure = progressReadFails;
      let progressReads = 0;
      let focusEnter;
      let focusLeave;
      let storeState = {
        hydrated: false,
        captureOptOut: false,
        privateMode: false,
        iosCaptureWarning: null,
        historyImport: null,
        onboarded: true,
        lastScanTs: 1,
        dailySummary: false,
        transactions: [],
      };
      let statusReads = 0;
      let drains = 0;
      let purges = 0;
      const native = supported
        ? {
            getCaptureStatus: async () => {
              statusReads += 1;
              return typeof nativeStatus === 'function'
                ? nativeStatus(statusReads)
                : nativeStatus;
            },
            acknowledgeCaptureWarning: async () => {
              if (warningAckFails) throw new Error('warning ACK failed');
              return true;
            },
            purgeExpired: async () => {
              purges += 1;
              return 0;
            },
          }
        : null;
      const coordinator = {
        drain: async () => {
          drains += 1;
          return {
            scanned: 0, imported: 0, reviews: 0, declined: 0, ignored: 0,
            invalid: 0, firstCapturedAt: null, retirement: 'not-needed',
          };
        },
        retryRetirementIfNeeded: async () => 'not-needed',
      };
      const storeMethods = {
        getStateSnapshot: () => storeState,
        getStateGeneration: () => 0,
        importBatch: () => ({ ids: [], durable: Promise.resolve() }),
        stageReviewAlerts: () => ({ admitted: 0, durable: Promise.resolve() }),
        ensureDurable: async () => {},
        setMarket: () => true,
        undoBatch: () => {},
        recordIosCaptureWarning: (warning) => {
          storeState = { ...storeState, iosCaptureWarning: warning };
          return { durable: Promise.resolve() };
        },
        clearIosCaptureWarning: (expected) => {
          if (storeState.iosCaptureWarning?.nativeWarningId !== expected) {
            return { cleared: false, durable: Promise.resolve() };
          }
          storeState = { ...storeState, iosCaptureWarning: null };
          return { cleared: true, durable: Promise.resolve() };
        },
      };
      const mountedHookModule = execute('src/hooks/use-auto-import.ts', (id) => {
        if (id === 'react') return runtime.react;
        if (id === 'expo-router' || id === '@/hooks/use-app-router') {
          return {
            useFocusEffect: (effect) => {
              focusEnter = effect;
              runtime.react.useEffect(() => {
                focusLeave = effect();
                return () => { if (typeof focusLeave === 'function') focusLeave(); };
              }, [effect]);
            },
            useRouter: () => ({ push: () => {} }),
          };
        }
        if (id === 'react-native') {
          return {
            AppState: { addEventListener: () => ({ remove: () => {} }) },
            Platform: { OS: 'ios', Version: 16 },
          };
        }
        if (id === '@/components/ui/toast') return { useToast: () => ({ show: () => {} }) };
        if (id === '@/components/lock-gate') return { usePrivacyGateCleared: () => true };
        if (id === '@/lib/auto-import') {
          return {
            hasBankNotificationAccess: () => false,
            hasSmsPermission: async () => false,
            isSmsInboxAccessError: () => false,
            isSmsScanningAvailable: () => false,
            openSmsPermissionSettings: async () => {},
            requestSmsPermission: async () => false,
          };
        }
        if (id === '@/lib/background-relay') {
          return { enableRelayBackgroundSync: async () => false };
        }
        if (id === '@/lib/android-capture-sources') {
          return {
            androidSmsCaptureEnabled: () => true,
            androidNotificationCaptureEnabled: () => true,
          };
        }
        if (id === '@/lib/capture') {
          return {
            getIosCaptureNativeModule: () => native,
            isCaptureAvailable: () => supported,
            publishIosCaptureStatusRefresh: () => {
              if (publishToSelf) {
                for (const listener of statusListeners) listener();
              }
            },
            subscribeIosCaptureStatusRefresh: (listener) => {
              statusListeners.add(listener);
              return () => statusListeners.delete(listener);
            },
          };
        }
        if (id === '@/lib/capture-executor') {
          return {
            createCaptureExecutor: () => ({
              execute: async () => ({
                kind: 'up-to-date', source: 'none', transactions: 0, dues: 0,
                bills: 0, healed: 0, newAccounts: 0, transactionIds: [], reviewAlerts: 0,
              }),
            }),
          };
        }
        if (id === '@/lib/haptics') return { committed: () => {} };
        if (id === '@/lib/history-import') {
          return { historyImportIncomplete: (progress) => !!progress && progress.status !== 'complete' };
        }
        if (id === '@/lib/i18n') return { t: (key) => key, tf: (key) => key };
        if (id === '@/lib/notifications') {
          return { syncDailySummary: async () => {}, syncPaymentReminders: async () => {} };
        }
        if (id === '@/lib/purchases') return { isProActive: () => true };
        if (id === '@/lib/ios-message-onboarding') {
          return {
            loadIosMessageSetupProgress: async () => {
              progressReads += 1;
              if (progressReadFailure) throw new Error('setup progress unavailable');
              return { futureAutomationConfirmed: confirmed };
            },
          };
        }
        if (id === '@/lib/relay') {
          return {
            getRelayConfig: async () => null,
            isLegacyShortcutCaptureActive: () => false,
            retireRelayShortcutCapture: async () => {},
          };
        }
        if (id === '@/lib/ios-local-capture') {
          return {
            createIosLocalCaptureCoordinator: () => coordinator,
            getSharedIosLocalCaptureCoordinator: () => coordinator,
          };
        }
        if (id === '@/lib/store') {
          const store = () => ({ state: storeState, ...storeMethods });
          return { useStore: store, useStoreSelector: (select) => select(store()), useStoreActions: store };
        }
        if (id === '@/lib/store-selection') return execute('src/lib/store-selection.ts', () => ({}));
        if (id === '@/lib/usage-counts') {
          // Anonymous usage counts only observe the ledger; these journeys see the adapter unchanged.
          return { androidUsagePath: 'android', iosLiveUsagePath: 'ios-live', countingCaptureLedger: (ledger) => ledger };
        }
        return {};
      });
      const render = () => runtime.render(() => mountedHookModule.useAutoImport(false, true));
      render();
      await runtime.flush();
      render();
      if (replayEffectsBeforeHydration) await runtime.replayEffects();
      storeState = { ...storeState, hydrated: true, captureOptOut };
      render();
      await runtime.flush();
      let model = render();
      await runtime.flush();
      model = render();
      ok(`mounted local status: ${label}`,
        model.captureState === expected && statusReads === (supported && !captureOptOut ? 1 : 0) &&
          purges === (supported && captureOptOut ? 1 : 0) && drains === 0 &&
          progressReads === (supported && !captureOptOut ? 1 : 0),
        JSON.stringify({ state: model.captureState, expected, statusReads, purges, drains, progressReads }));
      if (nextFocusProgress !== undefined) {
        if (typeof focusLeave === 'function') focusLeave();
        confirmed = nextFocusProgress === true;
        progressReadFailure = nextFocusProgress === 'error';
        focusLeave = focusEnter();
        await runtime.flush();
        model = render();
        ok(`mounted local status: ${label} after returning to Home`,
          model.captureState === expectedAfterFocus && progressReads === 2 &&
            statusReads === 2 && drains === 0,
          JSON.stringify({ state: model.captureState, expectedAfterFocus, statusReads, progressReads, drains }));
      }
      runtime.cleanup();
    };
    await mountedHydrationCase({
      label: 'local proof alone opens unfinished setup until confirmation is saved',
      expected: 'needs-automation', nativeStatus: status(),
      captureOptOut: false, supported: true,
      nextFocusProgress: true, expectedAfterFocus: 'waiting-for-alert',
    });
    await mountedHydrationCase({
      label: 'a later progress read failure cannot preserve stale Ready',
      expected: 'waiting-for-alert', nativeStatus: status(),
      captureOptOut: false, supported: true, automationConfirmed: true,
      nextFocusProgress: 'error', expectedAfterFocus: 'needs-automation',
    });
    await mountedHydrationCase({
      label: 'failed setup progress read does not fabricate automation confirmation',
      expected: 'needs-automation', nativeStatus: status(),
      captureOptOut: false, supported: true, progressReadFails: true,
    });
    for (const [label, nativeStatus, expected] of [
      ['pending queue', status({ pending: 1 }), 'queue-warning'],
      ['dropped warning', status({ dropped: 2 }), 'queue-warning'],
      ['corrupt warning', status({ corrupt: true }), 'queue-warning'],
      ['expired native entitlement', status({ entitled: false }), 'paused'],
      ['actual first-alert receipt', status({ firstCapturedAt: 1 }), 'first-alert-captured'],
    ]) {
      await mountedHydrationCase({
        label: `setup progress read failure preserves ${label}`,
        expected, nativeStatus, captureOptOut: false, supported: true, progressReadFails: true,
      });
    }
    await mountedHydrationCase({
      label: 'hydration reads the native disabled default without draining',
      expected: 'off',
      nativeStatus: status({ enabled: false }),
      captureOptOut: false,
      supported: true,
    });
    await mountedHydrationCase({
      label: 'persisted opt-out purges expiry without reading status or draining',
      expected: 'off',
      nativeStatus: status(),
      captureOptOut: true,
      supported: true,
    });
    await mountedHydrationCase({
      label: 'unsupported iOS becomes unsupported without attempting a drain',
      expected: 'unsupported',
      nativeStatus: status(),
      captureOptOut: false,
      supported: false,
    });
    await mountedHydrationCase({
      label: 'Strict Mode effect replay keeps the hydration status scheduler live',
      expected: 'off',
      nativeStatus: status({ enabled: false }),
      captureOptOut: false,
      supported: true,
      replayEffectsBeforeHydration: true,
    });
    await mountedHydrationCase({
      label: 'durable dropped warning renders until targeted recovery',
      expected: 'queue-warning',
      nativeStatus: status({ dropped: 2 }),
      captureOptOut: false,
      supported: true,
      warningAckFails: true,
    });
    await mountedHydrationCase({
      label: 'a hook does not reread its own synchronously published warning signal',
      expected: 'queue-warning',
      nativeStatus: (read) => status({ corrupt: read === 1 }),
      captureOptOut: false,
      supported: true,
      publishToSelf: true,
    });

    {
      const runtime = createHookRuntime();
      let permissionGranted = false;
      let permissionChecks = 0;
      let providerFails = false;
      const appStateListeners = new Set();
      let storeState = {
        hydrated: true,
        captureOptOut: false,
        privateMode: false,
        iosCaptureWarning: null,
        historyImport: null,
        onboarded: false,
        lastScanTs: 0,
        dailySummary: false,
        transactions: [],
      };
      const storeMethods = {
        getStateSnapshot: () => storeState,
        getStateGeneration: () => 0,
        importBatch: () => ({ ids: [], durable: Promise.resolve() }),
        stageReviewAlerts: () => ({ admitted: 0, durable: Promise.resolve() }),
        ensureDurable: async () => {},
        setMarket: () => true,
        undoBatch: () => {},
        recordIosCaptureWarning: () => ({ durable: Promise.resolve() }),
        clearIosCaptureWarning: () => ({ cleared: false, durable: Promise.resolve() }),
      };
      const mountedAndroidHook = execute('src/hooks/use-auto-import.ts', (id) => {
        if (id === 'react') return runtime.react;
        if (id === 'expo-router' || id === '@/hooks/use-app-router') {
          return {
            useFocusEffect: (effect) => runtime.react.useEffect(effect, [effect]),
            useRouter: () => ({ push: () => {} }),
          };
        }
        if (id === 'react-native') {
          return {
            AppState: {
              addEventListener: (_event, listener) => {
                appStateListeners.add(listener);
                return { remove: () => appStateListeners.delete(listener) };
              },
            },
            Platform: { OS: 'android', Version: 36 },
          };
        }
        if (id === '@/components/ui/toast') return { useToast: () => ({ show: () => {} }) };
        if (id === '@/components/lock-gate') return { usePrivacyGateCleared: () => true };
        if (id === '@/lib/auto-import') {
          return {
            hasBankNotificationAccess: () => false,
            hasSmsPermission: async () => {
              permissionChecks += 1;
              return permissionGranted;
            },
            isSmsInboxAccessError: (error) => error?.message === 'sms-provider-failure',
            isSmsScanningAvailable: () => true,
            subscribeInboxChanges: () => () => {},
            openSmsPermissionSettings: async () => {},
            requestSmsPermission: async () => permissionGranted,
          };
        }
        if (id === '@/lib/background-relay') {
          return { enableRelayBackgroundSync: async () => false };
        }
        if (id === '@/lib/android-capture-sources') {
          return {
            androidSmsCaptureEnabled: () => true,
            androidNotificationCaptureEnabled: () => false,
          };
        }
        if (id === '@/lib/capture') {
          return {
            getIosCaptureNativeModule: () => null,
            isCaptureAvailable: () => true,
            publishIosCaptureStatusRefresh: () => {},
            subscribeIosCaptureStatusRefresh: () => () => {},
          };
        }
        if (id === '@/lib/capture-executor') {
          return {
            createCaptureExecutor: () => ({
              execute: async () => {
                if (providerFails) throw new Error('sms-provider-failure');
                return {
                  kind: 'up-to-date', source: 'none', transactions: 0, dues: 0,
                  bills: 0, healed: 0, newAccounts: 0, transactionIds: [], reviewAlerts: 0,
                };
              },
            }),
          };
        }
        if (id === '@/lib/inbox-catch-up') return { readNewPages: async () => {}, readInboxCatchUp: async () => {} };
        if (id === '@/lib/haptics') return { committed: () => {} };
        if (id === '@/lib/history-import') {
          return { historyImportIncomplete: (progress) => !!progress && progress.status !== 'complete' };
        }
        if (id === '@/lib/i18n') return { t: (key) => key, tf: (key) => key };
        if (id === '@/lib/notifications') {
          return { syncDailySummary: async () => {}, syncPaymentReminders: async () => {} };
        }
        if (id === '@/lib/purchases') return { isProActive: () => true };
        if (id === '@/lib/runtime-performance') return { recordRuntimeOperation: () => {} };
        if (id === '@/lib/relay') {
          return {
            getRelayConfig: async () => null,
            isLegacyShortcutCaptureActive: () => false,
            retireRelayShortcutCapture: async () => {},
          };
        }
        if (id === '@/lib/ios-local-capture') {
          return { getSharedIosLocalCaptureCoordinator: () => null };
        }
        if (id === '@/lib/store') {
          const store = () => ({ state: storeState, ...storeMethods });
          return { useStore: store, useStoreSelector: (select) => select(store()), useStoreActions: store };
        }
        if (id === '@/lib/store-selection') return execute('src/lib/store-selection.ts', () => ({}));
        if (id === '@/lib/usage-counts') {
          // Anonymous usage counts only observe the ledger; these journeys see the adapter unchanged.
          return { androidUsagePath: 'android', iosLiveUsagePath: 'ios-live', countingCaptureLedger: (ledger) => ledger };
        }
        return {};
      });
      const render = () => runtime.render(() => ({
        home: mountedAndroidHook.useAutoImport(false, true),
        shell: mountedAndroidHook.useAutoImport(false, false),
      }));
      render();
      await runtime.flush();
      let models = render();
      await runtime.flush();
      models = render();
      let model = models.home;
      ok('mounted Android status: pre-onboarding denial is local and off',
        model.needsPermission && model.captureState === 'off' && permissionChecks >= 1,
        JSON.stringify({ model, permissionChecks }));

      permissionGranted = true;
      storeState = { ...storeState, onboarded: true };
      render();
      await runtime.flush();
      models = render();
      await runtime.flush();
      models = render();
      model = models.home;
      ok('mounted Android status: onboarding grant becomes ready immediately',
        !model.needsPermission && model.captureState === 'waiting-for-alert' &&
          permissionChecks >= 2,
        JSON.stringify({ model, permissionChecks }));

      providerFails = true;
      await models.shell.runAutoImport(false);
      models = render();
      await runtime.flush();
      models = render();
      for (const listener of appStateListeners) listener('active');
      await nextMicrotask();
      await nextMicrotask();
      models = render();
      model = models.home;
      ok('mounted Android status: a real provider failure is shared and off',
        model.needsPermission && model.captureState === 'off',
        JSON.stringify({ model, permissionChecks }));

      providerFails = false;
      await models.shell.runAutoImport(false);
      models = render();
      await runtime.flush();
      models = render();
      await runtime.flush();
      models = render();
      model = models.home;
      ok('mounted Android status: a successful retry immediately clears the shared failure',
        !model.needsPermission && model.captureState === 'waiting-for-alert',
        JSON.stringify({ model, permissionChecks }));
      runtime.cleanup();
    }
  }

  {
    const typesModule = execute('src/lib/types.ts', (id) => {
      throw new Error(`unexpected types dependency ${id}`);
    });
    const mergeWarning = typesModule.mergeIosCaptureWarningState;
    const normalizeWarning = typesModule.normalizeIosCaptureWarningState;
    const warningStateId = '00000000-0000-0000-0000-00000000000A';
    const prior = {
      dropped: 4, corrupt: false, recordedAt: 100, nativeWarningId: warningStateId,
    };
    const concurrent = {
      dropped: 4, corrupt: true, recordedAt: 101, nativeWarningId: warningStateId,
    };
    const merged = typeof mergeWarning === 'function'
      ? mergeWarning(prior, concurrent)
      : null;
    eq('local warning: concurrent observations dedupe dropped counts and merge corruption',
      merged, {
        dropped: 4, corrupt: true, recordedAt: 101, nativeWarningId: warningStateId,
      });
    const stale = typeof mergeWarning === 'function'
      ? mergeWarning(merged, {
          dropped: 2, corrupt: false, recordedAt: 99, nativeWarningId: warningStateId,
        })
      : null;
    eq('local warning: stale observations cannot reduce durable warning evidence',
      stale, {
        dropped: 4, corrupt: true, recordedAt: 101, nativeWarningId: warningStateId,
      });
    eq('local warning: legacy three-field state migrates without inventing a native ID',
      normalizeWarning({ dropped: 1, corrupt: false, recordedAt: 9 }),
      { dropped: 1, corrupt: false, recordedAt: 9, nativeWarningId: null });
  }

  {
    const loadCapture = ({ os, version, sms, native }) => {
      let optionalQueries = 0;
      const module = execute('src/lib/capture.ts', (id) => {
        if (id === 'react-native') return { Platform: { OS: os, Version: version } };
        if (id === 'expo') {
          return {
            requireOptionalNativeModule: () => {
              optionalQueries += 1;
              return native;
            },
          };
        }
        if (id === '@/lib/auto-import') {
          return { isSmsScanningAvailable: () => sms, scanInbox: async () => ({}) };
        }
        if (id === '@/lib/background-relay-storage') {
          return {
            BACKGROUND_RELAY_ERASE_PENDING_KEY: 'erase',
            backgroundRelayStorage: {},
          };
        }
        if (id === '@/lib/relay') {
          return {
            isRelayPlatform: () => os === 'ios',
          };
        }
        if (id === '@/lib/usage-counts') {
          // Anonymous usage counts only observe the ledger; these journeys see the adapter unchanged.
          return { androidUsagePath: 'android', iosLiveUsagePath: 'ios-live', countingCaptureLedger: (ledger) => ledger };
        }
        return {};
      });
      return { module, optionalQueries: () => optionalQueries };
    };
    {
      const capture = loadCapture({ os: 'ios', version: 16, sms: false, native: {} });
      ok('capture availability: iOS 16 with the optional live module is available',
        capture.module.isCaptureAvailable() && capture.optionalQueries() === 1,
        JSON.stringify({ available: capture.module.isCaptureAvailable(), queries: capture.optionalQueries() }));
    }
    {
      const capture = loadCapture({ os: 'ios', version: 15, sms: false, native: {} });
      ok('capture availability: iOS 15 does not query or claim the live module',
        !capture.module.isCaptureAvailable() && capture.optionalQueries() === 0,
        JSON.stringify({ available: capture.module.isCaptureAvailable(), queries: capture.optionalQueries() }));
    }
    {
      const capture = loadCapture({ os: 'ios', version: 16, sms: false, native: null });
      ok('capture availability: a missing optional iOS module fails closed',
        !capture.module.isCaptureAvailable() && capture.optionalQueries() === 1,
        JSON.stringify({ available: capture.module.isCaptureAvailable(), queries: capture.optionalQueries() }));
    }
    {
      const capture = loadCapture({ os: 'android', version: 35, sms: false, native: {} });
      ok('capture availability: Android never queries the iOS module',
        !capture.module.isCaptureAvailable() && capture.optionalQueries() === 0,
        JSON.stringify({ available: capture.module.isCaptureAvailable(), queries: capture.optionalQueries() }));
    }
  }

  const publishedShortcut =
    'https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef';
  const status = (extra = {}) => ({ ...defaultNativeStatus, ...extra });
  const controllerHarness = ({
    initialStatus = status(),
    supported = true,
    nativeAvailable = true,
    shortcutUrl = publishedShortcut,
    dependencyOverrides = {},
  } = {}) => {
    let currentStatus = initialStatus;
    let statusReads = 0;
    const enableCalls = [];
    const opened = [];
    const capabilityChecks = [];
    let listener = () => {};
    let unsubscribed = false;
    const native = {
      async getCaptureStatus() {
        statusReads += 1;
        return { ...currentStatus };
      },
      async setCaptureEnabled(value) {
        enableCalls.push(value);
      },
    };
    const dependencies = {
      isSupported: () => supported,
      getNativeModule: () => nativeAvailable ? native : null,
      shortcutUrl,
      canOpenUrl: async (url) => {
        capabilityChecks.push(url);
        return true;
      },
      openUrl: async (url) => {
        opened.push(url);
      },
      subscribeCaptureStatus: (next) => {
        listener = next;
        return () => { unsubscribed = true; };
      },
      ...dependencyOverrides,
    };
    const controller = setupModule.createIosCaptureSetup({ dependencies });
    return {
      controller,
      dependencies,
      native,
      enableCalls,
      opened,
      capabilityChecks,
      statusReads: () => statusReads,
      setStatus: (next) => { currentStatus = next; },
      signal: () => listener(),
      unsubscribed: () => unsubscribed,
    };
  };

  eq('local capture protocol: stable Shortcut name',
    protocolModule.IOS_LOCAL_CAPTURE_SHORTCUT_NAME, 'Wafra Capture v2');
  eq('local capture protocol: obsolete Text sentinel is not exported',
    Object.hasOwn(protocolModule, 'IOS_LOCAL_CAPTURE_TEST_SENTINEL'), false);
  eq('local capture protocol: exact no-input x-callback URL',
    protocolModule.iosLocalCaptureTestUrl(),
    'shortcuts://x-callback-url/run-shortcut?name=Wafra%20Capture%20v2&x-success=wafra%3A%2F%2Fios-setup%3FshortcutResult%3Dsuccess&x-cancel=wafra%3A%2F%2Fios-setup%3FshortcutResult%3Dcancel&x-error=wafra%3A%2F%2Fios-setup%3FshortcutResult%3Derror');
  eq('local capture protocol: onboarding survives every callback',
    protocolModule.iosLocalCaptureTestUrl(true),
    'shortcuts://x-callback-url/run-shortcut?name=Wafra%20Capture%20v2&x-success=wafra%3A%2F%2Fios-setup%3FshortcutResult%3Dsuccess%26fromOnboarding%3D1&x-cancel=wafra%3A%2F%2Fios-setup%3FshortcutResult%3Dcancel%26fromOnboarding%3D1&x-error=wafra%3A%2F%2Fios-setup%3FshortcutResult%3Derror%26fromOnboarding%3D1');

  eq('local capture protocol: valid iCloud IDs normalize to lowercase',
    protocolModule.normalizeIosLocalCaptureShortcutUrl(
      'https://www.icloud.com/shortcuts/ABCDEFABCDEFABCDEFABCDEFABCDEFAB',
    ),
    'https://www.icloud.com/shortcuts/abcdefabcdefabcdefabcdefabcdefab');
  const signedReleaseShortcut =
    'https://github.com/khanjer496-alt/Wafra/releases/download/ios-catchup-beta-20260910-v1/Wafra-Local-Capture-signed.shortcut';
  eq('local capture protocol: GitHub beta release is rejected',
    protocolModule.normalizeIosLocalCaptureShortcutUrl(signedReleaseShortcut),
    null);
  eq('local capture protocol: another GitHub owner is rejected',
    protocolModule.normalizeIosLocalCaptureShortcutUrl(
      'https://github.com/other/Wafra/releases/download/ios-catchup-beta-20260910-v1/Wafra-Local-Capture-signed.shortcut',
    ), null);
  for (const candidate of [
    undefined,
    '',
    ' https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef',
    'http://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef',
    'https://icloud.com/shortcuts/0123456789abcdef0123456789abcdef',
    'https://user@www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef',
    'https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef/',
    'https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef?x=1',
    'https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef#x',
    'https://www.icloud.com/shortcuts/not-hex-not-hex-not-hex-not-hex',
    'https://www.icloud.com/shortcuts/03d2ab22a33f4fef9d503142575a70fb',
    'https://www.icloud.com/shortcuts/85bd1e080e5849b591049eccffb9a3a1',
  ]) {
    eq(`local capture protocol: rejects unsafe or retired URL ${String(candidate)}`,
      protocolModule.normalizeIosLocalCaptureShortcutUrl(candidate), null);
  }
  eq('local capture protocol: the retired EAS value is unavailable at runtime',
    protocolModule.IOS_LOCAL_CAPTURE_SHORTCUT_URL, null);

  eq('setup readiness: first real alert outranks synthetic proof',
    setupModule.resolveIosSetupReadiness(status({
      enabled: true,
      setupProofVersion: null,
      firstCapturedAt: 1_800_000_000_000,
    })), 'first-alert-captured');
  eq('setup readiness: exact proof version maps to waiting state',
    setupModule.resolveIosSetupReadiness(status({ enabled: true, setupProofVersion: 1 })),
    'shortcut-proven');
  eq('setup readiness: unsupported proof versions cannot forge readiness',
    setupModule.resolveIosSetupReadiness(status({ enabled: true, setupProofVersion: 2 })),
    'not-added');
  eq('setup readiness: disabled admission cannot reuse historical proof as readiness',
    setupModule.resolveIosSetupReadiness(status({
      enabled: false,
      setupProofVersion: 1,
      firstCapturedAt: 1_800_000_000_000,
    })),
    'not-added');

  eq('setup restoration: a fresh Future row starts with the published Shortcut',
    setupModule.resolveIosFutureSetupStep({
      futureShortcutConfirmed: false,
      futureAutomationConfirmed: false,
      futureStatus: 'not-started',
    }, 'not-added'), 'add-shortcut');
  eq('setup restoration: a remount after the install handoff asks for confirmation',
    setupModule.resolveIosFutureSetupStep({
      futureShortcutConfirmed: false,
      futureAutomationConfirmed: false,
      futureStatus: 'in-progress',
    }, 'not-added'), 'confirm-shortcut');
  eq('setup restoration: a skipped Future row can restart from the published Shortcut',
    setupModule.resolveIosFutureSetupStep({
      futureShortcutConfirmed: false,
      futureAutomationConfirmed: false,
      futureStatus: 'skipped',
    }, 'not-added'), 'add-shortcut');
  eq('setup restoration: confirmed Shortcut checks permissions before Apple automation',
    setupModule.resolveIosFutureSetupStep({
      futureShortcutConfirmed: true,
      futureAutomationConfirmed: false,
      futureStatus: 'in-progress',
    }, 'not-added'), 'prove-shortcut');
  eq('setup restoration: self-confirmed automation without native proof stays retryable',
    setupModule.resolveIosFutureSetupStep({
      futureShortcutConfirmed: true,
      futureAutomationConfirmed: true,
      futureStatus: 'in-progress',
    }, 'not-added'), 'prove-shortcut');
  eq('setup restoration: native no-input proof is the only ready transition',
    setupModule.resolveIosFutureSetupStep({
      futureShortcutConfirmed: true,
      futureAutomationConfirmed: true,
      futureStatus: 'in-progress',
    }, 'shortcut-proven'), 'ready');

  // 2026-09-25 guided setup: numbered steps are presentation over the same
  // step resolution; the local test still comes before the automation.
  eq('guided setup: each resolved step maps to Add → Test → Automate → done',
    ['add-shortcut', 'confirm-shortcut', 'prove-shortcut', 'create-automation', 'ready']
      .map((step) => setupModule.iosCaptureGuideStage(step)),
    [1, 1, 2, 3, 'done']);
  eq('guided setup: the automation walkthrough is one Apple screen per step',
    setupModule.IOS_AUTOMATION_GUIDE_SCREENS, 5);
  eq('iOS 27 one-switch: unavailable on every iOS version when the binary has no one-switch Shortcut',
    ['26.4', '27', '27.1', 28].map((version) => setupModule.iosOneToggleCaptureAvailable(version, false)),
    [false, false, false, false]);
  eq('iOS 27 one-switch: with the bundled Shortcut, only iOS 27 or later qualifies',
    ['16.7', '26.9', '27', '27.0.1', 28, 'x', ''].map((version) =>
      setupModule.iosOneToggleCaptureAvailable(version, true)),
    [false, false, true, true, true, false, false]);

  eq('setup trigger guard: the guided empty-Sender trigger is supported (bank SMS IDs are not Contacts)',
    setupModule.isSupportedIosMessageAutomationTrigger({
      selectedSenderCount: 0,
      messageContains: null,
    }), true);
  eq('setup trigger guard: explicitly selected Contacts remain supported',
    setupModule.isSupportedIosMessageAutomationTrigger({
      selectedSenderCount: 1,
      messageContains: null,
    }), true);
  // iOS 26 keeps Next disabled with both filters empty; the guided filter is a
  // single space; it does not select a country or currency.
  eq('setup trigger guard: the guided single-space filter is supported',
    setupModule.isSupportedIosMessageAutomationTrigger({
      selectedSenderCount: 0,
      messageContains: ' ',
    }), true);
  for (const phrase of ['AED', 'SAR', 'JD', 'درهم', 'your account']) {
    eq(`broad setup guard rejects an incomplete keyword/currency filter ${phrase}`,
      setupModule.isSupportedIosMessageAutomationTrigger({ selectedSenderCount: 0, messageContains: phrase }), false);
  }
  for (const [name, trigger] of [
    ['non-numeric sender count', { selectedSenderCount: 'any', messageContains: null }],
    ['negative sender count', { selectedSenderCount: -1, messageContains: null }],
    ['empty-string filter', { selectedSenderCount: 0, messageContains: '' }],
    ['control-character filter', { selectedSenderCount: 0, messageContains: 'AED\u0000' }],
    ['oversized filter', { selectedSenderCount: 0, messageContains: 'A'.repeat(81) }],
  ]) {
    eq(`setup trigger guard: rejects ${name}`,
      setupModule.isSupportedIosMessageAutomationTrigger(trigger), false);
  }

  {
    const events = [];
    let durableCalls = 0;
    const outcome = await setupModule.completeIosMessageOnboardingAttempt({
      retryRequired: false,
      ensureDurable: async () => {
        durableCalls += 1;
        events.push(`durable:${durableCalls}`);
        if (durableCalls === 2) throw new Error('final save');
      },
      markFinished: async () => { events.push('progress:finished'); },
      markStarted: async () => { events.push('progress:started'); },
      setOnboarded: () => { events.push('ledger:onboarded'); },
    });
    eq('setup completion: a failed final save restores onboarding return for retry',
      [outcome, events], [
        'retry-required',
        [
          'durable:1',
          'progress:finished',
          'ledger:onboarded',
          'durable:2',
          'progress:started',
        ],
      ]);
  }

  {
    const events = [];
    const outcome = await setupModule.completeIosMessageOnboardingAttempt({
      retryRequired: true,
      ensureDurable: async () => { events.push('durable'); },
      markFinished: async () => { events.push('progress:finished'); },
      markStarted: async () => { events.push('progress:started'); },
      setOnboarded: () => { events.push('ledger:onboarded'); },
    });
    eq('setup completion: retry skips the dangerous preflight and ledger mutation',
      [outcome, events], [
        'complete',
        ['progress:finished', 'durable'],
      ]);
  }

  {
    const harness = controllerHarness({ supported: false });
    await harness.controller.send({ type: 'load' });
    eq('setup controller: unsupported platforms remain manual-only', harness.controller.getModel(), {
      loading: false,
      supported: false,
      shortcutAvailable: false,
      stage: 'shortcut',
      readiness: 'not-added',
      opening: false,
      failure: null,
      captureHealth: null,
      notificationReadiness: 'not-added',
      notificationSupported: false,
      applePaySupported: false,
      applePayReadiness: 'not-added',
    });
    ok('setup controller: unsupported platforms never resolve a native module',
      harness.statusReads() === 0);
    harness.controller.dispose();
  }

  {
    // The History Shortcut ships inside the app; a failed status read must
    // not hide it behind "unavailable".
    const native = {
      async getCaptureStatus() { throw new Error('status-read-failed'); },
      async setCaptureEnabled() {},
      async getHistoryShortcutURL() { return 'file:///app/Wafra%20History%20v8.shortcut'; },
    };
    const harness = controllerHarness({ dependencyOverrides: { getNativeModule: () => native } });
    await harness.controller.send({ type: 'load' });
    const model = harness.controller.getModel();
    ok('setup controller: a failed status read still offers the bundled History Shortcut',
      model.failure === 'load' && model.bundledHistorySupported === true,
      JSON.stringify(model));
    harness.controller.dispose();
  }

  {
    const harness = controllerHarness({ nativeAvailable: false });
    await harness.controller.send({ type: 'load' });
    ok('setup controller: a supported iPhone with a missing module fails closed',
      harness.controller.getModel().supported &&
        !harness.controller.getModel().shortcutAvailable &&
        harness.controller.getModel().failure === 'load' &&
        harness.statusReads() === 0,
      JSON.stringify(harness.controller.getModel()));
    harness.controller.dispose();
  }

  {
    const harness = controllerHarness({ nativeAvailable: false });
    await harness.controller.send({ type: 'load' });
    let exited = false;
    try {
      await harness.controller.send({ type: 'manual-only' });
      exited = true;
    } catch {}
    ok('setup controller: missing native capture still permits the safe manual-only exit',
      exited && !harness.controller.getModel().opening);
    harness.controller.dispose();
  }

  for (const [nativeStatus, readiness, stage] of [
    [status(), 'not-added', 'shortcut'],
    [status({ enabled: true, setupProofVersion: 1, setupProofAt: 5 }), 'shortcut-proven', 'automation'],
    [status({ enabled: true, setupProofVersion: 1, firstCapturedAt: 7 }), 'first-alert-captured', 'automation'],
  ]) {
    const harness = controllerHarness({ initialStatus: nativeStatus });
    await harness.controller.send({ type: 'load' });
    ok(`setup controller: native status maps to ${readiness}`,
      harness.controller.getModel().readiness === readiness &&
        harness.controller.getModel().stage === stage &&
        harness.controller.getModel().shortcutAvailable,
      JSON.stringify(harness.controller.getModel()));
    harness.controller.dispose();
  }

  {
    const harness = controllerHarness();
    await harness.controller.send({ type: 'load' });
    await harness.controller.send({ type: 'install-shortcut' });
    eq('setup controller: install opens the validated iCloud URL directly',
      [...harness.capabilityChecks, ...harness.opened],
      [publishedShortcut]);
    ok('setup controller: install handoff advances without enabling capture',
      harness.controller.getModel().stage === 'automation' &&
        harness.enableCalls.length === 0 &&
        harness.controller.getModel().failure === null);
    harness.controller.dispose();
  }

  {
    const harness = controllerHarness({
      dependencyOverrides: { canOpenUrl: async () => false },
    });
    await harness.controller.send({ type: 'load' });
    await harness.controller.send({ type: 'install-shortcut' });
    ok('setup controller: install does not trust a flaky Shortcuts capability probe',
      harness.controller.getModel().failure === null &&
        harness.opened[0] === publishedShortcut && harness.enableCalls.length === 0);
    harness.controller.dispose();
  }

  {
    const harness = controllerHarness({
      dependencyOverrides: { openUrl: async () => { throw new Error('handoff'); } },
    });
    await harness.controller.send({ type: 'load' });
    await harness.controller.send({ type: 'install-shortcut' });
    ok('setup controller: an install handoff failure remains retryable',
      harness.controller.getModel().failure === 'shortcut-install' &&
        !harness.controller.getModel().opening);
    harness.controller.dispose();
  }

  {
    const harness = controllerHarness({ shortcutUrl: null });
    await harness.controller.send({ type: 'load' });
    await harness.controller.send({ type: 'install-shortcut' });
    ok('setup controller: an unpublished Shortcut never opens a fallback',
      !harness.controller.getModel().shortcutAvailable &&
        harness.controller.getModel().failure === 'shortcut-install' &&
        harness.opened.length === 0);
    harness.controller.dispose();
  }

  {
    const harness = controllerHarness();
    await harness.controller.send({ type: 'load' });
    await harness.controller.send({ type: 'shortcut-added' });
    ok('setup controller: user install attestation advances but cannot forge proof',
      harness.controller.getModel().stage === 'automation' &&
        harness.controller.getModel().readiness === 'not-added' &&
        harness.enableCalls.length === 0);
    harness.controller.dispose();
  }

  {
    const harness = controllerHarness();
    await harness.controller.send({ type: 'load' });
    await harness.controller.send({ type: 'open-automation' });
    // The button lands on Shortcuts' New Automation trigger picker directly.
    eq('setup controller: opening automation lands on the New Automation picker and does not enable native admission',
      { checks: harness.capabilityChecks, opens: harness.opened, enable: harness.enableCalls },
      { checks: ['shortcuts://'], opens: ['shortcuts://create-automation'], enable: [] });
    harness.controller.dispose();
  }

  {
    const events = [];
    const harness = controllerHarness({
      dependencyOverrides: {
        canOpenUrl: async (url) => { events.push(`can:${url}`); return true; },
        openUrl: async (url) => { events.push(`open:${url}`); },
      },
    });
    harness.native.setCaptureEnabled = async (value) => { events.push(`enable:${value}`); };
    await harness.controller.send({ type: 'load' });
    await harness.controller.send({ type: 'automation-added' });
    eq('setup controller: explicit automation confirmation enables before no-input proof run',
      events, [
        'can:shortcuts://',
        'enable:true',
        `open:${protocolModule.iosLocalCaptureTestUrl(false, false, 'test-capture-attempt-1')}`,
      ]);
    harness.controller.dispose();
  }

  {
    let opened = 0;
    const harness = controllerHarness({
      dependencyOverrides: { openUrl: async () => { opened += 1; } },
    });
    harness.native.setCaptureEnabled = async () => { throw new Error('protected store'); };
    await harness.controller.send({ type: 'load' });
    await harness.controller.send({ type: 'automation-added' });
    ok('setup controller: enable failure prevents the synthetic run',
      opened === 0 && harness.controller.getModel().failure === 'shortcut-run' &&
        !harness.controller.getModel().opening);
    harness.controller.dispose();
  }

  {
    const gate = deferred();
    let enableCalls = 0;
    let opens = 0;
    const harness = controllerHarness({
      dependencyOverrides: { openUrl: async () => { opens += 1; } },
    });
    harness.native.setCaptureEnabled = async () => {
      enableCalls += 1;
      await gate.promise;
    };
    await harness.controller.send({ type: 'load' });
    const first = harness.controller.send({ type: 'automation-added' });
    const second = harness.controller.send({ type: 'automation-added' });
    await Promise.resolve();
    gate.resolve();
    await Promise.all([first, second]);
    ok('setup controller: double taps join one enable-and-open operation',
      enableCalls === 1 && opens === 1,
      JSON.stringify({ enableCalls, opens }));
    harness.controller.dispose();
  }

  {
    let activeStatus = status();
    const harness = controllerHarness({
      dependencyOverrides: {
        getNativeModule: () => ({
          getCaptureStatus: async () => ({ ...activeStatus }),
          setCaptureEnabled: async () => {},
        }),
      },
    });
    await harness.controller.send({ type: 'load' });
    await harness.controller.send({ type: 'shortcut-callback', result: 'success' });
    ok('setup controller: a forged success callback cannot create proof',
      harness.controller.getModel().readiness === 'not-added');
    activeStatus = status({ enabled: true, setupProofVersion: 1, setupProofAt: 8 });
    await harness.controller.send({ type: 'check-shortcut' });
    await harness.controller.send({ type: 'shortcut-callback', result: 'success', attemptId: 'test-capture-attempt-1' });
    ok('setup controller: a callback reflects only proof read from native status',
      harness.controller.getModel().readiness === 'shortcut-proven');
    harness.controller.dispose();
  }

  {
    const harness = controllerHarness();
    await harness.controller.send({ type: 'load' });
    harness.setStatus(status({ enabled: true, setupProofVersion: 1 }));
    harness.signal();
    await nextMicrotask();
    await nextMicrotask();
    ok('setup controller: a source-free signal refreshes mounted readiness',
      harness.controller.getModel().readiness === 'shortcut-proven');
    harness.controller.dispose();
    ok('setup controller: status subscription is removed on disposal',
      harness.unsubscribed());
  }

  {
    const firstRead = deferred();
    let reads = 0;
    let latest = status();
    let listener = () => {};
    const native = {
      getCaptureStatus: async () => {
        reads += 1;
        return reads === 1 ? firstRead.promise : { ...latest };
      },
      setCaptureEnabled: async () => {},
    };
    const controller = setupModule.createIosCaptureSetup({
      dependencies: {
        isSupported: () => true,
        getNativeModule: () => native,
        shortcutUrl: publishedShortcut,
        canOpenUrl: async () => true,
        openUrl: async () => {},
        subscribeCaptureStatus: (next) => {
          listener = next;
          return () => {};
        },
      },
    });
    const loading = controller.send({ type: 'load' });
    await Promise.resolve();
    latest = status({ enabled: true, setupProofVersion: 1 });
    listener();
    firstRead.resolve(status());
    await loading;
    await nextMicrotask();
    await nextMicrotask();
    ok('setup controller: a status signal during a read is replayed after stale data',
      reads === 2 && controller.getModel().readiness === 'shortcut-proven',
      JSON.stringify({ reads, model: controller.getModel() }));
    controller.dispose();
  }

  {
    const read = deferred();
    let unsubscribed = false;
    const controller = setupModule.createIosCaptureSetup({
      dependencies: {
        isSupported: () => true,
        getNativeModule: () => ({
          getCaptureStatus: async () => read.promise,
          setCaptureEnabled: async () => {},
        }),
        shortcutUrl: publishedShortcut,
        canOpenUrl: async () => true,
        openUrl: async () => {},
        subscribeCaptureStatus: () => () => { unsubscribed = true; },
      },
    });
    const loading = controller.send({ type: 'load' });
    await Promise.resolve();
    controller.dispose();
    read.resolve(status({ setupProofVersion: 1 }));
    await loading;
    ok('setup controller: disposal suppresses stale status publication and cleans up',
      controller.getModel().loading && unsubscribed,
      JSON.stringify(controller.getModel()));
  }

  {
    let enabled = 0;
    const harness = controllerHarness();
    harness.native.setCaptureEnabled = async (value) => {
      if (value) throw new Error('unexpected implicit enable');
      enabled += 1;
    };
    await harness.controller.send({ type: 'load' });
    await harness.controller.send({ type: 'install-shortcut' });
    await harness.controller.send({ type: 'shortcut-callback', result: 'success' });
    await harness.controller.send({ type: 'shortcut-added' });
    ok('setup controller: load, install return, callback, and attestation never enable',
      enabled === 0);
    harness.controller.dispose();
  }

  {
    const enableStarted = deferred();
    const releaseEnable = deferred();
    const events = [];
    let captureEnabled = false;
    let opens = 0;
    const harness = controllerHarness({
      dependencyOverrides: { openUrl: async () => { opens += 1; } },
    });
    harness.native.setCaptureEnabled = async (value) => {
      if (value) {
        events.push('enable:true:start');
        enableStarted.resolve();
        await releaseEnable.promise;
        captureEnabled = true;
        events.push('enable:true:end');
        return;
      }
      captureEnabled = false;
      events.push('enable:false');
    };
    await harness.controller.send({ type: 'load' });
    const confirming = harness.controller.send({ type: 'automation-added' });
    await enableStarted.promise;
    const leaving = harness.controller.send({ type: 'manual-only' });
    await Promise.resolve();
    releaseEnable.resolve();
    await Promise.all([confirming, leaving]);
    eq('setup controller: manual-only waits for an in-flight enable then disables last',
      { events, captureEnabled, opens }, {
        events: ['enable:true:start', 'enable:true:end', 'enable:false'],
        captureEnabled: false,
        opens: 0,
      });
    harness.controller.dispose();
  }

  {
    const events = [];
    const harness = controllerHarness();
    harness.native.setCaptureEnabled = async (value) => {
      events.push(`disable:${value}`);
    };
    await harness.controller.send({ type: 'load' });
    await harness.controller.send({ type: 'manual-only' });
    events.push('navigate');
    eq('setup controller: manual-only disables native admission before navigation',
      events, ['disable:false', 'navigate']);
    harness.controller.dispose();
  }

  {
    const disabled = deferred();
    let disables = 0;
    const harness = controllerHarness();
    harness.native.setCaptureEnabled = async () => {
      disables += 1;
      await disabled.promise;
    };
    await harness.controller.send({ type: 'load' });
    const first = harness.controller.send({ type: 'manual-only' });
    const second = harness.controller.send({ type: 'manual-only' });
    await Promise.resolve();
    const busy = harness.controller.getModel().opening;
    disabled.resolve();
    await Promise.all([first, second]);
    ok('setup controller: repeated manual-only taps join one visibly busy disable',
      busy && disables === 1 && !harness.controller.getModel().opening,
      JSON.stringify({ busy, disables, model: harness.controller.getModel() }));
    harness.controller.dispose();
  }

  {
    let navigated = false;
    const harness = controllerHarness();
    harness.native.setCaptureEnabled = async () => { throw new Error('disable failed'); };
    await harness.controller.send({ type: 'load' });
    try {
      await harness.controller.send({ type: 'manual-only' });
      navigated = true;
    } catch {}
    ok('setup controller: manual-only disable failure blocks navigation',
      !navigated && harness.controller.getModel().failure === 'load');
    harness.controller.dispose();
  }

  {
    let opened = 0;
    const harness = controllerHarness({
      dependencyOverrides: {
        canOpenUrl: async () => false,
        openUrl: async () => { opened += 1; },
      },
    });
    await harness.controller.send({ type: 'load' });
    await harness.controller.send({ type: 'install-shortcut' });
    ok('setup controller: direct HTTPS install is independent of Shortcuts scheme probing',
      opened === 1 && harness.controller.getModel().stage === 'automation' &&
        !harness.controller.getModel().opening);
    harness.controller.dispose();
  }

  {
    linkingUrls.length = 0;
    linkingCanOpenUrls.length = 0;
    const controller = setupModule.createIosCaptureSetup({
      dependencies: { shortcutUrl: publishedShortcut },
    });
    await controller.send({ type: 'load' });
    await controller.send({ type: 'install-shortcut' });
    ok('setup controller: production Linking wrappers preserve their receiver',
      linkingCanOpenUrls.length === 0 &&
        linkingUrls.at(-1) === publishedShortcut &&
        controller.getModel().failure === null,
      JSON.stringify({ linkingCanOpenUrls, linkingUrls, model: controller.getModel() }));
    controller.dispose();
  }

  console.log(`\nios-capture-setup: ${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
