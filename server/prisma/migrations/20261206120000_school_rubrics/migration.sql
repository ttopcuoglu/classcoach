-- A school's own observation rubric, read from an uploaded file and checked
-- by a school admin; and each observation's copy of the rubric it used.
-- A new table and one new nullable column; no existing row changes.

-- AlterTable
ALTER TABLE "Observation" ADD COLUMN "rubric" JSONB;

-- CreateTable
CREATE TABLE "SchoolRubric" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'reading',
    "failureReason" TEXT,
    "sourceName" TEXT,
    "spec" JSONB,
    "createdById" TEXT,
    "activatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SchoolRubric_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SchoolRubric_organizationId_status_idx" ON "SchoolRubric"("organizationId", "status");

-- AddForeignKey
ALTER TABLE "SchoolRubric" ADD CONSTRAINT "SchoolRubric_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
