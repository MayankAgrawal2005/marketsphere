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

export function buildWelcomeTemplate(fullName: string): Omit<EmailMessage, "to"> {
  const subject = "Welcome to MarketSphere";
  const html = wrapLayout(
    subject,
    `<h2 style="margin:0 0 12px;font-size:20px;">Welcome, ${escapeHtml(fullName)}!</h2>
     <p style="font-size:14px;line-height:1.6;color:#334155;">Your MarketSphere account is ready. Explore curated products from verified Indian sellers.</p>`
  );
  return { subject, html, text: `Welcome to MarketSphere, ${fullName}!` };
}

export function buildSellerAppliedTemplate(storeName: string): Omit<EmailMessage, "to"> {
  const subject = `Seller Application Received — ${storeName}`;
  const html = wrapLayout(
    subject,
    `<h2 style="margin:0 0 12px;font-size:20px;">Application Received</h2>
     <p style="font-size:14px;line-height:1.6;color:#334155;">Thank you for applying with <strong>${escapeHtml(
       storeName
     )}</strong>. Our marketplace team will review your application shortly.</p>`
  );
  return { subject, html, text: `Your MarketSphere seller application for ${storeName} has been received.` };
}

export function buildPaymentFailedTemplate(params: {
  customerName: string;
  orderNumber: string;
  totalPaise: number;
}): Omit<EmailMessage, "to"> {
  const amt = formatINR(params.totalPaise);
  const subject = `Payment Not Completed — Order ${params.orderNumber}`;
  const html = wrapLayout(
    subject,
    `<h2 style="margin:0 0 12px;font-size:20px;">Payment Attention Needed</h2>
     <p style="font-size:14px;line-height:1.6;color:#334155;">Hi ${escapeHtml(
       params.customerName
     )}, your test payment of <strong>${escapeHtml(amt)}</strong> for order <strong>${escapeHtml(
       params.orderNumber
     )}</strong> was not completed.</p>`
  );
  return { subject, html, text: `Your test payment (${amt}) for order ${params.orderNumber} was not completed.` };
}

export function buildShipmentDispatchedTemplate(params: {
  customerName: string;
  orderNumber: string;
  trackingNumber: string;
  carrier: string;
  providerMode: string;
}): Omit<EmailMessage, "to"> {
  const subject = `Shipment Dispatched — Order ${params.orderNumber}`;
  const testNote =
    params.providerMode !== "production"
      ? `<p style="font-size:12px;color:#64748b;">Note: This is a sandbox/test shipment (${escapeHtml(
          params.providerMode
        )}).</p>`
      : "";
  const html = wrapLayout(
    subject,
    `<h2 style="margin:0 0 12px;font-size:20px;">Your Order Is On The Way</h2>
     <p style="font-size:14px;line-height:1.6;color:#334155;">Hi ${escapeHtml(
       params.customerName
     )}, order <strong>${escapeHtml(params.orderNumber)}</strong> has been dispatched via <strong>${escapeHtml(
       params.carrier
     )}</strong>.</p>
     <p style="font-size:14px;color:#0f172a;">Tracking ID: <strong>${escapeHtml(
       params.trackingNumber
     )}</strong></p>
     ${testNote}`
  );
  return {
    subject,
    html,
    text: `Order ${params.orderNumber} dispatched via ${params.carrier}. Tracking ID: ${params.trackingNumber} (${params.providerMode}).`,
  };
}

export function buildOrderDeliveredTemplate(params: {
  customerName: string;
  orderNumber: string;
}): Omit<EmailMessage, "to"> {
  const subject = `Order Delivered — ${params.orderNumber}`;
  const html = wrapLayout(
    subject,
    `<h2 style="margin:0 0 12px;font-size:20px;">Order Delivered</h2>
     <p style="font-size:14px;line-height:1.6;color:#334155;">Hi ${escapeHtml(
       params.customerName
     )}, your order <strong>${escapeHtml(
       params.orderNumber
     )}</strong> has been delivered. You can review your items or request a return within 7 days from your account.</p>`
  );
  return { subject, html, text: `Your MarketSphere order ${params.orderNumber} has been delivered.` };
}

export function buildRefundConfirmedTemplate(params: {
  customerName: string;
  orderNumber: string;
  amountPaise: number;
  reason: string;
}): Omit<EmailMessage, "to"> {
  const amt = formatINR(params.amountPaise);
  const subject = `Test Refund Processed — Order ${params.orderNumber}`;
  const html = wrapLayout(
    subject,
    `<h2 style="margin:0 0 12px;font-size:20px;">Refund Processed (Test Mode)</h2>
     <p style="font-size:14px;line-height:1.6;color:#334155;">Hi ${escapeHtml(
       params.customerName
     )}, a test refund of <strong>${escapeHtml(amt)}</strong> for order <strong>${escapeHtml(
       params.orderNumber
     )}</strong> has been processed.</p>
     <p style="font-size:13px;color:#475569;">Reason: ${escapeHtml(params.reason)}</p>`
  );
  return { subject, html, text: `Test refund of ${amt} for order ${params.orderNumber} processed.` };
}

export function buildInboundShipmentTemplate(params: {
  storeName: string;
  shipmentRef: string;
  status: string;
  warehouseName: string;
  note?: string | null;
}): Omit<EmailMessage, "to"> {
  const subject = `Stock Shipment ${params.shipmentRef}: ${params.status.replaceAll("_", " ")}`;
  const html = wrapLayout(
    subject,
    `<h2 style="margin:0 0 12px;font-size:20px;">Inbound Stock Update</h2>
     <p style="font-size:14px;line-height:1.6;color:#334155;">Store <strong>${escapeHtml(
       params.storeName
     )}</strong> — shipment <strong>${escapeHtml(params.shipmentRef)}</strong> for <strong>${escapeHtml(
      params.warehouseName
    )}</strong> is now <strong>${escapeHtml(params.status.replaceAll("_", " "))}</strong>.</p>
     ${params.note ? `<p style="font-size:13px;color:#475569;">Note: ${escapeHtml(params.note)}</p>` : ""}`
  );
  return {
    subject,
    html,
    text: `Inbound stock shipment ${params.shipmentRef} (${params.warehouseName}) is now ${params.status}.`,
  };
}

export function buildStaffInvitationTemplate(params: {
  fullName: string;
  role: string;
  warehouseNames?: string[];
  activationUrl: string;
  expiresHours: number;
}): Omit<EmailMessage, "to"> {
  const roleLabel = params.role
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
  const warehouseLine =
    params.warehouseNames && params.warehouseNames.length > 0
      ? `<p style="font-size:14px;color:#334155;margin:0 0 12px;"><strong>Assigned Warehouse:</strong> ${escapeHtml(
          params.warehouseNames.join(", ")
        )}</p>`
      : "";
  const subject = "You're Invited to Activate Your MarketSphere Staff Account";
  const html = wrapLayout(
    subject,
    `<h2 style="margin:0 0 12px;font-size:20px;color:#0f172a;">Welcome to MarketSphere Operations</h2>
     <p style="font-size:14px;line-height:1.6;color:#334155;">Hi ${escapeHtml(
       params.fullName
     )}, an administrator has invited you to join MarketSphere as <strong>${escapeHtml(
      roleLabel
    )}</strong>.</p>
     ${warehouseLine}
     <p style="font-size:14px;line-height:1.6;color:#334155;">Click the button below to create your password and activate your account. This invitation expires in <strong>${
       params.expiresHours
     } hours</strong>.</p>
     <p style="margin:24px 0;">
       <a href="${escapeHtml(
         params.activationUrl
       )}" style="display:inline-block;background:#5B45F5;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:8px;">Activate Your Account</a>
     </p>
     <p style="font-size:12px;color:#64748b;word-break:break-all;">If the button doesn't work, copy and paste this link into your browser:<br />${escapeHtml(
       params.activationUrl
     )}</p>
     <p style="font-size:12px;color:#64748b;margin-top:16px;">Need help? Contact your MarketSphere administrator.</p>`
  );
  const whText =
    params.warehouseNames && params.warehouseNames.length > 0
      ? ` Assigned Warehouse: ${params.warehouseNames.join(", ")}.`
      : "";
  return {
    subject,
    html,
    text: `Hi ${params.fullName}, you have been invited to MarketSphere as ${roleLabel}.${whText} Activate your account within ${params.expiresHours} hours: ${params.activationUrl}`,
  };
}

export function buildStaffRecoveryTemplate(params: {
  fullName: string;
  role: string;
  resetUrl: string;
}): Omit<EmailMessage, "to"> {
  const roleLabel = params.role
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
  const subject = "Set Up or Reset Your MarketSphere Staff Password";
  const html = wrapLayout(
    subject,
    `<h2 style="margin:0 0 12px;font-size:20px;color:#0f172a;">Staff Password Setup</h2>
     <p style="font-size:14px;line-height:1.6;color:#334155;">Hi ${escapeHtml(
       params.fullName
     )}, your MarketSphere administrator sent you a secure link to set up or reset the password for your <strong>${escapeHtml(
      roleLabel
    )}</strong> account.</p>
     <p style="margin:24px 0;">
       <a href="${escapeHtml(
         params.resetUrl
       )}" style="display:inline-block;background:#5B45F5;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:8px;">Set Your Password</a>
     </p>
     <p style="font-size:12px;color:#64748b;">This link expires in 24 hours. Your existing role and warehouse assignments remain unchanged.</p>`
  );
  return {
    subject,
    html,
    text: `Hi ${params.fullName}, set up or reset your MarketSphere (${roleLabel}) password here (expires in 24 hours): ${params.resetUrl}`,
  };
}

export function buildStaffWelcomeTemplate(params: {
  fullName: string;
  role: string;
}): Omit<EmailMessage, "to"> {
  const subject = "Your MarketSphere Staff Account Is Ready";
  const html = wrapLayout(
    subject,
    `<h2 style="margin:0 0 12px;font-size:20px;">Welcome to MarketSphere Operations</h2>
     <p style="font-size:14px;line-height:1.6;color:#334155;">Hi ${escapeHtml(
       params.fullName
     )}, an administrator has activated your <strong>${escapeHtml(
      params.role.replaceAll("_", " ")
    )}</strong> account on MarketSphere.</p>`
  );
  return {
    subject,
    html,
    text: `Hi ${params.fullName}, your MarketSphere ${params.role} account has been activated.`,
  };
}
