import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";

dotenv.config();

async function main() {
  const prisma = new PrismaClient();
  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log("Database connectivity check passed.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Database connectivity check failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
