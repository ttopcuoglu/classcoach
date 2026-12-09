-- PD Plan (2026-12-08): a teacher's department, set by the school admin; a
-- teacher's own Growth Plan; and a supervisor's suggestions for it.
-- One new nullable column and two new tables; no existing row changes.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "department" TEXT;

-- CreateTable
CREATE TABLE "GrowthPlan" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "goals" JSONB NOT NULL DEFAULT '[]',
    "strength" TEXT,
    "startsOn" TIMESTAMP(3),
    "endsOn" TIMESTAMP(3),
    "sharedWithId" TEXT,
    "sharedAt" TIMESTAMP(3),
    "draftedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GrowthPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GrowthSuggestion" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "supervisorId" TEXT NOT NULL,
    "organizationId" TEXT,
    "observationId" TEXT,
    "code" TEXT,
    "title" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),

    CONSTRAINT "GrowthSuggestion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GrowthPlan_userId_key" ON "GrowthPlan"("userId");

-- CreateIndex
CREATE INDEX "GrowthSuggestion_teacherId_status_idx" ON "GrowthSuggestion"("teacherId", "status");

-- CreateIndex
CREATE INDEX "GrowthSuggestion_supervisorId_createdAt_idx" ON "GrowthSuggestion"("supervisorId", "createdAt");

-- AddForeignKey
ALTER TABLE "GrowthPlan" ADD CONSTRAINT "GrowthPlan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GrowthSuggestion" ADD CONSTRAINT "GrowthSuggestion_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GrowthSuggestion" ADD CONSTRAINT "GrowthSuggestion_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
