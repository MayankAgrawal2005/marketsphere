import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendSuccess } from "../../lib/response.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors.js";

export const supportRouter = Router();

supportRouter.get("/tickets", requireAuth, async (req, res, next) => {
  try {
    const isStaff = ["SUPPORT_AGENT", "MARKETPLACE_ADMIN"].includes(req.user!.role);
    const tickets = await prisma.supportTicket.findMany({
      where: isStaff ? {} : { customerId: req.user!.id },
      orderBy: { updatedAt: "desc" },
      include: {
        customer: { select: { id: true, fullName: true, email: true } },
        assignedAgent: { select: { id: true, fullName: true } },
        order: { select: { id: true, orderNumber: true, status: true } },
        messages: {
          where: isStaff ? {} : { isInternal: false },
          orderBy: { createdAt: "asc" },
          include: { sender: { select: { id: true, fullName: true, role: true } } },
        },
      },
      take: 100,
    });
    sendSuccess(req, res, { tickets });
  } catch (err) {
    next(err);
  }
});

supportRouter.post(
  "/tickets",
  requireAuth,
  validateBody(
    z.object({
      orderId: z.string().optional(),
      subject: z.string().min(4).max(160).trim(),
      category: z.string().min(2).max(60).trim(),
      message: z.string().min(5).max(2000).trim(),
      priority: z.enum(["LOW", "NORMAL", "HIGH"]).default("NORMAL"),
    })
  ),
  async (req, res, next) => {
    try {
      const ticketNumber = `TKT-${Date.now().toString().slice(-6)}-${crypto
        .randomBytes(2)
        .toString("hex")
        .toUpperCase()}`;

      const ticket = await prisma.supportTicket.create({
        data: {
          ticketNumber,
          customerId: req.user!.id,
          orderId: req.body.orderId ?? null,
          subject: req.body.subject,
          category: req.body.category,
          priority: req.body.priority,
          status: "OPEN",
          messages: {
            create: {
              senderId: req.user!.id,
              body: req.body.message,
              isInternal: false,
            },
          },
        },
        include: { messages: true },
      });
      sendSuccess(req, res, { ticket }, 201);
    } catch (err) {
      next(err);
    }
  }
);

supportRouter.post(
  "/tickets/:id/claim",
  requireAuth,
  requireRoles("SUPPORT_AGENT", "MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      const claimed = await prisma.supportTicket.updateMany({
        where: { id: String(req.params.id), assignedAgentId: null },
        data: { assignedAgentId: req.user!.id, status: "ASSIGNED" },
      });
      if (claimed.count === 0) {
        throw new ConflictError("Ticket is already assigned or unavailable.");
      }
      const ticket = await prisma.supportTicket.findUnique({ where: { id: String(req.params.id) } });
      sendSuccess(req, res, { ticket });
    } catch (err) {
      next(err);
    }
  }
);

supportRouter.post(
  "/tickets/:id/messages",
  requireAuth,
  validateBody(
    z.object({
      body: z.string().min(1).max(2000).trim(),
      isInternal: z.boolean().default(false),
    })
  ),
  async (req, res, next) => {
    try {
      const ticket = await prisma.supportTicket.findUnique({
        where: { id: String(req.params.id) },
      });
      if (!ticket) throw new NotFoundError("Ticket not found.");

      const isStaff = ["SUPPORT_AGENT", "MARKETPLACE_ADMIN"].includes(req.user!.role);
      if (!isStaff && ticket.customerId !== req.user!.id) throw new ForbiddenError();

      const msg = await prisma.supportMessage.create({
        data: {
          ticketId: ticket.id,
          senderId: req.user!.id,
          body: req.body.body,
          isInternal: isStaff ? req.body.isInternal : false,
        },
        include: { sender: { select: { id: true, fullName: true, role: true } } },
      });
      sendSuccess(req, res, { message: msg }, 201);
    } catch (err) {
      next(err);
    }
  }
);

supportRouter.patch(
  "/tickets/:id/status",
  requireAuth,
  requireRoles("SUPPORT_AGENT", "MARKETPLACE_ADMIN"),
  validateBody(
    z.object({
      status: z.enum(["IN_PROGRESS", "ESCALATED", "RESOLVED", "CLOSED"]),
      escalationNote: z.string().max(400).optional(),
    })
  ),
  async (req, res, next) => {
    try {
      const ticket = await prisma.supportTicket.update({
        where: { id: String(req.params.id) },
        data: {
          status: req.body.status,
          ...(req.body.escalationNote ? { escalationNote: req.body.escalationNote } : {}),
        },
      });
      sendSuccess(req, res, { ticket });
    } catch (err) {
      next(err);
    }
  }
);
