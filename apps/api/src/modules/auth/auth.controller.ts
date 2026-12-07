import type { Request, Response, NextFunction } from "express";
import { getEnv } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { sendSuccess } from "../../lib/response.js";
import * as authService from "./auth.service.js";
import { UnauthorizedError } from "../../lib/errors.js";

function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
  const env = getEnv();
  const isProd = env.NODE_ENV === "production";
  const secure = env.COOKIE_SECURE || isProd;

  res.cookie("ms_access_token", accessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    maxAge: 15 * 60 * 1000,
    path: "/",
  });

  res.cookie("ms_refresh_token", refreshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    maxAge: env.REFRESH_TOKEN_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
    path: "/api/v1/auth",
  });
}

function clearAuthCookies(res: Response): void {
  res.clearCookie("ms_access_token", { path: "/" });
  res.clearCookie("ms_refresh_token", { path: "/api/v1/auth" });
}

export async function registerCustomerHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await authService.registerCustomer(req.body, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
    sendSuccess(req, res, { user }, 201);
  } catch (err) {
    next(err);
  }
}

export async function registerSellerHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.registerSeller(req.body, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
    sendSuccess(req, res, result, 201);
  } catch (err) {
    next(err);
  }
}

export async function loginHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.loginUser(req.body, {
      userAgent: req.header("user-agent"),
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    setAuthCookies(res, result.accessToken, result.rawRefreshToken);
    sendSuccess(req, res, {
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.rawRefreshToken,
    });
  } catch (err) {
    next(err);
  }
}

export async function refreshHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const rawToken =
      (req.cookies?.ms_refresh_token as string | undefined) ||
      (typeof req.body?.refreshToken === "string" ? req.body.refreshToken : undefined);

    if (!rawToken) {
      throw new UnauthorizedError("Please sign in to continue.");
    }

    const result = await authService.rotateRefreshToken(rawToken, {
      userAgent: req.header("user-agent"),
      ipAddress: req.ip,
    });
    setAuthCookies(res, result.accessToken, result.rawRefreshToken);
    sendSuccess(req, res, {
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.rawRefreshToken,
    });
  } catch (err) {
    next(err);
  }
}

export async function logoutHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const rawToken =
      (req.cookies?.ms_refresh_token as string | undefined) ||
      (typeof req.body?.refreshToken === "string" ? req.body.refreshToken : undefined);
    await authService.revokeRefreshToken(rawToken);
    clearAuthCookies(res);
    sendSuccess(req, res, { loggedOut: true });
  } catch (err) {
    next(err);
  }
}

export async function meHandler(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) throw new UnauthorizedError();
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        isActive: true,
        createdAt: true,
        seller: {
          select: {
            id: true,
            storeName: true,
            slug: true,
            status: true,
            description: true,
          },
        },
        warehouseAssignments: {
          select: {
            warehouse: { select: { id: true, code: true, name: true, city: true } },
          },
        },
      },
    });
    sendSuccess(req, res, { user });
  } catch (err) {
    next(err);
  }
}

export async function changePasswordHandler(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) throw new UnauthorizedError();
    await authService.changePassword(req.user.id, req.body, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
    clearAuthCookies(res);
    sendSuccess(req, res, { passwordChanged: true });
  } catch (err) {
    next(err);
  }
}

export async function requestPasswordResetHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.requestPasswordReset(req.body.email);
    sendSuccess(req, res, result);
  } catch (err) {
    next(err);
  }
}

export async function resetPasswordHandler(req: Request, res: Response, next: NextFunction) {
  try {
    await authService.resetPasswordWithToken(req.body.token, req.body.newPassword);
    sendSuccess(req, res, { passwordReset: true });
  } catch (err) {
    next(err);
  }
}

export async function verifyStaffInvitationHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const token = typeof req.query.token === "string" ? req.query.token.trim() : "";
    if (!token) {
      throw new UnauthorizedError("Invitation token is required.", "MISSING_TOKEN");
    }
    const details = await authService.verifyStaffInvitation(token);
    sendSuccess(req, res, details);
  } catch (err) {
    next(err);
  }
}

export async function activateStaffAccountHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.activateStaffAccount(req.body.token, req.body.password, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
    sendSuccess(req, res, result);
  } catch (err) {
    next(err);
  }
}
