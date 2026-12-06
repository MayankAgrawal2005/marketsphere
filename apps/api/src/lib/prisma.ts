import { PrismaClient } from "@prisma/client";

declare global {
  var __marketspherePrisma: PrismaClient | undefined;
}

export function createPrismaClient(databaseUrl?: string): PrismaClient {
  return new PrismaClient({
    datasources: databaseUrl ? { db: { url: databaseUrl } } : undefined,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export const prisma: PrismaClient =
  globalThis.__marketspherePrisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalThis.__marketspherePrisma = prisma;
}
