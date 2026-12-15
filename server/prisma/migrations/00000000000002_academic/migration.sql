-- CreateEnum
CREATE TYPE "gender" AS ENUM ('MALE', 'FEMALE', 'OTHER');

-- CreateEnum
CREATE TYPE "student_status" AS ENUM ('ACTIVE', 'TRANSFERRED', 'WITHDRAWN', 'PASSED_OUT');

-- CreateEnum
CREATE TYPE "enrollment_status" AS ENUM ('ENROLLED', 'PROMOTED', 'DETAINED', 'TRANSFERRED', 'WITHDRAWN', 'COMPLETED');

-- CreateEnum
CREATE TYPE "admission_status" AS ENUM ('INQUIRY', 'APPLICATION', 'VERIFICATION', 'APPROVED', 'ENROLLED', 'REJECTED');

-- CreateEnum
CREATE TYPE "employment_status" AS ENUM ('ACTIVE', 'ON_LEAVE', 'LEFT');

-- CreateEnum
CREATE TYPE "guardian_relation" AS ENUM ('FATHER', 'MOTHER', 'GUARDIAN');

-- CreateTable
CREATE TABLE "sequences" (
    "school_id" UUID NOT NULL,
    "key" VARCHAR(40) NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "sequences_pkey" PRIMARY KEY ("school_id","key")
);

-- CreateTable
CREATE TABLE "school_locations" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "address" VARCHAR(500),
    "contact_phone" VARCHAR(20),
    "contact_email" VARCHAR(254),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "school_locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "classrooms" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "room_number" VARCHAR(20) NOT NULL,
    "building" VARCHAR(80),
    "floor" VARCHAR(20),
    "bench_count" INTEGER NOT NULL,
    "students_per_bench" INTEGER NOT NULL,
    "benches_per_row" INTEGER NOT NULL DEFAULT 4,
    "is_available" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "classrooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "benches" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "classroom_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,

    CONSTRAINT "benches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bench_seats" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "bench_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "bench_seats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academic_years" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "name" VARCHAR(20) NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "is_current" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "academic_years_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "classes" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "classes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sections" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "class_id" UUID NOT NULL,
    "name" VARCHAR(20) NOT NULL,
    "capacity" INTEGER NOT NULL DEFAULT 40,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subjects" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "subjects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "class_subjects" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "class_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "class_subjects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teachers" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "user_id" UUID,
    "employee_id" VARCHAR(30) NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "phone" VARCHAR(20),
    "address" VARCHAR(500),
    "qualification" VARCHAR(200),
    "experience_years" INTEGER,
    "joining_date" DATE,
    "status" "employment_status" NOT NULL DEFAULT 'ACTIVE',
    "photo_key" VARCHAR(300),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "teachers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "working_staff" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "user_id" UUID,
    "employee_id" VARCHAR(30) NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "designation" VARCHAR(80) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "phone" VARCHAR(20),
    "address" VARCHAR(500),
    "qualification" VARCHAR(200),
    "joining_date" DATE,
    "status" "employment_status" NOT NULL DEFAULT 'ACTIVE',
    "photo_key" VARCHAR(300),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "working_staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teacher_assignments" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "teacher_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "section_id" UUID NOT NULL,
    "subject_id" UUID,
    "is_class_teacher" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "teacher_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "students" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "user_id" UUID,
    "student_code" VARCHAR(30) NOT NULL,
    "admission_no" VARCHAR(30) NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "date_of_birth" DATE NOT NULL,
    "gender" "gender" NOT NULL,
    "address" VARCHAR(500),
    "previous_school" VARCHAR(160),
    "previous_class" VARCHAR(40),
    "admission_date" DATE NOT NULL,
    "status" "student_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "students_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_guardians" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "relation" "guardian_relation" NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(20),
    "email" VARCHAR(254),
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_guardians_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parent_accounts" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "phone" VARCHAR(20),
    "allow_email" BOOLEAN NOT NULL DEFAULT false,
    "allow_sms" BOOLEAN NOT NULL DEFAULT false,
    "allow_whatsapp" BOOLEAN NOT NULL DEFAULT false,
    "consent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "parent_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parent_student_links" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "parent_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "parent_student_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_academic_enrollments" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "class_id" UUID NOT NULL,
    "section_id" UUID NOT NULL,
    "roll_no" INTEGER NOT NULL,
    "status" "enrollment_status" NOT NULL DEFAULT 'ENROLLED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "student_academic_enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admissions" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "application_no" VARCHAR(30) NOT NULL,
    "status" "admission_status" NOT NULL DEFAULT 'INQUIRY',
    "is_readmission" BOOLEAN NOT NULL DEFAULT false,
    "student_name" VARCHAR(120) NOT NULL,
    "date_of_birth" DATE NOT NULL,
    "gender" "gender" NOT NULL,
    "father_name" VARCHAR(120),
    "mother_name" VARCHAR(120),
    "parent_phone" VARCHAR(20) NOT NULL,
    "parent_email" VARCHAR(254),
    "address" VARCHAR(500),
    "previous_school" VARCHAR(160),
    "previous_class" VARCHAR(40),
    "class_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "admission_date" DATE,
    "student_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admission_events" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "admission_id" UUID NOT NULL,
    "status" "admission_status" NOT NULL,
    "note" VARCHAR(500),
    "actor_name" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admission_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_documents" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "student_id" UUID,
    "admission_id" UUID,
    "kind" VARCHAR(40) NOT NULL,
    "file_name" VARCHAR(200) NOT NULL,
    "mime_type" VARCHAR(80) NOT NULL,
    "size" INTEGER NOT NULL,
    "storage_key" VARCHAR(300) NOT NULL,
    "verified_at" TIMESTAMPTZ(3),
    "uploaded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "school_locations_school_id_id_key" ON "school_locations"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "school_locations_school_id_name_key" ON "school_locations"("school_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "classrooms_school_id_id_key" ON "classrooms"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "classrooms_school_id_location_id_room_number_key" ON "classrooms"("school_id", "location_id", "room_number");

-- CreateIndex
CREATE UNIQUE INDEX "benches_school_id_id_key" ON "benches"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "benches_school_id_classroom_id_number_key" ON "benches"("school_id", "classroom_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "bench_seats_school_id_id_key" ON "bench_seats"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "bench_seats_school_id_bench_id_position_key" ON "bench_seats"("school_id", "bench_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "academic_years_school_id_id_key" ON "academic_years"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "academic_years_school_id_name_key" ON "academic_years"("school_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "classes_school_id_id_key" ON "classes"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "classes_school_id_name_key" ON "classes"("school_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "sections_school_id_id_key" ON "sections"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sections_school_id_class_id_name_key" ON "sections"("school_id", "class_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "subjects_school_id_id_key" ON "subjects"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "subjects_school_id_code_key" ON "subjects"("school_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "class_subjects_school_id_id_key" ON "class_subjects"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "class_subjects_school_id_class_id_subject_id_key" ON "class_subjects"("school_id", "class_id", "subject_id");

-- CreateIndex
CREATE UNIQUE INDEX "teachers_school_id_id_key" ON "teachers"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "teachers_school_id_employee_id_key" ON "teachers"("school_id", "employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "teachers_school_id_user_id_key" ON "teachers"("school_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "working_staff_school_id_id_key" ON "working_staff"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "working_staff_school_id_employee_id_key" ON "working_staff"("school_id", "employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "working_staff_school_id_user_id_key" ON "working_staff"("school_id", "user_id");

-- CreateIndex
CREATE INDEX "teacher_assignments_school_id_section_id_idx" ON "teacher_assignments"("school_id", "section_id");

-- CreateIndex
CREATE UNIQUE INDEX "teacher_assignments_school_id_id_key" ON "teacher_assignments"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "teacher_assignments_school_id_teacher_id_academic_year_id_s_key" ON "teacher_assignments"("school_id", "teacher_id", "academic_year_id", "section_id", "subject_id");

-- CreateIndex
CREATE INDEX "students_school_id_full_name_idx" ON "students"("school_id", "full_name");

-- CreateIndex
CREATE UNIQUE INDEX "students_school_id_id_key" ON "students"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "students_school_id_student_code_key" ON "students"("school_id", "student_code");

-- CreateIndex
CREATE UNIQUE INDEX "students_school_id_admission_no_key" ON "students"("school_id", "admission_no");

-- CreateIndex
CREATE UNIQUE INDEX "students_school_id_user_id_key" ON "students"("school_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "student_guardians_school_id_id_key" ON "student_guardians"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "student_guardians_school_id_student_id_relation_key" ON "student_guardians"("school_id", "student_id", "relation");

-- CreateIndex
CREATE UNIQUE INDEX "parent_accounts_school_id_id_key" ON "parent_accounts"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "parent_accounts_school_id_user_id_key" ON "parent_accounts"("school_id", "user_id");

-- CreateIndex
CREATE INDEX "parent_student_links_school_id_student_id_idx" ON "parent_student_links"("school_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "parent_student_links_school_id_parent_id_student_id_key" ON "parent_student_links"("school_id", "parent_id", "student_id");

-- CreateIndex
CREATE INDEX "student_academic_enrollments_school_id_academic_year_id_sec_idx" ON "student_academic_enrollments"("school_id", "academic_year_id", "section_id");

-- CreateIndex
CREATE UNIQUE INDEX "student_academic_enrollments_school_id_id_key" ON "student_academic_enrollments"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "student_academic_enrollments_school_id_student_id_academic__key" ON "student_academic_enrollments"("school_id", "student_id", "academic_year_id");

-- CreateIndex
CREATE UNIQUE INDEX "student_academic_enrollments_school_id_academic_year_id_sec_key" ON "student_academic_enrollments"("school_id", "academic_year_id", "section_id", "roll_no");

-- CreateIndex
CREATE INDEX "admissions_school_id_status_created_at_idx" ON "admissions"("school_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "admissions_school_id_id_key" ON "admissions"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "admissions_school_id_application_no_key" ON "admissions"("school_id", "application_no");

-- CreateIndex
CREATE INDEX "admission_events_school_id_admission_id_idx" ON "admission_events"("school_id", "admission_id");

-- CreateIndex
CREATE INDEX "student_documents_school_id_student_id_idx" ON "student_documents"("school_id", "student_id");

-- CreateIndex
CREATE INDEX "student_documents_school_id_admission_id_idx" ON "student_documents"("school_id", "admission_id");

-- CreateIndex
CREATE UNIQUE INDEX "student_documents_school_id_id_key" ON "student_documents"("school_id", "id");

-- AddForeignKey
ALTER TABLE "sequences" ADD CONSTRAINT "sequences_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_locations" ADD CONSTRAINT "school_locations_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "classrooms" ADD CONSTRAINT "classrooms_school_id_location_id_fkey" FOREIGN KEY ("school_id", "location_id") REFERENCES "school_locations"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "benches" ADD CONSTRAINT "benches_school_id_classroom_id_fkey" FOREIGN KEY ("school_id", "classroom_id") REFERENCES "classrooms"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bench_seats" ADD CONSTRAINT "bench_seats_school_id_bench_id_fkey" FOREIGN KEY ("school_id", "bench_id") REFERENCES "benches"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academic_years" ADD CONSTRAINT "academic_years_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "classes" ADD CONSTRAINT "classes_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sections" ADD CONSTRAINT "sections_school_id_class_id_fkey" FOREIGN KEY ("school_id", "class_id") REFERENCES "classes"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_subjects" ADD CONSTRAINT "class_subjects_school_id_class_id_fkey" FOREIGN KEY ("school_id", "class_id") REFERENCES "classes"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_subjects" ADD CONSTRAINT "class_subjects_school_id_subject_id_fkey" FOREIGN KEY ("school_id", "subject_id") REFERENCES "subjects"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teachers" ADD CONSTRAINT "teachers_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teachers" ADD CONSTRAINT "teachers_school_id_user_id_fkey" FOREIGN KEY ("school_id", "user_id") REFERENCES "users"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "working_staff" ADD CONSTRAINT "working_staff_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "working_staff" ADD CONSTRAINT "working_staff_school_id_user_id_fkey" FOREIGN KEY ("school_id", "user_id") REFERENCES "users"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teacher_assignments" ADD CONSTRAINT "teacher_assignments_school_id_teacher_id_fkey" FOREIGN KEY ("school_id", "teacher_id") REFERENCES "teachers"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teacher_assignments" ADD CONSTRAINT "teacher_assignments_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_years"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teacher_assignments" ADD CONSTRAINT "teacher_assignments_school_id_section_id_fkey" FOREIGN KEY ("school_id", "section_id") REFERENCES "sections"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teacher_assignments" ADD CONSTRAINT "teacher_assignments_school_id_subject_id_fkey" FOREIGN KEY ("school_id", "subject_id") REFERENCES "subjects"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "students" ADD CONSTRAINT "students_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "students" ADD CONSTRAINT "students_school_id_user_id_fkey" FOREIGN KEY ("school_id", "user_id") REFERENCES "users"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_guardians" ADD CONSTRAINT "student_guardians_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "students"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parent_accounts" ADD CONSTRAINT "parent_accounts_school_id_user_id_fkey" FOREIGN KEY ("school_id", "user_id") REFERENCES "users"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parent_student_links" ADD CONSTRAINT "parent_student_links_school_id_parent_id_fkey" FOREIGN KEY ("school_id", "parent_id") REFERENCES "parent_accounts"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parent_student_links" ADD CONSTRAINT "parent_student_links_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "students"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_academic_enrollments" ADD CONSTRAINT "student_academic_enrollments_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "students"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_academic_enrollments" ADD CONSTRAINT "student_academic_enrollments_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_years"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_academic_enrollments" ADD CONSTRAINT "student_academic_enrollments_school_id_class_id_fkey" FOREIGN KEY ("school_id", "class_id") REFERENCES "classes"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_academic_enrollments" ADD CONSTRAINT "student_academic_enrollments_school_id_section_id_fkey" FOREIGN KEY ("school_id", "section_id") REFERENCES "sections"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_school_id_class_id_fkey" FOREIGN KEY ("school_id", "class_id") REFERENCES "classes"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_years"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "students"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admission_events" ADD CONSTRAINT "admission_events_school_id_admission_id_fkey" FOREIGN KEY ("school_id", "admission_id") REFERENCES "admissions"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_documents" ADD CONSTRAINT "student_documents_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "students"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_documents" ADD CONSTRAINT "student_documents_school_id_admission_id_fkey" FOREIGN KEY ("school_id", "admission_id") REFERENCES "admissions"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE academic_years ADD CONSTRAINT academic_years_dates CHECK (end_date > start_date);
CREATE UNIQUE INDEX academic_years_one_current ON academic_years (school_id) WHERE is_current;
ALTER TABLE sections ADD CONSTRAINT sections_capacity CHECK (capacity BETWEEN 1 AND 200);
ALTER TABLE classrooms ADD CONSTRAINT classrooms_layout
  CHECK (bench_count BETWEEN 1 AND 300 AND students_per_bench BETWEEN 1 AND 4 AND benches_per_row BETWEEN 1 AND 20);
ALTER TABLE student_academic_enrollments ADD CONSTRAINT enrollments_roll CHECK (roll_no > 0);
ALTER TABLE student_documents ADD CONSTRAINT documents_owner CHECK (student_id IS NOT NULL OR admission_id IS NOT NULL);
-- A class teacher assignment has no subject. NULLs are distinct, so it needs its own index.
CREATE UNIQUE INDEX teacher_assignments_one_class_teacher ON teacher_assignments (school_id, academic_year_id, section_id) WHERE is_class_teacher;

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
