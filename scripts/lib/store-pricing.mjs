const MONEY = /^\d+(?:\.\d{1,2})?$/;
const EXPECTED_PRODUCTS = {
  weekly: {
    productId: 'wafra_pro_weekly',
    googleBasePlanId: 'weekly',
    billingPeriod: 'P1W',
    referenceAmount: '4.99',
  },
  yearly: {
    productId: 'wafra_pro_yearly',
    googleBasePlanId: 'yearly',
    billingPeriod: 'P1Y',
    referenceAmount: '49.99',
  },
};

const SAMPLE_CURRENCIES = ['JPY', 'USD', 'KWD'];

const validReadBack = (value) => value && typeof value === 'object' &&
  value.appleVerified === true && value.googleVerified === true &&
  typeof value.appleFormattedPrice === 'string' && value.appleFormattedPrice.trim() !== '' &&
  typeof value.googleFormattedPrice === 'string' && value.googleFormattedPrice.trim() !== '';

export function validateStorePricing(pricing, metadata) {
  const errors = [];
  if (pricing.schemaVersion !== 2) errors.push('pricing schemaVersion must be 2');
  if (pricing.distribution !== 'worldwide' || metadata.launchScope?.distribution !== 'worldwide') {
    errors.push('pricing and store metadata must both use worldwide distribution');
  }
  if (pricing.strategy !== 'storefront-native-price-points') {
    errors.push('pricing strategy must use storefront-native price points');
  }
  if (pricing.rules?.introductoryOffer !== false) {
    errors.push('store introductory offers must stay disabled while the local three-day period ships');
  }
  if (pricing.rules?.display !==
    'Always use the Apple or Google storefront-formatted price returned through Superwall.') {
    errors.push('pricing display rule must require the storefront-formatted Superwall price');
  }
  if (pricing.rules?.manualFxPricing !== false) {
    errors.push('global pricing must not hand-convert a ledger or reference currency');
  }
  if (JSON.stringify(pricing.readBackSampleCurrencies) !== JSON.stringify(SAMPLE_CURRENCIES)) {
    errors.push('pricing read-back samples must cover representative 0/2/3-decimal storefront currencies');
  }
  const actualPlans = Object.keys(pricing.products ?? {}).sort();
  if (JSON.stringify(actualPlans) !== JSON.stringify(Object.keys(EXPECTED_PRODUCTS).sort())) {
    errors.push('pricing products must be exactly weekly and yearly');
  }

  for (const [plan, expected] of Object.entries(EXPECTED_PRODUCTS)) {
    const product = pricing.products?.[plan];
    if (!product) {
      errors.push(`pricing product ${plan} is missing`);
      continue;
    }
    if (product.productId !== expected.productId) {
      errors.push(`pricing product ${plan} must use ${expected.productId}`);
    }
    if (product.googleBasePlanId !== expected.googleBasePlanId) {
      errors.push(`pricing product ${plan} Google base plan must use ${expected.googleBasePlanId}`);
    }
    if (product.billingPeriod !== expected.billingPeriod) {
      errors.push(`pricing product ${plan} billing period must be ${expected.billingPeriod}`);
    }
    if (product.referencePrice?.currency !== 'USD' ||
        product.referencePrice?.amount !== expected.referenceAmount) {
      errors.push(`pricing product ${plan} reference price must be USD ${expected.referenceAmount}`);
    }
    if (product.approvedBasePrice != null &&
        (product.approvedBasePrice.currency !== 'USD' ||
         product.approvedBasePrice.amount !== expected.referenceAmount ||
         product.approvedBasePrice.publisherApproved !== true)) {
      errors.push(`approved ${plan} pricing needs one publisher-approved base price`);
    }
  }

  const storeVerified = pricing.approvalStatus === 'approved';
  if (storeVerified || pricing.approvalStatus === 'publisher-approved-pending-store-readback') {
    for (const [plan, product] of Object.entries(pricing.products ?? {})) {
      const approved = product.approvedBasePrice;
      if (!approved || typeof approved.currency !== 'string' || !/^[A-Z]{3}$/.test(approved.currency) ||
          approved.currency !== product.referencePrice?.currency || approved.amount !== product.referencePrice?.amount ||
          !MONEY.test(approved.amount ?? '') || approved.publisherApproved !== true) {
        errors.push(`approved ${plan} pricing needs one publisher-approved base price`);
      }
      if (!storeVerified) continue;
      for (const currency of SAMPLE_CURRENCIES) {
        if (!validReadBack(product.readBackEvidence?.[currency])) {
          errors.push(`approved ${plan} pricing needs Apple and Google formatted-price read-back evidence for ${currency}`);
        }
      }
    }
  } else if (pricing.approvalStatus !== 'pending-commercial-approval') {
    errors.push('pricing approvalStatus must be pending-commercial-approval, publisher-approved-pending-store-readback or approved');
  }

  return errors;
}

const LAUNCH_STOREFRONTS = { apple: ['USA', 'GBR', 'ARE', 'SAU', 'IND'], google: ['US', 'GB', 'AE', 'SA', 'IN'] };

/** docs/store-local-prices.json: what each country pays in each store. */
export function validateLocalPrices(local, pricing) {
  const errors = [];
  for (const [store, launch] of Object.entries(LAUNCH_STOREFRONTS)) {
    const prices = local?.[store] ?? {};
    for (const country of launch) {
      if (!prices[country]) errors.push(`${store} local prices are missing ${country}`);
    }
    for (const [country, row] of Object.entries(prices)) {
      const [currency, weekly, yearly] = Array.isArray(row) ? row : [];
      if (!/^[A-Z]{3}$/.test(currency ?? '') || !MONEY.test(weekly ?? '') || !MONEY.test(yearly ?? '')) {
        errors.push(`${store} local price of ${country} must be [currency, weekly, yearly]`);
        continue;
      }
      const weeks = Number(yearly) / Number(weekly);
      if (!(weeks >= 8.5 && weeks <= 11)) {
        errors.push(`${store} yearly price of ${country} is ${weeks.toFixed(1)} weekly ones, expected about ten`);
      }
    }
    const us = prices[launch[0]] ?? [];
    for (const [plan, amount] of [['weekly', us[1]], ['yearly', us[2]]]) {
      if (us[0] !== 'USD' || amount !== pricing.products?.[plan]?.referencePrice?.amount) {
        errors.push(`${store} United States ${plan} price must equal the reference price`);
      }
    }
  }
  return errors;
}
