-- AlterTable
ALTER TABLE "UserPreference" ADD COLUMN     "budgetAlertLevels" INTEGER[] DEFAULT ARRAY[70, 90]::INTEGER[];
