/**
 * Is this quantity probably a typing mistake (100 for 10)? Compared with how this store really sells the medicine:
 * more than three times the largest recent quantity, and at least 20. With fewer than 5 past sales nothing is known,
 * so nothing is said.
 */
export function unusualQuantity(quantity: number, pastQuantities: number[]): { usualMax: number } | null {
  if (quantity < 20 || pastQuantities.length < 5) return null;
  const usualMax = Math.max(...pastQuantities);
  return quantity > usualMax * 3 ? { usualMax } : null;
}
