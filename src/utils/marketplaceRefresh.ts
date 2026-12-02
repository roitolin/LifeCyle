let storefrontRevision = 0;

export function invalidateMobileMarketplace() {
  storefrontRevision += 1;
}

export function getMobileMarketplaceRevision() {
  return storefrontRevision;
}
