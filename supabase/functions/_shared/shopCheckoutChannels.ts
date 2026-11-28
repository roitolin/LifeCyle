export const PHP_WALLET_LIMIT = 100_000;

// PHP limits published by Xendit for these payment channels.
export const SHOP_CHECKOUT_CHANNELS = [
  { accountChannel: 'PH_GCASH', providerChannel: 'GCASH', label: 'GCash', type: 'wallet', maxAmount: PHP_WALLET_LIMIT },
  { accountChannel: 'PH_MAYA', providerChannel: 'PAYMAYA', label: 'Maya', type: 'wallet', maxAmount: PHP_WALLET_LIMIT },
  { accountChannel: 'PH_BDO', providerChannel: 'BDO_ONLINE_BANKING', label: 'BDO online banking', type: 'bank', maxAmount: 2_000_000 },
  { accountChannel: 'PH_BPI', providerChannel: 'BPI_ONLINE_BANKING', label: 'BPI online banking', type: 'bank', maxAmount: 250_000 },
  { accountChannel: 'PH_UBP', providerChannel: 'UNIONBANK_ONLINE_BANKING', label: 'UnionBank online banking', type: 'bank', maxAmount: 100_000 },
  { accountChannel: 'PH_METROBANK', providerChannel: 'METROBANK_ONLINE_BANKING', label: 'Metrobank online banking', type: 'bank', maxAmount: 2_000_000 },
  { accountChannel: 'PH_LANDBANK', providerChannel: 'LANDBANK_ONLINE_BANKING', label: 'Landbank online banking', type: 'bank', maxAmount: 250_000 },
  { accountChannel: 'PH_PNB', providerChannel: 'PNB_ONLINE_BANKING', label: 'PNB online banking', type: 'bank', maxAmount: 1_000_000 },
  { accountChannel: 'PH_RCBC', providerChannel: 'RCBC_ONLINE_BANKING', label: 'RCBC online banking', type: 'bank', minAmount: 500, maxAmount: 1_000_000 },
  { accountChannel: 'PH_CHINABANK', providerChannel: 'CHINABANK_ONLINE_BANKING', label: 'China Bank online banking', type: 'bank', maxAmount: 1_000_000 },
  { accountChannel: 'PH_SECURITYBANK', providerChannel: 'SECURITY_BANK_ONLINE_BANKING', label: 'Security Bank online banking', type: 'bank', maxAmount: 500_000 },
] as const;

const SERVICE_HIGH_AMOUNT_CHANNELS = [
  { providerChannel: 'CARDS', maxAmount: 700_000 },
  { providerChannel: 'BPI_DIRECT_DEBIT', maxAmount: 500_000 },
] as const;

export function serviceCheckoutChannels(amount: number, accountChannel?: string): string[] {
  const methods = SHOP_CHECKOUT_CHANNELS.filter((method) =>
    (!accountChannel || method.accountChannel === accountChannel) &&
    amount >= ('minAmount' in method ? method.minAmount : 1) && amount <= method.maxAmount
  );
  const additionalMethods = !accountChannel && amount > PHP_WALLET_LIMIT
    ? SERVICE_HIGH_AMOUNT_CHANNELS.filter((method) => amount <= method.maxAmount)
    : [];
  return [...additionalMethods, ...methods].map((method) => method.providerChannel);
}

export function availableShopCheckoutChannels(_receiverChannels?: Iterable<string>) {
  // Customer payments are collected by the platform/admin Xendit checkout.
  // Shops withdraw their 70% share separately via Shop Withdrawals.
  return [...SHOP_CHECKOUT_CHANNELS];
}

export function matchesAllowedPaymentChannels(actual: unknown, expected: readonly string[], allowSubset = false) {
  if (!Array.isArray(actual) || actual.some((channel) => typeof channel !== 'string')) return false;
  const normalized = actual.map((channel) => channel.trim().toUpperCase());
  return (allowSubset ? normalized.length > 0 : normalized.length === expected.length) &&
    new Set(normalized).size === normalized.length &&
    normalized.every((channel) => expected.includes(channel));
}
