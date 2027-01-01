'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

/** One money-format hook per harness, so its formatters keep their identity across renders. */
const moneyFormats = new WeakMap();

/** Execute actual checked-in source; stubs are explicit native/UI boundaries. */
module.exports = function loadTypescript(file, dependencies = {}, globals = {}) {
  const source = fs.readFileSync(file, 'utf8');
  const result = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
      isolatedModules: true,
    },
    reportDiagnostics: true,
  });
  const errors = (result.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error);
  if (errors.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(errors, {
    getCanonicalFileName: (name) => name,
    getCurrentDirectory: () => process.cwd(),
    getNewLine: () => '\n',
  }));
  const exports = {};
  const module = { exports };
  vm.runInNewContext(result.outputText, {
    exports, module,
    require: (name) => {
      // Screens subscribe through narrow selectors now. A harness store stub
      // that models only `useStore()` still drives them: each selector reads
      // the same (possibly per-render replaced) store the stub returns.
      if (name === '@/lib/store' && Object.hasOwn(dependencies, name) &&
          typeof dependencies[name].useStore === 'function' &&
          typeof dependencies[name].useStoreSelector !== 'function') {
        const stub = dependencies[name];
        return {
          ...stub,
          useStoreSelector: (selector) => selector(stub.useStore()),
          useStoreActions: () => stub.useStore(),
        };
      }
      // Money reads the device-locale key beside the ledger denomination.
      // Stubs of that hook module predate it; outside a provider it is ''.
      if (name === '@/hooks/use-ledger-money' && Object.hasOwn(dependencies, name) &&
          typeof dependencies[name].useMoneyLocaleKey !== 'function') {
        return { ...dependencies[name], useMoneyLocaleKey: () => '' };
      }
      if (Object.hasOwn(dependencies, name)) return dependencies[name];
      if (name === 'expo-device') return { isDevice: true };
      // The phone's own calendar: a native boundary. date-entry.test.cjs reads what it is given.
      if (name === '@react-native-community/datetimepicker') return { __esModule: true, default: 'DateTimePicker' };
      // Speaks a form's error on iPhone; its own suite runs it (date-entry.test.cjs).
      if (name === '@/hooks/use-announced-error') return { useAnnouncedError() {} };
      // Measures and scrolls a real sheet: nothing to measure here (its rule runs in date-entry.test.cjs).
      if (name === '@/hooks/use-reveal-in-sheet') return { SheetScroll: { Provider: 'SheetScroll' }, useRevealInSheet: () => () => {} };
      if (name === '@/lib/usage-setup') return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/usage-setup.ts'));
      if (['@/lib/comparison-copy', '@/lib/statement-reconciliation', '@/lib/refund-comparison', '@/lib/payday-copy', '@/lib/payday-input',
        '@/lib/backup-file', '@/components/backup-sheet', '@/components/statement-reconciliation',
        '@/components/refund-comparison', '@/lib/calendar-date', '@/lib/date-entry', '@/lib/date-entry-copy', '@/components/ui/date-field', '@/components/entry-date-sheet', '@/components/ui/search-field', '@/components/ui/band/action-pair',
        '@/lib/currency-names', '@/lib/currency-search', '@/lib/currency-search-copy'].includes(name)) {
        const suffix = name.startsWith('@/components/') ? '.tsx' : '.ts';
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src', name.slice(2) + suffix), dependencies, globals);
      }
      if (['@noble/ciphers/aes.js', '@noble/hashes/scrypt.js', '@noble/hashes/utils.js', '@scure/base'].includes(name)) return require(name);
      if (name === '@/lib/review-account') return require('../build/review-account.js');
      // Pure source policies run as shipped, including the card-receipt
      // guards imported by capture. Explicit fixture overrides above still
      // win, and custom globals follow the module.
      if (name === '@/lib/date-time-locale' || name === '@/lib/transaction-search-date' || name === '@/lib/country-names' || name === '@/lib/import-processing-disclosure' || name === '@/lib/principal-posting-guards' || name === '@/lib/stated-outcome') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src', name.slice(2) + '.ts'), dependencies, globals);
      }
      if (name === '@/lib/complimentary-access' || name === '@/lib/complimentary-copy' || name === '@/lib/complimentary-clock') return loadTypescript(require('node:path').resolve(__dirname, '../../../src', name.slice(2) + '.ts'));
      // The grace each Pro plan has: pure, over the harness's product ids when it names its own.
      if (name === '@/lib/renewal-grace') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/renewal-grace.ts'), {
          '@/lib/purchases': { ...require('../build/purchases.js'), ...dependencies['@/lib/purchases'] },
        });
      }
      // Route-level tests keep their existing navigation boundary. The real app
      // router and SDK stack identity policy have their own behavioral suite.
      if (name === '@/hooks/use-app-router' && dependencies['expo-router']?.useRouter) {
        return { useRouter: dependencies['expo-router'].useRouter };
      }
      // Screens take their money formatters from this hook. Run it as shipped
      // over the harness's own formatter stubs; amounts are shown unless the
      // harness supplies '@/lib/amount-privacy'.
      if (name === '@/hooks/use-money-format') {
        if (!moneyFormats.has(dependencies)) {
          const src = (file) => require('node:path').resolve(__dirname, '../../../src', file);
          const built = (id, module) => dependencies[id] ?? require(`../build/${module}.js`);
          moneyFormats.set(dependencies, loadTypescript(src('hooks/use-money-format.tsx'), {
            react: { __esModule: true, default: {}, createContext: () => ({ Provider: 'AmountsAlwaysShown' }), useContext: () => false },
            'react/jsx-runtime': dependencies['react/jsx-runtime'] ?? { jsx: (type, props) => ({ type, props }) },
            '@/lib/home-copy': loadTypescript(src('lib/home-copy.ts')),
            '@/lib/format': built('@/lib/format', 'format'),
            '@/lib/fx': built('@/lib/fx', 'fx'),
            '@/lib/i18n': built('@/lib/i18n', 'i18n'),
            '@/lib/ledger-money': built('@/lib/ledger-money', 'ledger-money'),
            '@/lib/ui-money-text': dependencies['@/lib/ui-money-text'] ?? loadTypescript(src('lib/ui-money-text.ts'), dependencies, globals),
            '@/lib/amount-privacy': { useAmountsHiddenPreference: () => false, amountsHidden: () => false, ...dependencies['@/lib/amount-privacy'] },
          }, globals));
        }
        return moneyFormats.get(dependencies);
      }
      if (name === '@/hooks/use-show-amounts-action') return { useShowAmountsAction: () => [] };
      if (name === '@/lib/amount-privacy') return { amountsHidden: () => false, useAmountsHiddenPreference: () => false, setAmountsHidden: async () => {}, loadAmountPrivacy: async () => {} };
      // Catalog labels are ledger-local. Run the shipping hook against this
      // harness's React and store so rerenders observe edits/restores, rather
      // than returning a fixed empty catalog or duplicating its lookup rules.
      if (name === '@/hooks/use-category-catalog') {
        const categories = loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/categories.ts'), {
          '@/lib/i18n': dependencies['@/lib/i18n'] ?? require('../build/i18n.js'),
        });
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/hooks/use-category-catalog.ts'), {
          react: dependencies.react,
          '@/lib/store': dependencies['@/lib/store'],
          '@/lib/categories': categories,
        }, globals);
      }
      if (name === '@/lib/categories' || name === '@/lib/custom-categories' || name === '@/lib/custom-category-copy') {
        return loadTypescript(require('node:path').resolve(__dirname, `../../../src/lib/${name.slice(6)}.ts`), {
          '@/lib/i18n': dependencies['@/lib/i18n'] ?? require('../build/i18n.js'),
        }, globals);
      }
      if (name === './ios-setup-availability' || name === '@/lib/ios-setup-availability') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/ios-setup-availability.ts'));
      }
      // Pure copy for the Pro surfaces and the Settings Pro card.
      if (name === '@/lib/pro-copy') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/pro-copy.ts'));
      }
      // Pure rules for "back from adding the Shortcut"; the screens pass their own clock.
      if (name === '@/lib/ios-handover-return') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/ios-handover-return.ts'));
      }
      // Pure production policies used by capture and backup validation.
      if (name === '@/lib/alert-review-tray') return require('../build/alert-review-tray.js');
      if (name === '@/lib/capture-source-identity') return require('../build/capture-source-identity.js');
      // Parser preference mirroring is pure; capture hooks and erase flows
      // exercise the actual ordered writer against their native boundary.
      if (name === '@/lib/ios-native-parser-context') return require('../build/ios-native-parser-context.js');
      if (name === '@/lib/statement-import-flow') return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/statement-import-flow.ts'));
      // The pure "Open in Wafra" URL rules and one-time token store.
      if (name === '@/lib/incoming-statement-file') return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/incoming-statement-file.ts'));
      if (name === '@/lib/subscriptions') return require('../build/subscriptions.js');
      // The marker-derived Founder Pro build gates (Home's logo unlock); pure,
      // no imports. They read process.env, so they run from source with the
      // harness's own globals (a harness can switch the unlock on), not Node's.
      // A test's explicit stub above still wins.
      if (name === '@/lib/founder-pro') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/founder-pro.ts'), {}, globals);
      }
      // The parser-research build marker reads process.env, so it runs from
      // source with the harness's own globals (its process.env), not Node's.
      if (name === '@/lib/parser-research-flag') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/parser-research-flag.ts'), {}, globals);
      }
      // The iOS tab gate is a navigation boundary: screen harnesses execute the
      // real screen, and ios-tab-gate.test.cjs covers the gate itself.
      if (name === '@/components/ios-tab-gate') return { withIosTabGate: (Screen) => Screen };
      // Setup videos are an opaque presentation child in route harnesses;
      // their optional native player/lifecycle has its own behavioral suite.
      if (name === '@/components/ios-setup-video-card') {
        return { IosSetupVideoCard: () => null, IosCaptureGuide: () => null };
      }
      // Where a logo may come from: the one shipping rule (pure; real ledger and
      // transfer predicates), so a screen harness never decides it differently.
      if (name === '@/lib/merchant-logo-scope' || name === '@/lib/person-name') {
        return require('../build/' + name.slice('@/lib/'.length) + '.js');
      }
      // Display labels execute from current source; accounting predicates stay real.
      if (name === '@/lib/transaction-presentation') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/transaction-presentation.ts'), {
          '@/lib/ledger': require('../build/ledger.js'),
          '@/lib/transfer-reconciliation': require('../build/transfer-reconciliation.js'),
          // The harness's own i18n when it stubs the title labels, else the real one.
          '@/lib/i18n': typeof dependencies['@/lib/i18n']?.structuralTitleLabel === 'function'
            ? dependencies['@/lib/i18n'] : require('../build/i18n.js'),
        });
      }
      // Figure fitting is layout arithmetic: run the shipping hook against the harness's React.
      if (name === '@/hooks/use-fit-text') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/hooks/use-fit-text.ts'), {
          react: dependencies.react,
          'react-native': { ...dependencies['react-native'], useWindowDimensions: dependencies['react-native']?.useWindowDimensions
            ?? (() => ({ width: 390, height: 844, scale: 3, fontScale: 1 })) },
          '@/lib/large-text-figure': loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/large-text-figure.ts')),
        });
      }
      // Which logo a widget row may show. Run the real rule, with its own resolvers, for
      // screen harnesses that load the real snapshot.
      if (name === '@/lib/widget-logo') {
        return (loadTypescript.widgetLogo ??= require('../../universal-test/load-ts.cjs').createLoader()('@/lib/widget-logo'));
      }
      // Pure selection helpers used by screens; always the real source.
      if (name === '@/lib/store-selection') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/store-selection.ts'));
      }
      // The store's pause-boundary factory and pass-through rule (store.tsx and
      // ios-tab-gate import it). A .tsx, so never in build/; always the real
      // source, with the harness's own React when it supplies one.
      if (name === '@/lib/store-pause') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/store-pause.tsx'), {
          react: dependencies.react ?? require('react'),
          'react/jsx-runtime': dependencies['react/jsx-runtime'] ?? require('react/jsx-runtime'),
        }, globals);
      }
      // The shared per-snapshot row index (entry sheet, Transfers); pure.
      if (name === '@/lib/rows-by-id') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/rows-by-id.ts'));
      }
      // The pull-to-refresh scan control is an opaque child boundary for
      // screen harnesses, like the other capture surfaces.
      if (name === '@/components/capture-refresh-control') {
        return { CaptureRefreshControl: (props) => ({ type: 'RefreshControl', props, key: undefined }) };
      }
      // UI/parser repair harnesses isolate their own subject and intentionally
      // do not execute foreground scheduling. The scheduling suite supplies an
      // explicit counted stub; unrelated harnesses get an inert boundary so a
      // new maintenance-priority import does not make dozens of UI tests model
      // timers they do not own.
      if (name === '@/lib/foreground-history-priority') {
        return {
          prioritizeForegroundNavigation() {},
          waitForForegroundHistoryIdle: async () => {},
          noteTouch() {},
          waitForUntouchedScreen: async () => {},
        };
      }
      // "After the first frames" deferral. Screen harnesses already drive
      // deferred work through their InteractionManager stub, so the helper
      // goes there (inline when there is none). Its own frame/lease timing is
      // exercised from source in launch-resume-performance.test.cjs.
      if (name === '@/lib/after-first-frames') {
        const runAfterFirstFrames = (task) => {
          const manager = dependencies['react-native']?.InteractionManager;
          if (typeof manager?.runAfterInteractions === 'function') return manager.runAfterInteractions(task);
          task();
          return { cancel() {} };
        };
        return { AFTER_FIRST_FRAMES_DELAY_MS: 120, runAfterFirstFrames, runSoon: runAfterFirstFrames, afterFirstFrames: async () => {} };
      }
      // UI harnesses draw a foreground app with the splash already gone; the
      // background/splash gates have their own suite (same file as above).
      if (name === '@/hooks/use-app-active') {
        return { useAppActive: () => true, appIsActive: () => true, subscribeAppActive: () => () => {},
          isAppActiveState: (state) => state !== 'background' && state !== 'inactive' };
      }
      if (name === '@/lib/launch-splash') {
        return { LAUNCH_SPLASH_TIMEOUT_MS: 4000, useLaunchSplashHidden: () => true, launchSplashHidden: () => true,
          holdLaunchSplash() {}, releaseLaunchSplash() {} };
      }
      // ledger.ts needs only the pure completion predicate from history-import.
      // UI/repair harnesses that do not exercise the history coordinator should
      // not have to model its native scheduling graph just to read ledger math.
      if (name === '@/lib/history-import') {
        return {
          historyImportIncomplete: progress => !!progress && progress.status !== 'complete',
        };
      }
      // What a scan leaves for later is a pure rule over saved times and the
      // Review tray, so every harness runs the real one.
      if (name === '@/lib/inbox-catch-up') return require('../build/inbox-catch-up.js');
      if (name === '@/lib/inbox-pages') return require('../build/inbox-pages.js');
      if (name === '@/lib/review-source-bindings') return require('../build/review-source-bindings.js');
      // Runtime performance breadcrumbs are observational only. Repair/UI
      // harnesses exercise the shipping computation and interaction paths,
      // not the diagnostics collector, so keep timing transparent unless a
      // test explicitly provides its own counted implementation.
      if (name === '@/lib/runtime-performance') {
        return {
          recordRuntimeInteraction() {},
          recordRuntimeOperation() {},
          measureRuntimeOperation: (_tag, work) => work(),
          measureRuntimeOperationAsync: async (_tag, work) => work(),
        };
      }
      // The OS rating prompt is a native boundary. Screen harnesses that load
      // statement import, Recap or the root never ask the OS; the module's own
      // rules and call sites are covered from source in store-review.test.cjs.
      if (name === '@/lib/store-review') {
        return {
          requestStoreReviewIfDue: async () => false,
          startStoreReviewUseDays: () => () => {},
          recapWentWell: () => false,
        };
      }
      // Recap discovery is a Home presentation enhancement. Unless a recap
      // test supplies the real module, unrelated repair harnesses keep it
      // dormant so they can continue isolating their own screen behavior.
      if (name === '@/lib/recap') {
        return {
          hasRecapActivity: () => false,
          recapCandidates: () => [],
        };
      }
      if (name === '@/lib/recap-view-state') {
        return { loadViewedRecaps: async () => new Set() };
      }
      // Statement import mints a session id with expo-crypto. Journey/repair
      // harnesses that load the gate do not own entropy; a stable UUID keeps
      // the authorized /statement-import handoff deterministic.
      if (name === 'expo-crypto') {
        return { randomUUID: () => 'test-statement-session' };
      }
      // The known-banks helpers decide which bank an account gets and which
      // accounts a setup answer relabels. They are pure, so every harness gets
      // the real compiled module rather than a stub that could drift from it.
      if (name === '@/lib/known-banks') {
        return require('../build/known-banks.js');
      }
      // The country model (ISO list, date order, parser-pack choice) is pure
      // data and functions, imported by markets.ts itself, so every harness
      // gets the real compiled module.
      // The real unproven-format policy (pure; the setting mirror defaults on).
      if (name === '@/lib/best-effort-autopost') {
        return require('../build/best-effort-autopost.js');
      }
      if (name === '@/lib/ui-money-text') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/ui-money-text.ts'), dependencies, globals);
      }
      if (name === '@/lib/free-capture-copy' || name === '@/lib/money-code-run') {
        return require('../build/' + name.slice('@/lib/'.length) + '.js');
      }
      if (name === '@/lib/country') {
        return require('../build/country.js');
      }
      // Onboarding's country-to-currency suggestion is pure data checked
      // against the shipping ISO metadata, so harnesses run the real table.
      if (name === '@/lib/country-currency') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/country-currency.ts'), {
          '@/lib/ledger-money': require('../build/ledger-money.js'),
        });
      }
      // BNPL provider identity is a pure sender/package registry consulted by
      // the parser, the launch session and the capture scanner. Harnesses that
      // stub the parser still get the real registry, never a drifting copy.
      if (name === '@/lib/bnpl-providers') {
        return require('../build/bnpl-providers.js');
      }
      // The on-device semantic model is native-only and advisory. Screen and
      // journey harnesses get the same fail-closed behaviour the web build has:
      // the deterministic plan is returned unchanged and the runtime is never
      // ready. Harnesses that exercise the model supply their own module.
      // The universal extractor is pure and deterministic; harnesses that load
      // the capture path get the real compiled module, never a stub that could
      // drift from what ships. Shadow evaluation is observational only and
      // native-only, so it is inert here unless a harness supplies its own.
      // Reference-rate conversion is pure money arithmetic plus an in-memory
      // quote cache; its network loader only runs when a caller invokes it.
      // Harnesses get the real compiled modules so conversion cannot drift.
      if (name === '@/lib/fx') {
        return require('../build/fx.js');
      }
      if (name === '@/lib/fx-rates') {
        return require('../build/fx-rates.js');
      }
      if (name === '@/lib/universal-parser') {
        return require('../build/universal-parser.js');
      }
      if (name === '@/lib/universal-template-certification') {
        return require('../build/universal-template-certification.js');
      }
      // Review routing uses the shipping length-preserving normalizer only.
      if (name === '@/lib/alert-draft') {
        return { normalizeAlertText: require('../build/alert-draft.js').normalizeAlertText };
      }
      // Source convention lookup uses the current pure market catalog.
      if (name === '@/lib/alert-market-packs') {
        return require('../build/alert-market-packs.js');
      }
      // Pure country adapters used by the shared capture path.
      if (name === '@/lib/gulf-neighbour-alerts') {
        return require('../build/gulf-neighbour-alerts.js');
      }
      if (name === '@/lib/latam-alert-templates') {
        return require('../build/latam-alert-templates.js');
      }
      if (name === '@/lib/local-semantic-shadow') {
        return {
          canCollectLocalSemanticShadow: () => false,
          async observeLocalSemanticParserShadow() {},
          async hydrateLocalSemanticShadow() {},
          flushLocalSemanticShadowPersistence: async () => {},
          queueLocalSemanticParserShadow() {},
          async flushLocalSemanticParserShadow() {},
          buildLocalParserSemanticWindow: () => null,
          localSemanticShadowSnapshot: () => ({ schemaVersion: 1, observed: 0, modelUnavailable: 0, eligible: 0,
            canonicalAccepted: 0, learnedAccepted: 0, hybridAccepted: 0, bothAccepted: 0, modelAgreement: 0,
            deterministicComparable: 0, canonicalDeterministicAgreement: 0, learnedDeterministicAgreement: 0,
            hybridDeterministicAgreement: 0, byDeterministicFamily: {}, byCanonicalFamily: {}, byLearnedFamily: {},
            byHybridFamily: {}, queued: 0, queueDropped: 0 }),
        };
      }
      // Exercise real admission/cache semantics. Native inference still resolves
      // to the compiled runtime's fail-closed Node boundary in these harnesses.
      if (name === '@/lib/local-semantic-review') {
        return require('../build/local-semantic-review.js');
      }
      if (name === '@/lib/local-semantic-background-policy') {
        return require('../build/local-semantic-background-policy.js');
      }
      // Pure capture helpers shared by every collector; harnesses that stub a
      // planner without Wallet near-matches get the real pass-through module.
      if (name === '@/lib/wallet-near-match') {
        return require('../build/wallet-near-match.js');
      }
      // The Wallet-row predicate the iOS drain uses to keep a bank alert from
      // repeating an Apple Pay purchase; pure, so always the shipping module.
      if (name === '@/lib/dedupe') {
        return require('../build/dedupe.js');
      }
      // The pure "may this be the same purchase" rule shared by Apple Pay
      // auto-posting and the drain's bank-repeat guard.
      if (name === '@/lib/apple-pay-card-links') {
        return require('../build/apple-pay-card-links.js');
      }
      if (name === '@/lib/parsed-review-event') {
        return require('../build/parsed-review-event.js');
      }
      if (name === '@/lib/generic-review-entry') {
        return require('../build/generic-review-entry.js');
      }
      if (name === '@/lib/local-semantic-inbox-shadow') {
        return {
          runLocalSemanticInboxShadow: async () => ({ state: 'idle', checked: 0, eligible: 0, queued: 0, startedAt: null, finishedAt: null }),
          hydrateLocalSemanticInboxShadow: async () => {},
          localSemanticInboxShadowStatus: () => ({ state: 'idle', checked: 0, eligible: 0, queued: 0, startedAt: null, finishedAt: null }),
        };
      }
      // E5 is default-off in shipping builds; harnesses see the same flag.
      if (name === '@/lib/local-semantic-flags') {
        return { LOCAL_SEMANTIC_E5_ENABLED: false };
      }
      // Platform on-device model: absent in Node, exactly as on an older OS.
      // Suites that exercise the provider load src/lib/on-device-ai.ts itself.
      if (name === '@/lib/on-device-ai') {
        const availability = { status: 'unsupported-os', provider: null, languages: null, canPrepare: false };
        return {
          onDeviceAI: {
            peekAvailability: () => null,
            getAvailability: async () => availability,
            prepare: async () => availability,
            respond: async () => ({ kind: 'unavailable' }),
          },
          textLanguage: (text, fallback) => (/[\u0600-\u06FF]/u.test(text) ? 'ar' : /[A-Za-z]/u.test(text) ? 'en' : fallback),
          supportsOnDeviceLanguage: () => false,
        };
      }
      if (name === '@/lib/on-device-assistant') {
        return { improveAssistantRequestOnDevice: async ({ deterministicRequest }) =>
          ({ source: 'deterministic', request: deterministicRequest, reason: 'unavailable' }) };
      }
      if (name === '@/lib/large-text-figure') {
        // Pure fitting rule for money at large text sizes: the real module.
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/large-text-figure.ts'), {});
      }
      if (name === '@/lib/e2e-font-scale') {
        // E2E-only web font-scale emulation: inert in native and test builds.
        return { E2E_FONT_SCALE: null, scaleTextStyleForE2E: style => style };
      }
      if (name === '@/components/category-suggestion') {
        // No suggestion has arrived yet: the row still offers the full picker.
        return { useCategorySuggestions: () => new Map() };
      }
      if (name === '@/lib/local-semantic-assistant') {
        return { improveAssistantRequestLocally: async ({ deterministicRequest }) => deterministicRequest };
      }
      if (name === '@/lib/assistant-copy' || name === '@/lib/assistant-answer-copy') {
        // Pure wording for Ask Wafra: always the shipping modules.
        return require('../build/' + name.slice('@/lib/'.length) + '.js');
      }
      if (name === '@/lib/local-assistant-grounding') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/local-assistant-grounding.ts'), {
          '@/lib/wafra-assistant': require('../build/wafra-assistant.js'),
        });
      }
      if (name === '@/lib/android-capture-disclosure') {
        // Execute the shared consent policy, never an implicit affirmative
        // stub. Without an explicitly registered presenter it fails closed.
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/android-capture-disclosure.ts'), {
          '@/lib/i18n': require('../build/i18n.js'),
          '@/lib/onboarding-copy': require('../build/onboarding-copy.js'),
          ...dependencies,
        }, globals);
      }
      if (name === '@/lib/consent-prompt') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/consent-prompt.ts'), dependencies, globals);
      }
      if (name === '@/lib/shared-alert-format-share' || name === '@/lib/shared-alert-formats' ||
          name === '@/lib/shared-alert-format-sync' || name === '@/lib/shared-alert-format-active') {
        // Pure shared-format modules; harness consent is never hydrated, so
        // nothing builds or submits unless a test opts in explicitly.
        return require('../build/' + name.slice('@/lib/'.length) + '.js');
      }
      if (name === '@/lib/shared-alert-format-submit') {
        // The network edge. Harnesses record nothing and send nothing.
        return { submitShapeAnonymously: async () => false, eraseSharingCredential: async () => {} };
      }
      if (name === '@/lib/ai-alert-reader') {
        // Node has no eligible phone model; explicit harness overrides win.
        return { aiReviewEventForRefusedAlert: async () => null,
          createAiAlertReviewSession: () => ({ read: async () => null }) };
      }
      if (name === '@/lib/private-alert-format-runtime' || name === '@/lib/private-alert-format-review' || name === '@/lib/private-alert-formats' || name === '@/lib/private-alert-teaching' || name === '@/lib/markets') {
        // The real compiled modules start unready without a hydrated local
        // format store. Existing capture journeys therefore need no native key
        // adapter; explicit teaching-runtime harness overrides above still win.
        return require('../build/' + name.slice('@/lib/'.length) + '.js');
      }
      if (name === '@/lib/format-library' || name === '@/lib/format-library-runtime') {
        // The shared format library: the real compiled modules. With no
        // downloaded patterns nothing matches, and no library URL is configured.
        return require('../build/' + name.slice('@/lib/'.length) + '.js');
      }
      if (name === '@/lib/template-induction' || name === '@/lib/template-induction-runtime') {
        // Balance-chain template induction: the real compiled modules. With no
        // hydrated evidence a session is inert, so journeys need no device key.
        return require('../build/' + name.slice('@/lib/'.length) + '.js');
      }
      if (name === '@/hooks/use-checkout-usage') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/hooks/use-checkout-usage.ts'), dependencies, globals);
      }
      if (name === '@/lib/product-activity') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/product-activity.ts'), dependencies, globals);
      }
      if (name === '@/lib/usage-counts') {
        // Anonymous usage counts: the real compiled module. Its ledger wrapper
        // forwards every call; journeys see their own adapter's behaviour.
        return require('../build/usage-counts.js');
      }
      if (['@/lib/alert-notes', '@/lib/world-alert-approval', '@/lib/world-alert-reader', '@/lib/world-fold', '@/lib/confirmed-layout', '@/lib/confirmed-layout-session',
        '@/lib/review-answer', '@/lib/incoming-sender', '@/lib/text-sender', '@/lib/text-sender-at-home', '@/lib/finance-apps-at-home'].includes(name)) {
        // The worldwide reader's own words, the layouts a person confirmed and who may have sent a text: pure, and run as built.
        return require('../build/' + name.slice('@/lib/'.length) + '.js');
      }
      if (name === '@/lib/possible-transaction' || name === '@/lib/universal-categorization' || name === '@/lib/finance-app-identity' || name === '@/lib/notice-heading' || name === '@/lib/business-payee' || name === '@/lib/local-brands' || name === '@/lib/trade-words' ||
          name === '@/lib/world-alert-event' || name === '@/lib/world-side-stories' || name === '@/lib/world-own-digits' || name === '@/lib/world-alert-wording' || name === '@/lib/world-money' || name === '@/lib/world-days' || name === '@/lib/world-alert-doubt' || name === '@/lib/receipt-layout' ||
          name === '@/lib/wallet-tap-pairs' || name === '@/lib/message-copies' || name === '@/lib/notice-copies' || name === '@/lib/inbox-names' || name === '@/lib/bills' || name === '@/lib/renamed-shop-rules' || name === '@/lib/booked-payments' || name === '@/lib/deleted-captures' || name === '@/lib/text-sender') {
        // "Never miss, teach once": the pure catch-all gate and the category
        // suggestion the store's one-tap confirm uses. And the pure name
        // rules that say which installed app is a bank or a wallet, the pure
        // worldwide reader and the pure rules that join a wallet's tap to
        // the bank's own alert, a message's two copies, a text's two numbers,
        // two reminders of one bill, a shop's old name, the bank's own names and
        // what a person deleted (no storage, no network).
        return require('../build/' + name.slice('@/lib/'.length) + '.js');
      }
      if (name === '@/components/possible-transaction-card') {
        // The real Possible-transaction card, resolved through this same harness.
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/components/possible-transaction-card.tsx'), dependencies, globals);
      }
      if (name === '@/lib/private-alert-format-copy') {
        return loadTypescript(require('node:path').resolve(__dirname, '../../../src/lib/private-alert-format-copy.ts'));
      }
      if (name === '@/lib/ledger-money' || name === '@/lib/ios-repayment-evidence' || name === '@/lib/ios-notification-repayments' ||
          name === '@/lib/auto-import' || name === '@/lib/local-message-record' || name === '@/lib/credit-settlement-guards' || name === '@/lib/universal-types' || name === '@/lib/currency-metadata' || name === '@/lib/brand-categories' || name === '@/lib/alert-institution-grammars') {
        return require('../build/' + name.slice('@/lib/'.length) + '.js');
      }
      if (name === '@/lib/local-semantic-runtime') {
        return {
          localSemanticRuntimeStatus: () => ({ state: 'not-downloaded', modelVersion: 'test', error: null, retryAfter: null,
            metrics: { downloadMs: 0, prepareMs: 0, sessionMs: 0, encodeCount: 0, encodeTotalMs: 0, encodeMaxMs: 0, failures: 0 } }),
          getLocalSemanticEncoder: async () => { throw new Error('local-semantic-runtime:native-only'); },
          createDownloadedSemanticRetriever: async () => { throw new Error('local-semantic-runtime:native-only'); },
          clearLocalSemanticArtifacts() {},
          purgeLocalSemanticArtifacts() {},
        };
      }
      if (name === '@/components/ui/pressable') {
        // The app's Pressable stands in for React Native's: journeys see the
        // caller's own handlers. The tick has its own tests (press-haptics).
        return { Pressable: dependencies['react-native']?.Pressable ?? 'Pressable', PRESSED_OPACITY: 0.7 };
      }
      if (name === '@/hooks/use-font-scale') {
        // Render at the default system scale unless the caller overrides it.
        return { useFontScale: () => 1, FontScaleProvider: ({ children }) => children };
      }
      throw new Error(`Unstubbed runtime dependency ${name} in ${file}`);
    },
    console, setTimeout, clearTimeout,
    requestAnimationFrame: callback => { callback(Date.now()); return 1; },
    cancelAnimationFrame() {},
    Date, Set, Map, Number, Math, Promise,
    process: { env: {} },
    ...globals,
  }, { filename: file });
  return module.exports;
};
