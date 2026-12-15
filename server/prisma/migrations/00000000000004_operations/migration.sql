-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LATE');

-- CreateEnum
CREATE TYPE "TimetableStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "SeatingStrategy" AS ENUM ('CLASS_WISE', 'SECTION_WISE', 'MIXED', 'ALTERNATE_ROLL', 'CUSTOM');

-- CreateTable
CREATE TABLE "student_attendance" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "section_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "marked_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "student_attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_corrections" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "attendance_id" UUID NOT NULL,
    "from_status" "AttendanceStatus" NOT NULL,
    "to_status" "AttendanceStatus" NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "changed_by" UUID NOT NULL,
    "changed_by_name" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_corrections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teacher_attendance" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "teacher_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "marked_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "teacher_attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "timetable_periods" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "start_time" VARCHAR(5) NOT NULL,
    "end_time" VARCHAR(5) NOT NULL,
    "is_break" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "timetable_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "timetables" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "section_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "TimetableStatus" NOT NULL DEFAULT 'DRAFT',
    "working_days" INTEGER[] DEFAULT ARRAY[1, 2, 3, 4, 5, 6]::INTEGER[],
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "timetables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "timetable_assignments" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "timetable_id" UUID NOT NULL,
    "period_id" UUID NOT NULL,
    "day" INTEGER NOT NULL,
    "subject_id" UUID NOT NULL,
    "teacher_id" UUID,
    "classroom_id" UUID,

    CONSTRAINT "timetable_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "examinations" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "grading" JSONB NOT NULL,
    "pass_percent" INTEGER NOT NULL DEFAULT 33,
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "examinations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "examination_subjects" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "exam_id" UUID NOT NULL,
    "class_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "start_time" VARCHAR(5),
    "max_marks" DECIMAL(6,2) NOT NULL,

    CONSTRAINT "examination_subjects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exam_results" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "exam_subject_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "marks" DECIMAL(6,2),
    "absent" BOOLEAN NOT NULL DEFAULT false,
    "remark" VARCHAR(300),
    "entered_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "exam_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mark_submissions" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "exam_subject_id" UUID NOT NULL,
    "section_id" UUID NOT NULL,
    "submitted_by" UUID NOT NULL,
    "submitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mark_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_cards" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "exam_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "lines" JSONB NOT NULL,
    "total" DECIMAL(8,2) NOT NULL,
    "max_total" DECIMAL(8,2) NOT NULL,
    "percentage" DECIMAL(5,2) NOT NULL,
    "grade" VARCHAR(10) NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exam_seating_plans" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "exam_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "strategy" "SeatingStrategy" NOT NULL,
    "per_bench" INTEGER NOT NULL,
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "exam_seating_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exam_rooms" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "classroom_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "exam_rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exam_seating_assignments" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "classroom_id" UUID NOT NULL,
    "bench_no" INTEGER NOT NULL,
    "seat_no" INTEGER NOT NULL,

    CONSTRAINT "exam_seating_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "homework" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "section_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "details" VARCHAR(2000),
    "due_date" DATE NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "homework_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_remarks" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "author_name" VARCHAR(120) NOT NULL,
    "text" VARCHAR(1000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_remarks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "student_attendance_school_id_section_id_date_idx" ON "student_attendance"("school_id", "section_id", "date");

-- CreateIndex
CREATE INDEX "student_attendance_school_id_date_idx" ON "student_attendance"("school_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "student_attendance_school_id_id_key" ON "student_attendance"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "student_attendance_school_id_student_id_date_key" ON "student_attendance"("school_id", "student_id", "date");

-- CreateIndex
CREATE INDEX "attendance_corrections_school_id_attendance_id_idx" ON "attendance_corrections"("school_id", "attendance_id");

-- CreateIndex
CREATE UNIQUE INDEX "teacher_attendance_school_id_teacher_id_date_key" ON "teacher_attendance"("school_id", "teacher_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "timetable_periods_school_id_id_key" ON "timetable_periods"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "timetable_periods_school_id_name_key" ON "timetable_periods"("school_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "timetables_school_id_id_key" ON "timetables"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "timetables_school_id_academic_year_id_section_id_version_key" ON "timetables"("school_id", "academic_year_id", "section_id", "version");

-- CreateIndex
CREATE INDEX "timetable_assignments_school_id_teacher_id_idx" ON "timetable_assignments"("school_id", "teacher_id");

-- CreateIndex
CREATE UNIQUE INDEX "timetable_assignments_school_id_timetable_id_day_period_id_key" ON "timetable_assignments"("school_id", "timetable_id", "day", "period_id");

-- CreateIndex
CREATE UNIQUE INDEX "examinations_school_id_id_key" ON "examinations"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "examinations_school_id_academic_year_id_name_key" ON "examinations"("school_id", "academic_year_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "examination_subjects_school_id_id_key" ON "examination_subjects"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "examination_subjects_school_id_exam_id_class_id_subject_id_key" ON "examination_subjects"("school_id", "exam_id", "class_id", "subject_id");

-- CreateIndex
CREATE INDEX "exam_results_school_id_student_id_idx" ON "exam_results"("school_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "exam_results_school_id_exam_subject_id_student_id_key" ON "exam_results"("school_id", "exam_subject_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "mark_submissions_school_id_exam_subject_id_section_id_key" ON "mark_submissions"("school_id", "exam_subject_id", "section_id");

-- CreateIndex
CREATE UNIQUE INDEX "report_cards_school_id_id_key" ON "report_cards"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "report_cards_school_id_exam_id_student_id_key" ON "report_cards"("school_id", "exam_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "exam_seating_plans_school_id_id_key" ON "exam_seating_plans"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "exam_seating_plans_school_id_exam_id_date_key" ON "exam_seating_plans"("school_id", "exam_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "exam_rooms_school_id_plan_id_classroom_id_key" ON "exam_rooms"("school_id", "plan_id", "classroom_id");

-- CreateIndex
CREATE UNIQUE INDEX "exam_seating_assignments_school_id_plan_id_student_id_key" ON "exam_seating_assignments"("school_id", "plan_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "exam_seating_assignments_school_id_plan_id_classroom_id_ben_key" ON "exam_seating_assignments"("school_id", "plan_id", "classroom_id", "bench_no", "seat_no");

-- CreateIndex
CREATE INDEX "homework_school_id_section_id_due_date_idx" ON "homework"("school_id", "section_id", "due_date");

-- CreateIndex
CREATE UNIQUE INDEX "homework_school_id_id_key" ON "homework"("school_id", "id");

-- CreateIndex
CREATE INDEX "student_remarks_school_id_student_id_idx" ON "student_remarks"("school_id", "student_id");

-- AddForeignKey
ALTER TABLE "student_attendance" ADD CONSTRAINT "student_attendance_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "students"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_attendance" ADD CONSTRAINT "student_attendance_school_id_section_id_fkey" FOREIGN KEY ("school_id", "section_id") REFERENCES "sections"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_corrections" ADD CONSTRAINT "attendance_corrections_school_id_attendance_id_fkey" FOREIGN KEY ("school_id", "attendance_id") REFERENCES "student_attendance"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teacher_attendance" ADD CONSTRAINT "teacher_attendance_school_id_teacher_id_fkey" FOREIGN KEY ("school_id", "teacher_id") REFERENCES "teachers"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timetables" ADD CONSTRAINT "timetables_school_id_section_id_fkey" FOREIGN KEY ("school_id", "section_id") REFERENCES "sections"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timetables" ADD CONSTRAINT "timetables_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_years"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timetable_assignments" ADD CONSTRAINT "timetable_assignments_school_id_timetable_id_fkey" FOREIGN KEY ("school_id", "timetable_id") REFERENCES "timetables"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timetable_assignments" ADD CONSTRAINT "timetable_assignments_school_id_period_id_fkey" FOREIGN KEY ("school_id", "period_id") REFERENCES "timetable_periods"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timetable_assignments" ADD CONSTRAINT "timetable_assignments_school_id_subject_id_fkey" FOREIGN KEY ("school_id", "subject_id") REFERENCES "subjects"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timetable_assignments" ADD CONSTRAINT "timetable_assignments_school_id_teacher_id_fkey" FOREIGN KEY ("school_id", "teacher_id") REFERENCES "teachers"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timetable_assignments" ADD CONSTRAINT "timetable_assignments_school_id_classroom_id_fkey" FOREIGN KEY ("school_id", "classroom_id") REFERENCES "classrooms"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examinations" ADD CONSTRAINT "examinations_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_years"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_subjects" ADD CONSTRAINT "examination_subjects_school_id_exam_id_fkey" FOREIGN KEY ("school_id", "exam_id") REFERENCES "examinations"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_subjects" ADD CONSTRAINT "examination_subjects_school_id_class_id_fkey" FOREIGN KEY ("school_id", "class_id") REFERENCES "classes"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_subjects" ADD CONSTRAINT "examination_subjects_school_id_subject_id_fkey" FOREIGN KEY ("school_id", "subject_id") REFERENCES "subjects"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_results" ADD CONSTRAINT "exam_results_school_id_exam_subject_id_fkey" FOREIGN KEY ("school_id", "exam_subject_id") REFERENCES "examination_subjects"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_results" ADD CONSTRAINT "exam_results_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "students"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mark_submissions" ADD CONSTRAINT "mark_submissions_school_id_exam_subject_id_fkey" FOREIGN KEY ("school_id", "exam_subject_id") REFERENCES "examination_subjects"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mark_submissions" ADD CONSTRAINT "mark_submissions_school_id_section_id_fkey" FOREIGN KEY ("school_id", "section_id") REFERENCES "sections"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_cards" ADD CONSTRAINT "report_cards_school_id_exam_id_fkey" FOREIGN KEY ("school_id", "exam_id") REFERENCES "examinations"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_cards" ADD CONSTRAINT "report_cards_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "students"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_seating_plans" ADD CONSTRAINT "exam_seating_plans_school_id_exam_id_fkey" FOREIGN KEY ("school_id", "exam_id") REFERENCES "examinations"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_rooms" ADD CONSTRAINT "exam_rooms_school_id_plan_id_fkey" FOREIGN KEY ("school_id", "plan_id") REFERENCES "exam_seating_plans"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_rooms" ADD CONSTRAINT "exam_rooms_school_id_classroom_id_fkey" FOREIGN KEY ("school_id", "classroom_id") REFERENCES "classrooms"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_seating_assignments" ADD CONSTRAINT "exam_seating_assignments_school_id_plan_id_fkey" FOREIGN KEY ("school_id", "plan_id") REFERENCES "exam_seating_plans"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_seating_assignments" ADD CONSTRAINT "exam_seating_assignments_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "students"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_seating_assignments" ADD CONSTRAINT "exam_seating_assignments_school_id_classroom_id_fkey" FOREIGN KEY ("school_id", "classroom_id") REFERENCES "classrooms"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homework" ADD CONSTRAINT "homework_school_id_section_id_fkey" FOREIGN KEY ("school_id", "section_id") REFERENCES "sections"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homework" ADD CONSTRAINT "homework_school_id_subject_id_fkey" FOREIGN KEY ("school_id", "subject_id") REFERENCES "subjects"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_remarks" ADD CONSTRAINT "student_remarks_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "students"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE timetable_periods ADD CONSTRAINT periods_time_chk CHECK (start_time ~ '^([01]\d|2[0-3]):[0-5]\d$' AND end_time ~ '^([01]\d|2[0-3]):[0-5]\d$' AND end_time > start_time);
ALTER TABLE timetable_assignments ADD CONSTRAINT timetable_day_chk CHECK (day BETWEEN 1 AND 7);
CREATE UNIQUE INDEX timetables_one_published ON timetables (school_id, academic_year_id, section_id) WHERE status = 'PUBLISHED';
CREATE UNIQUE INDEX timetables_one_draft ON timetables (school_id, academic_year_id, section_id) WHERE status = 'DRAFT';
ALTER TABLE examination_subjects ADD CONSTRAINT exam_subject_marks_chk CHECK (max_marks > 0);
ALTER TABLE examinations ADD CONSTRAINT exam_pass_chk CHECK (pass_percent BETWEEN 0 AND 100);
ALTER TABLE exam_results ADD CONSTRAINT exam_results_chk CHECK ((marks IS NULL OR marks >= 0) AND NOT (absent AND marks IS NOT NULL));
ALTER TABLE exam_seating_plans ADD CONSTRAINT seating_per_bench_chk CHECK (per_bench BETWEEN 1 AND 6);
ALTER TABLE exam_seating_assignments ADD CONSTRAINT seat_chk CHECK (bench_no > 0 AND seat_no > 0);

-- Enable tenant isolation on every table that has school_id and no policy yet.
DO $$
DECLARE t text;
BEGIN
  FOR t IN
    SELECT c.table_name FROM information_schema.columns c
    JOIN information_schema.tables tb ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
    WHERE c.table_schema = 'public' AND c.column_name = 'school_id' AND tb.table_type = 'BASE TABLE'
      AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.table_name)
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school())', t);
  END LOOP;
END $$;
