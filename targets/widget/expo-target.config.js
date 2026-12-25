/**
 * Wafra Home Screen and Lock Screen widgets (WidgetKit).
 *
 * The widget reads ONE value: the privacy-reduced JSON summary the app writes
 * to the shared App Group through modules/wafra-widgets (see
 * src/lib/widget-snapshot.ts). It never opens the ledger. Coming up then loads
 * the logos that summary names (WafraLogoLoader.swift); nothing else in this
 * target uses the network.
 *
 * deploymentTarget is 16.1 because @bacons/apple-targets always links
 * ActivityKit (iOS 16.1) and AppIntents (iOS 16.0) into a `widget` target; a
 * lower target would risk a load failure on older iOS. On iOS 15 the app runs
 * as before and simply offers no widgets. Newer APIs (iOS 17 container
 * backgrounds, interactive buttons, numeric content transitions) are gated
 * with #available in Swift.
 *
 * The Today widget's tap-to-flip is an App Intent (WafraTodayFlip.swift,
 * iOS 17). AppIntents is already among the frameworks @bacons/apple-targets
 * links into every `widget` target (with WidgetKit, SwiftUI and ActivityKit),
 * so it is not listed again here: `frameworks` is appended to that list
 * without de-duplication.
 *
 * @type {import('@bacons/apple-targets/app.plugin').ConfigFunction}
 */
module.exports = () => ({
  type: 'widget',
  name: 'widget',
  displayName: 'Wafra',
  bundleIdentifier: '.widget',
  deploymentTarget: '16.1',
  entitlements: {
    'com.apple.security.application-groups': ['group.app.wafra.ios'],
  },
});
