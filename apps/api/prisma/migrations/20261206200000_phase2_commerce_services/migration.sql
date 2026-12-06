-- AlterTable
ALTER TABLE "Shipment"
ADD COLUMN "providerShipmentId" TEXT,
ADD COLUMN "providerRateId" TEXT,
ADD COLUMN "labelUrl" TEXT,
ADD COLUMN "trackingUrl" TEXT,
ADD COLUMN "ratePaise" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_providerShipmentId_key" ON "Shipment"("providerShipmentId");

-- CreateTable
CREATE TABLE "ShippingWebhookEvent" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerEventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShippingWebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShippingWebhookEvent_providerEventId_key" ON "ShippingWebhookEvent"("providerEventId");

-- CreateIndex
CREATE INDEX "ShippingWebhookEvent_provider_eventType_idx" ON "ShippingWebhookEvent"("provider", "eventType");

-- CreateTable
CREATE TABLE "BulkImportJob" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "totalRows" INTEGER NOT NULL DEFAULT 0,
    "validRows" INTEGER NOT NULL DEFAULT 0,
    "errorRows" INTEGER NOT NULL DEFAULT 0,
    "createdProducts" INTEGER NOT NULL DEFAULT 0,
    "updatedVariants" INTEGER NOT NULL DEFAULT 0,
    "normalizedRows" JSONB,
    "errorsJson" JSONB,
    "errorReportCsv" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BulkImportJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BulkImportJob_sellerId_createdAt_idx" ON "BulkImportJob"("sellerId", "createdAt");

-- AddForeignKey
ALTER TABLE "BulkImportJob" ADD CONSTRAINT "BulkImportJob_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE CASCADE ON UPDATE CASCADE;
