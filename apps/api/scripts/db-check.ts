import dotenv from "dotenv";
import { createPrismaClient, buildVerifiedDatabaseUrl } from "../src/lib/prisma.js";

dotenv.config();

async function main() {
  const verified = buildVerifiedDatabaseUrl();
  const usesStrictTls =
    Boolean(verified?.includes("sslmode=verify-full")) &&
    Boolean(verified?.includes("sslrootcert="));

  const prisma = createPrismaClient();
  try {
    await prisma.$queryRaw`SELECT 1`;
    const [
      users,
      sellers,
      warehouses,
      categories,
      products,
      variants,
      images,
      balances,
      promotions,
      orders,
      reviews,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.seller.count(),
      prisma.warehouse.count(),
      prisma.category.count(),
      prisma.product.count(),
      prisma.productVariant.count(),
      prisma.productImage.count(),
      prisma.inventoryBalance.count(),
      prisma.promotion.count(),
      prisma.order.count(),
      prisma.review.count(),
    ]);

    const imgs = await prisma.productImage.findMany({ select: { publicUrl: true } });
    const supabaseImgs = imgs.filter((i) => i.publicUrl.includes("supabase.co"));
    const statuses = await Promise.all(
      supabaseImgs.map((i) => fetch(i.publicUrl, { method: "HEAD" }).then((r) => r.status).catch(() => 0))
    );
    const httpOk = statuses.filter((s) => s === 200).length;

    console.log(`Database connectivity check passed (strictTLS=${usesStrictTls}).`);
    console.log(
      "Record counts:",
      JSON.stringify({
        users,
        sellers,
        warehouses,
        categories,
        products,
        variants,
        images,
        supabaseImagesHttp200: `${httpOk}/${supabaseImgs.length}`,
        balances,
        promotions,
        orders,
        reviews,
      })
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Database connectivity check failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
