-- CreateEnum
CREATE TYPE "InboundShipmentStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'IN_TRANSIT', 'RECEIVING', 'PARTIALLY_RECEIVED', 'COMPLETED', 'CANCELLED');

-- AlterTable
ALTER TABLE "Product"
ADD COLUMN "brand" TEXT,
ADD COLUMN "specifications" JSONB,
ADD COLUMN "attributes" JSONB;

-- CreateTable
CREATE TABLE "InboundShipment" (
    "id" TEXT NOT NULL,
    "shipmentRef" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "status" "InboundShipmentStatus" NOT NULL DEFAULT 'REQUESTED',
    "expectedArrivalAt" TIMESTAMP(3),
    "carrierRef" TEXT,
    "notes" TEXT,
    "decisionReason" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "dispatchedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InboundShipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InboundShipmentItem" (
    "id" TEXT NOT NULL,
    "inboundShipmentId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "expectedQty" INTEGER NOT NULL,
    "receivedQty" INTEGER NOT NULL DEFAULT 0,
    "acceptedQty" INTEGER NOT NULL DEFAULT 0,
    "damagedQty" INTEGER NOT NULL DEFAULT 0,
    "missingQty" INTEGER NOT NULL DEFAULT 0,
    "inspectionNote" TEXT,

    CONSTRAINT "InboundShipmentItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_inbound_item_qtys" CHECK (
      "expectedQty" > 0
      AND "receivedQty" >= 0
      AND "acceptedQty" >= 0
      AND "damagedQty" >= 0
      AND "missingQty" >= 0
      AND ("acceptedQty" + "damagedQty") = "receivedQty"
      AND "receivedQty" <= "expectedQty"
    )
);

-- CreateTable
CREATE TABLE "InboundReceipt" (
    "id" TEXT NOT NULL,
    "inboundShipmentId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InboundReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InboundReceiptLine" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "inboundShipmentItemId" TEXT NOT NULL,
    "receivedQty" INTEGER NOT NULL,
    "acceptedQty" INTEGER NOT NULL,
    "damagedQty" INTEGER NOT NULL,
    "note" TEXT,

    CONSTRAINT "InboundReceiptLine_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_inbound_receipt_line_qtys" CHECK (
      "receivedQty" > 0
      AND "acceptedQty" >= 0
      AND "damagedQty" >= 0
      AND ("acceptedQty" + "damagedQty") = "receivedQty"
    )
);

-- CreateIndex
CREATE UNIQUE INDEX "InboundShipment_shipmentRef_key" ON "InboundShipment"("shipmentRef");
CREATE INDEX "InboundShipment_sellerId_status_createdAt_idx" ON "InboundShipment"("sellerId", "status", "createdAt");
CREATE INDEX "InboundShipment_warehouseId_status_createdAt_idx" ON "InboundShipment"("warehouseId", "status", "createdAt");

CREATE UNIQUE INDEX "InboundShipmentItem_inboundShipmentId_variantId_key" ON "InboundShipmentItem"("inboundShipmentId", "variantId");
CREATE UNIQUE INDEX "InboundReceipt_idempotencyKey_key" ON "InboundReceipt"("idempotencyKey");
CREATE INDEX "InboundReceipt_inboundShipmentId_createdAt_idx" ON "InboundReceipt"("inboundShipmentId", "createdAt");

-- AddForeignKey
ALTER TABLE "InboundShipment" ADD CONSTRAINT "InboundShipment_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InboundShipment" ADD CONSTRAINT "InboundShipment_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InboundShipmentItem" ADD CONSTRAINT "InboundShipmentItem_inboundShipmentId_fkey" FOREIGN KEY ("inboundShipmentId") REFERENCES "InboundShipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InboundShipmentItem" ADD CONSTRAINT "InboundShipmentItem_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InboundReceipt" ADD CONSTRAINT "InboundReceipt_inboundShipmentId_fkey" FOREIGN KEY ("inboundShipmentId") REFERENCES "InboundShipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InboundReceiptLine" ADD CONSTRAINT "InboundReceiptLine_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "InboundReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InboundReceiptLine" ADD CONSTRAINT "InboundReceiptLine_inboundShipmentItemId_fkey" FOREIGN KEY ("inboundShipmentItemId") REFERENCES "InboundShipmentItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
