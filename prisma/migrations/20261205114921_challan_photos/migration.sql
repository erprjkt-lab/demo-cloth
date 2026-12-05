-- CreateTable
CREATE TABLE "ChallanPhoto" (
    "id" TEXT NOT NULL,
    "challanId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "publicId" TEXT NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChallanPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChallanPhoto_challanId_sort_idx" ON "ChallanPhoto"("challanId", "sort");

-- AddForeignKey
ALTER TABLE "ChallanPhoto" ADD CONSTRAINT "ChallanPhoto_challanId_fkey" FOREIGN KEY ("challanId") REFERENCES "Challan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: each job's old single design photo becomes its first photo.
INSERT INTO "ChallanPhoto" ("id", "challanId", "url", "publicId", "sort")
SELECT 'chp_' || "id", "id", "designPhotoUrl", COALESCE("designPhotoId", ''), 0
FROM "Challan"
WHERE "designPhotoUrl" IS NOT NULL;
