-- AlterTable
ALTER TABLE "UserProfile" ADD COLUMN     "dateOfBirth" DATE,
ADD COLUMN     "phone" VARCHAR(20),
ADD COLUMN     "state" TEXT,
ADD COLUMN     "stateCode" VARCHAR(10);
