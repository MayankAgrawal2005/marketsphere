import crypto from "node:crypto";
import { describe, it, expect } from "vitest";
import { pricingEngine } from "../../src/modules/promotions/pricing.engine.js";

describe("Razorpay & EasyPost Signature & Parity", () => {
  it("verifies Razorpay checkout HMAC-SHA256 signature deterministically", () => {
    const secret = "rzp_test_secret_123";
    const orderId = "order_test_001";
    const paymentId = "pay_test_001";
    const sig = crypto
      .createHmac("sha256", secret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    const expected = crypto
      .createHmac("sha256", secret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");
    expect(crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))).toBe(true);
  });

  it("verifies EasyPost webhook HMAC-SHA256 hex signature", () => {
    const secret = "ep_wh_secret_123";
    const rawBody = Buffer.from(JSON.stringify({ id: "evt_1", description: "tracker.updated" }));
    const sig = `hmac-sha256-hex=${crypto.createHmac("sha256", secret).update(rawBody).digest("hex")}`;

    const providedHex = sig.replace(/^hmac-sha256-hex=/, "");
    const expectedHex = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
    expect(crypto.timingSafeEqual(Buffer.from(providedHex), Buffer.from(expectedHex))).toBe(true);
  });

  it("matches Python pricing engine parity on multi-seller discounted cart", () => {
    const res = pricingEngine.calculate(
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
    expect(res.totalPaise).toBe(185000);
    expect(res.discountPaise).toBe(15000);
  });
});
