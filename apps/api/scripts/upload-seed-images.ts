import fs from "node:fs/promises";
import path from "node:path";
import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { PrismaClient } from "@prisma/client";

dotenv.config();

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_STORAGE_BUCKET ?? "catalog-images";

  if (!url || !key) {
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
  }

  const supabase = createClient(url, key);
  const prisma = new PrismaClient();

  try {
    const images = await prisma.productImage.findMany();
    let uploaded = 0;

    for (const img of images) {
      const localPath = path.resolve(process.cwd(), "uploads", img.storagePath);
      const buf = await fs.readFile(localPath).catch(() => null);
      if (!buf) continue;

      const { error } = await supabase.storage.from(bucket).upload(img.storagePath, buf, {
        contentType: img.mimeType,
        upsert: true,
      });
      if (error) {
        console.warn(`Failed to upload ${img.storagePath}:`, error.message);
        continue;
      }
      const { data } = supabase.storage.from(bucket).getPublicUrl(img.storagePath);
      await prisma.productImage.update({
        where: { id: img.id },
        data: { publicUrl: data.publicUrl },
      });
      uploaded += 1;
    }

    console.log(`Uploaded ${uploaded} product images to Supabase Storage bucket '${bucket}'.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
