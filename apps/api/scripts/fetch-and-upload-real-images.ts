import fs from "node:fs/promises";
import path from "node:path";
import dotenv from "dotenv";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import { createPrismaClient } from "../src/lib/prisma.js";

dotenv.config();

const SEARCH_QUERIES: Record<string, string> = {
  "aeropulse-anc-headphones": "over-ear wireless headphones",
  "studiobuds-pro-tws": "earbuds",
  "boombar-mini-speaker": "portable bluetooth speaker",
  "clearvoice-usb-mic": "usb condenser microphone",
  "keyflow-75-keyboard": "computer keyboard",
  "ergoglide-vertical-mouse": "computer mouse",
  "voltdock-usbc-hub": "usb hub",
  "deskrise-laptop-stand": "laptop stand",
  "lumisense-smart-lamp": "desk lamp",
  "wattguard-smart-plug": "power plug socket",
  "pureair-hepa-purifier": "air purifier",
  "aromamist-diffuser": "essential oil diffuser",
  "artisan-stoneware-mugs": "ceramic coffee mug",
  "castiron-skillet-26cm": "cast iron skillet pan",
  "brewmaster-french-press": "french press coffee maker",
  "bambooprep-board-trio": "wooden cutting board kitchen",
  "nordic-ceramic-vase": "ceramic vase",
  "handwoven-cotton-throw": "cotton blanket",
  "minimalist-brass-clock": "table clock",
  "botanical-soy-candles": "jar candle",
  "supima-crewneck-tee-navy": "blue t-shirt",
  "linenblend-mandarin-shirt": "linen shirt",
  "flexweave-chino-trousers": "trousers pants",
  "merinolight-zip-hoodie": "hoodie sweatshirt",
  "organic-midi-wrap-dress": "summer dress",
  "breezelinen-trousers": "linen trousers womens",
  "softknit-cardigan": "knit sweater cardigan",
  "activeflow-yoga-set": "yoga mat",
  "nomad-28l-backpack": "backpack",
  "weekender-canvas-duffle": "duffel bag",
  "compacttech-cable-pouch": "zipper pouch bag",
  "insulated-travel-flask": "stainless steel water bottle",
};

interface WikiPage {
  title?: string;
  imageinfo?: {
    url?: string;
    thumburl?: string;
    mime?: string;
    extmetadata?: {
      LicenseShortName?: { value?: string };
      Artist?: { value?: string };
    };
  }[];
}

async function searchWikimediaImage(query: string, usedUrls: Set<string>) {
  const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
    query
  )}&gsrlimit=8&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=900&format=json`;

  const res = await fetch(apiUrl, {
    headers: { "User-Agent": "MarketSphereEducationalMarketplace/1.0" },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { query?: { pages?: Record<string, WikiPage> } };
  const pages = Object.values(data.query?.pages ?? {});

  for (const page of pages) {
    const info = page.imageinfo?.[0];
    const dlUrl = info?.thumburl || info?.url;
    if (!dlUrl || !info?.mime) continue;
    if (!["image/jpeg", "image/png", "image/webp"].includes(info.mime)) continue;
    if (usedUrls.has(dlUrl)) continue;

    await new Promise((r) => setTimeout(r, 1500));
    const imgRes = await fetch(dlUrl, {
      headers: { "User-Agent": "MarketSphereEducationalMarketplace/1.0" },
    });
    if (!imgRes.ok) continue;
    const arrayBuf = await imgRes.arrayBuffer();
    const buf = Buffer.from(arrayBuf);
    if (buf.length < 3000) continue;

    try {
      const { data: webpBuf, info: sharpInfo } = await sharp(buf)
        .rotate()
        .resize({ width: 900, height: 900, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer({ resolveWithObject: true });

      usedUrls.add(dlUrl);
      return {
        title: page.title ?? "Wikimedia Commons File",
        sourceUrl: (info.url ?? dlUrl).split("?")[0] ?? dlUrl,
        license: info.extmetadata?.LicenseShortName?.value ?? "CC / Wikimedia Commons",
        webpBuf,
        width: sharpInfo.width,
        height: sharpInfo.height,
      };
    } catch {
      continue;
    }
  }
  return null;
}

async function main() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_STORAGE_BUCKET ?? "catalog-images";

  if (!supabaseUrl || !supabaseKey) {
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  // Ensure bucket exists and is public-read
  const { data: buckets } = await supabase.storage.listBuckets();
  const bucketExists = buckets?.some((b) => b.name === bucket);
  if (!bucketExists) {
    await supabase.storage.createBucket(bucket, { public: true });
  }

  const prisma = createPrismaClient();
  const seedAssetsDir = path.resolve(process.cwd(), "seed-assets");
  await fs.mkdir(seedAssetsDir, { recursive: true });

  const usedUrls = new Set<string>();
  const docRows: string[] = [
    "# Seed Product Photography Sources & Licensing",
    "",
    "All product photographs below were fetched from Wikimedia Commons, optimized to WebP (`max 900px`), stored locally in `apps/api/seed-assets/`, and uploaded to Supabase Storage.",
    "",
    "| Product Slug | Product Name | Wikimedia File | License |",
    "|---|---|---|---|",
  ];

  try {
    const products = await prisma.product.findMany({
      include: { images: true },
      orderBy: { name: "asc" },
    });

    let updatedCount = 0;
    for (const p of products) {
      if (p.images[0]?.publicUrl.includes("supabase.co")) {
        updatedCount += 1;
        docRows.push(
          `| \`${p.slug}\` | ${p.name} | Wikimedia Commons (uploaded) | CC / Wikimedia Commons |`
        );
        continue;
      }
      const query = SEARCH_QUERIES[p.slug] ?? p.name;
      const result = await searchWikimediaImage(query, usedUrls);
      if (!result) {
        console.warn(`No image found for ${p.slug} (${query})`);
        continue;
      }

      const localAssetPath = path.join(seedAssetsDir, `${p.slug}.webp`);
      await fs.writeFile(localAssetPath, result.webpBuf);

      const storagePath = `sellers/${p.sellerId}/products/${p.id}/${p.slug}.webp`;
      const { error: uploadErr } = await supabase.storage
        .from(bucket)
        .upload(storagePath, result.webpBuf, {
          contentType: "image/webp",
          upsert: true,
        });

      if (uploadErr) {
        console.warn(`Supabase upload failed for ${p.slug}:`, uploadErr.message);
        continue;
      }

      const { data: publicData } = supabase.storage.from(bucket).getPublicUrl(storagePath);

      if (p.images.length > 0) {
        await prisma.productImage.update({
          where: { id: p.images[0]!.id },
          data: {
            storagePath,
            publicUrl: publicData.publicUrl,
            mimeType: "image/webp",
            sizeBytes: result.webpBuf.length,
            width: result.width,
            height: result.height,
          },
        });
      } else {
        await prisma.productImage.create({
          data: {
            productId: p.id,
            storagePath,
            publicUrl: publicData.publicUrl,
            altText: p.name,
            sortOrder: 0,
            isCover: true,
            mimeType: "image/webp",
            sizeBytes: result.webpBuf.length,
            width: result.width,
            height: result.height,
          },
        });
      }

      docRows.push(
        `| \`${p.slug}\` | ${p.name} | [${result.title}](${result.sourceUrl}) | ${result.license} |`
      );
      updatedCount += 1;
      console.log(`[${updatedCount}/${products.length}] Uploaded ${p.slug}`);
    }

    const docPath = path.resolve(process.cwd(), "../../docs/image-sources.md");
    await fs.writeFile(docPath, docRows.join("\n") + "\n", "utf8");
    console.log(`Completed: ${updatedCount}/${products.length} products updated with real photos.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
