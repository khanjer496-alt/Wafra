import type { iosSetupRecordings as recordings } from './ios-setup-recordings';

/**
 * Android side of ios-setup-recordings.ts. The clips show iPhone setup, which
 * Android never opens, but every required file ships inside the app: they were
 * 5.7 MB of each Android download. The web keeps them for /setup-preview, where
 * a clip is only downloaded when someone presses play.
 */
export const iosSetupRecordings: typeof recordings = {};
