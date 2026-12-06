import dotenv from "dotenv";
import { defineConfig } from "vitest/config";

dotenv.config();

const testDbUrl =
  process.env.TEST_DATABASE_URL ??
  "postgresql://marketsphere:marketsphere_local_dev@localhost:5433/marketsphere_test";

if (testDbUrl.includes("supabase.co") || testDbUrl.includes("pooler.supabase.com")) {
  throw new Error("Refusing to run tests against Supabase cloud database.");
}

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    testTimeout: 30000,
    hookTimeout: 30000,
    env: {
      NODE_ENV: "test",
      DATABASE_URL: testDbUrl,
      DIRECT_URL: testDbUrl,
      PAYMENT_PROVIDER: "simulator",
      SHIPPING_PROVIDER: "internal",
      EMAIL_PROVIDER: "console",
    },
  },
});
