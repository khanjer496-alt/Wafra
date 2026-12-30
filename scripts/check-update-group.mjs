import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { validateUpdateGroup } from './lib/update-group.mjs';

const value = (name) => {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
};
const expectedGroup = value('--group');
const expectedBranch = value('--branch');
// Asked for when a candidate is promoted. Taking an update back never waits for a record.
const storeBuilds = process.argv.includes('--store-builds')
  ? JSON.parse(readFileSync(new URL('../docs/store-runtimes.json', import.meta.url), 'utf8'))
  : undefined;
if (!expectedGroup || !expectedBranch) {
  console.error('Usage: eas update:view GROUP --json | node scripts/check-update-group.mjs --group GROUP --branch BRANCH [--store-builds]');
  process.exit(2);
}

let input = '';
for await (const chunk of process.stdin) input += chunk;
let updates;
try {
  updates = JSON.parse(input);
} catch {
  console.error('EAS update:view did not return valid JSON.');
  process.exit(1);
}

const failures = validateUpdateGroup({
  updates,
  expectedGroup,
  expectedBranch,
  storeBuilds,
  isCommitMerged: (hash) => spawnSync(
    'git', ['merge-base', '--is-ancestor', hash, 'HEAD'], { stdio: 'ignore' },
  ).status === 0,
});
if (failures.length) {
  console.error('Refusing to mutate production with this update group:\n');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log(`Update group ${expectedGroup} is a merged, two-platform ${expectedBranch} artifact.`);
