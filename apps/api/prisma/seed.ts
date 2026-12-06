import fs from "node:fs/promises";
import path from "node:path";
import bcrypt from "bcryptjs";
import sharp from "sharp";
import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";

dotenv.config();

const prisma = new PrismaClient();

async function ensureProductImageAsset(
  sellerId: string,
  productId: string,
  title: string,
  accentHex: string
): Promise<{ storagePath: string; publicUrl: string; sizeBytes: number }> {
  const filename = `${productId}-cover.webp`;
  const storagePath = `sellers/${sellerId}/products/${productId}/${filename}`;
  const fullPath = path.resolve(process.cwd(), "uploads", storagePath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });

  const safeTitle = title.replace(/[<>&"']/g, "").slice(0, 32);
  const svg = `<svg width="800" height="600" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#f8fafc"/>
        <stop offset="100%" stop-color="${accentHex}22"/>
      </linearGradient>
    </defs>
    <rect width="800" height="600" fill="url(#g)"/>
    <circle cx="400" cy="250" r="110" fill="${accentHex}33"/>
    <rect x="330" y="180" width="140" height="140" rx="28" fill="${accentHex}"/>
    <text x="400" y="430" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#0f172a" text-anchor="middle">${safeTitle}</text>
    <text x="400" y="470" font-family="Arial, sans-serif" font-size="16" fill="#475569" text-anchor="middle">MarketSphere Verified Catalog</text>
  </svg>`;

  const buf = await sharp(Buffer.from(svg)).webp({ quality: 82 }).toBuffer();
  await fs.writeFile(fullPath, buf);

  return {
    storagePath,
    publicUrl: `/uploads/${storagePath}`,
    sizeBytes: buf.length,
  };
}

async function main() {
  const seedPassword = process.env.SEED_PASSWORD;
  if (!seedPassword || seedPassword.length < 6) {
    throw new Error(
      "SEED_PASSWORD environment variable is required (set it in apps/api/.env before running seed)."
    );
  }

  const passwordHash = await bcrypt.hash(seedPassword, 10);

  // 1. Commission Settings
  const existingSetting = await prisma.commissionSetting.findFirst();
  if (!existingSetting) {
    await prisma.commissionSetting.create({
      data: { defaultBps: 1000, returnWindowDays: 7, reservationMinutes: 15 },
    });
  }

  // 2. Demo Users
  const demoUsers = [
    { email: "admin@marketsphere.test", fullName: "Aarav Mehta", role: "MARKETPLACE_ADMIN" as const },
    { email: "rahul@marketsphere.test", fullName: "Rahul Sharma", role: "CUSTOMER" as const },
    { email: "priya@marketsphere.test", fullName: "Priya Nair", role: "CUSTOMER" as const },
    { email: "amit@marketsphere.test", fullName: "Amit Verma", role: "SELLER" as const },
    { email: "neha@marketsphere.test", fullName: "Neha Kapoor", role: "SELLER" as const },
    { email: "rohit@marketsphere.test", fullName: "Rohit Kulkarni", role: "SELLER" as const },
    { email: "warehouse@marketsphere.test", fullName: "Vikram Singh", role: "WAREHOUSE_OPERATOR" as const },
    { email: "support@marketsphere.test", fullName: "Ananya Iyer", role: "SUPPORT_AGENT" as const },
  ];

  const userMap = new Map<string, string>();
  for (const u of demoUsers) {
    const record = await prisma.user.upsert({
      where: { email: u.email },
      create: {
        email: u.email,
        passwordHash,
        fullName: u.fullName,
        phone: "+91 9876543210",
        role: u.role,
        isActive: true,
      },
      update: {},
    });
    userMap.set(u.email, record.id);
  }

  // Customer address for Rahul & Priya
  for (const email of ["rahul@marketsphere.test", "priya@marketsphere.test"]) {
    const uid = userMap.get(email)!;
    const addrCount = await prisma.address.count({ where: { userId: uid } });
    if (addrCount === 0) {
      await prisma.address.create({
        data: {
          userId: uid,
          fullName: email.startsWith("rahul") ? "Rahul Sharma" : "Priya Nair",
          phone: "+91 9876500001",
          line1: "42 Indiranagar 100ft Road",
          city: "Bengaluru",
          state: "Karnataka",
          postalCode: "560038",
          country: "India",
          isDefault: true,
        },
      });
    }
  }

  // 3. Three Approved Sellers
  const sellerConfigs = [
    {
      email: "amit@marketsphere.test",
      storeName: "TechCraft India",
      slug: "techcraft-india",
      description: "Precision workspace electronics, mechanical keyboards, and USB-C accessories.",
      businessAddress: "Electronic City Phase 1, Bengaluru, Karnataka",
    },
    {
      email: "neha@marketsphere.test",
      storeName: "Aura Living",
      slug: "aura-living",
      description: "Thoughtfully crafted homeware, ceramics, and everyday kitchen essentials.",
      businessAddress: "Bandra West, Mumbai, Maharashtra",
    },
    {
      email: "rohit@marketsphere.test",
      storeName: "UrbanThread Apparel",
      slug: "urbanthread-apparel",
      description: "Breathable organic cotton apparel, travel packs, and everyday footwear.",
      businessAddress: "Cyber Hub, Gurugram, Haryana",
    },
  ];

  const sellerMap = new Map<string, string>();
  for (const sc of sellerConfigs) {
    const uid = userMap.get(sc.email)!;
    const seller = await prisma.seller.upsert({
      where: { userId: uid },
      create: {
        userId: uid,
        storeName: sc.storeName,
        slug: sc.slug,
        description: sc.description,
        contactEmail: sc.email,
        contactPhone: "+91 9876501000",
        businessAddress: sc.businessAddress,
        status: "APPROVED",
      },
      update: {},
    });
    sellerMap.set(sc.slug, seller.id);
  }

  // 4. Two Warehouses + Operator Assignment
  const whBlr = await prisma.warehouse.upsert({
    where: { code: "WH-BLR" },
    create: {
      code: "WH-BLR",
      name: "Bengaluru Fulfillment Hub",
      city: "Bengaluru",
      state: "Karnataka",
      address: "Plot 14, Peenya Industrial Area, Bengaluru",
    },
    update: {},
  });
  const whDel = await prisma.warehouse.upsert({
    where: { code: "WH-DEL" },
    create: {
      code: "WH-DEL",
      name: "Delhi NCR Distribution Center",
      city: "Gurugram",
      state: "Haryana",
      address: "Sector 18 Logistics Park, Gurugram",
    },
    update: {},
  });

  const whOpId = userMap.get("warehouse@marketsphere.test")!;
  for (const wh of [whBlr, whDel]) {
    await prisma.warehouseOperatorAssignment.upsert({
      where: { warehouseId_userId: { warehouseId: wh.id, userId: whOpId } },
      create: { warehouseId: wh.id, userId: whOpId },
      update: {},
    });
  }

  // 5. Eight Categories
  const categoryDefs = [
    { name: "Audio & Headphones", slug: "audio-headphones", color: "#4f46e5" },
    { name: "Workspace & Peripherals", slug: "workspace-peripherals", color: "#0284c7" },
    { name: "Smart Home", slug: "smart-home", color: "#0d9488" },
    { name: "Kitchen & Dining", slug: "kitchen-dining", color: "#d97706" },
    { name: "Home Decor", slug: "home-decor", color: "#e11d48" },
    { name: "Men's Apparel", slug: "mens-apparel", color: "#334155" },
    { name: "Women's Apparel", slug: "womens-apparel", color: "#9333ea" },
    { name: "Bags & Travel", slug: "bags-travel", color: "#059669" },
  ];

  const catMap = new Map<string, string>();
  for (let i = 0; i < categoryDefs.length; i++) {
    const c = categoryDefs[i]!;
    const cat = await prisma.category.upsert({
      where: { slug: c.slug },
      create: { name: c.name, slug: c.slug, sortOrder: i + 1, isActive: true },
      update: {},
    });
    catMap.set(c.slug, cat.id);
  }

  // 6. 32 Realistic Products (4 per category) with variants, SKUs, stock levels (in-stock, low-stock, out-of-stock)
  const productsSeed: {
    name: string;
    slug: string;
    cat: string;
    seller: string;
    pricePaise: number;
    compareAtPaise?: number;
    stockBlr: number;
    stockDel: number;
  }[] = [
    { name: "AeroPulse ANC Wireless Headphones", slug: "aeropulse-anc-headphones", cat: "audio-headphones", seller: "techcraft-india", pricePaise: 549900, compareAtPaise: 699900, stockBlr: 25, stockDel: 15 },
    { name: "StudioBuds Pro TWS Earbuds", slug: "studiobuds-pro-tws", cat: "audio-headphones", seller: "techcraft-india", pricePaise: 299900, stockBlr: 30, stockDel: 20 },
    { name: "BoomBar Mini Bluetooth Speaker", slug: "boombar-mini-speaker", cat: "audio-headphones", seller: "techcraft-india", pricePaise: 199900, stockBlr: 3, stockDel: 0 }, // low stock
    { name: "ClearVoice USB Condenser Mic", slug: "clearvoice-usb-mic", cat: "audio-headphones", seller: "techcraft-india", pricePaise: 349900, stockBlr: 0, stockDel: 0 }, // out of stock

    { name: "KeyFlow 75% Mechanical Keyboard", slug: "keyflow-75-keyboard", cat: "workspace-peripherals", seller: "techcraft-india", pricePaise: 499900, compareAtPaise: 599900, stockBlr: 18, stockDel: 12 },
    { name: "ErgoGlide Wireless Vertical Mouse", slug: "ergoglide-vertical-mouse", cat: "workspace-peripherals", seller: "techcraft-india", pricePaise: 179900, stockBlr: 40, stockDel: 10 },
    { name: "VoltDock 8-in-1 USB-C Hub", slug: "voltdock-usbc-hub", cat: "workspace-peripherals", seller: "techcraft-india", pricePaise: 249900, stockBlr: 22, stockDel: 8 },
    { name: "DeskRise Aluminum Laptop Stand", slug: "deskrise-laptop-stand", cat: "workspace-peripherals", seller: "techcraft-india", pricePaise: 149900, stockBlr: 35, stockDel: 15 },

    { name: "LumiSense Smart LED Desk Lamp", slug: "lumisense-smart-lamp", cat: "smart-home", seller: "techcraft-india", pricePaise: 219900, stockBlr: 16, stockDel: 9 },
    { name: "WattGuard Smart Wi-Fi Plug (2-Pack)", slug: "wattguard-smart-plug", cat: "smart-home", seller: "techcraft-india", pricePaise: 129900, stockBlr: 50, stockDel: 30 },
    { name: "PureAir Compact HEPA Purifier", slug: "pureair-hepa-purifier", cat: "smart-home", seller: "aura-living", pricePaise: 649900, compareAtPaise: 799900, stockBlr: 10, stockDel: 6 },
    { name: "AromaMist Ultrasonic Diffuser", slug: "aromamist-diffuser", cat: "smart-home", seller: "aura-living", pricePaise: 169900, stockBlr: 2, stockDel: 1 }, // low stock

    { name: "Artisan Stoneware Mug Set (4 pcs)", slug: "artisan-stoneware-mugs", cat: "kitchen-dining", seller: "aura-living", pricePaise: 119900, stockBlr: 30, stockDel: 20 },
    { name: "CastIron Pre-Seasoned Skillet 26cm", slug: "castiron-skillet-26cm", cat: "kitchen-dining", seller: "aura-living", pricePaise: 189900, stockBlr: 14, stockDel: 10 },
    { name: "BrewMaster French Press 600ml", slug: "brewmaster-french-press", cat: "kitchen-dining", seller: "aura-living", pricePaise: 139900, stockBlr: 25, stockDel: 12 },
    { name: "BambooPrep Chopping Board Trio", slug: "bambooprep-board-trio", cat: "kitchen-dining", seller: "aura-living", pricePaise: 89900, stockBlr: 45, stockDel: 25 },

    { name: "Nordic Ceramic Vase — Matte Sand", slug: "nordic-ceramic-vase", cat: "home-decor", seller: "aura-living", pricePaise: 99900, stockBlr: 20, stockDel: 10 },
    { name: "Handwoven Cotton Throw Blanket", slug: "handwoven-cotton-throw", cat: "home-decor", seller: "aura-living", pricePaise: 159900, stockBlr: 18, stockDel: 14 },
    { name: "Minimalist Brass Table Clock", slug: "minimalist-brass-clock", cat: "home-decor", seller: "aura-living", pricePaise: 229900, stockBlr: 0, stockDel: 0 }, // out of stock
    { name: "Botanical Soy Candle Gift Box", slug: "botanical-soy-candles", cat: "home-decor", seller: "aura-living", pricePaise: 79900, stockBlr: 32, stockDel: 18 },

    { name: "Supima Crewneck Tee — Navy", slug: "supima-crewneck-tee-navy", cat: "mens-apparel", seller: "urbanthread-apparel", pricePaise: 79900, stockBlr: 60, stockDel: 40 },
    { name: "LinenBlend Mandarin Collar Shirt", slug: "linenblend-mandarin-shirt", cat: "mens-apparel", seller: "urbanthread-apparel", pricePaise: 169900, compareAtPaise: 219900, stockBlr: 24, stockDel: 16 },
    { name: "FlexWeave Chino Trousers", slug: "flexweave-chino-trousers", cat: "mens-apparel", seller: "urbanthread-apparel", pricePaise: 199900, stockBlr: 20, stockDel: 15 },
    { name: "MerinoLight Zip Hoodie", slug: "merinolight-zip-hoodie", cat: "mens-apparel", seller: "urbanthread-apparel", pricePaise: 249900, stockBlr: 4, stockDel: 0 }, // low stock

    { name: "Organic Cotton Midi Wrap Dress", slug: "organic-midi-wrap-dress", cat: "womens-apparel", seller: "urbanthread-apparel", pricePaise: 219900, stockBlr: 22, stockDel: 14 },
    { name: "BreezeLinen Wide-Leg Trousers", slug: "breezelinen-trousers", cat: "womens-apparel", seller: "urbanthread-apparel", pricePaise: 179900, stockBlr: 28, stockDel: 12 },
    { name: "SoftKnit Everyday Cardigan", slug: "softknit-cardigan", cat: "womens-apparel", seller: "urbanthread-apparel", pricePaise: 189900, stockBlr: 15, stockDel: 10 },
    { name: "ActiveFlow Seamless Yoga Set", slug: "activeflow-yoga-set", cat: "womens-apparel", seller: "urbanthread-apparel", pricePaise: 159900, stockBlr: 30, stockDel: 15 },

    { name: "Nomad 28L Anti-Theft Laptop Backpack", slug: "nomad-28l-backpack", cat: "bags-travel", seller: "urbanthread-apparel", pricePaise: 279900, compareAtPaise: 349900, stockBlr: 25, stockDel: 15 },
    { name: "Weekender Canvas Duffle Bag", slug: "weekender-canvas-duffle", cat: "bags-travel", seller: "urbanthread-apparel", pricePaise: 239900, stockBlr: 16, stockDel: 8 },
    { name: "CompactTech Cable Organizer Pouch", slug: "compacttech-cable-pouch", cat: "bags-travel", seller: "techcraft-india", pricePaise: 69900, stockBlr: 45, stockDel: 25 },
    { name: "Insulated Steel Travel Flask 750ml", slug: "insulated-travel-flask", cat: "bags-travel", seller: "aura-living", pricePaise: 89900, stockBlr: 35, stockDel: 20 },
  ];

  const createdVariants: { id: string; productId: string; sellerId: string; pricePaise: number; name: string; sku: string }[] = [];

  for (let idx = 0; idx < productsSeed.length; idx++) {
    const p = productsSeed[idx]!;
    const sellerId = sellerMap.get(p.seller)!;
    const categoryId = catMap.get(p.cat)!;
    const accent = categoryDefs.find((c) => c.slug === p.cat)?.color ?? "#4f46e5";

    let product = await prisma.product.findUnique({ where: { slug: p.slug } });
    if (!product) {
      const skuBase = `MS-${String(idx + 1).padStart(3, "0")}`;
      product = await prisma.product.create({
        data: {
          sellerId,
          categoryId,
          name: p.name,
          slug: p.slug,
          description: `${p.name} — crafted with quality materials and backed by MarketSphere's 7-day return policy.`,
          status: "ACTIVE",
          variants: {
            create: [
              {
                sku: `${skuBase}-STD`,
                title: "Standard",
                pricePaise: p.pricePaise,
                compareAtPaise: p.compareAtPaise ?? null,
              },
            ],
          },
        },
      });

      const img = await ensureProductImageAsset(sellerId, product.id, p.name, accent);
      await prisma.productImage.create({
        data: {
          productId: product.id,
          storagePath: img.storagePath,
          publicUrl: img.publicUrl,
          altText: p.name,
          sortOrder: 0,
          isCover: true,
          mimeType: "image/webp",
          sizeBytes: img.sizeBytes,
          width: 800,
          height: 600,
        },
      });
    }

    const variant = await prisma.productVariant.findFirstOrThrow({
      where: { productId: product.id },
    });
    createdVariants.push({
      id: variant.id,
      productId: product.id,
      sellerId,
      pricePaise: variant.pricePaise,
      name: product.name,
      sku: variant.sku,
    });

    // Seed warehouse balances idempotently
    for (const [wh, qty] of [
      [whBlr, p.stockBlr],
      [whDel, p.stockDel],
    ] as const) {
      await prisma.inventoryBalance.upsert({
        where: { variantId_warehouseId: { variantId: variant.id, warehouseId: wh.id } },
        create: {
          variantId: variant.id,
          warehouseId: wh.id,
          sellerId,
          onHandQty: qty,
        },
        update: {},
      });
    }
  }

  // 7. Sample Active & Expired Coupons
  await prisma.promotion.upsert({
    where: { code: "WELCOME10" },
    create: {
      code: "WELCOME10",
      name: "10% Off First Order",
      description: "Save 10% up to ₹500 on orders above ₹999",
      type: "PERCENTAGE",
      value: 1000,
      minOrderPaise: 99900,
      maxDiscountPaise: 50000,
      startsAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
      expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
      totalUsageLimit: 500,
      perUserLimit: 2,
      isActive: true,
    },
    update: {},
  });

  await prisma.promotion.upsert({
    where: { code: "EXPIRED50" },
    create: {
      code: "EXPIRED50",
      name: "Expired Promo",
      type: "PERCENTAGE",
      value: 5000,
      minOrderPaise: 0,
      startsAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
      expiresAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
      isActive: true,
    },
    update: {},
  });

  // 8. Historical Delivered Order + Verified Review (idempotent)
  const rahulId = userMap.get("rahul@marketsphere.test")!;
  const existingOrder = await prisma.order.findUnique({ where: { orderNumber: "MS-SEED-1001" } });
  if (!existingOrder && createdVariants[0]) {
    const v = createdVariants[0];
    const deliveredAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const order = await prisma.order.create({
      data: {
        orderNumber: "MS-SEED-1001",
        customerId: rahulId,
        status: "DELIVERED",
        paymentStatus: "SUCCEEDED",
        subtotalPaise: v.pricePaise,
        totalPaise: v.pricePaise,
        confirmedAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000),
        deliveredAt,
        shippingAddressSnapshot: {
          fullName: "Rahul Sharma",
          phone: "+91 9876500001",
          line1: "42 Indiranagar 100ft Road",
          city: "Bengaluru",
          state: "Karnataka",
          postalCode: "560038",
          country: "India",
        },
        sellerGroups: {
          create: {
            sellerId: v.sellerId,
            status: "DELIVERED",
            subtotalPaise: v.pricePaise,
            totalPaise: v.pricePaise,
            commissionBps: 1000,
          },
        },
      },
      include: { sellerGroups: true },
    });

    const groupId = order.sellerGroups[0]!.id;
    const orderItem = await prisma.orderItem.create({
      data: {
        orderId: order.id,
        sellerOrderGroupId: groupId,
        variantId: v.id,
        productId: v.productId,
        productNameSnapshot: v.name,
        variantTitleSnapshot: "Standard",
        skuSnapshot: v.sku,
        unitPricePaise: v.pricePaise,
        quantity: 1,
        shippedQuantity: 1,
        deliveredQuantity: 1,
        lineTotalPaise: v.pricePaise,
        commissionBps: 1000,
      },
    });

    await prisma.paymentAttempt.create({
      data: {
        orderId: order.id,
        provider: "local_simulator",
        providerSessionId: "seed_sess_1001",
        providerPaymentId: "seed_pay_1001",
        amountPaise: v.pricePaise,
        status: "SUCCEEDED",
        idempotencyKey: "seed-pay-1001",
      },
    });

    const commissionPaise = Math.floor((v.pricePaise * 1000 + 5000) / 10000);
    await prisma.commissionEntry.create({
      data: {
        sellerId: v.sellerId,
        sellerOrderGroupId: groupId,
        grossPaise: v.pricePaise,
        discountPaise: 0,
        commissionBps: 1000,
        commissionPaise,
        netProceedsPaise: v.pricePaise - commissionPaise,
        eligibleForPayoutAt: new Date(),
      },
    });

    await prisma.review.create({
      data: {
        productId: v.productId,
        orderItemId: orderItem.id,
        customerId: rahulId,
        rating: 5,
        title: "Excellent build quality",
        comment: "Sound isolation and battery life are great for daily work calls.",
        status: "APPROVED",
      },
    });

    await prisma.product.update({
      where: { id: v.productId },
      data: { avgRating: 5, reviewCount: 1 },
    });
  }

  console.log("MarketSphere seed completed successfully (32 products, 8 categories, 8 demo accounts).");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
