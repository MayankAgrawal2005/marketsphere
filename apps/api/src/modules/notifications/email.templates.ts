import { formatINR, formatISTDateTime } from "@marketsphere/shared";
import type { EmailMessage } from "./email.types.js";

function wrapLayout(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>${title}</title></head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:Inter,Arial,sans-serif;color:#0f172a;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:28px;">
    <div style="font-weight:700;font-size:18px;color:#4f46e5;margin-bottom:16px;">MarketSphere</div>
    ${bodyHtml}
    <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0 14px;" />
    <p style="font-size:12px;color:#64748b;margin:0;">This is an automated notification from MarketSphere. All prices in INR.</p>
  </div>
</body>
</html>`;
}

function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function buildOrderConfirmedTemplate(params: {
  to: string;
  customerName: string;
  orderNumber: string;
  totalPaise: number;
  confirmedAt?: string;
}): Omit<EmailMessage, "to"> {
  const formattedTotal = formatINR(params.totalPaise);
  const when = formatISTDateTime(params.confirmedAt ?? new Date());
  const subject = `Order ${params.orderNumber} Confirmed — MarketSphere`;
  const html = wrapLayout(
    subject,
    `<h2 style="margin:0 0 12px;font-size:20px;">Thank you, ${escapeHtml(params.customerName)}!</h2>
     <p style="font-size:14px;line-height:1.6;color:#334155;">Your order <strong>${escapeHtml(
       params.orderNumber
     )}</strong> has been confirmed on ${escapeHtml(when)}.</p>
     <p style="font-size:15px;font-weight:600;color:#0f172a;">Total Paid: ${escapeHtml(formattedTotal)}</p>
     <p style="font-size:14px;color:#475569;">We will notify you once your items are packed and dispatched.</p>`
  );
  const text = `Thank you, ${params.customerName}! Your MarketSphere order ${params.orderNumber} (${formattedTotal}) was confirmed on ${when}.`;
  return { subject, html, text };
}

export function buildPasswordResetTemplate(params: {
  resetUrl: string;
  expiresAt: string;
}): Omit<EmailMessage, "to"> {
  const expires = formatISTDateTime(params.expiresAt);
  const subject = "Reset your MarketSphere password";
  const html = wrapLayout(
    subject,
    `<h2 style="margin:0 0 12px;font-size:20px;">Password Reset Request</h2>
     <p style="font-size:14px;line-height:1.6;color:#334155;">We received a request to reset your MarketSphere password. This link expires on ${escapeHtml(
       expires
     )}.</p>
     <p style="margin:20px 0;"><a href="${escapeHtml(
       params.resetUrl
     )}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;font-size:14px;">Reset Password</a></p>
     <p style="font-size:12px;color:#64748b;">If you did not request this, you can safely ignore this email.</p>`
  );
  const text = `Reset your MarketSphere password using this link (expires ${expires}): ${params.resetUrl}`;
  return { subject, html, text };
}

export function buildSellerStatusTemplate(params: {
  storeName: string;
  status: string;
  reason?: string | null;
}): Omit<EmailMessage, "to"> {
  const subject = `Seller Store Update: ${params.storeName} (${params.status})`;
  const note = params.reason ? `<p style="font-size:14px;color:#475569;">Note: ${escapeHtml(params.reason)}</p>` : "";
  const html = wrapLayout(
    subject,
    `<h2 style="margin:0 0 12px;font-size:20px;">Store Status Updated</h2>
     <p style="font-size:14px;line-height:1.6;color:#334155;">Your store <strong>${escapeHtml(
       params.storeName
     )}</strong> is now <strong>${escapeHtml(params.status)}</strong>.</p>
     ${note}`
  );
  const text = `Your MarketSphere store "${params.storeName}" status is now ${params.status}.${
    params.reason ? ` Note: ${params.reason}` : ""
  }`;
  return { subject, html, text };
}

export function buildReturnStatusTemplate(params: {
  orderNumber: string;
  decision: string;
  reason?: string | null;
}): Omit<EmailMessage, "to"> {
  const subject = `Return Request ${params.decision} — Order ${params.orderNumber}`;
  const html = wrapLayout(
    subject,
    `<h2 style="margin:0 0 12px;font-size:20px;">Return Request ${escapeHtml(params.decision)}</h2>
     <p style="font-size:14px;line-height:1.6;color:#334155;">Your return request for order <strong>${escapeHtml(
       params.orderNumber
     )}</strong> has been marked <strong>${escapeHtml(params.decision)}</strong>.</p>
     ${params.reason ? `<p style="font-size:14px;color:#475569;">Details: ${escapeHtml(params.reason)}</p>` : ""}`
  );
  const text = `Your return request for MarketSphere order ${params.orderNumber} has been marked ${params.decision}.`;
  return { subject, html, text };
}

export function buildTestEmailTemplate(providerName: string): Omit<EmailMessage, "to"> {
  const now = formatISTDateTime(new Date());
  const subject = "MarketSphere Transactional Email Verification";
  const html = wrapLayout(
    subject,
    `<h2 style="margin:0 0 12px;font-size:20px;">Email Delivery Verified</h2>
     <p style="font-size:14px;line-height:1.6;color:#334155;">This controlled test email confirms transactional delivery via <strong>${escapeHtml(
       providerName
     )}</strong> at ${escapeHtml(now)} (IST).</p>`
  );
  const text = `MarketSphere controlled test email delivered via ${providerName} at ${now} (IST).`;
  return { subject, html, text };
}
