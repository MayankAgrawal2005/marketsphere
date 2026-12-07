import express from "express";
import request from "supertest";
import { describe, it, expect } from "vitest";
import { getEnv } from "../../src/config/env.js";
import {
  apiRateLimiter,
  failedLoginAccountRateLimiter,
  getLoginIpRateLimiter,
  passwordResetRateLimiter,
  refreshRateLimiter,
  registerRateLimiter,
  staffActivationRateLimiter,
} from "../../src/middleware/rateLimit.js";

describe("Authentication rate-limiting and trust proxy", () => {
  it("exposes configurable login rate limit and trust proxy defaults in env", () => {
    const env = getEnv();
    expect(env.AUTH_RATE_LIMIT_WINDOW_MS).toBe(3_600_000);
    expect(env.AUTH_RATE_LIMIT_MAX).toBe(100);
    expect(env.TRUST_PROXY_HOPS).toBe(2);
  });

  it("provides separate independent rate limiter middlewares per auth operation", () => {
    const loginIp = getLoginIpRateLimiter();
    const limiters = new Set([
      apiRateLimiter,
      loginIp,
      failedLoginAccountRateLimiter,
      refreshRateLimiter,
      registerRateLimiter,
      passwordResetRateLimiter,
      staffActivationRateLimiter,
    ]);
    expect(limiters.size).toBe(7);
  });

  it("extracts real client IP through 2 trusted proxies (Vercel + Render) without trusting spoofed prefix", async () => {
    const testApp = express();
    testApp.set("trust proxy", 2);
    testApp.get("/ip", (req, res) => {
      res.json({ ip: req.ip });
    });

    // Simulate: client sends spoofed 1.2.3.4, Vercel appends 203.0.113.10, Render appends 10.0.0.5
    const r1 = await request(testApp)
      .get("/ip")
      .set("X-Forwarded-For", "1.2.3.4, 203.0.113.10, 10.0.0.5");
    expect(r1.body.ip).toBe("203.0.113.10");

    // Different user behind same Vercel/Render proxies gets distinct client IP
    const r2 = await request(testApp)
      .get("/ip")
      .set("X-Forwarded-For", "198.51.100.42, 10.0.0.5");
    expect(r2.body.ip).toBe("198.51.100.42");
  });
});
