import nodemailer from "nodemailer";
import { getEnv } from "../../config/env.js";
import { logger } from "../../lib/logger.js";
import type { EmailMessage, EmailSendResult, IEmailProvider } from "./email.types.js";

function parseSender(fromHeader: string): { name: string; email: string } {
  const match = fromHeader.match(/^(.*)<([^>]+)>$/);
  if (match) {
    return { name: match[1]!.trim().replace(/^"|"$/g, "") || "MarketSphere", email: match[2]!.trim() };
  }
  return { name: "MarketSphere", email: fromHeader.trim() };
}

/**
 * Primary deployment provider: Brevo REST API over HTTPS (compatible with Render free tier).
 */
export class BrevoHttpsEmailProvider implements IEmailProvider {
  public readonly name = "brevo";

  async verifyConnection(): Promise<{ ok: boolean; details: string }> {
    const env = getEnv();
    if (!env.BREVO_API_KEY) {
      return { ok: false, details: "BREVO_API_KEY is not configured." };
    }
    const sender = parseSender(env.EMAIL_FROM);
    if (!sender.email || sender.email.endsWith(".local") || sender.email.endsWith(".test")) {
      return {
        ok: false,
        details: `EMAIL_FROM (${sender.email || "empty"}) must be a verified non-.local/.test sender address for Brevo delivery.`,
      };
    }
    const res = await fetch("https://api.brevo.com/v3/account", {
      method: "GET",
      headers: { "api-key": env.BREVO_API_KEY, Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 401) {
      return { ok: false, details: "Brevo API key was rejected (HTTP 401)." };
    }
    if (res.status === 403) {
      return {
        ok: true,
        details: "Brevo API key configured (scoped transactional email key; /v3/account restricted).",
      };
    }
    if (!res.ok) {
      return { ok: false, details: `Brevo API responded with HTTP ${res.status}` };
    }
    return { ok: true, details: "Brevo HTTPS REST API authenticated." };
  }

  async sendEmail(message: EmailMessage): Promise<EmailSendResult> {
    const env = getEnv();
    if (!env.BREVO_API_KEY) {
      throw new Error("BREVO_API_KEY is required when EMAIL_PROVIDER=brevo");
    }
    const sender = parseSender(env.EMAIL_FROM);
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": env.BREVO_API_KEY,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender,
        to: [{ email: message.to }],
        subject: message.subject,
        htmlContent: message.html,
        textContent: message.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Brevo API error HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }
    const json = (await res.json()) as { messageId?: string };
    return { provider: this.name, messageId: json.messageId ?? `brevo_${Date.now()}` };
  }
}

/**
 * Local development / Gmail SMTP provider using Nodemailer.
 */
export class SmtpEmailProvider implements IEmailProvider {
  public readonly name = "smtp";

  private createTransport() {
    const env = getEnv();
    if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) {
      throw new Error("SMTP_HOST, SMTP_USER, and SMTP_PASS are required when EMAIL_PROVIDER=smtp");
    }
    return nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }

  async verifyConnection(): Promise<{ ok: boolean; details: string }> {
    try {
      const transport = this.createTransport();
      await transport.verify();
      return { ok: true, details: "SMTP server connection and authentication verified." };
    } catch (err) {
      return {
        ok: false,
        details: err instanceof Error ? err.message : "SMTP verification failed.",
      };
    }
  }

  async sendEmail(message: EmailMessage): Promise<EmailSendResult> {
    const env = getEnv();
    const transport = this.createTransport();
    const info = await transport.sendMail({
      from: env.EMAIL_FROM,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
    return { provider: this.name, messageId: info.messageId };
  }
}

/**
 * Optional local Mailpit SMTP testing provider.
 */
export class MailpitEmailProvider implements IEmailProvider {
  public readonly name = "mailpit";

  private createTransport() {
    const env = getEnv();
    return nodemailer.createTransport({
      host: env.MAILPIT_HOST,
      port: env.MAILPIT_PORT,
      secure: false,
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000,
    });
  }

  async verifyConnection(): Promise<{ ok: boolean; details: string }> {
    try {
      const transport = this.createTransport();
      await transport.verify();
      return { ok: true, details: "Mailpit SMTP connection verified." };
    } catch (err) {
      return {
        ok: false,
        details: err instanceof Error ? err.message : "Mailpit verification failed.",
      };
    }
  }

  async sendEmail(message: EmailMessage): Promise<EmailSendResult> {
    const env = getEnv();
    const transport = this.createTransport();
    const info = await transport.sendMail({
      from: env.EMAIL_FROM,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
    return { provider: this.name, messageId: info.messageId };
  }
}

/**
 * Safe console fallback for offline/dev environments without email credentials.
 */
export class ConsoleEmailProvider implements IEmailProvider {
  public readonly name = "console";

  async verifyConnection(): Promise<{ ok: boolean; details: string }> {
    return { ok: true, details: "Console fallback provider active (no external network call)." };
  }

  async sendEmail(message: EmailMessage): Promise<EmailSendResult> {
    logger.info(
      { provider: this.name, to: message.to, subject: message.subject },
      "Transactional email logged by console fallback"
    );
    return { provider: this.name, messageId: `console_${Date.now()}` };
  }
}

export function getActiveEmailProvider(): IEmailProvider {
  const provider = getEnv().EMAIL_PROVIDER;
  switch (provider) {
    case "brevo":
      return new BrevoHttpsEmailProvider();
    case "smtp":
      return new SmtpEmailProvider();
    case "mailpit":
      return new MailpitEmailProvider();
    default:
      return new ConsoleEmailProvider();
  }
}
