-- Walkthroughs: a short visit written up as a letter to the teacher. A new,
-- empty table; nothing existing changes.
-- CreateTable
CREATE TABLE "Walkthrough" (
    "id" TEXT NOT NULL,
    "supervisorId" TEXT NOT NULL,
    "organizationId" TEXT,
    "teacherId" TEXT,
    "teacherName" TEXT NOT NULL,
    "lessonTitle" TEXT,
    "gradeLevel" TEXT,
    "visitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'generating',
    "failureReason" TEXT,
    "letter" JSONB,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Walkthrough_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Walkthrough_supervisorId_createdAt_idx" ON "Walkthrough"("supervisorId", "createdAt");

-- CreateIndex
CREATE INDEX "Walkthrough_teacherId_sentAt_idx" ON "Walkthrough"("teacherId", "sentAt");

-- AddForeignKey
ALTER TABLE "Walkthrough" ADD CONSTRAINT "Walkthrough_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Walkthrough" ADD CONSTRAINT "Walkthrough_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
