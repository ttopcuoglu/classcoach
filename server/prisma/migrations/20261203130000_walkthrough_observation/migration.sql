-- A walkthrough letter can be written from an observation (its Walkthrough
-- tab). One nullable column; existing walkthroughs keep null.
-- AlterTable
ALTER TABLE "Walkthrough" ADD COLUMN "observationId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Walkthrough_observationId_key" ON "Walkthrough"("observationId");

-- AddForeignKey
ALTER TABLE "Walkthrough" ADD CONSTRAINT "Walkthrough_observationId_fkey" FOREIGN KEY ("observationId") REFERENCES "Observation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
