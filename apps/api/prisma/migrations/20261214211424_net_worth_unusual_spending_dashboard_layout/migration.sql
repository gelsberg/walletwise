-- CreateEnum
CREATE TYPE "NetWorthKind" AS ENUM ('ASSET', 'LIABILITY');

-- CreateEnum
CREATE TYPE "NetWorthCategory" AS ENUM ('CASH', 'INVESTMENTS', 'RETIREMENT', 'PROPERTY', 'VEHICLE', 'GOLD', 'OTHER_ASSET', 'HOME_LOAN', 'VEHICLE_LOAN', 'PERSONAL_LOAN', 'EDUCATION_LOAN', 'CREDIT_CARD', 'OTHER_LIABILITY');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'UNUSUAL_SPENDING';
ALTER TYPE "NotificationType" ADD VALUE 'SECURITY';

-- AlterTable
ALTER TABLE "UserPreference" ADD COLUMN     "dashboardHidden" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "dashboardOrder" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "notifyUnusualSpending" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "NetWorthItem" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "NetWorthKind" NOT NULL,
    "category" "NetWorthCategory" NOT NULL,
    "name" TEXT NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "valuedOn" DATE NOT NULL,
    "note" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NetWorthItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NetWorthSnapshot" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "assets" DECIMAL(16,2) NOT NULL,
    "liabilities" DECIMAL(16,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NetWorthSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NetWorthItem_userId_deletedAt_idx" ON "NetWorthItem"("userId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "NetWorthSnapshot_userId_year_month_key" ON "NetWorthSnapshot"("userId", "year", "month");

-- AddForeignKey
ALTER TABLE "NetWorthItem" ADD CONSTRAINT "NetWorthItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NetWorthSnapshot" ADD CONSTRAINT "NetWorthSnapshot_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
