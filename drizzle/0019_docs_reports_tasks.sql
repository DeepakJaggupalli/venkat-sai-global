CREATE TABLE "document_request_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"kind" text NOT NULL,
	"title" text,
	"status" text DEFAULT 'needed' NOT NULL,
	"file_id" uuid,
	"uploaded_at" timestamp with time zone,
	"upload_count" smallint DEFAULT 0 NOT NULL,
	"ask_again_reason" text,
	"reviewed_at" timestamp with time zone,
	"reviewed_by_user_id" uuid,
	"cv_submission_document_id" uuid,
	"candidate_document_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_request_items_position_chk" CHECK ("document_request_items"."position" between 1 and 20),
	CONSTRAINT "document_request_items_title_chk" CHECK (("document_request_items"."title" is null or (btrim("document_request_items"."title") <> '' and char_length("document_request_items"."title") <= 80)) and ("document_request_items"."kind" <> 'other' or "document_request_items"."title" is not null)),
	CONSTRAINT "document_request_items_file_chk" CHECK ("document_request_items"."status" not in ('uploaded', 'accepted') or "document_request_items"."file_id" is not null),
	CONSTRAINT "document_request_items_reason_chk" CHECK (("document_request_items"."status" = 'ask_again') = ("document_request_items"."ask_again_reason" is not null) and ("document_request_items"."ask_again_reason" is null or (btrim("document_request_items"."ask_again_reason") <> '' and char_length("document_request_items"."ask_again_reason") <= 300))),
	CONSTRAINT "document_request_items_upload_count_chk" CHECK ("document_request_items"."upload_count" between 0 and 20),
	CONSTRAINT "document_request_items_attached_chk" CHECK (num_nonnulls("document_request_items"."cv_submission_document_id", "document_request_items"."candidate_document_id") <= 1)
);
--> statement-breakpoint
CREATE TABLE "document_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"cv_submission_id" uuid,
	"candidate_id" uuid,
	"requirement_id" uuid,
	"language" text DEFAULT 'en' NOT NULL,
	"note_to_person" text,
	"status" text DEFAULT 'open' NOT NULL,
	"link_version" smallint DEFAULT 1 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"first_sent_at" timestamp with time zone,
	"last_sent_at" timestamp with time zone,
	"last_sent_by_user_id" uuid,
	"sent_count" smallint DEFAULT 0 NOT NULL,
	"reminder_count" smallint DEFAULT 0 NOT NULL,
	"last_reminder_at" timestamp with time zone,
	"last_opened_at" timestamp with time zone,
	"last_upload_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"closed_by_user_id" uuid,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_requests_person_chk" CHECK (num_nonnulls("document_requests"."cv_submission_id", "document_requests"."candidate_id") = 1),
	CONSTRAINT "document_requests_note_chk" CHECK ("document_requests"."note_to_person" is null or (btrim("document_requests"."note_to_person") <> '' and char_length("document_requests"."note_to_person") <= 300)),
	CONSTRAINT "document_requests_code_chk" CHECK (btrim("document_requests"."code") <> ''),
	CONSTRAINT "document_requests_counts_chk" CHECK ("document_requests"."link_version" between 1 and 1000 and "document_requests"."sent_count" between 0 and 1000 and "document_requests"."reminder_count" between 0 and 50),
	CONSTRAINT "document_requests_closed_chk" CHECK (("document_requests"."status" = 'open') = ("document_requests"."closed_at" is null))
);
--> statement-breakpoint
CREATE TABLE "interview_score_sheets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slot_id" uuid NOT NULL,
	"criteria" jsonb NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"link_version" integer DEFAULT 0 NOT NULL,
	"link_issued_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"shared_at" timestamp with time zone,
	"shared_by_user_id" uuid,
	"stopped_at" timestamp with time zone,
	"stopped_by_user_id" uuid,
	"last_number" smallint DEFAULT 0 NOT NULL,
	"last_opened_at" timestamp with time zone,
	"last_scored_at" timestamp with time zone,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interview_score_sheets_criteria_chk" CHECK (jsonb_typeof("interview_score_sheets"."criteria") = 'array' and jsonb_array_length("interview_score_sheets"."criteria") between 1 and 8),
	CONSTRAINT "interview_score_sheets_link_version_chk" CHECK ("interview_score_sheets"."link_version" >= 0),
	CONSTRAINT "interview_score_sheets_last_number_chk" CHECK ("interview_score_sheets"."last_number" between 0 and 999),
	CONSTRAINT "interview_score_sheets_shared_chk" CHECK ("interview_score_sheets"."status" = 'draft' or ("interview_score_sheets"."link_version" > 0 and "interview_score_sheets"."shared_at" is not null and "interview_score_sheets"."link_issued_at" is not null and "interview_score_sheets"."expires_at" is not null)),
	CONSTRAINT "interview_score_sheets_stopped_chk" CHECK ("interview_score_sheets"."status" <> 'stopped' or "interview_score_sheets"."stopped_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "interview_scores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sheet_id" uuid NOT NULL,
	"slot_booking_id" uuid NOT NULL,
	"number" smallint NOT NULL,
	"scores" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"decision" text,
	"note" text,
	"interviewer_name" text,
	"source" text,
	"scored_at" timestamp with time zone,
	"scored_by_user_id" uuid,
	"applied_decision" text,
	"applied_at" timestamp with time zone,
	"applied_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interview_scores_number_chk" CHECK ("interview_scores"."number" between 1 and 999),
	CONSTRAINT "interview_scores_scores_chk" CHECK (jsonb_typeof("interview_scores"."scores") = 'object' and not jsonb_path_exists("interview_scores"."scores", '$.* ? (@.type() != "number" || @ < 1 || @ > 5 || @ != @.floor())')),
	CONSTRAINT "interview_scores_note_chk" CHECK ("interview_scores"."note" is null or char_length("interview_scores"."note") <= 500),
	CONSTRAINT "interview_scores_interviewer_chk" CHECK ("interview_scores"."interviewer_name" is null or (btrim("interview_scores"."interviewer_name") <> '' and char_length("interview_scores"."interviewer_name") <= 120)),
	CONSTRAINT "interview_scores_scored_chk" CHECK (("interview_scores"."scored_at" is null) = ("interview_scores"."source" is null) and ("interview_scores"."decision" is null or "interview_scores"."scored_at" is not null)),
	CONSTRAINT "interview_scores_applied_chk" CHECK (("interview_scores"."applied_decision" is null) = ("interview_scores"."applied_at" is null))
);
--> statement-breakpoint
CREATE TABLE "worker_stories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cv_submission_id" uuid NOT NULL,
	"author_user_id" uuid,
	"source" text NOT NULL,
	"locale" text DEFAULT 'en' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"name_style" text NOT NULL,
	"display_name" text,
	"trade" text NOT NULL,
	"country_code" char(2),
	"story" text,
	"helped" text,
	"advice" text,
	"photo_file_id" uuid,
	"show_photo" boolean DEFAULT false NOT NULL,
	"consent_to_publish" boolean DEFAULT false NOT NULL,
	"consent_version" text NOT NULL,
	"consented_at" timestamp with time zone NOT NULL,
	"edit_kind" text,
	"edited_at" timestamp with time zone,
	"original_text" jsonb,
	"proposed_text" jsonb,
	"proposed_at" timestamp with time zone,
	"proposed_by_user_id" uuid,
	"proposal_outcome" text,
	"proposal_closed_at" timestamp with time zone,
	"on_stories_page" boolean DEFAULT false NOT NULL,
	"on_trade_page" boolean DEFAULT false NOT NULL,
	"trade_slug" text,
	"on_country_page" boolean DEFAULT false NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"reviewed_by_user_id" uuid,
	"reviewed_at" timestamp with time zone,
	"published_at" timestamp with time zone,
	"staff_note" text,
	"withdrawn_at" timestamp with time zone,
	"ip_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "worker_stories_text_chk" CHECK ("worker_stories"."status" = 'withdrawn' or ("worker_stories"."story" is not null and btrim("worker_stories"."story") <> '' and char_length("worker_stories"."story") <= 1500 and "worker_stories"."display_name" is not null and btrim("worker_stories"."display_name") <> '' and char_length("worker_stories"."display_name") <= 40)),
	CONSTRAINT "worker_stories_extra_len_chk" CHECK (coalesce(char_length("worker_stories"."helped"), 0) <= 500 and coalesce(char_length("worker_stories"."advice"), 0) <= 500 and coalesce(char_length("worker_stories"."staff_note"), 0) <= 500),
	CONSTRAINT "worker_stories_trade_chk" CHECK (btrim("worker_stories"."trade") <> '' and char_length("worker_stories"."trade") <= 120),
	CONSTRAINT "worker_stories_consent_chk" CHECK ("worker_stories"."status" = 'withdrawn' or "worker_stories"."consent_to_publish" = true),
	CONSTRAINT "worker_stories_proposal_chk" CHECK (("worker_stories"."status" = 'awaiting_worker') = ("worker_stories"."proposed_text" is not null)),
	CONSTRAINT "worker_stories_withdrawn_chk" CHECK ("worker_stories"."status" <> 'withdrawn' or ("worker_stories"."withdrawn_at" is not null and "worker_stories"."story" is null and "worker_stories"."helped" is null and "worker_stories"."advice" is null and "worker_stories"."display_name" is null and "worker_stories"."photo_file_id" is null and "worker_stories"."original_text" is null and not "worker_stories"."on_stories_page" and not "worker_stories"."on_trade_page" and not "worker_stories"."on_country_page")),
	CONSTRAINT "worker_stories_photo_chk" CHECK (not "worker_stories"."show_photo" or "worker_stories"."photo_file_id" is not null),
	CONSTRAINT "worker_stories_trade_page_chk" CHECK (not "worker_stories"."on_trade_page" or "worker_stories"."trade_slug" is not null),
	CONSTRAINT "worker_stories_country_page_chk" CHECK (not "worker_stories"."on_country_page" or "worker_stories"."country_code" is not null)
);
--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "recurrence" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "repeated_from_task_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "snooze_count" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "first_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "document_request_items" ADD CONSTRAINT "document_request_items_request_id_document_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."document_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_request_items" ADD CONSTRAINT "document_request_items_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_request_items" ADD CONSTRAINT "document_request_items_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_request_items" ADD CONSTRAINT "document_request_items_cv_document_fk" FOREIGN KEY ("cv_submission_document_id") REFERENCES "public"."cv_submission_documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_request_items" ADD CONSTRAINT "document_request_items_candidate_document_fk" FOREIGN KEY ("candidate_document_id") REFERENCES "public"."candidate_documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_candidate_id_candidate_profiles_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_requirement_id_requirement_requests_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "public"."requirement_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_last_sent_by_user_id_users_id_fk" FOREIGN KEY ("last_sent_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_closed_by_user_id_users_id_fk" FOREIGN KEY ("closed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_score_sheets" ADD CONSTRAINT "interview_score_sheets_slot_id_booking_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."booking_slots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_score_sheets" ADD CONSTRAINT "interview_score_sheets_shared_by_user_id_users_id_fk" FOREIGN KEY ("shared_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_score_sheets" ADD CONSTRAINT "interview_score_sheets_stopped_by_user_id_users_id_fk" FOREIGN KEY ("stopped_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_score_sheets" ADD CONSTRAINT "interview_score_sheets_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_scores" ADD CONSTRAINT "interview_scores_sheet_id_interview_score_sheets_id_fk" FOREIGN KEY ("sheet_id") REFERENCES "public"."interview_score_sheets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_scores" ADD CONSTRAINT "interview_scores_slot_booking_id_slot_bookings_id_fk" FOREIGN KEY ("slot_booking_id") REFERENCES "public"."slot_bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_scores" ADD CONSTRAINT "interview_scores_scored_by_user_id_users_id_fk" FOREIGN KEY ("scored_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_scores" ADD CONSTRAINT "interview_scores_applied_by_user_id_users_id_fk" FOREIGN KEY ("applied_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_stories" ADD CONSTRAINT "worker_stories_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_stories" ADD CONSTRAINT "worker_stories_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_stories" ADD CONSTRAINT "worker_stories_country_code_countries_code_fk" FOREIGN KEY ("country_code") REFERENCES "public"."countries"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_stories" ADD CONSTRAINT "worker_stories_photo_file_id_files_id_fk" FOREIGN KEY ("photo_file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_stories" ADD CONSTRAINT "worker_stories_proposed_by_user_id_users_id_fk" FOREIGN KEY ("proposed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_stories" ADD CONSTRAINT "worker_stories_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "document_request_items_position_uq" ON "document_request_items" USING btree ("request_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "document_request_items_kind_uq" ON "document_request_items" USING btree ("request_id","kind",coalesce(lower("title"), ''));--> statement-breakpoint
CREATE INDEX "document_request_items_file_idx" ON "document_request_items" USING btree ("file_id");--> statement-breakpoint
CREATE INDEX "document_request_items_review_idx" ON "document_request_items" USING btree ("uploaded_at") WHERE "document_request_items"."status" = 'uploaded';--> statement-breakpoint
CREATE INDEX "document_request_items_reviewed_by_idx" ON "document_request_items" USING btree ("reviewed_by_user_id");--> statement-breakpoint
CREATE INDEX "document_request_items_cv_doc_idx" ON "document_request_items" USING btree ("cv_submission_document_id");--> statement-breakpoint
CREATE INDEX "document_request_items_candidate_doc_idx" ON "document_request_items" USING btree ("candidate_document_id");--> statement-breakpoint
CREATE UNIQUE INDEX "document_requests_code_uq" ON "document_requests" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "document_requests_open_cv_uq" ON "document_requests" USING btree ("cv_submission_id") WHERE "document_requests"."status" = 'open' and "document_requests"."cv_submission_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "document_requests_open_candidate_uq" ON "document_requests" USING btree ("candidate_id") WHERE "document_requests"."status" = 'open' and "document_requests"."candidate_id" is not null;--> statement-breakpoint
CREATE INDEX "document_requests_cv_idx" ON "document_requests" USING btree ("cv_submission_id","created_at");--> statement-breakpoint
CREATE INDEX "document_requests_candidate_idx" ON "document_requests" USING btree ("candidate_id","created_at");--> statement-breakpoint
CREATE INDEX "document_requests_requirement_idx" ON "document_requests" USING btree ("requirement_id");--> statement-breakpoint
CREATE INDEX "document_requests_open_idx" ON "document_requests" USING btree ("expires_at") WHERE "document_requests"."status" = 'open';--> statement-breakpoint
CREATE INDEX "document_requests_closed_idx" ON "document_requests" USING btree ("closed_at") WHERE "document_requests"."closed_at" is not null;--> statement-breakpoint
CREATE INDEX "document_requests_created_by_idx" ON "document_requests" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE INDEX "document_requests_last_sent_by_idx" ON "document_requests" USING btree ("last_sent_by_user_id");--> statement-breakpoint
CREATE INDEX "document_requests_closed_by_idx" ON "document_requests" USING btree ("closed_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "interview_score_sheets_slot_uq" ON "interview_score_sheets" USING btree ("slot_id");--> statement-breakpoint
CREATE INDEX "interview_score_sheets_shared_by_idx" ON "interview_score_sheets" USING btree ("shared_by_user_id");--> statement-breakpoint
CREATE INDEX "interview_score_sheets_stopped_by_idx" ON "interview_score_sheets" USING btree ("stopped_by_user_id");--> statement-breakpoint
CREATE INDEX "interview_score_sheets_created_by_idx" ON "interview_score_sheets" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "interview_scores_booking_uq" ON "interview_scores" USING btree ("slot_booking_id");--> statement-breakpoint
CREATE UNIQUE INDEX "interview_scores_number_uq" ON "interview_scores" USING btree ("sheet_id","number");--> statement-breakpoint
CREATE INDEX "interview_scores_scored_by_idx" ON "interview_scores" USING btree ("scored_by_user_id");--> statement-breakpoint
CREATE INDEX "interview_scores_applied_by_idx" ON "interview_scores" USING btree ("applied_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "worker_stories_active_cv_uq" ON "worker_stories" USING btree ("cv_submission_id") WHERE "worker_stories"."status" in ('pending', 'awaiting_worker', 'approved');--> statement-breakpoint
CREATE INDEX "worker_stories_cv_idx" ON "worker_stories" USING btree ("cv_submission_id","created_at");--> statement-breakpoint
CREATE INDEX "worker_stories_status_idx" ON "worker_stories" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "worker_stories_public_idx" ON "worker_stories" USING btree ("published_at") WHERE "worker_stories"."status" = 'approved';--> statement-breakpoint
CREATE INDEX "worker_stories_trade_page_idx" ON "worker_stories" USING btree ("trade_slug") WHERE "worker_stories"."on_trade_page" = true;--> statement-breakpoint
CREATE INDEX "worker_stories_country_idx" ON "worker_stories" USING btree ("country_code");--> statement-breakpoint
CREATE INDEX "worker_stories_author_idx" ON "worker_stories" USING btree ("author_user_id");--> statement-breakpoint
CREATE INDEX "worker_stories_photo_idx" ON "worker_stories" USING btree ("photo_file_id");--> statement-breakpoint
CREATE INDEX "worker_stories_reviewed_by_idx" ON "worker_stories" USING btree ("reviewed_by_user_id");--> statement-breakpoint
CREATE INDEX "worker_stories_proposed_by_idx" ON "worker_stories" USING btree ("proposed_by_user_id");--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_repeated_from_fk" FOREIGN KEY ("repeated_from_task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_repeated_from_uq" ON "tasks" USING btree ("repeated_from_task_id");--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_recurrence_due_chk" CHECK ("tasks"."recurrence" = 'none' or "tasks"."due_at" is not null);--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_snooze_count_chk" CHECK ("tasks"."snooze_count" >= 0);--> statement-breakpoint
-- Staff tasks team view (tasks.team): existing administrator and operations manager roles get it (seedRoles only inserts missing roles). Idempotent.
UPDATE "roles" SET "permissions" = array_append("permissions", 'tasks.team') WHERE "scope" = 'platform' AND "organization_id" IS NULL AND "key" IN ('administrator', 'operations_manager') AND NOT ('tasks.team' = ANY("permissions"));