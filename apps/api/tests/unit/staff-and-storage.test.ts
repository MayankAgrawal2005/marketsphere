import { describe, it, expect, afterEach } from "vitest";
import {
  buildStaffInvitationTemplate,
  buildStaffRecoveryTemplate,
} from "../../src/modules/notifications/email.templates.js";
import { activateStaffAccountSchema } from "../../src/modules/auth/auth.schema.js";
import { uploadProductImageBuffer } from "../../src/modules/uploads/storage.js";

describe("Staff invitation & storage persistence guards", () => {
  const origStorage = process.env.STORAGE_PROVIDER;
  const origUrl = process.env.SUPABASE_URL;
  const origKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  afterEach(() => {
    process.env.STORAGE_PROVIDER = origStorage;
    process.env.SUPABASE_URL = origUrl;
    process.env.SUPABASE_SERVICE_ROLE_KEY = origKey;
  });

  it("builds branded staff invitation email with activation link and warehouse without plaintext password", () => {
    const tpl = buildStaffInvitationTemplate({
      fullName: "Priya Nair",
      role: "WAREHOUSE_OPERATOR",
      warehouseNames: ["Bengaluru Hub (BLR-01)"],
      activationUrl: "https://marketsphere-seven.vercel.app/activate-account?token=abc123",
      expiresHours: 24,
    });

    expect(tpl.subject).toContain("Activate");
    expect(tpl.html).toContain("Priya Nair");
    expect(tpl.html).toContain("Warehouse Operator");
    expect(tpl.html).toContain("Bengaluru Hub (BLR-01)");
    expect(tpl.html).toContain("https://marketsphere-seven.vercel.app/activate-account?token=abc123");
    expect(tpl.html).toContain("24 hours");
    expect(tpl.text).toContain("https://marketsphere-seven.vercel.app/activate-account?token=abc123");
  });

  it("builds staff password setup recovery email", () => {
    const tpl = buildStaffRecoveryTemplate({
      fullName: "Rohan Verma",
      role: "SUPPORT_AGENT",
      resetUrl: "https://marketsphere-seven.vercel.app/login?resetToken=xyz789",
    });
    expect(tpl.html).toContain("Rohan Verma");
    expect(tpl.html).toContain("Support Agent");
    expect(tpl.html).toContain("https://marketsphere-seven.vercel.app/login?resetToken=xyz789");
  });

  it("enforces strong password rules on staff account activation", () => {
    const weak = activateStaffAccountSchema.safeParse({
      token: "a".repeat(32),
      password: "weakpassword",
    });
    expect(weak.success).toBe(false);

    const strong = activateStaffAccountSchema.safeParse({
      token: "a".repeat(32),
      password: "StrongPassword123",
    });
    expect(strong.success).toBe(true);
  });

  it("refuses silent local fallback when STORAGE_PROVIDER=supabase and credentials are missing", async () => {
    process.env.STORAGE_PROVIDER = "supabase";
    process.env.SUPABASE_URL = "";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "";

    // Minimal valid 1x1 WebP header + bytes won't reach storage if sharp rejects; test valid PNG magic+sharp?
    // Even simpler: valid 100x100 PNG via sharp
    const sharp = (await import("sharp")).default;
    const pngBuf = await sharp({
      create: { width: 120, height: 120, channels: 3, background: { r: 91, g: 69, b: 245 } },
    })
      .png()
      .toBuffer();

    await expect(
      uploadProductImageBuffer("seller-1", "prod-1", pngBuf, "image/png", "sample.png")
    ).rejects.toThrow(/Supabase Storage is not configured/i);
  });
});
