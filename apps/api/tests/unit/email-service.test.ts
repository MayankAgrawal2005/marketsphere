import { describe, it, expect } from "vitest";
import { isSyntheticEmail } from "../../src/modules/notifications/email.service.js";
import {
  buildOrderConfirmedTemplate,
  buildPasswordResetTemplate,
  buildReturnStatusTemplate,
  buildSellerStatusTemplate,
  buildTestEmailTemplate,
} from "../../src/modules/notifications/email.templates.js";

describe("Transactional Email Templates & Guards", () => {
  it("blocks synthetic seed/test domains", () => {
    expect(isSyntheticEmail("rahul@marketsphere.test")).toBe(true);
    expect(isSyntheticEmail("admin@company.local")).toBe(true);
    expect(isSyntheticEmail("user@example.com")).toBe(true);
    expect(isSyntheticEmail("buyer@gmail.com")).toBe(false);
  });

  it("renders order confirmed template with INR and escaped HTML", () => {
    const tpl = buildOrderConfirmedTemplate({
      to: "buyer@gmail.com",
      customerName: "Rahul <VIP>",
      orderNumber: "MS-1001",
      totalPaise: 549900,
    });
    expect(tpl.subject).toContain("MS-1001");
    expect(tpl.html).toContain("Rahul &lt;VIP&gt;");
    expect(tpl.html).toContain("5,499");
    expect(tpl.text).toContain("MS-1001");
  });

  it("renders password reset, seller status, return status, and test email templates", () => {
    const reset = buildPasswordResetTemplate({
      resetUrl: "http://localhost:3000/login?resetToken=abc",
      expiresAt: new Date().toISOString(),
    });
    expect(reset.html).toContain("resetToken=abc");

    const seller = buildSellerStatusTemplate({
      storeName: "TechCraft",
      status: "APPROVED",
      reason: "Verified",
    });
    expect(seller.subject).toContain("APPROVED");

    const ret = buildReturnStatusTemplate({
      orderNumber: "MS-2002",
      decision: "APPROVED",
    });
    expect(ret.subject).toContain("MS-2002");

    const testTpl = buildTestEmailTemplate("brevo");
    expect(testTpl.text).toContain("brevo");
  });
});
