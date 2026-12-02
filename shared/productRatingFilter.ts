export const ratingFilterModes = [
  { value: 'exact', label: 'Exact' },
  { value: 'minimum', label: '& Up' },
] as const

export type RatingFilterMode = (typeof ratingFilterModes)[number]['value']

export function filterProductsByStars<T extends { rating: number }>(
  orderedProducts: T[],
  stars: number,
  mode: RatingFilterMode,
): T[] {
  if (stars === 0) return orderedProducts

  // Match the one-decimal rating displayed on product cards.
  const displayedRating = (product: T) => Number(product.rating.toFixed(1))
  if (mode === 'exact') {
    return orderedProducts.filter(product => displayedRating(product) === stars)
  }

  return orderedProducts
    .filter(product => displayedRating(product) >= stars)
    .sort((first, second) => displayedRating(first) - displayedRating(second))
}
