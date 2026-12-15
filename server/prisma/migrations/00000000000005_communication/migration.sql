-- CreateEnum
CREATE TYPE "Channel" AS ENUM ('IN_APP', 'EMAIL', 'SMS', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('PENDING_APPROVAL', 'QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'NOT_CONFIGURED', 'CANCELLED');

-- CreateTable
CREATE TABLE "notification_templates" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "key" VARCHAR(40) NOT NULL,
    "channel" "Channel" NOT NULL,
    "subject" VARCHAR(160),
    "body" VARCHAR(1500) NOT NULL,
    "provider_name" VARCHAR(80),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "requires_approval" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notification_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "user_id" UUID,
    "student_id" UUID,
    "channel" "Channel" NOT NULL,
    "recipient" VARCHAR(254) NOT NULL,
    "template_key" VARCHAR(40) NOT NULL,
    "subject" VARCHAR(160) NOT NULL,
    "body" VARCHAR(1500) NOT NULL,
    "variables" JSONB NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "provider_message_id" VARCHAR(120),
    "error" VARCHAR(300),
    "dedupe_key" VARCHAR(160),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "read_at" TIMESTAMPTZ(3),

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "communication_logs" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "notification_id" UUID NOT NULL,
    "status" "DeliveryStatus" NOT NULL,
    "detail" VARCHAR(300),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "communication_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcements" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "body" VARCHAR(1500) NOT NULL,
    "audience" VARCHAR(12) NOT NULL,
    "section_id" UUID,
    "author_id" UUID NOT NULL,
    "author_name" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "notification_templates_school_id_key_channel_key" ON "notification_templates"("school_id", "key", "channel");

-- CreateIndex
CREATE INDEX "notifications_school_id_user_id_channel_created_at_idx" ON "notifications"("school_id", "user_id", "channel", "created_at");

-- CreateIndex
CREATE INDEX "notifications_school_id_status_next_attempt_at_idx" ON "notifications"("school_id", "status", "next_attempt_at");

-- CreateIndex
CREATE INDEX "notifications_provider_message_id_idx" ON "notifications"("provider_message_id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_school_id_id_key" ON "notifications"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_school_id_dedupe_key_key" ON "notifications"("school_id", "dedupe_key");

-- CreateIndex
CREATE INDEX "communication_logs_school_id_notification_id_idx" ON "communication_logs"("school_id", "notification_id");

-- CreateIndex
CREATE INDEX "announcements_school_id_created_at_idx" ON "announcements"("school_id", "created_at");

-- AddForeignKey
ALTER TABLE "communication_logs" ADD CONSTRAINT "communication_logs_school_id_notification_id_fkey" FOREIGN KEY ("school_id", "notification_id") REFERENCES "notifications"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Background work and provider callbacks have no signed in user. These two functions reveal
-- only a school id, which is then used as the tenant context for everything that follows.
CREATE FUNCTION app_active_school_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT id FROM schools WHERE status = 'ACTIVE' $$;
CREATE FUNCTION app_school_of_message(p_message text) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT school_id FROM notifications WHERE provider_message_id = p_message LIMIT 1 $$;
REVOKE ALL ON FUNCTION app_active_school_ids() FROM PUBLIC;
REVOKE ALL ON FUNCTION app_school_of_message(text) FROM PUBLIC;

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
