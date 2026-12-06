import crypto from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRoles } from "../../middleware/auth.js";
import { sendSuccess } from "../../lib/response.js";
import { callPythonEngine } from "../../lib/pythonClient.js";
import { invalidateCachePrefix } from "../../lib/redis.js";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors.js";
import { assertApprovedSeller } from "../sellers/sellers.routes.js";

export const importsRouter = Router();

const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
});

interface NormalizedImportRow {
  rowNumber: number;
  action: "CREATE_PRODUCT" | "UPDATE_PRICE";
  productName: string;
  categorySlug: string;
  description: string;
  sku: string;
  variantTitle: string;
  size: string | null;
  color: string | null;
  pricePaise: number;
  compareAtPaise: number | null;
}

interface PythonCsvParseResponse {
  totalRows: number;
  validRows: number;
  errorRows: number;
  normalizedRows: NormalizedImportRow[];
  errors: { rowNumber: number; sku: string; message: string }[];
  errorReportCsv: string;
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

// Download CSV template
importsRouter.get("/template", requireAuth, requireRoles("SELLER"), (_req, res) => {
  const template = [
    "action,product_name,category_slug,description,sku,variant_title,size,color,price_inr,compare_at_inr",
    "CREATE_PRODUCT,Studio Mechanical Keycaps,workspace-peripherals,PBT double-shot keycap set for 75% keyboards,MS-KEYCAP-01,Standard,,Obsidian,1499.00,1999.00",
    "UPDATE_PRICE,,,,MS-001-STD,Standard,,,5299.00,",
  ].join("\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="marketsphere-bulk-import-template.csv"');
  res.send(template);
});

// List seller's bulk import jobs
importsRouter.get("/", requireAuth, requireRoles("SELLER"), async (req, res, next) => {
  try {
    const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
    if (!seller) throw new ForbiddenError();

    const jobs = await prisma.bulkImportJob.findMany({
      where: { sellerId: seller.id },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true,
        filename: true,
        status: true,
        totalRows: true,
        validRows: true,
        errorRows: true,
        createdProducts: true,
        updatedVariants: true,
        createdAt: true,
      },
    });
    sendSuccess(req, res, { jobs });
  } catch (err) {
    next(err);
  }
});

// Upload & preview CSV via Python parser/validator
importsRouter.post(
  "/preview",
  requireAuth,
  requireRoles("SELLER"),
  csvUpload.single("file"),
  async (req, res, next) => {
    try {
      const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
      if (!seller) throw new ForbiddenError();
      assertApprovedSeller(seller.status);

      if (!req.file) {
        throw new BadRequestError("Please upload a CSV file.", "MISSING_FILE");
      }

      const csvContent = req.file.buffer.toString("utf8");
      const [categories, existingVariants] = await Promise.all([
        prisma.category.findMany({ where: { isActive: true }, select: { slug: true } }),
        prisma.productVariant.findMany({ select: { sku: true } }),
      ]);

      const parsed = await callPythonEngine<PythonCsvParseResponse>("/v1/imports/parse-csv", {
        csvContent,
        allowedCategories: categories.map((c) => c.slug),
        existingSkus: existingVariants.map((v) => v.sku),
      });

      const job = await prisma.bulkImportJob.create({
        data: {
          sellerId: seller.id,
          actorId: req.user!.id,
          filename: req.file.originalname,
          status: "PREVIEW",
          totalRows: parsed.totalRows,
          validRows: parsed.validRows,
          errorRows: parsed.errorRows,
          normalizedRows: parsed.normalizedRows as unknown as Prisma.InputJsonValue,
          errorsJson: parsed.errors as unknown as Prisma.InputJsonValue,
          errorReportCsv: parsed.errorReportCsv,
        },
      });

      sendSuccess(
        req,
        res,
        {
          job: {
            id: job.id,
            filename: job.filename,
            status: job.status,
            totalRows: job.totalRows,
            validRows: job.validRows,
            errorRows: job.errorRows,
            normalizedRows: parsed.normalizedRows,
            errors: parsed.errors,
          },
        },
        201
      );
    } catch (err) {
      next(err);
    }
  }
);

// Confirm and apply validated rows in Prisma (enforcing seller ownership)
importsRouter.post("/:jobId/confirm", requireAuth, requireRoles("SELLER"), async (req, res, next) => {
  try {
    const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
    if (!seller) throw new ForbiddenError();
    assertApprovedSeller(seller.status);

    const job = await prisma.bulkImportJob.findUnique({ where: { id: String(req.params.jobId) } });
    if (!job || job.sellerId !== seller.id) throw new NotFoundError("Import job not found.");
    if (job.status !== "PREVIEW") {
      throw new ConflictError("This import job has already been processed.");
    }

    const rows = (job.normalizedRows as unknown as NormalizedImportRow[] | null) ?? [];
    if (rows.length === 0) {
      throw new BadRequestError("No valid rows are available to import.");
    }

    const categories = await prisma.category.findMany({ select: { id: true, slug: true } });
    const catBySlug = new Map(categories.map((c) => [c.slug.toLowerCase(), c.id]));

    let createdProducts = 0;
    let updatedVariants = 0;

    await prisma.$transaction(async (tx) => {
      for (const row of rows) {
        if (row.action === "CREATE_PRODUCT") {
          const categoryId = catBySlug.get(row.categorySlug.toLowerCase());
          if (!categoryId) continue;
          const slug = `${slugify(row.productName) || "product"}-${crypto.randomBytes(3).toString("hex")}`;
          await tx.product.create({
            data: {
              sellerId: seller.id,
              categoryId,
              name: row.productName,
              slug,
              description: row.description,
              status: "DRAFT",
              variants: {
                create: {
                  sku: row.sku,
                  title: row.variantTitle,
                  size: row.size,
                  color: row.color,
                  pricePaise: row.pricePaise,
                  compareAtPaise: row.compareAtPaise,
                },
              },
            },
          });
          createdProducts += 1;
        } else if (row.action === "UPDATE_PRICE") {
          const variant = await tx.productVariant.findUnique({
            where: { sku: row.sku },
            include: { product: true },
          });
          if (!variant || variant.product.sellerId !== seller.id) {
            throw new ForbiddenError(`You do not own SKU ${row.sku}.`);
          }
          await tx.productVariant.update({
            where: { id: variant.id },
            data: {
              pricePaise: row.pricePaise,
              ...(row.compareAtPaise !== null ? { compareAtPaise: row.compareAtPaise } : {}),
            },
          });
          updatedVariants += 1;
        }
      }

      await tx.bulkImportJob.update({
        where: { id: job.id },
        data: {
          status: "COMPLETED",
          createdProducts,
          updatedVariants,
        },
      });
    });

    await invalidateCachePrefix("catalog:");
    sendSuccess(req, res, { jobId: job.id, status: "COMPLETED", createdProducts, updatedVariants });
  } catch (err) {
    next(err);
  }
});

// Download sanitized error report CSV
importsRouter.get("/:jobId/errors.csv", requireAuth, requireRoles("SELLER"), async (req, res, next) => {
  try {
    const seller = await prisma.seller.findUnique({ where: { userId: req.user!.id } });
    if (!seller) throw new ForbiddenError();

    const job = await prisma.bulkImportJob.findUnique({ where: { id: String(req.params.jobId) } });
    if (!job || job.sellerId !== seller.id) throw new NotFoundError("Import job not found.");

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="import-errors-${job.id}.csv"`);
    res.send(job.errorReportCsv ?? "row_number,sku,error\n");
  } catch (err) {
    next(err);
  }
});
