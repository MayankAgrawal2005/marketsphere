import { Router } from "express";
import { authRateLimiter } from "../../middleware/rateLimit.js";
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

authRouter.post(
  "/register",
  authRateLimiter,
  validateBody(registerCustomerSchema),
  controller.registerCustomerHandler
);
authRouter.post(
  "/register-seller",
  authRateLimiter,
  validateBody(registerSellerSchema),
  controller.registerSellerHandler
);
authRouter.post("/login", authRateLimiter, validateBody(loginSchema), controller.loginHandler);
authRouter.post("/refresh", authRateLimiter, controller.refreshHandler);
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
  authRateLimiter,
  validateBody(requestPasswordResetSchema),
  controller.requestPasswordResetHandler
);
authRouter.post(
  "/password-reset/confirm",
  authRateLimiter,
  validateBody(resetPasswordSchema),
  controller.resetPasswordHandler
);
authRouter.get(
  "/activate-account/verify",
  authRateLimiter,
  controller.verifyStaffInvitationHandler
);
authRouter.post(
  "/activate-account",
  authRateLimiter,
  validateBody(activateStaffAccountSchema),
  controller.activateStaffAccountHandler
);
