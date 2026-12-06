import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

declare global {
  var __marketspherePrisma: PrismaClient | undefined;
}

export function buildVerifiedDatabaseUrl(rawUrl?: string): string | undefined {
  const urlStr = rawUrl ?? process.env.DATABASE_URL;
  if (!urlStr) return undefined;

  try {
    const parsed = new URL(urlStr);
    const isLocal =
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1";

    if (!isLocal) {
      const certEnv = process.env.DATABASE_CA_CERT_PATH;
      if (certEnv) {
        const resolvedCert = path.isAbsolute(certEnv)
          ? certEnv
          : path.resolve(process.cwd(), certEnv);
        if (!fs.existsSync(resolvedCert)) {
          throw new Error(`Database CA certificate not found at ${resolvedCert}`);
        }
        parsed.searchParams.set("sslmode", "verify-full");
        parsed.searchParams.set("sslrootcert", resolvedCert);
      }
      if (!parsed.searchParams.has("connection_limit")) {
        parsed.searchParams.set("connection_limit", "5");
      }
    }
    return parsed.toString();
  } catch (err) {
    if (err instanceof Error && err.message.includes("CA certificate")) {
      throw err;
    }
    return urlStr;
  }
}

export function createPrismaClient(databaseUrl?: string): PrismaClient {
  const verifiedUrl = buildVerifiedDatabaseUrl(databaseUrl);
  return new PrismaClient({
    datasources: verifiedUrl ? { db: { url: verifiedUrl } } : undefined,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export const prisma: PrismaClient =
  globalThis.__marketspherePrisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalThis.__marketspherePrisma = prisma;
}
