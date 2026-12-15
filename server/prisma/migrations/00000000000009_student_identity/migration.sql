-- CreateTable
CREATE TABLE "student_identities" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "mobile" VARCHAR(20),
    "email" VARCHAR(254),
    "aadhaar_encrypted" VARCHAR(200),
    "aadhaar_last4" VARCHAR(4),
    "aadhaar_hash" VARCHAR(64),
    "consent_at" TIMESTAMPTZ(3),
    "consent_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_identities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "student_identities_school_id_id_key" ON "student_identities"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "student_identities_school_id_student_id_key" ON "student_identities"("school_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "student_identities_school_id_aadhaar_hash_key" ON "student_identities"("school_id", "aadhaar_hash");

-- AddForeignKey
ALTER TABLE "student_identities" ADD CONSTRAINT "student_identities_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "students"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;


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
