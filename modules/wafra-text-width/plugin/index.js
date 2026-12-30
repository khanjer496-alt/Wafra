const { AndroidConfig, withAndroidStyles } = require('@expo/config-plugins');

const TEXT_VIEW = { name: 'WafraTextView', parent: 'Widget.AppCompat.TextView' };

/**
 * Text views that break their lines by the widths of the letters, as they did before Android 15.
 *
 * An app that targets Android 15 or later gets text views that go by the ink instead: a letter may lean a hair over its own
 * width ("Y", "V", "W" in Geist), and the line then needs that much more room. React Native 0.83 still measures by the widths
 * alone, so such a label got a box one pixel too narrow, its last word went to a second line, and the box is one line high:
 * "Your data" stood there as "Your". With the attribute off, measuring and drawing agree again. Older versions do not know the
 * attribute and never read it: aapt keeps it in a folder of its own (values-v35).
 */
function breakLinesByWidths(styles) {
  const withTextView = AndroidConfig.Styles.assignStylesValue(styles, {
    add: true, parent: TEXT_VIEW, name: 'android:useBoundsForWidth', value: 'false',
  });
  return AndroidConfig.Styles.assignStylesValue(withTextView, {
    add: true, parent: AndroidConfig.Styles.getAppThemeGroup(), name: 'android:textViewStyle', value: `@style/${TEXT_VIEW.name}`,
  });
}

module.exports = function withTextWidth(config) {
  return withAndroidStyles(config, (withStyles) => {
    withStyles.modResults = breakLinesByWidths(withStyles.modResults);
    return withStyles;
  });
};
module.exports.breakLinesByWidths = breakLinesByWidths;
