-- CreateTable
CREATE TABLE "CatalogPhoto" (
    "id" TEXT NOT NULL,
    "catalogId" TEXT NOT NULL,
    "designId" TEXT,
    "url" TEXT NOT NULL,
    "publicId" TEXT NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CatalogPhoto_catalogId_sort_idx" ON "CatalogPhoto"("catalogId", "sort");

-- AddForeignKey
ALTER TABLE "CatalogPhoto" ADD CONSTRAINT "CatalogPhoto_catalogId_fkey" FOREIGN KEY ("catalogId") REFERENCES "Catalog"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogPhoto" ADD CONSTRAINT "CatalogPhoto_designId_fkey" FOREIGN KEY ("designId") REFERENCES "Design"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill: each catalogue's old single photo becomes its first photo.
INSERT INTO "CatalogPhoto" ("id", "catalogId", "url", "publicId", "sort")
SELECT 'cp_' || "id", "id", "photoUrl", COALESCE("photoPublicId", ''), 0
FROM "Catalog"
WHERE "photoUrl" IS NOT NULL;
