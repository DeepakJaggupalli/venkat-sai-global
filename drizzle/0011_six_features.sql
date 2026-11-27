CREATE TABLE "internship_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"answer" text,
	"link" text,
	"status" text DEFAULT 'submitted' NOT NULL,
	"feedback" text,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_at" timestamp with time zone,
	"reviewed_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "internship_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"programme_id" uuid NOT NULL,
	"title" text NOT NULL,
	"instructions" text,
	"due_on" date,
	"position" integer DEFAULT 0 NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workshop_workers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"candidate_id" uuid,
	"full_name" text NOT NULL,
	"phone" text,
	"email" text,
	"designation" text NOT NULL,
	"work_done" text,
	"passport_number" text,
	"joined_on" date,
	"left_on" date,
	"status" text DEFAULT 'working' NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workshop_workers_dates_chk" CHECK ("workshop_workers"."left_on" is null or "workshop_workers"."joined_on" is null or "workshop_workers"."left_on" >= "workshop_workers"."joined_on")
);
--> statement-breakpoint
CREATE TABLE "online_test_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"test_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"enrolment_id" uuid,
	"attempt_number" integer NOT NULL,
	"answers" jsonb NOT NULL,
	"correct" integer NOT NULL,
	"total" integer NOT NULL,
	"score_percent" numeric(5, 2) NOT NULL,
	"passed" boolean NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "online_test_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"test_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"question" text NOT NULL,
	"options" jsonb NOT NULL,
	"correct_index" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "online_test_questions_correct_chk" CHECK ("online_test_questions"."correct_index" >= 0)
);
--> statement-breakpoint
CREATE TABLE "online_tests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course_id" uuid NOT NULL,
	"title" text NOT NULL,
	"instructions" text,
	"pass_percent" integer DEFAULT 60 NOT NULL,
	"max_attempts" integer DEFAULT 3 NOT NULL,
	"completes_course" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "online_tests_pass_chk" CHECK ("online_tests"."pass_percent" between 1 and 100),
	CONSTRAINT "online_tests_attempts_chk" CHECK ("online_tests"."max_attempts" between 1 and 20)
);
--> statement-breakpoint
CREATE TABLE "upi_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"receipt_number" text,
	"purpose" text NOT NULL,
	"description" text NOT NULL,
	"payer_name" text NOT NULL,
	"payer_phone" text,
	"payer_email" text,
	"amount_minor" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"utr" text,
	"submitted_at" timestamp with time zone,
	"confirmed_at" timestamp with time zone,
	"confirmed_by_user_id" uuid,
	"rejected_reason" text,
	"resume_request_id" uuid,
	"enrolment_id" uuid,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "upi_payments_amount_chk" CHECK ("upi_payments"."amount_minor" > 0),
	CONSTRAINT "upi_payments_confirmed_chk" CHECK ("upi_payments"."status" <> 'confirmed' or ("upi_payments"."confirmed_at" is not null and "upi_payments"."receipt_number" is not null))
);
--> statement-breakpoint
CREATE TABLE "worker_checkins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cv_submission_id" uuid NOT NULL,
	"day_mark" integer NOT NULL,
	"code" text NOT NULL,
	"status" text DEFAULT 'due' NOT NULL,
	"sent_at" timestamp with time zone,
	"answered_at" timestamp with time zone,
	"reached_safely" boolean,
	"paid_on_time" boolean,
	"treated_well" boolean,
	"message" text,
	"handled_at" timestamp with time zone,
	"handled_by_user_id" uuid,
	"staff_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "issued_documents" ADD COLUMN "worker_id" uuid;--> statement-breakpoint
ALTER TABLE "issued_documents" ADD COLUMN "skill_assessment_id" uuid;--> statement-breakpoint
ALTER TABLE "internship_submissions" ADD CONSTRAINT "internship_submissions_task_id_internship_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."internship_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "internship_submissions" ADD CONSTRAINT "internship_submissions_participant_id_internship_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."internship_participants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "internship_submissions" ADD CONSTRAINT "internship_submissions_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "internship_tasks" ADD CONSTRAINT "internship_tasks_programme_id_internship_programmes_id_fk" FOREIGN KEY ("programme_id") REFERENCES "public"."internship_programmes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "internship_tasks" ADD CONSTRAINT "internship_tasks_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workshop_workers" ADD CONSTRAINT "workshop_workers_candidate_id_candidate_profiles_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workshop_workers" ADD CONSTRAINT "workshop_workers_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_test_attempts" ADD CONSTRAINT "online_test_attempts_test_id_online_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."online_tests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_test_attempts" ADD CONSTRAINT "online_test_attempts_candidate_id_candidate_profiles_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_test_attempts" ADD CONSTRAINT "online_test_attempts_enrolment_id_enrolments_id_fk" FOREIGN KEY ("enrolment_id") REFERENCES "public"."enrolments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_test_questions" ADD CONSTRAINT "online_test_questions_test_id_online_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."online_tests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_tests" ADD CONSTRAINT "online_tests_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_tests" ADD CONSTRAINT "online_tests_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upi_payments" ADD CONSTRAINT "upi_payments_currency_currencies_code_fk" FOREIGN KEY ("currency") REFERENCES "public"."currencies"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upi_payments" ADD CONSTRAINT "upi_payments_confirmed_by_user_id_users_id_fk" FOREIGN KEY ("confirmed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upi_payments" ADD CONSTRAINT "upi_payments_resume_request_id_resume_requests_id_fk" FOREIGN KEY ("resume_request_id") REFERENCES "public"."resume_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upi_payments" ADD CONSTRAINT "upi_payments_enrolment_id_enrolments_id_fk" FOREIGN KEY ("enrolment_id") REFERENCES "public"."enrolments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upi_payments" ADD CONSTRAINT "upi_payments_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_checkins" ADD CONSTRAINT "worker_checkins_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_checkins" ADD CONSTRAINT "worker_checkins_handled_by_user_id_users_id_fk" FOREIGN KEY ("handled_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "internship_submissions_task_participant_uq" ON "internship_submissions" USING btree ("task_id","participant_id");--> statement-breakpoint
CREATE INDEX "internship_submissions_participant_idx" ON "internship_submissions" USING btree ("participant_id");--> statement-breakpoint
CREATE INDEX "internship_submissions_status_idx" ON "internship_submissions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "internship_submissions_reviewed_by_idx" ON "internship_submissions" USING btree ("reviewed_by_user_id");--> statement-breakpoint
CREATE INDEX "internship_tasks_programme_idx" ON "internship_tasks" USING btree ("programme_id","position");--> statement-breakpoint
CREATE INDEX "internship_tasks_created_by_idx" ON "internship_tasks" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE INDEX "workshop_workers_status_idx" ON "workshop_workers" USING btree ("status");--> statement-breakpoint
CREATE INDEX "workshop_workers_candidate_idx" ON "workshop_workers" USING btree ("candidate_id");--> statement-breakpoint
CREATE INDEX "workshop_workers_created_by_idx" ON "workshop_workers" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "online_test_attempts_number_uq" ON "online_test_attempts" USING btree ("test_id","candidate_id","attempt_number");--> statement-breakpoint
CREATE INDEX "online_test_attempts_candidate_idx" ON "online_test_attempts" USING btree ("candidate_id");--> statement-breakpoint
CREATE INDEX "online_test_attempts_enrolment_idx" ON "online_test_attempts" USING btree ("enrolment_id");--> statement-breakpoint
CREATE INDEX "online_test_questions_test_idx" ON "online_test_questions" USING btree ("test_id","position");--> statement-breakpoint
CREATE INDEX "online_tests_course_idx" ON "online_tests" USING btree ("course_id","status");--> statement-breakpoint
CREATE INDEX "online_tests_created_by_idx" ON "online_tests" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "upi_payments_code_uq" ON "upi_payments" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "upi_payments_receipt_uq" ON "upi_payments" USING btree ("receipt_number");--> statement-breakpoint
CREATE INDEX "upi_payments_status_idx" ON "upi_payments" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "upi_payments_resume_idx" ON "upi_payments" USING btree ("resume_request_id");--> statement-breakpoint
CREATE INDEX "upi_payments_enrolment_idx" ON "upi_payments" USING btree ("enrolment_id");--> statement-breakpoint
CREATE INDEX "upi_payments_currency_idx" ON "upi_payments" USING btree ("currency");--> statement-breakpoint
CREATE INDEX "upi_payments_confirmed_by_idx" ON "upi_payments" USING btree ("confirmed_by_user_id");--> statement-breakpoint
CREATE INDEX "upi_payments_created_by_idx" ON "upi_payments" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "upi_payments_open_enrolment_uq" ON "upi_payments" USING btree ("enrolment_id") WHERE status in ('requested', 'submitted', 'confirmed') and enrolment_id is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "worker_checkins_code_uq" ON "worker_checkins" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "worker_checkins_cv_day_uq" ON "worker_checkins" USING btree ("cv_submission_id","day_mark");--> statement-breakpoint
CREATE INDEX "worker_checkins_status_idx" ON "worker_checkins" USING btree ("status");--> statement-breakpoint
CREATE INDEX "worker_checkins_handled_by_idx" ON "worker_checkins" USING btree ("handled_by_user_id");--> statement-breakpoint
ALTER TABLE "issued_documents" ADD CONSTRAINT "issued_documents_worker_id_workshop_workers_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."workshop_workers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issued_documents" ADD CONSTRAINT "issued_documents_skill_assessment_id_skill_assessments_id_fk" FOREIGN KEY ("skill_assessment_id") REFERENCES "public"."skill_assessments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "issued_documents_worker_idx" ON "issued_documents" USING btree ("worker_id");--> statement-breakpoint
CREATE INDEX "issued_documents_assessment_idx" ON "issued_documents" USING btree ("skill_assessment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "issued_documents_live_worker_uq" ON "issued_documents" USING btree ("worker_id","kind") WHERE status in ('pending', 'approved') and worker_id is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "issued_documents_live_assessment_uq" ON "issued_documents" USING btree ("skill_assessment_id","kind") WHERE status in ('pending', 'approved') and skill_assessment_id is not null;