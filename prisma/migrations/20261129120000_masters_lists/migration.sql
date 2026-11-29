-- Masters: catalogue type and challan-line part move from fixed enums to admin-editable lists
-- (MasterItem), plus fabric meters per piece of a part (CatalogPart).
-- Existing rows keep their meaning: each old enum value is mapped to the master item of the same
-- name before the enum column is dropped, so no catalogue or challan line loses its type or part.

-- CreateEnum
CREATE TYPE "MasterKind" AS ENUM ('PART', 'CATALOG_TYPE');

-- CreateTable
CREATE TABLE "MasterItem" (
    "id" TEXT NOT NULL,
    "kind" "MasterKind" NOT NULL,
    "name" TEXT NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MasterItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MasterItem_kind_name_key" ON "MasterItem"("kind", "name");

-- Starting lists, the same as prisma/seed.ts (the seed skips a list that already has items).
-- Covers every old enum value: SINGLE/TWO_PC/THREE_PC and TOP/PANT/DUPATTA.
INSERT INTO "MasterItem" ("id", "kind", "name", "sort", "updatedAt")
SELECT md5(random()::text || clock_timestamp()::text || v.kind || v.name), v.kind::"MasterKind", v.name, v.sort, CURRENT_TIMESTAMP
FROM (VALUES
    ('PART', 'Top', 0), ('PART', 'T-shirt', 1), ('PART', 'Pant', 2), ('PART', 'Kurta', 3),
    ('PART', 'Kurti', 4), ('PART', 'Dupatta', 5), ('PART', 'Dress', 6), ('PART', 'Pyjama', 7),
    ('CATALOG_TYPE', 'Single', 0), ('CATALOG_TYPE', '2 pcs', 1), ('CATALOG_TYPE', '3 pcs', 2)
) AS v(kind, name, sort);

-- Catalog.type (enum) -> Catalog.typeId: add nullable, backfill, then require it.
ALTER TABLE "Catalog" ADD COLUMN "typeId" TEXT;
UPDATE "Catalog" c SET "typeId" = m."id"
FROM "MasterItem" m
WHERE m."kind" = 'CATALOG_TYPE'
  AND m."name" = CASE c."type"::text WHEN 'SINGLE' THEN 'Single' WHEN 'TWO_PC' THEN '2 pcs' WHEN 'THREE_PC' THEN '3 pcs' END;
ALTER TABLE "Catalog" ALTER COLUMN "typeId" SET NOT NULL,
DROP COLUMN "type",
ALTER COLUMN "piecesPerDesign" DROP NOT NULL,
ALTER COLUMN "totalPieces" DROP NOT NULL;

-- ChallanLine.partType (enum) -> ChallanLine.partId: add nullable, backfill, then require it.
ALTER TABLE "ChallanLine" ADD COLUMN "partId" TEXT;
UPDATE "ChallanLine" l SET "partId" = m."id"
FROM "MasterItem" m
WHERE m."kind" = 'PART'
  AND m."name" = CASE l."partType"::text WHEN 'TOP' THEN 'Top' WHEN 'PANT' THEN 'Pant' WHEN 'DUPATTA' THEN 'Dupatta' END;
ALTER TABLE "ChallanLine" ALTER COLUMN "partId" SET NOT NULL,
DROP COLUMN "partType";

-- DropEnum
DROP TYPE "CatalogType";

-- DropEnum
DROP TYPE "PartType";

-- CreateTable
CREATE TABLE "CatalogPart" (
    "id" TEXT NOT NULL,
    "catalogId" TEXT NOT NULL,
    "partId" TEXT NOT NULL,
    "meters" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "CatalogPart_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CatalogPart_catalogId_partId_key" ON "CatalogPart"("catalogId", "partId");

-- AddForeignKey
ALTER TABLE "Catalog" ADD CONSTRAINT "Catalog_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "MasterItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogPart" ADD CONSTRAINT "CatalogPart_catalogId_fkey" FOREIGN KEY ("catalogId") REFERENCES "Catalog"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogPart" ADD CONSTRAINT "CatalogPart_partId_fkey" FOREIGN KEY ("partId") REFERENCES "MasterItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChallanLine" ADD CONSTRAINT "ChallanLine_partId_fkey" FOREIGN KEY ("partId") REFERENCES "MasterItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
