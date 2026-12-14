-- CreateEnum
CREATE TYPE "FeedbackArea" AS ENUM ('BUDGET', 'EXPENSES', 'GOALS_INVESTMENTS', 'REPORTS', 'ASSISTANT', 'DESIGN', 'OTHER');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "feedbackPromptedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Feedback" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "area" "FeedbackArea",
    "message" TEXT NOT NULL,
    "page" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Feedback_createdAt_idx" ON "Feedback"("createdAt");

-- CreateIndex
CREATE INDEX "Feedback_userId_createdAt_idx" ON "Feedback"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

