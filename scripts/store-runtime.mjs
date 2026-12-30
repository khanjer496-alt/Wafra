// An installed app takes an update only when both carry the same runtime
// version, so an update nobody can take looks published and changes nothing.
//
//   node scripts/store-runtime.mjs resolve <ios|android>
//     Prints the runtime version an update from this checkout would carry.
//     Run it before a build has written anything into node_modules.
//   node scripts/store-runtime.mjs check
//     Refuses an update that no store build in docs/store-runtimes.json can take.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { storeRuntimeFailures } from './lib/update-group.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const stop = (message) => {
  console.error(message);
  process.exit(1);
};

const resolve = (platform) => {
  // The command `eas update` asks too, so both always agree.
  const result = spawnSync(process.execPath,
    ['node_modules/expo-updates/bin/cli.js', 'runtimeversion:resolve', '--platform', platform],
    { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  let version;
  try {
    version = JSON.parse(result.stdout).runtimeVersion;
  } catch {
    version = undefined;
  }
  if (result.status !== 0 || !/^[0-9a-f]{40}$/.test(version ?? '')) {
    stop(`Expo could not work out the ${platform} runtime version. ${(result.stderr ?? '').trim()}`);
  }
  return version;
};

const [command, platform] = process.argv.slice(2);
if (command === 'resolve' && ['ios', 'android'].includes(platform)) {
  console.log(resolve(platform));
} else if (command === 'check') {
  const builds = JSON.parse(readFileSync(new URL('../docs/store-runtimes.json', import.meta.url), 'utf8'));
  const failures = storeRuntimeFailures({ ios: resolve('ios'), android: resolve('android') }, builds);
  if (failures.length) stop(`This update would not reach the store builds:\n\n${failures.map((failure) => `  - ${failure}`).join('\n')}`);
  console.log('Both platforms have a store build that takes this update.');
} else {
  stop('Usage: node scripts/store-runtime.mjs resolve <ios|android>\n       node scripts/store-runtime.mjs check');
}
