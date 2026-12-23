CREATE TABLE "skill_test_inspections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"record_id" uuid NOT NULL,
	"method" text NOT NULL,
	"method_other" text,
	"result" text NOT NULL,
	"report_number" text,
	"inspector_name" text,
	"inspected_on" date,
	"remarks" text,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "skill_test_inspections_other_chk" CHECK ("skill_test_inspections"."method" <> 'other' or ("skill_test_inspections"."method_other" is not null and btrim("skill_test_inspections"."method_other") <> '')),
	CONSTRAINT "skill_test_inspections_text_chk" CHECK (coalesce(char_length("skill_test_inspections"."method_other"), 0) <= 120 and coalesce(char_length("skill_test_inspections"."report_number"), 0) <= 120 and coalesce(char_length("skill_test_inspections"."inspector_name"), 0) <= 120 and coalesce(char_length("skill_test_inspections"."remarks"), 0) <= 300),
	CONSTRAINT "skill_test_inspections_position_chk" CHECK ("skill_test_inspections"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "skill_test_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"skill_assessment_id" uuid NOT NULL,
	"coupon_number" text,
	"base_material" text,
	"thickness_mm" numeric(6, 2),
	"pipe_diameter_mm" numeric(7, 2),
	"filler_material" text,
	"inspector_name" text,
	"inspector_user_id" uuid,
	"inspected_on" date,
	"photo_file_ids" uuid[] NOT NULL,
	"print_photo_file_id" uuid,
	"print_on_certificate" boolean DEFAULT true NOT NULL,
	"internal_notes" text,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "skill_test_records_thickness_chk" CHECK ("skill_test_records"."thickness_mm" is null or ("skill_test_records"."thickness_mm" > 0 and "skill_test_records"."thickness_mm" <= 500)),
	CONSTRAINT "skill_test_records_diameter_chk" CHECK ("skill_test_records"."pipe_diameter_mm" is null or ("skill_test_records"."pipe_diameter_mm" > 0 and "skill_test_records"."pipe_diameter_mm" <= 5000)),
	CONSTRAINT "skill_test_records_text_chk" CHECK (coalesce(char_length("skill_test_records"."coupon_number"), 0) <= 120 and coalesce(char_length("skill_test_records"."base_material"), 0) <= 120 and coalesce(char_length("skill_test_records"."filler_material"), 0) <= 120 and coalesce(char_length("skill_test_records"."inspector_name"), 0) <= 120),
	CONSTRAINT "skill_test_records_notes_chk" CHECK ("skill_test_records"."internal_notes" is null or char_length("skill_test_records"."internal_notes") <= 1000),
	CONSTRAINT "skill_test_records_photos_chk" CHECK (cardinality("skill_test_records"."photo_file_ids") <= 20)
);
--> statement-breakpoint
CREATE TABLE "staff_attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"check_in_at" timestamp with time zone,
	"check_out_at" timestamp with time zone,
	"branch_id" uuid,
	"source" text DEFAULT 'self' NOT NULL,
	"note" text,
	"corrected_by_user_id" uuid,
	"corrected_at" timestamp with time zone,
	"correction_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_attendance_times_chk" CHECK ("staff_attendance"."check_out_at" is null or ("staff_attendance"."check_in_at" is not null and "staff_attendance"."check_out_at" >= "staff_attendance"."check_in_at")),
	CONSTRAINT "staff_attendance_note_chk" CHECK ("staff_attendance"."note" is null or char_length("staff_attendance"."note") <= 200),
	CONSTRAINT "staff_attendance_correction_chk" CHECK ("staff_attendance"."corrected_at" is null or ("staff_attendance"."correction_reason" is not null and btrim("staff_attendance"."correction_reason") <> '')),
	CONSTRAINT "staff_attendance_correction_len_chk" CHECK ("staff_attendance"."correction_reason" is null or char_length("staff_attendance"."correction_reason") <= 200)
);
--> statement-breakpoint
CREATE TABLE "staff_leave_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"from_date" date NOT NULL,
	"to_date" date NOT NULL,
	"part" text DEFAULT 'full' NOT NULL,
	"days" numeric(5, 1) NOT NULL,
	"reason" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"decided_by_user_id" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_leave_requests_dates_chk" CHECK ("staff_leave_requests"."to_date" >= "staff_leave_requests"."from_date"),
	CONSTRAINT "staff_leave_requests_part_chk" CHECK ("staff_leave_requests"."part" = 'full' or "staff_leave_requests"."to_date" = "staff_leave_requests"."from_date"),
	CONSTRAINT "staff_leave_requests_days_chk" CHECK ("staff_leave_requests"."days" >= 0 and "staff_leave_requests"."days" <= 366),
	CONSTRAINT "staff_leave_requests_reason_chk" CHECK ("staff_leave_requests"."reason" is null or char_length("staff_leave_requests"."reason") <= 500),
	CONSTRAINT "staff_leave_requests_note_chk" CHECK ("staff_leave_requests"."decision_note" is null or char_length("staff_leave_requests"."decision_note") <= 500),
	CONSTRAINT "staff_leave_requests_decided_chk" CHECK ("staff_leave_requests"."status" not in ('approved', 'declined') or "staff_leave_requests"."decided_at" is not null),
	CONSTRAINT "staff_leave_requests_cancelled_chk" CHECK ("staff_leave_requests"."status" <> 'cancelled' or "staff_leave_requests"."cancelled_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "data_import_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"file_name" text NOT NULL,
	"total_rows" integer DEFAULT 0 NOT NULL,
	"created_count" integer DEFAULT 0 NOT NULL,
	"skipped_count" integer DEFAULT 0 NOT NULL,
	"error_count" integer DEFAULT 0 NOT NULL,
	"created_by_user_id" uuid,
	"undone_at" timestamp with time zone,
	"undone_by_user_id" uuid,
	"undone_count" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "data_import_batches_counts_chk" CHECK ("data_import_batches"."total_rows" >= 0 and "data_import_batches"."created_count" >= 0 and "data_import_batches"."skipped_count" >= 0 and "data_import_batches"."error_count" >= 0 and coalesce("data_import_batches"."undone_count", 0) >= 0),
	CONSTRAINT "data_import_batches_file_name_chk" CHECK (char_length("data_import_batches"."file_name") between 1 and 255),
	CONSTRAINT "data_import_batches_undone_chk" CHECK (("data_import_batches"."undone_at" is null) = ("data_import_batches"."undone_count" is null))
);
--> statement-breakpoint
CREATE TABLE "data_import_rows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid NOT NULL,
	"row_number" integer NOT NULL,
	"lead_id" uuid,
	"requirement_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "data_import_rows_target_chk" CHECK (num_nonnulls("data_import_rows"."lead_id", "data_import_rows"."requirement_id") = 1),
	CONSTRAINT "data_import_rows_row_chk" CHECK ("data_import_rows"."row_number" >= 2)
);
--> statement-breakpoint
ALTER TABLE "skill_test_inspections" ADD CONSTRAINT "skill_test_inspections_record_id_skill_test_records_id_fk" FOREIGN KEY ("record_id") REFERENCES "public"."skill_test_records"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_test_records" ADD CONSTRAINT "skill_test_records_skill_assessment_id_skill_assessments_id_fk" FOREIGN KEY ("skill_assessment_id") REFERENCES "public"."skill_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_test_records" ADD CONSTRAINT "skill_test_records_inspector_user_id_users_id_fk" FOREIGN KEY ("inspector_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_test_records" ADD CONSTRAINT "skill_test_records_print_photo_file_id_files_id_fk" FOREIGN KEY ("print_photo_file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_test_records" ADD CONSTRAINT "skill_test_records_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_attendance" ADD CONSTRAINT "staff_attendance_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_attendance" ADD CONSTRAINT "staff_attendance_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_attendance" ADD CONSTRAINT "staff_attendance_corrected_by_user_id_users_id_fk" FOREIGN KEY ("corrected_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_leave_requests" ADD CONSTRAINT "staff_leave_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_leave_requests" ADD CONSTRAINT "staff_leave_requests_decided_by_user_id_users_id_fk" FOREIGN KEY ("decided_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_import_batches" ADD CONSTRAINT "data_import_batches_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_import_batches" ADD CONSTRAINT "data_import_batches_undone_by_user_id_users_id_fk" FOREIGN KEY ("undone_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_import_rows" ADD CONSTRAINT "data_import_rows_batch_id_data_import_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."data_import_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_import_rows" ADD CONSTRAINT "data_import_rows_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_import_rows" ADD CONSTRAINT "data_import_rows_requirement_id_requirement_requests_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "public"."requirement_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "skill_test_inspections_record_idx" ON "skill_test_inspections" USING btree ("record_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "skill_test_records_assessment_uq" ON "skill_test_records" USING btree ("skill_assessment_id");--> statement-breakpoint
CREATE INDEX "skill_test_records_inspector_idx" ON "skill_test_records" USING btree ("inspector_user_id");--> statement-breakpoint
CREATE INDEX "skill_test_records_print_photo_idx" ON "skill_test_records" USING btree ("print_photo_file_id");--> statement-breakpoint
CREATE INDEX "skill_test_records_updated_by_idx" ON "skill_test_records" USING btree ("updated_by_user_id");--> statement-breakpoint
CREATE INDEX "skill_test_records_coupon_idx" ON "skill_test_records" USING btree ("coupon_number") WHERE "skill_test_records"."coupon_number" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "staff_attendance_user_day_uq" ON "staff_attendance" USING btree ("user_id","day");--> statement-breakpoint
CREATE INDEX "staff_attendance_day_idx" ON "staff_attendance" USING btree ("day");--> statement-breakpoint
CREATE INDEX "staff_attendance_branch_idx" ON "staff_attendance" USING btree ("branch_id","day");--> statement-breakpoint
CREATE INDEX "staff_attendance_corrected_by_idx" ON "staff_attendance" USING btree ("corrected_by_user_id");--> statement-breakpoint
CREATE INDEX "staff_leave_requests_user_idx" ON "staff_leave_requests" USING btree ("user_id","from_date");--> statement-breakpoint
CREATE INDEX "staff_leave_requests_status_idx" ON "staff_leave_requests" USING btree ("status","from_date");--> statement-breakpoint
CREATE INDEX "staff_leave_requests_dates_idx" ON "staff_leave_requests" USING btree ("from_date","to_date") WHERE "staff_leave_requests"."status" = 'approved';--> statement-breakpoint
CREATE INDEX "staff_leave_requests_decided_by_idx" ON "staff_leave_requests" USING btree ("decided_by_user_id");--> statement-breakpoint
CREATE INDEX "data_import_batches_kind_idx" ON "data_import_batches" USING btree ("kind","created_at");--> statement-breakpoint
CREATE INDEX "data_import_batches_created_by_idx" ON "data_import_batches" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE INDEX "data_import_batches_undone_by_idx" ON "data_import_batches" USING btree ("undone_by_user_id");--> statement-breakpoint
CREATE INDEX "data_import_rows_batch_idx" ON "data_import_rows" USING btree ("batch_id","row_number");--> statement-breakpoint
CREATE UNIQUE INDEX "data_import_rows_lead_uq" ON "data_import_rows" USING btree ("lead_id") WHERE "data_import_rows"."lead_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "data_import_rows_requirement_uq" ON "data_import_rows" USING btree ("requirement_id") WHERE "data_import_rows"."requirement_id" is not null;