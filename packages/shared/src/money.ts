/**
 * Money utilities for MarketSphere.
 * All monetary values are stored and calculated in integer minor units (INR paise: 1 INR = 100 paise).
 * Never use floating-point arithmetic for financial calculations.
 */

export const MARKETPLACE_CURRENCY = "INR" as const;

export function formatINR(paise: number): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: MARKETPLACE_CURRENCY,
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export function formatINRPrecise(paise: number): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: MARKETPLACE_CURRENCY,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100;
}

/**
 * Computes percentage using integer basis points (1% = 100 bps, 10% = 1000 bps).
 * Uses half-up rounding to the nearest paise.
 */
export function calculateBasisPointsAmount(amountPaise: number, basisPoints: number): number {
  if (amountPaise <= 0 || basisPoints <= 0) return 0;
  return Math.floor((amountPaise * basisPoints + 5000) / 10000);
}

/**
 * Deterministically allocates a total integer amount across weighted line items
 * using the largest-remainder method so the sum of allocations equals totalPaise exactly.
 */
export function allocateProportionally(
  totalPaise: number,
  weights: readonly number[]
): number[] {
  if (weights.length === 0) return [];
  if (totalPaise <= 0) return weights.map(() => 0);

  const totalWeight = weights.reduce((acc, w) => acc + Math.max(0, w), 0);
  if (totalWeight <= 0) return weights.map(() => 0);

  const exactShares = weights.map((w) => (totalPaise * Math.max(0, w)) / totalWeight);
  const floors = exactShares.map((s) => Math.floor(s));
  let remainder = totalPaise - floors.reduce((a, b) => a + b, 0);

  const indicesByFraction = exactShares
    .map((s, idx) => ({ idx, frac: s - Math.floor(s) }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);

  for (let i = 0; i < indicesByFraction.length && remainder > 0; i++) {
    const entry = indicesByFraction[i];
    if (entry) {
      floors[entry.idx] = (floors[entry.idx] ?? 0) + 1;
      remainder -= 1;
    }
  }

  return floors;
}
