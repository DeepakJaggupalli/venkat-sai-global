CREATE TABLE "whatsapp_batch_recipients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid NOT NULL,
	"cv_submission_id" uuid,
	"candidate_id" uuid,
	"slot_booking_id" uuid,
	"position" smallint NOT NULL,
	"phone_hash" text NOT NULL,
	"status" text DEFAULT 'to_send' NOT NULL,
	"skip_reason" text,
	"opened_at" timestamp with time zone,
	"opened_by_user_id" uuid,
	"done_at" timestamp with time zone,
	"done_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_batch_recipients_person_chk" CHECK (num_nonnulls("whatsapp_batch_recipients"."cv_submission_id", "whatsapp_batch_recipients"."candidate_id", "whatsapp_batch_recipients"."slot_booking_id") = 1),
	CONSTRAINT "whatsapp_batch_recipients_position_chk" CHECK ("whatsapp_batch_recipients"."position" between 1 and 500),
	CONSTRAINT "whatsapp_batch_recipients_skip_chk" CHECK (("whatsapp_batch_recipients"."status" = 'skipped') = ("whatsapp_batch_recipients"."skip_reason" is not null)),
	CONSTRAINT "whatsapp_batch_recipients_done_chk" CHECK (("whatsapp_batch_recipients"."status" = 'to_send') = ("whatsapp_batch_recipients"."done_at" is null))
);
--> statement-breakpoint
CREATE TABLE "whatsapp_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"template_id" uuid,
	"built_in_key" text,
	"template_title" text NOT NULL,
	"purpose" text NOT NULL,
	"language" text NOT NULL,
	"body" text NOT NULL,
	"shared_values" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"source_kind" text NOT NULL,
	"source_id" uuid,
	"source_label" text NOT NULL,
	"excluded" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_by_user_id" uuid,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_batches_template_chk" CHECK ("whatsapp_batches"."template_id" is null or "whatsapp_batches"."built_in_key" is null),
	CONSTRAINT "whatsapp_batches_title_chk" CHECK (btrim("whatsapp_batches"."title") <> '' and char_length("whatsapp_batches"."title") <= 120),
	CONSTRAINT "whatsapp_batches_template_title_chk" CHECK (btrim("whatsapp_batches"."template_title") <> '' and char_length("whatsapp_batches"."template_title") <= 80),
	CONSTRAINT "whatsapp_batches_body_chk" CHECK (btrim("whatsapp_batches"."body") <> '' and char_length("whatsapp_batches"."body") <= 1000),
	CONSTRAINT "whatsapp_batches_source_label_chk" CHECK (btrim("whatsapp_batches"."source_label") <> '' and char_length("whatsapp_batches"."source_label") <= 160),
	CONSTRAINT "whatsapp_batches_source_chk" CHECK (("whatsapp_batches"."source_kind" in ('returning', 'cv_filter')) = ("whatsapp_batches"."source_id" is null)),
	CONSTRAINT "whatsapp_batches_closed_chk" CHECK (("whatsapp_batches"."status" = 'closed') = ("whatsapp_batches"."closed_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "whatsapp_opt_outs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"phone_hash" text NOT NULL,
	"phone_masked" text NOT NULL,
	"scope" text NOT NULL,
	"reason" text NOT NULL,
	"recorded_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_opt_outs_masked_chk" CHECK (btrim("whatsapp_opt_outs"."phone_masked") <> '' and char_length("whatsapp_opt_outs"."phone_masked") <= 24),
	CONSTRAINT "whatsapp_opt_outs_wrong_number_chk" CHECK ("whatsapp_opt_outs"."reason" <> 'wrong_number' or "whatsapp_opt_outs"."scope" = 'all')
);
--> statement-breakpoint
CREATE TABLE "whatsapp_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"built_in_key" text,
	"title" text,
	"purpose" text,
	"body_en" text,
	"body_hi" text,
	"body_te" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_templates_kind_chk" CHECK (("whatsapp_templates"."built_in_key" is not null and "whatsapp_templates"."title" is null and "whatsapp_templates"."purpose" is null) or ("whatsapp_templates"."built_in_key" is null and "whatsapp_templates"."title" is not null and "whatsapp_templates"."purpose" is not null and "whatsapp_templates"."body_en" is not null)),
	CONSTRAINT "whatsapp_templates_title_chk" CHECK ("whatsapp_templates"."title" is null or (btrim("whatsapp_templates"."title") <> '' and char_length("whatsapp_templates"."title") <= 80)),
	CONSTRAINT "whatsapp_templates_body_chk" CHECK (("whatsapp_templates"."body_en" is null or (btrim("whatsapp_templates"."body_en") <> '' and char_length("whatsapp_templates"."body_en") <= 1000)) and ("whatsapp_templates"."body_hi" is null or (btrim("whatsapp_templates"."body_hi") <> '' and char_length("whatsapp_templates"."body_hi") <= 1000)) and ("whatsapp_templates"."body_te" is null or (btrim("whatsapp_templates"."body_te") <> '' and char_length("whatsapp_templates"."body_te") <= 1000)))
);
--> statement-breakpoint
CREATE TABLE "worker_salary_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cv_submission_id" uuid NOT NULL,
	"organization_id" uuid,
	"salary_month" date NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"sent_at" timestamp with time zone,
	"answer" text,
	"comment" text,
	"source" text,
	"locale" text,
	"answered_by_user_id" uuid,
	"answered_at" timestamp with time zone,
	"outcome" text,
	"staff_note" text,
	"resolved_at" timestamp with time zone,
	"resolved_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "worker_salary_checks_month_chk" CHECK (extract(day from "worker_salary_checks"."salary_month") = 1),
	CONSTRAINT "worker_salary_checks_answer_chk" CHECK (("worker_salary_checks"."answer" is null) = ("worker_salary_checks"."status" in ('waiting', 'no_answer')) and ("worker_salary_checks"."answer" is null) = ("worker_salary_checks"."answered_at" is null) and ("worker_salary_checks"."answer" is null) = ("worker_salary_checks"."source" is null) and ("worker_salary_checks"."answer" is null or ("worker_salary_checks"."answer" = 'on_time') = ("worker_salary_checks"."status" = 'ok')) and ("worker_salary_checks"."comment" is null or "worker_salary_checks"."answer" is not null)),
	CONSTRAINT "worker_salary_checks_resolved_chk" CHECK (("worker_salary_checks"."status" = 'resolved') = ("worker_salary_checks"."resolved_at" is not null and "worker_salary_checks"."outcome" is not null)),
	CONSTRAINT "worker_salary_checks_text_chk" CHECK (("worker_salary_checks"."comment" is null or char_length("worker_salary_checks"."comment") <= 500) and ("worker_salary_checks"."staff_note" is null or char_length("worker_salary_checks"."staff_note") <= 1000) and ("worker_salary_checks"."locale" is null or char_length("worker_salary_checks"."locale") <= 12))
);
--> statement-breakpoint
CREATE TABLE "staff_calendar_feeds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"types" text[] NOT NULL,
	"link_version" integer DEFAULT 1 NOT NULL,
	"link_issued_at" timestamp with time zone NOT NULL,
	"stopped_at" timestamp with time zone,
	"stopped_by_user_id" uuid,
	"last_read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_calendar_feeds_types_chk" CHECK (cardinality("staff_calendar_feeds"."types") between 1 and 20),
	CONSTRAINT "staff_calendar_feeds_version_chk" CHECK ("staff_calendar_feeds"."link_version" >= 1),
	CONSTRAINT "staff_calendar_feeds_stopped_chk" CHECK ("staff_calendar_feeds"."stopped_by_user_id" is null or "staff_calendar_feeds"."stopped_at" is not null)
);
--> statement-breakpoint
ALTER TABLE "whatsapp_batch_recipients" ADD CONSTRAINT "whatsapp_batch_recipients_batch_id_whatsapp_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."whatsapp_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_batch_recipients" ADD CONSTRAINT "whatsapp_batch_recipients_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_batch_recipients" ADD CONSTRAINT "whatsapp_batch_recipients_candidate_id_candidate_profiles_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_batch_recipients" ADD CONSTRAINT "whatsapp_batch_recipients_slot_booking_id_slot_bookings_id_fk" FOREIGN KEY ("slot_booking_id") REFERENCES "public"."slot_bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_batch_recipients" ADD CONSTRAINT "whatsapp_batch_recipients_opened_by_user_id_users_id_fk" FOREIGN KEY ("opened_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_batch_recipients" ADD CONSTRAINT "whatsapp_batch_recipients_done_by_user_id_users_id_fk" FOREIGN KEY ("done_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_batches" ADD CONSTRAINT "whatsapp_batches_template_id_whatsapp_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."whatsapp_templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_batches" ADD CONSTRAINT "whatsapp_batches_closed_by_user_id_users_id_fk" FOREIGN KEY ("closed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_batches" ADD CONSTRAINT "whatsapp_batches_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_opt_outs" ADD CONSTRAINT "whatsapp_opt_outs_recorded_by_user_id_users_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_templates" ADD CONSTRAINT "whatsapp_templates_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_salary_checks" ADD CONSTRAINT "worker_salary_checks_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_salary_checks" ADD CONSTRAINT "worker_salary_checks_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_salary_checks" ADD CONSTRAINT "worker_salary_checks_answered_by_user_id_users_id_fk" FOREIGN KEY ("answered_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_salary_checks" ADD CONSTRAINT "worker_salary_checks_resolved_by_user_id_users_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_calendar_feeds" ADD CONSTRAINT "staff_calendar_feeds_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_calendar_feeds" ADD CONSTRAINT "staff_calendar_feeds_stopped_by_user_id_users_id_fk" FOREIGN KEY ("stopped_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_batch_recipients_position_uq" ON "whatsapp_batch_recipients" USING btree ("batch_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_batch_recipients_phone_uq" ON "whatsapp_batch_recipients" USING btree ("batch_id","phone_hash");--> statement-breakpoint
CREATE INDEX "whatsapp_batch_recipients_cv_idx" ON "whatsapp_batch_recipients" USING btree ("cv_submission_id");--> statement-breakpoint
CREATE INDEX "whatsapp_batch_recipients_candidate_idx" ON "whatsapp_batch_recipients" USING btree ("candidate_id");--> statement-breakpoint
CREATE INDEX "whatsapp_batch_recipients_booking_idx" ON "whatsapp_batch_recipients" USING btree ("slot_booking_id");--> statement-breakpoint
CREATE INDEX "whatsapp_batch_recipients_history_idx" ON "whatsapp_batch_recipients" USING btree ("phone_hash","done_at") WHERE "whatsapp_batch_recipients"."status" = 'sent';--> statement-breakpoint
CREATE INDEX "whatsapp_batch_recipients_opened_by_idx" ON "whatsapp_batch_recipients" USING btree ("opened_by_user_id","opened_at");--> statement-breakpoint
CREATE INDEX "whatsapp_batch_recipients_done_by_idx" ON "whatsapp_batch_recipients" USING btree ("done_by_user_id");--> statement-breakpoint
CREATE INDEX "whatsapp_batches_status_idx" ON "whatsapp_batches" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "whatsapp_batches_created_idx" ON "whatsapp_batches" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "whatsapp_batches_template_idx" ON "whatsapp_batches" USING btree ("template_id");--> statement-breakpoint
CREATE INDEX "whatsapp_batches_source_idx" ON "whatsapp_batches" USING btree ("source_kind","source_id");--> statement-breakpoint
CREATE INDEX "whatsapp_batches_closed_by_idx" ON "whatsapp_batches" USING btree ("closed_by_user_id");--> statement-breakpoint
CREATE INDEX "whatsapp_batches_created_by_idx" ON "whatsapp_batches" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_opt_outs_phone_uq" ON "whatsapp_opt_outs" USING btree ("phone_hash");--> statement-breakpoint
CREATE INDEX "whatsapp_opt_outs_created_idx" ON "whatsapp_opt_outs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "whatsapp_opt_outs_recorded_by_idx" ON "whatsapp_opt_outs" USING btree ("recorded_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_templates_built_in_uq" ON "whatsapp_templates" USING btree ("built_in_key") WHERE "whatsapp_templates"."built_in_key" is not null;--> statement-breakpoint
CREATE INDEX "whatsapp_templates_updated_by_idx" ON "whatsapp_templates" USING btree ("updated_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "worker_salary_checks_cv_month_uq" ON "worker_salary_checks" USING btree ("cv_submission_id","salary_month");--> statement-breakpoint
CREATE INDEX "worker_salary_checks_status_idx" ON "worker_salary_checks" USING btree ("status","salary_month");--> statement-breakpoint
CREATE INDEX "worker_salary_checks_org_idx" ON "worker_salary_checks" USING btree ("organization_id","salary_month");--> statement-breakpoint
CREATE INDEX "worker_salary_checks_answered_by_idx" ON "worker_salary_checks" USING btree ("answered_by_user_id");--> statement-breakpoint
CREATE INDEX "worker_salary_checks_resolved_by_idx" ON "worker_salary_checks" USING btree ("resolved_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "staff_calendar_feeds_user_uq" ON "staff_calendar_feeds" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "staff_calendar_feeds_stopped_by_idx" ON "staff_calendar_feeds" USING btree ("stopped_by_user_id");