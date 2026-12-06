import { prisma } from "../../lib/prisma.js";
import { logger } from "../../lib/logger.js";
import { getActiveEmailProvider } from "./email.providers.js";
import type { IEmailProvider } from "./email.types.js";

const SYNTHETIC_DOMAINS = [".test", ".local", ".invalid", "@example.com", "@example.org"];

export function isSyntheticEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return SYNTHETIC_DOMAINS.some((suffix) => lower.endsWith(suffix));
}

export interface SendTransactionalEmailInput {
  dedupeKey: string;
  outboxEventId?: string;
  to: string;
  templateName: string;
  subject: string;
  html: string;
  text: string;
  providerOverride?: IEmailProvider;
}

/**
 * Dispatches a transactional email with:
 * - Synthetic `.test` / `.local` address protection
 * - Duplicate prevention via EmailDeliveryLog.dedupeKey
 * - Non-throwing failure recording so business flows are never interrupted
 */
export async function sendTransactionalEmail(
  input: SendTransactionalEmailInput
): Promise<{ status: "SENT" | "SKIPPED_SYNTHETIC" | "FAILED" | "DUPLICATE"; messageId?: string }> {
  const existing = await prisma.emailDeliveryLog.findUnique({
    where: { dedupeKey: input.dedupeKey },
  });
  if (existing && (existing.status === "SENT" || existing.status === "SKIPPED_SYNTHETIC")) {
    return { status: "DUPLICATE", messageId: existing.providerMessageId ?? undefined };
  }

  const provider = input.providerOverride ?? getActiveEmailProvider();

  if (isSyntheticEmail(input.to)) {
    await prisma.emailDeliveryLog.upsert({
      where: { dedupeKey: input.dedupeKey },
      create: {
        dedupeKey: input.dedupeKey,
        outboxEventId: input.outboxEventId ?? null,
        recipientEmail: input.to,
        templateName: input.templateName,
        subject: input.subject,
        provider: provider.name,
        status: "SKIPPED_SYNTHETIC",
      },
      update: {
        status: "SKIPPED_SYNTHETIC",
        attempts: { increment: 1 },
      },
    });
    return { status: "SKIPPED_SYNTHETIC" };
  }

  try {
    const result = await provider.sendEmail({
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
    });

    await prisma.emailDeliveryLog.upsert({
      where: { dedupeKey: input.dedupeKey },
      create: {
        dedupeKey: input.dedupeKey,
        outboxEventId: input.outboxEventId ?? null,
        recipientEmail: input.to,
        templateName: input.templateName,
        subject: input.subject,
        provider: result.provider,
        providerMessageId: result.messageId,
        status: "SENT",
        sentAt: new Date(),
      },
      update: {
        provider: result.provider,
        providerMessageId: result.messageId,
        status: "SENT",
        errorMessage: null,
        attempts: { increment: 1 },
        sentAt: new Date(),
      },
    });

    return { status: "SENT", messageId: result.messageId };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.warn(
      { recipient: input.to, templateName: input.templateName, provider: provider.name, err: message },
      "Transactional email delivery failed"
    );

    await prisma.emailDeliveryLog.upsert({
      where: { dedupeKey: input.dedupeKey },
      create: {
        dedupeKey: input.dedupeKey,
        outboxEventId: input.outboxEventId ?? null,
        recipientEmail: input.to,
        templateName: input.templateName,
        subject: input.subject,
        provider: provider.name,
        status: "FAILED",
        errorMessage: message.slice(0, 500),
      },
      update: {
        status: "FAILED",
        errorMessage: message.slice(0, 500),
        attempts: { increment: 1 },
      },
    });

    return { status: "FAILED" };
  }
}
