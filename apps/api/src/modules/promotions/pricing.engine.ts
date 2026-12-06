import {
  allocateProportionally,
  calculateBasisPointsAmount,
  type PricingCalculationResult,
  type PricingLineInput,
  type PricingPromotionInput,
} from "@marketsphere/shared";
import { BadRequestError } from "../../lib/errors.js";
import { callPythonEngine } from "../../lib/pythonClient.js";

export interface IPricingEngine {
  calculate(
    lines: PricingLineInput[],
    promotion: PricingPromotionInput | null
  ): PricingCalculationResult;
}

const FREE_SHIPPING_THRESHOLD_PAISE = 99900; // ₹999
const STANDARD_SHIPPING_PAISE = 7900; // ₹79

/**
 * Phase 1 deterministic TypeScript pricing engine.
 * Designed behind IPricingEngine so Phase 2 Python pricing service can replace it cleanly.
 */
export class TypeScriptPricingEngine implements IPricingEngine {
  calculate(
    lines: PricingLineInput[],
    promotion: PricingPromotionInput | null
  ): PricingCalculationResult {
    const lineSubtotals = lines.map((l) => l.unitPricePaise * l.quantity);
    const subtotalPaise = lineSubtotals.reduce((a, b) => a + b, 0);

    let discountPaise = 0;
    let allocatedDiscounts = lines.map(() => 0);

    if (promotion) {
      const eligibleIndices: number[] = [];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]!;
        const sellerMatches = !promotion.sellerId || line.sellerId === promotion.sellerId;
        const categoryMatches = !promotion.categoryId || line.categoryId === promotion.categoryId;
        if (sellerMatches && categoryMatches) {
          eligibleIndices.push(i);
        }
      }

      const eligibleSubtotal = eligibleIndices.reduce(
        (sum, idx) => sum + (lineSubtotals[idx] ?? 0),
        0
      );

      if (eligibleIndices.length === 0 || eligibleSubtotal < promotion.minOrderPaise) {
        throw new BadRequestError("This coupon is not eligible for the selected items.", "COUPON_INELIGIBLE");
      }

      if (promotion.type === "FIXED_AMOUNT") {
        discountPaise = Math.min(promotion.value, eligibleSubtotal);
      } else {
        discountPaise = calculateBasisPointsAmount(eligibleSubtotal, promotion.value);
      }

      if (promotion.maxDiscountPaise !== null && discountPaise > promotion.maxDiscountPaise) {
        discountPaise = promotion.maxDiscountPaise;
      }

      const eligibleWeights = eligibleIndices.map((idx) => lineSubtotals[idx] ?? 0);
      const eligibleAllocations = allocateProportionally(discountPaise, eligibleWeights);

      allocatedDiscounts = lines.map(() => 0);
      for (let j = 0; j < eligibleIndices.length; j++) {
        const lineIdx = eligibleIndices[j]!;
        allocatedDiscounts[lineIdx] = eligibleAllocations[j] ?? 0;
      }
    }

    const netSubtotal = Math.max(0, subtotalPaise - discountPaise);
    const shippingPaise =
      subtotalPaise === 0 || netSubtotal >= FREE_SHIPPING_THRESHOLD_PAISE
        ? 0
        : STANDARD_SHIPPING_PAISE;
    const totalPaise = netSubtotal + shippingPaise;

    return {
      subtotalPaise,
      discountPaise,
      shippingPaise,
      totalPaise,
      appliedPromotionId: promotion?.id ?? null,
      appliedPromotionCode: promotion?.code ?? null,
      lines: lines.map((line, i) => {
        const lineSubtotalPaise = lineSubtotals[i] ?? 0;
        const allocatedDiscountPaise = allocatedDiscounts[i] ?? 0;
        return {
          variantId: line.variantId,
          sellerId: line.sellerId,
          unitPricePaise: line.unitPricePaise,
          quantity: line.quantity,
          lineSubtotalPaise,
          allocatedDiscountPaise,
          lineTotalPaise: Math.max(0, lineSubtotalPaise - allocatedDiscountPaise),
        };
      }),
    };
  }
}

export const pricingEngine: IPricingEngine = new TypeScriptPricingEngine();

/**
 * Authoritative Phase 2 pricing calculation: delegates to Python commerce engine
 * over authenticated internal HTTP, with deterministic TypeScript fallback if unavailable.
 */
export async function calculatePricingAuthoritative(
  lines: PricingLineInput[],
  promotion: PricingPromotionInput | null
): Promise<PricingCalculationResult> {
  if (lines.length === 0) {
    return pricingEngine.calculate(lines, promotion);
  }
  try {
    return await callPythonEngine<PricingCalculationResult>("/v1/pricing/calculate", {
      lines,
      promotion,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("COUPON_INELIGIBLE")) {
      throw new BadRequestError("This coupon is not eligible for the selected items.", "COUPON_INELIGIBLE");
    }
    return pricingEngine.calculate(lines, promotion);
  }
}
