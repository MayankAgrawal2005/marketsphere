import { z } from "zod";

export const registerCustomerSchema = z.object({
  email: z.string().email().toLowerCase().trim(),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  fullName: z.string().min(2).max(100).trim(),
  phone: z.string().min(7).max(20).trim().optional(),
});

export const registerSellerSchema = z.object({
  email: z.string().email().toLowerCase().trim(),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  fullName: z.string().min(2).max(100).trim(),
  phone: z.string().min(7).max(20).trim(),
  storeName: z.string().min(2).max(100).trim(),
  description: z.string().min(10).max(1000).trim(),
  businessAddress: z.string().min(5).max(300).trim(),
});

export const loginSchema = z.object({
  email: z.string().email().toLowerCase().trim(),
  password: z.string().min(1),
  guestCartToken: z.string().optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

export const requestPasswordResetSchema = z.object({
  email: z.string().email().toLowerCase().trim(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(16),
  newPassword: z.string().min(8).max(128),
});

export const activateStaffAccountSchema = z.object({
  token: z.string().min(16),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128)
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[a-z]/, "Password must contain at least one lowercase letter")
    .regex(/[0-9]/, "Password must contain at least one number"),
});
