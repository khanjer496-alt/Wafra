'use strict';
/**
 * Expo's transformer, and before it, when the app is bundled for a phone, the reader's patterns worked out (`ready-patterns.cjs`): an app that
 * is being worked on, and the web, take the source as it stands. `metro.config.cjs` names this file.
 */
const path = require('node:path');
const upstream = require('@expo/metro-config/babel-transformer');
const { isReaders, readyPatterns, stateOfReader } = require('./ready-patterns.cjs');

/**
 * The phone's engine knows `\p{…}` itself. React Native's preset would write each of them out in full nevertheless, several times the size of
 * the whole reader. It keeps the patterns with names in them, which it has its own way with.
 */
const patternsAsTheyStand = () => ({
  name: 'wafra-patterns-as-they-stand',
  visitor: { RegExpLiteral(pattern) { if (pattern.node.flags.includes('u') && !/\(\?<[^=!]/.test(pattern.node.pattern)) pattern.skip(); } },
});

module.exports = {
  ...upstream,
  transform({ src, filename, options, plugins = [] }) {
    const file = path.resolve(options.projectRoot, filename);
    if (options.dev || options.platform === 'web' || !isReaders(file)) return upstream.transform({ src, filename, options, plugins });
    return upstream.transform({ src: readyPatterns(src, file), filename, options, plugins: [patternsAsTheyStand, ...plugins] });
  },
  /**
   * A module's patterns may be made of another module's words: what is kept from an earlier bundle holds as long as none of them changed.
   * Whether this bundle is one for a phone is not known here, so the words are always part of the key.
   */
  getCacheKey: () => [upstream.getCacheKey?.() ?? '', stateOfReader()].join('$'),
};
