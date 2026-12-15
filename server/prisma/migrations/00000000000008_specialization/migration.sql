-- AlterTable
ALTER TABLE "teachers" ADD COLUMN     "specialization_id" UUID;

-- CreateIndex
CREATE INDEX "teachers_school_id_specialization_id_idx" ON "teachers"("school_id", "specialization_id");

-- AddForeignKey
ALTER TABLE "teachers" ADD CONSTRAINT "teachers_school_id_specialization_id_fkey" FOREIGN KEY ("school_id", "specialization_id") REFERENCES "subjects"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

