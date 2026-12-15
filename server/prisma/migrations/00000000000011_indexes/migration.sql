-- CreateIndex
CREATE INDEX "student_academic_enrollments_school_id_section_id_academic__idx" ON "student_academic_enrollments"("school_id", "section_id", "academic_year_id");

-- CreateIndex
CREATE INDEX "student_academic_enrollments_school_id_class_id_idx" ON "student_academic_enrollments"("school_id", "class_id");

-- CreateIndex
CREATE INDEX "admissions_school_id_student_id_idx" ON "admissions"("school_id", "student_id");

-- CreateIndex
CREATE INDEX "student_fee_obligations_school_id_account_id_idx" ON "student_fee_obligations"("school_id", "account_id");

-- CreateIndex
CREATE INDEX "fee_payments_school_id_account_id_idx" ON "fee_payments"("school_id", "account_id");

-- CreateIndex
CREATE INDEX "salary_slips_school_id_teacher_id_idx" ON "salary_slips"("school_id", "teacher_id");

-- CreateIndex
CREATE INDEX "salary_slips_school_id_staff_id_idx" ON "salary_slips"("school_id", "staff_id");

-- CreateIndex
CREATE INDEX "report_cards_school_id_student_id_idx" ON "report_cards"("school_id", "student_id");

-- CreateIndex
CREATE INDEX "exam_seating_assignments_school_id_student_id_idx" ON "exam_seating_assignments"("school_id", "student_id");

