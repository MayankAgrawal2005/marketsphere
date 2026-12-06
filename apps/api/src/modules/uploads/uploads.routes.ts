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

// Delete product image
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
        throw new ForbiddenError();
      }

      const image = await prisma.productImage.findUnique({
        where: { id: String(req.params.imageId) },
      });
      if (!image || image.productId !== product.id) {
        throw new NotFoundError("Image not found.");
      }

      await prisma.productImage.delete({ where: { id: image.id } });
      await deleteStoredImage(image.storagePath);

      if (image.isCover) {
        const nextFirst = await prisma.productImage.findFirst({
          where: { productId: product.id },
          orderBy: { sortOrder: "asc" },
        });
        if (nextFirst) {
          await prisma.productImage.update({
            where: { id: nextFirst.id },
            data: { isCover: true },
          });
        }
      }

      await invalidateCachePrefix("catalog:");
      sendSuccess(req, res, { deleted: true });
    } catch (err) {
      next(err);
    }
  }
);
