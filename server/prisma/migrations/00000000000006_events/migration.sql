-- CreateTable
CREATE TABLE "events" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "type" VARCHAR(20) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "description" VARCHAR(1500),
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "start_time" VARCHAR(5),
    "audience" VARCHAR(12) NOT NULL DEFAULT 'ALL',
    "section_id" UUID,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "remind_days" INTEGER,
    "reminded_at" TIMESTAMPTZ(3),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "school_gallery" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "kind" VARCHAR(8) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "event_id" UUID,
    "location_id" UUID,
    "audience" VARCHAR(12) NOT NULL DEFAULT 'ALL',
    "published" BOOLEAN NOT NULL DEFAULT true,
    "file_name" VARCHAR(200) NOT NULL,
    "mime_type" VARCHAR(80) NOT NULL,
    "size" INTEGER NOT NULL,
    "storage_key" VARCHAR(300) NOT NULL,
    "uploaded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_gallery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "events_school_id_starts_on_idx" ON "events"("school_id", "starts_on");

-- CreateIndex
CREATE UNIQUE INDEX "events_school_id_id_key" ON "events"("school_id", "id");

-- CreateIndex
CREATE INDEX "school_gallery_school_id_created_at_idx" ON "school_gallery"("school_id", "created_at");

-- CreateIndex
CREATE INDEX "school_gallery_school_id_event_id_idx" ON "school_gallery"("school_id", "event_id");

-- AddForeignKey
ALTER TABLE "school_gallery" ADD CONSTRAINT "school_gallery_school_id_event_id_fkey" FOREIGN KEY ("school_id", "event_id") REFERENCES "events"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE events ADD CONSTRAINT events_dates_check CHECK (ends_on >= starts_on);
ALTER TABLE events ADD CONSTRAINT events_audience_check CHECK (audience IN ('ALL','STAFF','PARENTS','STUDENTS','SECTION'));
ALTER TABLE school_gallery ADD CONSTRAINT school_gallery_kind_check CHECK (kind IN ('PHOTO','POSTER','VIDEO','CAMPUS'));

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
