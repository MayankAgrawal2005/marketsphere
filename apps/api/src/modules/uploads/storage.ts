import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import { getEnv } from "../../config/env.js";
import { BadRequestError } from "../../lib/errors.js";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export interface StoredImageResult {
  storagePath: string;
  publicUrl: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  sizeBytes: number;
  width: number;
  height: number;
}

function detectImageTypeFromMagicBytes(buf: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export async function processAndValidateImage(
  buffer: Buffer,
  declaredMimeType: string,
  originalName: string
): Promise<{
  outputBuffer: Buffer;
  mimeType: "image/webp" | "image/jpeg" | "image/png";
  ext: string;
  width: number;
  height: number;
}> {
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
    throw new BadRequestError("Image must be between 1 byte and 5 MB.", "INVALID_IMAGE_SIZE");
  }

  const ext = path.extname(originalName).toLowerCase();
  if (![".jpg", ".jpeg", ".png", ".webp"].includes(ext)) {
    throw new BadRequestError("Only JPEG, PNG, and WebP images are supported.", "INVALID_IMAGE_EXTENSION");
  }

  if (!ALLOWED_MIME_TYPES.has(declaredMimeType)) {
    throw new BadRequestError("Unsupported image MIME type.", "INVALID_IMAGE_MIME");
  }

  const detected = detectImageTypeFromMagicBytes(buffer);
  if (!detected) {
    throw new BadRequestError("Uploaded file is not a valid JPEG, PNG, or WebP image.", "INVALID_IMAGE_CONTENT");
  }

  const metadata = await sharp(buffer).metadata();
  if (!metadata.width || !metadata.height || metadata.width < 100 || metadata.height < 100) {
    throw new BadRequestError("Image dimensions must be at least 100x100 pixels.", "IMAGE_TOO_SMALL");
  }

  if (metadata.width > 6000 || metadata.height > 6000) {
    throw new BadRequestError("Image dimensions must not exceed 6000x6000 pixels.", "IMAGE_TOO_LARGE");
  }

  // Strip EXIF/metadata and normalize to optimized WebP (max 1400px)
  const pipeline = sharp(buffer)
    .rotate()
    .resize({ width: 1400, height: 1400, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 84 });

  const { data: outputBuffer, info } = await pipeline.toBuffer({ resolveWithObject: true });

  return {
    outputBuffer,
    mimeType: "image/webp",
    ext: "webp",
    width: info.width,
    height: info.height,
  };
}

export async function uploadProductImageBuffer(
  sellerId: string,
  productId: string,
  buffer: Buffer,
  declaredMimeType: string,
  originalName: string
): Promise<StoredImageResult> {
  const processed = await processAndValidateImage(buffer, declaredMimeType, originalName);
  const env = getEnv();
  const filename = `${crypto.randomUUID()}.${processed.ext}`;
  const storagePath = `sellers/${sellerId}/products/${productId}/${filename}`;

  if (env.STORAGE_PROVIDER === "supabase" || env.NODE_ENV === "production") {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
      throw new BadRequestError(
        "Supabase Storage is not configured for persistent product image uploads.",
        "STORAGE_NOT_CONFIGURED"
      );
    }

    const bucket = env.SUPABASE_STORAGE_BUCKET || "catalog-images";
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
    const { error } = await supabase.storage
      .from(bucket)
      .upload(storagePath, processed.outputBuffer, {
        contentType: processed.mimeType,
        upsert: false,
      });

    if (error) {
      throw new BadRequestError(`Image upload failed: ${error.message}`, "STORAGE_UPLOAD_FAILED");
    }

    // Verify uploaded object exists in Supabase Storage before returning success
    const folder = path.posix.dirname(storagePath);
    const { data: listed, error: listErr } = await supabase.storage
      .from(bucket)
      .list(folder, { search: filename, limit: 5 });

    if (listErr || !(listed ?? []).some((obj) => obj.name === filename)) {
      throw new BadRequestError(
        "Uploaded image could not be verified in Supabase Storage.",
        "STORAGE_VERIFY_FAILED"
      );
    }

    const { data: publicData } = supabase.storage.from(bucket).getPublicUrl(storagePath);
    if (!publicData?.publicUrl || publicData.publicUrl.includes("localhost")) {
      throw new BadRequestError("Invalid public image URL generated.", "STORAGE_URL_INVALID");
    }

    return {
      storagePath,
      publicUrl: publicData.publicUrl,
      mimeType: processed.mimeType,
      sizeBytes: processed.outputBuffer.length,
      width: processed.width,
      height: processed.height,
    };
  }

  // Local storage fallback only for non-production local/test environments when STORAGE_PROVIDER=local
  const uploadRoot = path.resolve(process.cwd(), "uploads");
  const fullPath = path.join(uploadRoot, storagePath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, processed.outputBuffer);

  return {
    storagePath,
    publicUrl: `/uploads/${storagePath}`,
    mimeType: processed.mimeType,
    sizeBytes: processed.outputBuffer.length,
    width: processed.width,
    height: processed.height,
  };
}

export async function deleteStoredImage(storagePath: string): Promise<void> {
  if (!storagePath) return;
  const env = getEnv();
  if (env.STORAGE_PROVIDER === "supabase" || env.NODE_ENV === "production") {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error("Supabase Storage credentials missing during cleanup.");
    }
    const bucket = env.SUPABASE_STORAGE_BUCKET || "catalog-images";
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
    const { error } = await supabase.storage.from(bucket).remove([storagePath]);
    if (error) {
      throw new Error(`Supabase storage delete failed: ${error.message}`);
    }
    return;
  }

  const uploadRoot = path.resolve(process.cwd(), "uploads");
  const fullPath = path.join(uploadRoot, storagePath);
  await fs.unlink(fullPath).catch(() => {});
}
