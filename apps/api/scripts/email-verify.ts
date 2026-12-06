import dotenv from "dotenv";
import { getActiveEmailProvider } from "../src/modules/notifications/email.providers.js";

dotenv.config();

async function main() {
  const provider = getActiveEmailProvider();
  console.log(`Active EMAIL_PROVIDER: ${provider.name}`);
  const result = await provider.verifyConnection();
  console.log(`Verification: ok=${result.ok} — ${result.details}`);
  if (!result.ok) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Email verification error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
