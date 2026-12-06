import { describe, it, expect } from "vitest";
import {
  allocateProportionally,
  calculateBasisPointsAmount,
  canTransitionOrderStatus,
  formatINR,
} from "@marketsphere/shared";
import { pricingEngine } from "../../src/modules/promotions/pricing.engine.js";
import { processAndValidateImage } from "../../src/modules/uploads/storage.js";

describe("Money & Pricing Engine", () => {
  it("formats INR in paise accurately", () => {
    expect(formatINR(99900)).toContain("999");
    expect(formatINR(12550)).toContain("125.50");
  });

  it("allocates discounts deterministically without losing paise", () => {
    const allocations = allocateProportionally(100, [333, 333, 334]);
    expect(allocations.reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("calculates basis points half-up", () => {
    expect(calculateBasisPointsAmount(10000, 1000)).toBe(1000); // 10% of ₹100
  });

  it("calculates multi-seller cart with percentage coupon and max discount cap", () => {
    const result = pricingEngine.calculate(
      [
        {
          variantId: "v1",
          productId: "p1",
          sellerId: "s1",
          categoryId: "c1",
          unitPricePaise: 100000,
          quantity: 1,
        },
        {
          variantId: "v2",
          productId: "p2",
          sellerId: "s2",
          categoryId: "c2",
          unitPricePaise: 50000,
          quantity: 2,
        },
      ],
      {
        id: "promo1",
        code: "SAVE10",
        type: "PERCENTAGE",
        value: 1000,
        minOrderPaise: 50000,
        maxDiscountPaise: 15000,
        sellerId: null,
        categoryId: null,
      }
    );

    expect(result.subtotalPaise).toBe(200000);
    expect(result.discountPaise).toBe(15000); // capped at ₹150
    expect(result.shippingPaise).toBe(0); // above ₹999 free shipping
    expect(result.totalPaise).toBe(185000);
    expect(result.lines.reduce((s, l) => s + l.allocatedDiscountPaise, 0)).toBe(15000);
  });

  it("enforces order state machine transitions", () => {
    expect(canTransitionOrderStatus("PENDING_PAYMENT", "CONFIRMED")).toBe(true);
    expect(canTransitionOrderStatus("DELIVERED", "CANCELLED")).toBe(false);
    expect(canTransitionOrderStatus("CANCELLED", "CONFIRMED")).toBe(false);
  });
});

describe("Image Upload Validation", () => {
  it("rejects fake SVG disguised as PNG", async () => {
    const fakeSvg = Buffer.from("<svg><script>alert(1)</script></svg>");
    await expect(
      processAndValidateImage(fakeSvg, "image/png", "malicious.png")
    ).rejects.toThrow(/not a valid JPEG, PNG, or WebP/i);
  });
});
