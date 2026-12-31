import { readFile } from 'node:fs/promises';

import { validateLocalPrices, validateStorePricing } from './lib/store-pricing.mjs';

const readJson = async (relative) => JSON.parse(
  await readFile(new URL(relative, import.meta.url), 'utf8'),
);

const [pricing, metadata, local] = await Promise.all([
  readJson('../docs/store-pricing.json'),
  readJson('../docs/store-metadata.json'),
  readJson('../docs/store-local-prices.json'),
]);
const errors = [...validateStorePricing(pricing, metadata), ...validateLocalPrices(local, pricing)];

if (errors.length > 0) {
  console.error('Store pricing is invalid:\n');
  errors.forEach((error) => console.error(`  - ${error}`));
  process.exit(1);
}

const approval = pricing.approvalStatus === 'approved'
  ? 'approved storefront prices and read-back evidence are structurally complete'
  : pricing.approvalStatus === 'publisher-approved-pending-store-readback'
    ? 'publisher approved base prices; storefront prices have not been verified'
    : 'live pricing remains blocked pending commercial approval';
console.log(`Store pricing rules and product identifiers are valid; ${approval}.`);
