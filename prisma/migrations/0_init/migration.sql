-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'STAFF', 'JOBBER');

-- CreateEnum
CREATE TYPE "CatalogType" AS ENUM ('SINGLE', 'TWO_PC', 'THREE_PC');

-- CreateEnum
CREATE TYPE "Size" AS ENUM ('S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'XXXXL', 'XXXXXL');

-- CreateEnum
CREATE TYPE "PartType" AS ENUM ('TOP', 'PANT', 'DUPATTA');

-- CreateEnum
CREATE TYPE "ChallanStatus" AS ENUM ('OPEN', 'TRANSFERRED', 'CLOSED');

-- CreateEnum
CREATE TYPE "TransferType" AS ENUM ('FULL', 'PARTIAL', 'JOB');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('DRAFT', 'ASSIGNED', 'MATERIAL_RECEIVED', 'IN_PROGRESS', 'FINISHED', 'SENT_BACK', 'COMPLETED');

-- CreateEnum
CREATE TYPE "QcResult" AS ENUM ('PASSED', 'ISSUES_ACCEPTED', 'REWORK');

-- CreateEnum
CREATE TYPE "QcIssueType" AS ENUM ('MISSING', 'DEFECTIVE', 'NOT_DONE');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('OPEN', 'DONE');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "jobberId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "failedLogins" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Jobber" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "gstNo" TEXT,
    "ownerName" TEXT,
    "mobile1" TEXT NOT NULL,
    "mobile2" TEXT,
    "address" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Jobber_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Catalog" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "volume" TEXT,
    "code" TEXT,
    "fabric" TEXT,
    "type" "CatalogType" NOT NULL,
    "designCount" INTEGER NOT NULL,
    "piecesPerDesign" INTEGER NOT NULL,
    "totalPieces" INTEGER NOT NULL,
    "photoUrl" TEXT,
    "photoPublicId" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Catalog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogSize" (
    "id" TEXT NOT NULL,
    "catalogId" TEXT NOT NULL,
    "size" "Size" NOT NULL,
    "qty" INTEGER NOT NULL,

    CONSTRAINT "CatalogSize_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Design" (
    "id" TEXT NOT NULL,
    "catalogId" TEXT NOT NULL,
    "colourName" TEXT NOT NULL,

    CONSTRAINT "Design_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Challan" (
    "no" SERIAL NOT NULL,
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "createdById" TEXT NOT NULL,
    "jobberId" TEXT NOT NULL,
    "catalogId" TEXT NOT NULL,
    "fabricDetail" TEXT,
    "remarks" TEXT,
    "designPhotoUrl" TEXT,
    "designPhotoId" TEXT,
    "status" "ChallanStatus" NOT NULL DEFAULT 'OPEN',
    "jobWorkId" TEXT,
    "parentChallanId" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Challan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChallanLine" (
    "id" TEXT NOT NULL,
    "challanId" TEXT NOT NULL,
    "designId" TEXT NOT NULL,
    "partType" "PartType" NOT NULL,

    CONSTRAINT "ChallanLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lump" (
    "id" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "meters" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "Lump_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Transfer" (
    "id" TEXT NOT NULL,
    "challanId" TEXT,
    "jobWorkId" TEXT,
    "fromJobberId" TEXT NOT NULL,
    "toJobberId" TEXT NOT NULL,
    "type" "TransferType" NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,

    CONSTRAINT "Transfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "assignedToUserId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "challanId" TEXT,
    "dueAt" TIMESTAMP(3),
    "remindAt" TIMESTAMP(3),
    "status" "TaskStatus" NOT NULL DEFAULT 'OPEN',
    "completedAt" TIMESTAMP(3),
    "remindedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobWork" (
    "no" SERIAL NOT NULL,
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "jobberId" TEXT NOT NULL,
    "catalogId" TEXT,
    "pieces" INTEGER,
    "dueDate" DATE,
    "notes" TEXT,
    "status" "JobStatus" NOT NULL DEFAULT 'DRAFT',
    "createdById" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobWork_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobStatusLog" (
    "id" TEXT NOT NULL,
    "jobWorkId" TEXT NOT NULL,
    "status" "JobStatus" NOT NULL,
    "note" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobStatusLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserPermission" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "write" BOOLEAN NOT NULL DEFAULT false,
    "modify" BOOLEAN NOT NULL DEFAULT false,
    "delete" BOOLEAN NOT NULL DEFAULT false,
    "approve" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "UserPermission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobQc" (
    "id" TEXT NOT NULL,
    "jobWorkId" TEXT NOT NULL,
    "receivedPieces" INTEGER,
    "missingPieces" INTEGER,
    "rejectedPieces" INTEGER,
    "result" "QcResult" NOT NULL,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobQc_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QcIssue" (
    "id" TEXT NOT NULL,
    "qcId" TEXT NOT NULL,
    "type" "QcIssueType" NOT NULL,
    "qty" INTEGER,
    "note" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,

    CONSTRAINT "QcIssue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE INDEX "Jobber_name_idx" ON "Jobber"("name");

-- CreateIndex
CREATE INDEX "Catalog_updatedAt_idx" ON "Catalog"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CatalogSize_catalogId_size_key" ON "CatalogSize"("catalogId", "size");

-- CreateIndex
CREATE UNIQUE INDEX "Challan_no_key" ON "Challan"("no");

-- CreateIndex
CREATE INDEX "Challan_jobberId_idx" ON "Challan"("jobberId");

-- CreateIndex
CREATE INDEX "Challan_catalogId_idx" ON "Challan"("catalogId");

-- CreateIndex
CREATE INDEX "Challan_jobWorkId_idx" ON "Challan"("jobWorkId");

-- CreateIndex
CREATE INDEX "Transfer_challanId_idx" ON "Transfer"("challanId");

-- CreateIndex
CREATE INDEX "Transfer_jobWorkId_idx" ON "Transfer"("jobWorkId");

-- CreateIndex
CREATE INDEX "Task_assignedToUserId_status_idx" ON "Task"("assignedToUserId", "status");

-- CreateIndex
CREATE INDEX "Task_status_remindAt_idx" ON "Task"("status", "remindAt");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- CreateIndex
CREATE UNIQUE INDEX "JobWork_no_key" ON "JobWork"("no");

-- CreateIndex
CREATE INDEX "JobWork_jobberId_status_idx" ON "JobWork"("jobberId", "status");

-- CreateIndex
CREATE INDEX "JobStatusLog_jobWorkId_idx" ON "JobStatusLog"("jobWorkId");

-- CreateIndex
CREATE UNIQUE INDEX "UserPermission_userId_module_key" ON "UserPermission"("userId", "module");

-- CreateIndex
CREATE INDEX "JobQc_jobWorkId_idx" ON "JobQc"("jobWorkId");

-- CreateIndex
CREATE INDEX "QcIssue_qcId_idx" ON "QcIssue"("qcId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_jobberId_fkey" FOREIGN KEY ("jobberId") REFERENCES "Jobber"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogSize" ADD CONSTRAINT "CatalogSize_catalogId_fkey" FOREIGN KEY ("catalogId") REFERENCES "Catalog"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Design" ADD CONSTRAINT "Design_catalogId_fkey" FOREIGN KEY ("catalogId") REFERENCES "Catalog"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Challan" ADD CONSTRAINT "Challan_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Challan" ADD CONSTRAINT "Challan_jobberId_fkey" FOREIGN KEY ("jobberId") REFERENCES "Jobber"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Challan" ADD CONSTRAINT "Challan_catalogId_fkey" FOREIGN KEY ("catalogId") REFERENCES "Catalog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Challan" ADD CONSTRAINT "Challan_jobWorkId_fkey" FOREIGN KEY ("jobWorkId") REFERENCES "JobWork"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Challan" ADD CONSTRAINT "Challan_parentChallanId_fkey" FOREIGN KEY ("parentChallanId") REFERENCES "Challan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChallanLine" ADD CONSTRAINT "ChallanLine_challanId_fkey" FOREIGN KEY ("challanId") REFERENCES "Challan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChallanLine" ADD CONSTRAINT "ChallanLine_designId_fkey" FOREIGN KEY ("designId") REFERENCES "Design"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lump" ADD CONSTRAINT "Lump_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "ChallanLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_challanId_fkey" FOREIGN KEY ("challanId") REFERENCES "Challan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_jobWorkId_fkey" FOREIGN KEY ("jobWorkId") REFERENCES "JobWork"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_fromJobberId_fkey" FOREIGN KEY ("fromJobberId") REFERENCES "Jobber"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_toJobberId_fkey" FOREIGN KEY ("toJobberId") REFERENCES "Jobber"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_assignedToUserId_fkey" FOREIGN KEY ("assignedToUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_challanId_fkey" FOREIGN KEY ("challanId") REFERENCES "Challan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobWork" ADD CONSTRAINT "JobWork_jobberId_fkey" FOREIGN KEY ("jobberId") REFERENCES "Jobber"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobWork" ADD CONSTRAINT "JobWork_catalogId_fkey" FOREIGN KEY ("catalogId") REFERENCES "Catalog"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobWork" ADD CONSTRAINT "JobWork_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobStatusLog" ADD CONSTRAINT "JobStatusLog_jobWorkId_fkey" FOREIGN KEY ("jobWorkId") REFERENCES "JobWork"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobStatusLog" ADD CONSTRAINT "JobStatusLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserPermission" ADD CONSTRAINT "UserPermission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobQc" ADD CONSTRAINT "JobQc_jobWorkId_fkey" FOREIGN KEY ("jobWorkId") REFERENCES "JobWork"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobQc" ADD CONSTRAINT "JobQc_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QcIssue" ADD CONSTRAINT "QcIssue_qcId_fkey" FOREIGN KEY ("qcId") REFERENCES "JobQc"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QcIssue" ADD CONSTRAINT "QcIssue_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

