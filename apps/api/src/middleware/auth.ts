import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import type { UserRole } from "@marketsphere/shared";
import { getEnv } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { ForbiddenError, UnauthorizedError } from "../lib/errors.js";

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  sellerId?: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  email: string;
}

async function resolveUserFromToken(token: string): Promise<AuthenticatedUser> {
  const env = getEnv();
  let decoded: AccessTokenPayload;
  try {
    decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
  } catch {
    throw new UnauthorizedError("Your session has expired. Please sign in again.", "TOKEN_EXPIRED");
  }

  const user = await prisma.user.findUnique({
    where: { id: decoded.sub },
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      isActive: true,
      seller: { select: { id: true } },
    },
  });

  if (!user || !user.isActive) {
    throw new UnauthorizedError("Account is inactive or unavailable.", "ACCOUNT_INACTIVE");
  }

  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role as UserRole,
    sellerId: user.seller?.id,
  };
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.header("authorization");
    const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    const cookieToken = req.cookies?.ms_access_token as string | undefined;
    const token = bearer || cookieToken;

    if (!token) {
      throw new UnauthorizedError("Please sign in to continue.");
    }

    req.user = await resolveUserFromToken(token);
    next();
  } catch (err) {
    next(err);
  }
}

export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.header("authorization");
    const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    const cookieToken = req.cookies?.ms_access_token as string | undefined;
    const token = bearer || cookieToken;
    if (token) {
      req.user = await resolveUserFromToken(token);
    }
    next();
  } catch {
    // Optional auth ignores invalid/expired tokens
    next();
  }
}

export function requireRoles(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError("Please sign in to continue."));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new ForbiddenError("You do not have permission to perform this action."));
      return;
    }
    next();
  };
}
