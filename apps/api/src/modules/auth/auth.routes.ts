import { Router } from "express";
import {
  failedLoginAccountRateLimiter,
  getLoginIpRateLimiter,
  passwordResetRateLimiter,
  refreshRateLimiter,
  registerRateLimiter,
  staffActivationRateLimiter,
} from "../../middleware/rateLimit.js";
import { requireAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import {
  activateStaffAccountSchema,
  changePasswordSchema,
  loginSchema,
  registerCustomerSchema,
  registerSellerSchema,
  requestPasswordResetSchema,
  resetPasswordSchema,
} from "./auth.schema.js";
import * as controller from "./auth.controller.js";

export const authRouter = Router();
const loginIpRateLimiter = getLoginIpRateLimiter();

authRouter.post(
  "/register",
  registerRateLimiter,
  validateBody(registerCustomerSchema),
  controller.registerCustomerHandler
);
authRouter.post(
  "/register-seller",
  registerRateLimiter,
  validateBody(registerSellerSchema),
  controller.registerSellerHandler
);
authRouter.post(
  "/login",
  loginIpRateLimiter,
  failedLoginAccountRateLimiter,
  validateBody(loginSchema),
  controller.loginHandler
);
authRouter.post("/refresh", refreshRateLimiter, controller.refreshHandler);
authRouter.post("/logout", controller.logoutHandler);
authRouter.get("/me", requireAuth, controller.meHandler);
authRouter.post(
  "/change-password",
  requireAuth,
  validateBody(changePasswordSchema),
  controller.changePasswordHandler
);
authRouter.post(
  "/password-reset/request",
  passwordResetRateLimiter,
  validateBody(requestPasswordResetSchema),
  controller.requestPasswordResetHandler
);
authRouter.post(
  "/password-reset/confirm",
  passwordResetRateLimiter,
  validateBody(resetPasswordSchema),
  controller.resetPasswordHandler
);
authRouter.get(
  "/activate-account/verify",
  staffActivationRateLimiter,
  controller.verifyStaffInvitationHandler
);
authRouter.post(
  "/activate-account",
  staffActivationRateLimiter,
  validateBody(activateStaffAccountSchema),
  controller.activateStaffAccountHandler
);
