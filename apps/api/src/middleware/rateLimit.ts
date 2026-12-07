import type { Request, Response } from "express";
import rateLimit, { type Options } from "express-rate-limit";
import { getEnv } from "../config/env.js";

function formatWaitMessage(seconds: number, baseMessage: string): string {
  if (seconds >= 60) {
    const mins = Math.ceil(seconds / 60);
    return `${baseMessage} Please try again in about ${mins} ${mins === 1 ? "minute" : "minutes"}.`;
  }
  return `${baseMessage} Please try again in ${Math.max(1, seconds)} seconds.`;
}

function createRateLimitHandler(code: string, baseMessage: string, windowMs: number) {
  return (req: Request, res: Response) => {
    const resetTime = (req as Request & { rateLimit?: { resetTime?: Date } }).rateLimit?.resetTime;
    const retryAfterSec = resetTime
      ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
      : Math.ceil(windowMs / 1000);

    res.setHeader("Retry-After", String(retryAfterSec));
    res.status(429).json({
      success: false,
      error: {
        code,
        message: formatWaitMessage(retryAfterSec, baseMessage),
        retryAfterSeconds: retryAfterSec,
      },
      meta: { requestId: req.requestId ?? "rate-limit" },
    });
  };
}

function createLimiter(opts: {
  windowMs: number;
  max: number;
  code: string;
  message: string;
  skipSuccessfulRequests?: boolean;
  keyGenerator?: Options["keyGenerator"];
}) {
  return rateLimit({
    windowMs: opts.windowMs,
    max: opts.max,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: opts.skipSuccessfulRequests ?? false,
    keyGenerator: opts.keyGenerator,
    skip: () => process.env.NODE_ENV === "test",
    handler: createRateLimitHandler(opts.code, opts.message, opts.windowMs),
  });
}

function emailOrIpKey(req: Request): string {
  const rawEmail = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  return rawEmail ? `acct:${rawEmail}` : `ip:${req.ip ?? "unknown"}`;
}

// General API rate limiter: 300 requests per minute per client IP
export const apiRateLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: 300,
  code: "RATE_LIMITED",
  message: "Too many requests.",
});

// Login IP rate limiter: configurable via env (defaults to 100 per hour per client IP)
export function getLoginIpRateLimiter() {
  const env = getEnv();
  return createLimiter({
    windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
    max: env.AUTH_RATE_LIMIT_MAX,
    code: "LOGIN_RATE_LIMITED",
    message: "Too many sign-in attempts from this network.",
  });
}

// Failed login attempts: 10 per 15 minutes per account
export const failedLoginAccountRateLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  keyGenerator: emailOrIpKey,
  code: "ACCOUNT_LOGIN_RATE_LIMITED",
  message: "Too many failed sign-in attempts for this account.",
});

// Token refresh: 120 per hour (independent counter)
export const refreshRateLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  max: 120,
  code: "REFRESH_RATE_LIMITED",
  message: "Too many session refresh requests.",
});

// Registration: 20 per hour
export const registerRateLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  max: 20,
  code: "REGISTER_RATE_LIMITED",
  message: "Too many registration attempts.",
});

// Password reset: 5 per hour per account
export const passwordResetRateLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  max: 5,
  keyGenerator: emailOrIpKey,
  code: "PASSWORD_RESET_RATE_LIMITED",
  message: "Too many password reset requests for this account.",
});

// Staff activation: 20 per hour
export const staffActivationRateLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  max: 20,
  code: "ACTIVATION_RATE_LIMITED",
  message: "Too many account activation attempts.",
});
