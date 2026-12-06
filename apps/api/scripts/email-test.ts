import dotenv from "dotenv";
import { prisma } from "../src/lib/prisma.js";
import { getActiveEmailProvider } from "../src/modules/notifications/email.providers.js";
import { isSyntheticEmail, sendTransactionalEmail } from "../src/modules/notifications/email.service.js";
import { buildTestEmailTemplate } from "../src/modules/notifications/email.templates.js";

dotenv.config();

async function main() {
  const recipient = process.argv[2]?.trim();
  if (!recipient || !recipient.includes("@")) {
    console.error("Usage: npm run email:test --workspace=@marketsphere/api -- <recipient-email>");
    process.exit(1);
  }

  if (isSyntheticEmail(recipient)) {
    console.error("Refusing to send a test email to a synthetic .test/.local address.");
    process.exit(1);
  }

  const provider = getActiveEmailProvider();
  const tpl = buildTestEmailTemplate(provider.name);

  try {
    const res = await sendTransactionalEmail({
      dedupeKey: `manual-test:${recipient}:${Date.now()}`,
      to: recipient,
      templateName: "TEST_EMAIL",
      ...tpl,
    });

    console.log("Controlled test email result:", JSON.stringify(res));
    if (res.status === "FAILED") {
      process.exit(1);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Test email failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
