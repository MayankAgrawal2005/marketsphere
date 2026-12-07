import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  API_PUBLIC_URL: z.string().url().default("http://localhost:4000"),
  FRONTEND_URL: z.string().url().default("http://localhost:3000"),

  DATABASE_URL: z.string().min(1),
  DIRECT_URL: z.string().optional(),
  DATABASE_CA_CERT_PATH: z.string().optional(),
  TEST_DATABASE_URL: z.string().optional(),

  REDIS_URL: z.string().default("redis://localhost:6379"),

  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default("dev-only-access-secret-change-in-production"),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default("dev-only-refresh-secret-change-in-production"),
  REFRESH_TOKEN_EXPIRES_DAYS: z.coerce.number().int().positive().default(7),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((val) => val === "true"),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(3_600_000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  TRUST_PROXY_HOPS: z.coerce.number().int().nonnegative().default(2),

  SUPABASE_URL: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_STORAGE_BUCKET: z.string().default("catalog-images"),
  STORAGE_PROVIDER: z.enum(["local", "supabase"]).default("local"),

  RESERVATION_EXPIRY_MINUTES: z.coerce.number().int().positive().default(15),
  RETURN_WINDOW_DAYS: z.coerce.number().int().positive().default(7),
  STAFF_INVITE_EXPIRES_HOURS: z.coerce.number().int().positive().default(24),
  DEFAULT_COMMISSION_BPS: z.coerce.number().int().nonnegative().max(5000).default(1000),

  PAYMENT_PROVIDER: z
    .enum(["simulator", "stripe_sandbox", "razorpay", "razorpay_test"])
    .default("simulator"),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  SHIPPING_PROVIDER: z
    .enum(["internal", "easypost_sandbox", "easypost_test", "easypost"])
    .default("internal"),
  EASYPOST_API_KEY: z.string().optional(),
  EASYPOST_WEBHOOK_SECRET: z.string().optional(),
  PYTHON_SERVICE_URL: z.string().url().default("http://localhost:8000"),
  INTERNAL_SERVICE_SECRET: z.string().default("dev-internal-service-secret"),

  EMAIL_PROVIDER: z.enum(["console", "smtp", "mailpit", "brevo"]).default("console"),
  EMAIL_FROM: z.string().optional(),
  EMAIL_FROM_NAME: z.string().optional(),
  EMAIL_FROM_ADDRESS: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z
    .string()
    .optional()
    .transform((val) => val === "true"),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  BREVO_API_KEY: z.string().optional(),
  MAILPIT_HOST: z.string().default("localhost"),
  MAILPIT_PORT: z.coerce.number().int().positive().default(1025),
});

export type AppEnv = Omit<z.infer<typeof envSchema>, "EMAIL_FROM"> & { EMAIL_FROM: string };

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
    throw new Error("Invalid environment configuration");
  }
  const raw = parsed.data;
  const resolvedEmailFrom =
    raw.EMAIL_FROM?.trim() ||
    (raw.EMAIL_FROM_ADDRESS?.trim()
      ? `${raw.EMAIL_FROM_NAME?.trim() || "MarketSphere"} <${raw.EMAIL_FROM_ADDRESS.trim()}>`
      : "MarketSphere <no-reply@marketsphere.local>");

  cachedEnv = {
    ...raw,
    EMAIL_FROM: resolvedEmailFrom,
  };
  return cachedEnv;
}
