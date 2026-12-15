-- CreateEnum
CREATE TYPE "FeeFrequency" AS ENUM ('ADMISSION', 'ONCE', 'MONTHLY', 'QUARTERLY', 'YEARLY');

-- CreateEnum
CREATE TYPE "FeeStructureStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ObligationStatus" AS ENUM ('OPEN', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DiscountKind" AS ENUM ('DISCOUNT', 'SCHOLARSHIP', 'WAIVER');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'CHEQUE', 'BANK_TRANSFER', 'UPI', 'CARD', 'ONLINE');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('SUCCEEDED', 'REVERSED');

-- CreateEnum
CREATE TYPE "GatewayOrderStatus" AS ENUM ('CREATED', 'PAID');

-- CreateEnum
CREATE TYPE "ComponentKind" AS ENUM ('ALLOWANCE', 'DEDUCTION');

-- CreateEnum
CREATE TYPE "SlipStatus" AS ENUM ('DRAFT', 'APPROVED', 'PAID');

-- CreateTable
CREATE TABLE "fee_categories" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(300),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fee_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fee_structures" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "class_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "status" "FeeStructureStatus" NOT NULL DEFAULT 'ACTIVE',
    "late_fee" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "grace_days" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fee_structures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fee_structure_items" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "structure_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "frequency" "FeeFrequency" NOT NULL,
    "first_due_date" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fee_structure_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_fee_accounts" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_fee_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_fee_obligations" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "class_id" UUID NOT NULL,
    "category_id" UUID,
    "structure_item_id" UUID,
    "period_key" VARCHAR(60) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "due_date" DATE NOT NULL,
    "late_fee" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "grace_days" INTEGER NOT NULL DEFAULT 0,
    "status" "ObligationStatus" NOT NULL DEFAULT 'OPEN',
    "cancel_reason" VARCHAR(300),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "student_fee_obligations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fee_discounts" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "obligation_id" UUID NOT NULL,
    "kind" "DiscountKind" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "created_by" UUID NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fee_discounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fee_payments" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "receipt_no" VARCHAR(30) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "reference" VARCHAR(120),
    "paid_on" DATE NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'SUCCEEDED',
    "reversed_at" TIMESTAMPTZ(3),
    "reversal_reason" VARCHAR(300),
    "reconciled_at" TIMESTAMPTZ(3),
    "idempotency_key" VARCHAR(100) NOT NULL,
    "gateway_payment_id" VARCHAR(60),
    "recorded_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fee_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fee_payment_allocations" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "obligation_id" UUID NOT NULL,
    "refund_id" UUID,
    "amount" DECIMAL(12,2) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fee_payment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_refunds" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "idempotency_key" VARCHAR(100) NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gateway_orders" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "order_id" VARCHAR(60) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "status" "GatewayOrderStatus" NOT NULL DEFAULT 'CREATED',
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gateway_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gateway_events" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "event_id" VARCHAR(80) NOT NULL,
    "type" VARCHAR(60) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gateway_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_structures" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "teacher_id" UUID,
    "staff_id" UUID,
    "basic" DECIMAL(12,2) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "salary_structures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_components" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "structure_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "kind" "ComponentKind" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "salary_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_slips" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "teacher_id" UUID,
    "staff_id" UUID,
    "month" VARCHAR(7) NOT NULL,
    "lines" JSONB NOT NULL,
    "basic" DECIMAL(12,2) NOT NULL,
    "allowances" DECIMAL(12,2) NOT NULL,
    "deductions" DECIMAL(12,2) NOT NULL,
    "bonus" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "adjustment" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "net" DECIMAL(12,2) NOT NULL,
    "note" VARCHAR(300),
    "status" "SlipStatus" NOT NULL DEFAULT 'DRAFT',
    "approved_by" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "salary_slips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_payments" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "slip_id" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "reference" VARCHAR(120),
    "paid_on" DATE NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "salary_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fee_categories_school_id_id_key" ON "fee_categories"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "fee_categories_school_id_name_key" ON "fee_categories"("school_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "fee_structures_school_id_id_key" ON "fee_structures"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "fee_structures_school_id_academic_year_id_class_id_name_key" ON "fee_structures"("school_id", "academic_year_id", "class_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "fee_structure_items_school_id_id_key" ON "fee_structure_items"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "student_fee_accounts_school_id_id_key" ON "student_fee_accounts"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "student_fee_accounts_school_id_student_id_key" ON "student_fee_accounts"("school_id", "student_id");

-- CreateIndex
CREATE INDEX "student_fee_obligations_school_id_due_date_idx" ON "student_fee_obligations"("school_id", "due_date");

-- CreateIndex
CREATE INDEX "student_fee_obligations_school_id_academic_year_id_class_id_idx" ON "student_fee_obligations"("school_id", "academic_year_id", "class_id");

-- CreateIndex
CREATE UNIQUE INDEX "student_fee_obligations_school_id_id_key" ON "student_fee_obligations"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "student_fee_obligations_school_id_student_id_period_key_key" ON "student_fee_obligations"("school_id", "student_id", "period_key");

-- CreateIndex
CREATE INDEX "fee_discounts_school_id_obligation_id_idx" ON "fee_discounts"("school_id", "obligation_id");

-- CreateIndex
CREATE UNIQUE INDEX "fee_discounts_school_id_id_key" ON "fee_discounts"("school_id", "id");

-- CreateIndex
CREATE INDEX "fee_payments_school_id_paid_on_idx" ON "fee_payments"("school_id", "paid_on");

-- CreateIndex
CREATE INDEX "fee_payments_school_id_student_id_idx" ON "fee_payments"("school_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "fee_payments_school_id_id_key" ON "fee_payments"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "fee_payments_school_id_receipt_no_key" ON "fee_payments"("school_id", "receipt_no");

-- CreateIndex
CREATE UNIQUE INDEX "fee_payments_school_id_idempotency_key_key" ON "fee_payments"("school_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "fee_payments_school_id_gateway_payment_id_key" ON "fee_payments"("school_id", "gateway_payment_id");

-- CreateIndex
CREATE INDEX "fee_payment_allocations_school_id_payment_id_idx" ON "fee_payment_allocations"("school_id", "payment_id");

-- CreateIndex
CREATE INDEX "fee_payment_allocations_school_id_obligation_id_idx" ON "fee_payment_allocations"("school_id", "obligation_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_refunds_school_id_id_key" ON "payment_refunds"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_refunds_school_id_idempotency_key_key" ON "payment_refunds"("school_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "gateway_orders_school_id_order_id_key" ON "gateway_orders"("school_id", "order_id");

-- CreateIndex
CREATE UNIQUE INDEX "gateway_events_school_id_event_id_key" ON "gateway_events"("school_id", "event_id");

-- CreateIndex
CREATE UNIQUE INDEX "salary_structures_school_id_id_key" ON "salary_structures"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "salary_structures_school_id_teacher_id_key" ON "salary_structures"("school_id", "teacher_id");

-- CreateIndex
CREATE UNIQUE INDEX "salary_structures_school_id_staff_id_key" ON "salary_structures"("school_id", "staff_id");

-- CreateIndex
CREATE INDEX "salary_components_school_id_structure_id_idx" ON "salary_components"("school_id", "structure_id");

-- CreateIndex
CREATE INDEX "salary_slips_school_id_status_idx" ON "salary_slips"("school_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "salary_slips_school_id_id_key" ON "salary_slips"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "salary_slips_school_id_month_teacher_id_key" ON "salary_slips"("school_id", "month", "teacher_id");

-- CreateIndex
CREATE UNIQUE INDEX "salary_slips_school_id_month_staff_id_key" ON "salary_slips"("school_id", "month", "staff_id");

-- CreateIndex
CREATE UNIQUE INDEX "salary_payments_school_id_slip_id_key" ON "salary_payments"("school_id", "slip_id");

-- AddForeignKey
ALTER TABLE "fee_structures" ADD CONSTRAINT "fee_structures_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_years"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_structures" ADD CONSTRAINT "fee_structures_school_id_class_id_fkey" FOREIGN KEY ("school_id", "class_id") REFERENCES "classes"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_structure_items" ADD CONSTRAINT "fee_structure_items_school_id_structure_id_fkey" FOREIGN KEY ("school_id", "structure_id") REFERENCES "fee_structures"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_structure_items" ADD CONSTRAINT "fee_structure_items_school_id_category_id_fkey" FOREIGN KEY ("school_id", "category_id") REFERENCES "fee_categories"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_fee_accounts" ADD CONSTRAINT "student_fee_accounts_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "students"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_fee_obligations" ADD CONSTRAINT "student_fee_obligations_school_id_account_id_fkey" FOREIGN KEY ("school_id", "account_id") REFERENCES "student_fee_accounts"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_fee_obligations" ADD CONSTRAINT "student_fee_obligations_school_id_category_id_fkey" FOREIGN KEY ("school_id", "category_id") REFERENCES "fee_categories"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_discounts" ADD CONSTRAINT "fee_discounts_school_id_obligation_id_fkey" FOREIGN KEY ("school_id", "obligation_id") REFERENCES "student_fee_obligations"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_payments" ADD CONSTRAINT "fee_payments_school_id_account_id_fkey" FOREIGN KEY ("school_id", "account_id") REFERENCES "student_fee_accounts"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_payment_allocations" ADD CONSTRAINT "fee_payment_allocations_school_id_payment_id_fkey" FOREIGN KEY ("school_id", "payment_id") REFERENCES "fee_payments"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_payment_allocations" ADD CONSTRAINT "fee_payment_allocations_school_id_obligation_id_fkey" FOREIGN KEY ("school_id", "obligation_id") REFERENCES "student_fee_obligations"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_refunds" ADD CONSTRAINT "payment_refunds_school_id_payment_id_fkey" FOREIGN KEY ("school_id", "payment_id") REFERENCES "fee_payments"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structures" ADD CONSTRAINT "salary_structures_school_id_teacher_id_fkey" FOREIGN KEY ("school_id", "teacher_id") REFERENCES "teachers"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structures" ADD CONSTRAINT "salary_structures_school_id_staff_id_fkey" FOREIGN KEY ("school_id", "staff_id") REFERENCES "working_staff"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_components" ADD CONSTRAINT "salary_components_school_id_structure_id_fkey" FOREIGN KEY ("school_id", "structure_id") REFERENCES "salary_structures"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_slips" ADD CONSTRAINT "salary_slips_school_id_teacher_id_fkey" FOREIGN KEY ("school_id", "teacher_id") REFERENCES "teachers"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_slips" ADD CONSTRAINT "salary_slips_school_id_staff_id_fkey" FOREIGN KEY ("school_id", "staff_id") REFERENCES "working_staff"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_payments" ADD CONSTRAINT "salary_payments_school_id_slip_id_fkey" FOREIGN KEY ("school_id", "slip_id") REFERENCES "salary_slips"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Amount rules
ALTER TABLE fee_structures ADD CONSTRAINT fee_structures_late_chk CHECK (late_fee >= 0 AND grace_days >= 0);
ALTER TABLE fee_structure_items ADD CONSTRAINT fee_items_amount_chk CHECK (amount > 0);
ALTER TABLE student_fee_obligations ADD CONSTRAINT obligations_amount_chk CHECK (amount > 0 AND late_fee >= 0 AND grace_days >= 0);
ALTER TABLE fee_discounts ADD CONSTRAINT discounts_amount_chk CHECK (amount > 0);
ALTER TABLE fee_payments ADD CONSTRAINT payments_amount_chk CHECK (amount > 0);
ALTER TABLE fee_payment_allocations ADD CONSTRAINT allocations_amount_chk CHECK ((refund_id IS NULL AND amount > 0) OR (refund_id IS NOT NULL AND amount < 0));
ALTER TABLE payment_refunds ADD CONSTRAINT refunds_amount_chk CHECK (amount > 0);
ALTER TABLE salary_structures ADD CONSTRAINT salary_structures_chk CHECK (basic >= 0 AND (teacher_id IS NULL) <> (staff_id IS NULL));
ALTER TABLE salary_components ADD CONSTRAINT salary_components_chk CHECK (amount > 0);
ALTER TABLE salary_slips ADD CONSTRAINT salary_slips_chk CHECK ((teacher_id IS NULL) <> (staff_id IS NULL) AND net >= 0 AND month ~ '^\d{4}-(0[1-9]|1[0-2])$');
ALTER TABLE salary_payments ADD CONSTRAINT salary_payments_chk CHECK (amount > 0);

-- Recorded money is never rewritten. Corrections are reversals, refunds and discounts.
CREATE FUNCTION app_protect_payment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.school_id, NEW.account_id, NEW.student_id, NEW.receipt_no, NEW.amount, NEW.method, NEW.paid_on, NEW.idempotency_key)
     IS DISTINCT FROM (OLD.school_id, OLD.account_id, OLD.student_id, OLD.receipt_no, OLD.amount, OLD.method, OLD.paid_on, OLD.idempotency_key)
     OR (OLD.status = 'REVERSED' AND NEW.status <> 'REVERSED') THEN
    RAISE EXCEPTION 'payment records are immutable' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fee_payments_protect BEFORE UPDATE ON fee_payments FOR EACH ROW EXECUTE FUNCTION app_protect_payment();

CREATE FUNCTION app_protect_obligation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.school_id, NEW.student_id, NEW.amount, NEW.period_key) IS DISTINCT FROM (OLD.school_id, OLD.student_id, OLD.amount, OLD.period_key) THEN
    RAISE EXCEPTION 'fee charges are immutable' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER obligations_protect BEFORE UPDATE ON student_fee_obligations FOR EACH ROW EXECUTE FUNCTION app_protect_obligation();

-- An approved salary slip can only move to paid.
CREATE FUNCTION app_protect_slip() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'DRAFT' THEN RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'APPROVED' AND NEW.status = 'PAID'
     AND (to_jsonb(NEW) - 'status' - 'updated_at') = (to_jsonb(OLD) - 'status' - 'updated_at') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'approved salary slips are immutable' USING ERRCODE = 'check_violation';
END $$;
CREATE TRIGGER salary_slips_protect BEFORE UPDATE OR DELETE ON salary_slips FOR EACH ROW EXECUTE FUNCTION app_protect_slip();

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
