// These files ship inside the native app, so a change to any of them needs a
// new native runtime even when no native source changed:
//  - the trusted JavaScriptCore parser resources, generated from the shared
//    TypeScript parser;
//  - the localised Info.plist strings Expo writes from `expo.locales`
//    (app.json) at prebuild. Expo's fingerprint hashes app.json, not the files
//    it points to.
module.exports = {
  extraSources: [
    ...[
      'modules/wafra-live-capture/ios/Resources/WafraBackgroundParser.js',
      'modules/wafra-live-capture/ios/Resources/WafraBackgroundParser.meta.json',
    ].map((filePath) => ({ type: 'file', filePath, reasons: ['wafraIosBackgroundParser'] })),
    { type: 'file', filePath: 'locales/ar.json', reasons: ['wafraLocalisedInfoPlist'] },
  ],
};
