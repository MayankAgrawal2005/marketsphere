import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { UserRole } from "@marketsphere/shared";
import { getEnv } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { recordAuditLog } from "../../lib/audit.js";
import { enqueueOutboxEvent } from "../../lib/outbox.js";
import {
  BadRequestError,
  ConflictError,
  UnauthorizedError,
} from "../../lib/errors.js";

const BCRYPT_ROUNDS = 10;

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

export function signAccessToken(user: { id: string; email: string; role: UserRole }): string {
  const env = getEnv();
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions["expiresIn"] }
  );
}

async function issueTokenPair(
  user: { id: string; email: string; role: UserRole },
  meta: { userAgent?: string; ipAddress?: string; familyId?: string }
) {
  const env = getEnv();
  const accessToken = signAccessToken(user);
  const rawRefreshToken = crypto.randomBytes(48).toString("hex");
  const tokenHash = hashToken(rawRefreshToken);
  const familyId = meta.familyId ?? crypto.randomUUID();
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_EXPIRES_DAYS * 24 * 60 * 60 * 1000);

  const created = await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash,
      familyId,
      expiresAt,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
    },
  });

  return { accessToken, rawRefreshToken, refreshTokenId: created.id, expiresAt };
}

export async function registerCustomer(
  input: { email: string; password: string; fullName: string; phone?: string },
  meta: { requestId?: string; ipAddress?: string }
) {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) {
    throw new ConflictError("An account with this email already exists.", "EMAIL_IN_USE");
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const user = await prisma.user.create({
    data: {
      email: input.email,
      passwordHash,
      fullName: input.fullName,
      phone: input.phone,
      role: "CUSTOMER",
      isActive: true,
    },
    select: { id: true, email: true, fullName: true, role: true, isActive: true },
  });

  await enqueueOutboxEvent(
    "EMAIL_CUSTOMER_WELCOME",
    "User",
    user.id,
    { email: user.email, fullName: user.fullName }
  );

  await recordAuditLog({
    actorId: user.id,
    actorRole: user.role,
    action: "USER_REGISTERED",
    entityType: "User",
    entityId: user.id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
  });

  return user;
}

export async function registerSeller(
  input: {
    email: string;
    password: string;
    fullName: string;
    phone: string;
    storeName: string;
    description: string;
    businessAddress: string;
  },
  meta: { requestId?: string; ipAddress?: string }
) {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) {
    throw new ConflictError("An account with this email already exists.", "EMAIL_IN_USE");
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const baseSlug = slugify(input.storeName) || "store";
  const uniqueSlug = `${baseSlug}-${crypto.randomBytes(3).toString("hex")}`;

  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: input.email,
        passwordHash,
        fullName: input.fullName,
        phone: input.phone,
        role: "SELLER",
        isActive: true,
      },
    });

    const seller = await tx.seller.create({
      data: {
        userId: user.id,
        storeName: input.storeName,
        slug: uniqueSlug,
        description: input.description,
        contactEmail: input.email,
        contactPhone: input.phone,
        businessAddress: input.businessAddress,
        status: "PENDING",
      },
    });

    await tx.sellerApplication.create({
      data: {
        sellerId: seller.id,
        applicantName: input.fullName,
        storeName: input.storeName,
        contactEmail: input.email,
        contactPhone: input.phone,
        description: input.description,
        businessAddress: input.businessAddress,
        status: "PENDING",
      },
    });

    await enqueueOutboxEvent(
      "EMAIL_SELLER_APPLIED",
      "Seller",
      seller.id,
      { email: input.email, storeName: input.storeName },
      tx
    );

    await recordAuditLog(
      {
        actorId: user.id,
        actorRole: user.role,
        action: "SELLER_APPLIED",
        entityType: "Seller",
        entityId: seller.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      },
      tx
    );

    return {
      user: { id: user.id, email: user.email, fullName: user.fullName, role: user.role },
      seller: { id: seller.id, storeName: seller.storeName, slug: seller.slug, status: seller.status },
    };
  });

  return result;
}

export async function loginUser(
  input: { email: string; password: string; guestCartToken?: string },
  meta: { userAgent?: string; ipAddress?: string; requestId?: string }
) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    include: { seller: { select: { id: true, status: true, storeName: true } } },
  });

  if (!user) {
    throw new UnauthorizedError("Invalid email or password.", "INVALID_CREDENTIALS");
  }

  if (!user.isActive) {
    if (user.activationPending) {
      throw new UnauthorizedError(
        "Your account is pending activation. Please use the invitation link sent to your email.",
        "ACCOUNT_PENDING_ACTIVATION"
      );
    }
    throw new UnauthorizedError("Your account has been deactivated. Contact support.", "ACCOUNT_INACTIVE");
  }

  const valid = await bcrypt.compare(input.password, user.passwordHash);
  if (!valid) {
    throw new UnauthorizedError("Invalid email or password.", "INVALID_CREDENTIALS");
  }

  // Deterministic guest cart merge on login
  if (input.guestCartToken) {
    await mergeGuestCartIntoUser(input.guestCartToken, user.id);
  }

  const tokens = await issueTokenPair(
    { id: user.id, email: user.email, role: user.role as UserRole },
    { userAgent: meta.userAgent, ipAddress: meta.ipAddress }
  );

  await recordAuditLog({
    actorId: user.id,
    actorRole: user.role,
    action: "USER_LOGGED_IN",
    entityType: "User",
    entityId: user.id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
  });

  return {
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      role: user.role as UserRole,
      seller: user.seller,
    },
    accessToken: tokens.accessToken,
    rawRefreshToken: tokens.rawRefreshToken,
  };
}

async function mergeGuestCartIntoUser(guestToken: string, userId: string): Promise<void> {
  const guestCart = await prisma.cart.findUnique({
    where: { guestToken },
    include: { items: true },
  });
  if (!guestCart || guestCart.items.length === 0) return;

  await prisma.$transaction(async (tx) => {
    const userCart = await tx.cart.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });

    for (const item of guestCart.items) {
      const existing = await tx.cartItem.findUnique({
        where: { cartId_variantId: { cartId: userCart.id, variantId: item.variantId } },
      });
      if (existing) {
        await tx.cartItem.update({
          where: { id: existing.id },
          data: { quantity: existing.quantity + item.quantity },
        });
      } else {
        await tx.cartItem.create({
          data: { cartId: userCart.id, variantId: item.variantId, quantity: item.quantity },
        });
      }
    }

    await tx.cart.delete({ where: { id: guestCart.id } });
  });
}

export async function rotateRefreshToken(
  rawToken: string,
  meta: { userAgent?: string; ipAddress?: string }
) {
  const tokenHash = hashToken(rawToken);
  const existing = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: { select: { id: true, email: true, fullName: true, role: true, isActive: true } } },
  });

  if (!existing) {
    throw new UnauthorizedError("Invalid refresh token.", "INVALID_REFRESH_TOKEN");
  }

  // Reuse detection: if token was already revoked, revoke entire family
  if (existing.revokedAt) {
    await prisma.refreshToken.updateMany({
      where: { familyId: existing.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw new UnauthorizedError("Session compromised. Please sign in again.", "REFRESH_TOKEN_REUSE");
  }

  if (existing.expiresAt < new Date() || !existing.user.isActive) {
    await prisma.refreshToken.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    });
    throw new UnauthorizedError("Your session has expired. Please sign in again.", "REFRESH_EXPIRED");
  }

  const nextPair = await issueTokenPair(
    {
      id: existing.user.id,
      email: existing.user.email,
      role: existing.user.role as UserRole,
    },
    { userAgent: meta.userAgent, ipAddress: meta.ipAddress, familyId: existing.familyId }
  );

  await prisma.refreshToken.update({
    where: { id: existing.id },
    data: { revokedAt: new Date(), replacedByTokenId: nextPair.refreshTokenId },
  });

  return {
    user: {
      id: existing.user.id,
      email: existing.user.email,
      fullName: existing.user.fullName,
      role: existing.user.role as UserRole,
    },
    accessToken: nextPair.accessToken,
    rawRefreshToken: nextPair.rawRefreshToken,
  };
}

export async function revokeRefreshToken(rawToken: string | undefined): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashToken(rawToken);
  await prisma.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function changePassword(
  userId: string,
  input: { currentPassword: string; newPassword: string },
  meta: { requestId?: string; ipAddress?: string }
) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new UnauthorizedError();

  const valid = await bcrypt.compare(input.currentPassword, user.passwordHash);
  if (!valid) {
    throw new BadRequestError("Current password is incorrect.", "INVALID_CURRENT_PASSWORD");
  }

  const passwordHash = await bcrypt.hash(input.newPassword, BCRYPT_ROUNDS);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash },
    });
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await recordAuditLog(
      {
        actorId: userId,
        actorRole: user.role,
        action: "PASSWORD_CHANGED",
        entityType: "User",
        entityId: userId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      },
      tx
    );
  });
}

export async function requestPasswordReset(email: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive) {
    // Do not reveal account existence
    return { queued: true };
  }

  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });
    await enqueueOutboxEvent(
      "EMAIL_PASSWORD_RESET",
      "User",
      user.id,
      { email: user.email, expiresAt: expiresAt.toISOString() },
      tx
    );
  });

  // Return token only in test/dev environment for verification; never in production
  return {
    queued: true,
    ...(process.env.NODE_ENV === "test" ? { devResetToken: rawToken } : {}),
  };
}

export async function resetPasswordWithToken(token: string, newPassword: string) {
  const tokenHash = hashToken(token);
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
  });

  if (!record || record.usedAt || record.expiresAt < new Date()) {
    throw new BadRequestError("This password reset link is invalid or has expired.", "INVALID_RESET_TOKEN");
  }

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: record.userId },
      data: { passwordHash },
    });
    await tx.passwordResetToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    });
    await tx.refreshToken.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  });
}

export async function verifyStaffInvitation(token: string) {
  const tokenHash = hashToken(token);
  const invite = await prisma.staffInvitation.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          isActive: true,
          activationPending: true,
          warehouseAssignments: {
            select: { warehouse: { select: { id: true, code: true, name: true } } },
          },
        },
      },
    },
  });

  if (!invite || invite.revokedAt || invite.acceptedAt) {
    throw new BadRequestError(
      "This invitation link is invalid or has already been used.",
      "INVALID_INVITATION"
    );
  }
  if (invite.expiresAt <= new Date()) {
    throw new BadRequestError("Your invitation has expired.", "EXPIRED_INVITATION");
  }

  return {
    valid: true,
    fullName: invite.user.fullName,
    email: invite.user.email,
    role: invite.user.role,
    warehouses: invite.user.warehouseAssignments.map((w) => w.warehouse),
    expiresAt: invite.expiresAt,
  };
}

export async function activateStaffAccount(
  token: string,
  password: string,
  meta: { requestId?: string; ipAddress?: string }
) {
  const tokenHash = hashToken(token);
  const invite = await prisma.staffInvitation.findUnique({
    where: { tokenHash },
    include: { user: { select: { id: true, email: true, role: true, fullName: true } } },
  });

  if (!invite || invite.revokedAt || invite.acceptedAt) {
    throw new BadRequestError(
      "This invitation link is invalid or has already been used.",
      "INVALID_INVITATION"
    );
  }
  if (invite.expiresAt <= new Date()) {
    throw new BadRequestError("Your invitation has expired.", "EXPIRED_INVITATION");
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    const claimed = await tx.staffInvitation.updateMany({
      where: {
        id: invite.id,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: { acceptedAt: now },
    });

    if (claimed.count !== 1) {
      throw new ConflictError(
        "This invitation has already been used or expired.",
        "INVITATION_ALREADY_USED"
      );
    }

    await tx.user.update({
      where: { id: invite.userId },
      data: {
        passwordHash,
        isActive: true,
        activationPending: false,
      },
    });

    await tx.staffInvitation.updateMany({
      where: { userId: invite.userId, id: { not: invite.id }, acceptedAt: null, revokedAt: null },
      data: { revokedAt: now },
    });

    await recordAuditLog(
      {
        actorId: invite.userId,
        actorRole: invite.user.role,
        action: "STAFF_ACCOUNT_ACTIVATED",
        entityType: "User",
        entityId: invite.userId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      },
      tx
    );
  });

  return {
    activated: true,
    email: invite.user.email,
    role: invite.user.role,
  };
}
