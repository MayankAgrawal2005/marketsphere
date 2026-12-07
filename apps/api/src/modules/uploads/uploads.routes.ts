import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendSuccess } from "../../lib/response.js";
import { invalidateCachePrefix } from "../../lib/redis.js";
import { BadRequestError, ForbiddenError, NotFoundError } from "../../lib/errors.js";
import { deleteStoredImage, uploadProductImageBuffer } from "./storage.js";

export const uploadsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

// Upload product image (seller must own product)
uploadsRouter.post(
  "/products/:productId/images",
  requireAuth,
  requireRoles("SELLER", "MARKETPLACE_ADMIN"),
  upload.single("image"),
  async (req, res, next) => {
    let uploadedStoragePath: string | null = null;
    try {
      if (!req.file) {
        throw new BadRequestError("Please select an image file to upload.", "MISSING_FILE");
      }

      const product = await prisma.product.findUnique({
        where: { id: String(req.params.productId) },
        include: { images: true, seller: true },
      });

      if (!product || product.deletedAt) {
        throw new NotFoundError("Product not found.");
      }

      if (req.user!.role === "SELLER" && product.seller.userId !== req.user!.id) {
        throw new ForbiddenError("You can only upload images to your own products.");
      }

      const stored = await uploadProductImageBuffer(
        product.sellerId,
        product.id,
        req.file.buffer,
        req.file.mimetype,
        req.file.originalname
      );
      uploadedStoragePath = stored.storagePath;

      const isFirst = product.images.length === 0;
      const image = await prisma.productImage.create({
        data: {
          productId: product.id,
          storagePath: stored.storagePath,
          publicUrl: stored.publicUrl,
          altText: typeof req.body?.altText === "string" ? req.body.altText : product.name,
          sortOrder: product.images.length,
          isCover: isFirst,
          mimeType: stored.mimeType,
          sizeBytes: stored.sizeBytes,
          width: stored.width,
          height: stored.height,
        },
      });

      await invalidateCachePrefix("catalog:");
      sendSuccess(req, res, { image }, 201);
    } catch (err) {
      // Prevent orphaned storage files if DB write fails
      if (uploadedStoragePath) {
        await deleteStoredImage(uploadedStoragePath).catch(() => {});
      }
      next(err);
    }
  }
);

// Reorder images or set cover image
uploadsRouter.patch(
  "/products/:productId/images/reorder",
  requireAuth,
  requireRoles("SELLER", "MARKETPLACE_ADMIN"),
  validateBody(
    z.object({
      imageIds: z.array(z.string()).min(1),
      coverImageId: z.string().optional(),
    })
  ),
  async (req, res, next) => {
    try {
      const product = await prisma.product.findUnique({
        where: { id: String(req.params.productId) },
        include: { seller: true },
      });
      if (!product || product.deletedAt) throw new NotFoundError("Product not found.");
      if (req.user!.role === "SELLER" && product.seller.userId !== req.user!.id) {
        throw new ForbiddenError();
      }

      await prisma.$transaction(async (tx) => {
        for (let i = 0; i < req.body.imageIds.length; i++) {
          await tx.productImage.updateMany({
            where: { id: req.body.imageIds[i], productId: product.id },
            data: { sortOrder: i },
          });
        }
        if (req.body.coverImageId) {
          await tx.productImage.updateMany({
            where: { productId: product.id },
            data: { isCover: false },
          });
          await tx.productImage.updateMany({
            where: { id: req.body.coverImageId, productId: product.id },
            data: { isCover: true },
          });
        }
      });

      const images = await prisma.productImage.findMany({
        where: { productId: product.id },
        orderBy: { sortOrder: "asc" },
      });
      await invalidateCachePrefix("catalog:");
      sendSuccess(req, res, { images });
    } catch (err) {
      next(err);
    }
  }
);

// Delete product image (atomic DB removal + durable background storage cleanup)
uploadsRouter.delete(
  "/products/:productId/images/:imageId",
  requireAuth,
  requireRoles("SELLER", "MARKETPLACE_ADMIN"),
  async (req, res, next) => {
    try {
      const product = await prisma.product.findUnique({
        where: { id: String(req.params.productId) },
        include: { seller: true },
      });
      if (!product) throw new NotFoundError("Product not found.");
      if (req.user!.role === "SELLER" && product.seller.userId !== req.user!.id) {
        throw new ForbiddenError("You can only remove images from your own products.");
      }

      const image = await prisma.productImage.findUnique({
        where: { id: String(req.params.imageId) },
      });
      if (!image || image.productId !== product.id) {
        throw new NotFoundError("Image not found.");
      }

      const { remainingImages, outboxEventId, shouldDeleteStorage } = await prisma.$transaction(
        async (tx) => {
          await tx.productImage.delete({ where: { id: image.id } });

          if (image.isCover) {
            const nextFirst = await tx.productImage.findFirst({
              where: { productId: product.id },
              orderBy: { sortOrder: "asc" },
            });
            if (nextFirst) {
              await tx.productImage.update({
                where: { id: nextFirst.id },
                data: { isCover: true },
              });
            }
          }

          const remaining = await tx.productImage.findMany({
            where: { productId: product.id },
            orderBy: { sortOrder: "asc" },
          });

          const otherRefs = await tx.productImage.count({
            where: { storagePath: image.storagePath },
          });

          let eventId: string | null = null;
          if (otherRefs === 0 && image.storagePath) {
            const ev = await tx.outboxEvent.create({
              data: {
                eventType: "STORAGE_DELETE_IMAGE",
                aggregateType: "ProductImage",
                aggregateId: image.id,
                payload: { storagePath: image.storagePath },
                status: "PENDING",
              },
            });
            eventId = ev.id;
          }

          return {
            remainingImages: remaining,
            outboxEventId: eventId,
            shouldDeleteStorage: otherRefs === 0 && Boolean(image.storagePath),
          };
        }
      );

      await Promise.all([invalidateCachePrefix("catalog:"), invalidateCachePrefix("seller:")]);

      // Non-blocking physical storage cleanup; durable outbox retries if this fails
      if (shouldDeleteStorage && outboxEventId) {
        void deleteStoredImage(image.storagePath)
          .then(() =>
            prisma.outboxEvent.update({
              where: { id: outboxEventId },
              data: { status: "PROCESSED", processedAt: new Date() },
            })
          )
          .catch(() => {
            // Leave outboxEventId in PENDING for worker/sweeper retry
          });
      }

      sendSuccess(req, res, {
        deleted: true,
        deletedImageId: image.id,
        images: remainingImages,
        storageCleanupPending: shouldDeleteStorage,
      });
    } catch (err) {
      next(err);
    }
  }
);
