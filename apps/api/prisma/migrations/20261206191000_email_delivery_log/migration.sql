-- CreateEnum
CREATE TYPE "EmailDeliveryStatus" AS ENUM ('SENT', 'SKIPPED_SYNTHETIC', 'FAILED');

-- CreateTable
CREATE TABLE "EmailDeliveryLog" (
    "id" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "outboxEventId" TEXT,
    "recipientEmail" TEXT NOT NULL,
    "templateName" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "status" "EmailDeliveryStatus" NOT NULL,
    "errorMessage" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailDeliveryLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmailDeliveryLog_dedupeKey_key" ON "EmailDeliveryLog"("dedupeKey");

-- CreateIndex
CREATE UNIQUE INDEX "EmailDeliveryLog_outboxEventId_key" ON "EmailDeliveryLog"("outboxEventId");

-- CreateIndex
CREATE INDEX "EmailDeliveryLog_recipientEmail_createdAt_idx" ON "EmailDeliveryLog"("recipientEmail", "createdAt");

-- CreateIndex
CREATE INDEX "EmailDeliveryLog_status_createdAt_idx" ON "EmailDeliveryLog"("status", "createdAt");
