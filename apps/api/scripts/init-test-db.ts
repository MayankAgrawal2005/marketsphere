import { execSync } from "node:child_process";
import dotenv from "dotenv";

dotenv.config();

const testDbUrl = process.env.TEST_DATABASE_URL;
if (!testDbUrl) {
  console.error("TEST_DATABASE_URL is not set.");
  process.exit(1);
}

if (testDbUrl.includes("supabase.co") || testDbUrl.includes("pooler.supabase.com")) {
  console.error("Refusing to initialize test database against Supabase cloud URL.");
  process.exit(1);
}

console.log("Initializing isolated test database schema...");
execSync("npx prisma db push --force-reset --skip-generate", {
  stdio: "inherit",
  env: {
    ...process.env,
    DATABASE_URL: testDbUrl,
    DIRECT_URL: testDbUrl,
  },
});
console.log("Isolated test database ready.");
