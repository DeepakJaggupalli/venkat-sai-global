CREATE TABLE "callback_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"time_window" text DEFAULT 'any' NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"topic" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"due_by" timestamp with time zone NOT NULL,
	"last_outcome" text,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"last_called_at" timestamp with time zone,
	"last_called_by_user_id" uuid,
	"assigned_to_user_id" uuid,
	"closed_at" timestamp with time zone,
	"closed_by_user_id" uuid,
	"staff_note" text,
	"cv_submission_id" uuid,
	"task_id" uuid,
	"lead_id" uuid,
	"consent_to_contact" boolean NOT NULL,
	"privacy_notice_version" text,
	"locale" text,
	"source_page" text,
	"ip_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "callback_requests_consent_chk" CHECK ("callback_requests"."consent_to_contact" = true),
	CONSTRAINT "callback_requests_name_chk" CHECK (btrim("callback_requests"."name") <> '' and char_length("callback_requests"."name") <= 120),
	CONSTRAINT "callback_requests_due_chk" CHECK ("callback_requests"."due_by" >= "callback_requests"."due_at"),
	CONSTRAINT "callback_requests_attempts_chk" CHECK ("callback_requests"."attempts" >= 0),
	CONSTRAINT "callback_requests_closed_chk" CHECK (("callback_requests"."status" = 'closed') = ("callback_requests"."closed_at" is not null)),
	CONSTRAINT "callback_requests_note_chk" CHECK ("callback_requests"."staff_note" is null or char_length("callback_requests"."staff_note") <= 1000)
);
--> statement-breakpoint
CREATE TABLE "cv_travel_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cv_submission_id" uuid NOT NULL,
	"current_step" text DEFAULT 'medical' NOT NULL,
	"step_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"medical_status" text DEFAULT 'pending' NOT NULL,
	"medical_centre" text,
	"medical_appointment_on" date,
	"medical_result_on" date,
	"visa_status" text DEFAULT 'not_started' NOT NULL,
	"visa_applied_on" date,
	"visa_decided_on" date,
	"visa_number_encrypted" text,
	"visa_number_last4" text,
	"stamping_status" text DEFAULT 'not_started' NOT NULL,
	"stamping_submitted_on" date,
	"stamped_on" date,
	"emigration_status" text DEFAULT 'not_assessed' NOT NULL,
	"emigration_reference" text,
	"emigration_cleared_on" date,
	"ticket_status" text DEFAULT 'not_booked' NOT NULL,
	"travel_on" date,
	"flight_details" text,
	"notes" text,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cv_travel_steps_visa_last4_chk" CHECK ("cv_travel_steps"."visa_number_last4" is null or char_length("cv_travel_steps"."visa_number_last4") <= 4),
	CONSTRAINT "cv_travel_steps_visa_number_chk" CHECK (("cv_travel_steps"."visa_number_encrypted" is null) = ("cv_travel_steps"."visa_number_last4" is null)),
	CONSTRAINT "cv_travel_steps_visa_dates_chk" CHECK ("cv_travel_steps"."visa_decided_on" is null or "cv_travel_steps"."visa_applied_on" is null or "cv_travel_steps"."visa_decided_on" >= "cv_travel_steps"."visa_applied_on"),
	CONSTRAINT "cv_travel_steps_stamping_dates_chk" CHECK ("cv_travel_steps"."stamped_on" is null or "cv_travel_steps"."stamping_submitted_on" is null or "cv_travel_steps"."stamped_on" >= "cv_travel_steps"."stamping_submitted_on"),
	CONSTRAINT "cv_travel_steps_text_chk" CHECK (("cv_travel_steps"."notes" is null or char_length("cv_travel_steps"."notes") <= 2000) and ("cv_travel_steps"."medical_centre" is null or char_length("cv_travel_steps"."medical_centre") <= 200))
);
--> statement-breakpoint
ALTER TABLE "callback_requests" ADD CONSTRAINT "callback_requests_last_called_by_user_id_users_id_fk" FOREIGN KEY ("last_called_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "callback_requests" ADD CONSTRAINT "callback_requests_assigned_to_user_id_users_id_fk" FOREIGN KEY ("assigned_to_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "callback_requests" ADD CONSTRAINT "callback_requests_closed_by_user_id_users_id_fk" FOREIGN KEY ("closed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "callback_requests" ADD CONSTRAINT "callback_requests_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "callback_requests" ADD CONSTRAINT "callback_requests_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "callback_requests" ADD CONSTRAINT "callback_requests_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cv_travel_steps" ADD CONSTRAINT "cv_travel_steps_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cv_travel_steps" ADD CONSTRAINT "cv_travel_steps_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "callback_requests_code_uq" ON "callback_requests" USING btree ("code");--> statement-breakpoint
CREATE INDEX "callback_requests_status_due_idx" ON "callback_requests" USING btree ("status","due_at");--> statement-breakpoint
CREATE INDEX "callback_requests_closed_idx" ON "callback_requests" USING btree ("closed_at") WHERE "callback_requests"."status" = 'closed';--> statement-breakpoint
CREATE INDEX "callback_requests_phone_idx" ON "callback_requests" USING btree ("phone");--> statement-breakpoint
CREATE INDEX "callback_requests_assignee_idx" ON "callback_requests" USING btree ("assigned_to_user_id","status");--> statement-breakpoint
CREATE INDEX "callback_requests_called_by_idx" ON "callback_requests" USING btree ("last_called_by_user_id");--> statement-breakpoint
CREATE INDEX "callback_requests_closed_by_idx" ON "callback_requests" USING btree ("closed_by_user_id","closed_at");--> statement-breakpoint
CREATE INDEX "callback_requests_cv_idx" ON "callback_requests" USING btree ("cv_submission_id");--> statement-breakpoint
CREATE INDEX "callback_requests_task_idx" ON "callback_requests" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "callback_requests_lead_idx" ON "callback_requests" USING btree ("lead_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cv_travel_steps_cv_uq" ON "cv_travel_steps" USING btree ("cv_submission_id");--> statement-breakpoint
CREATE INDEX "cv_travel_steps_step_idx" ON "cv_travel_steps" USING btree ("current_step","step_changed_at");--> statement-breakpoint
CREATE INDEX "cv_travel_steps_updated_by_idx" ON "cv_travel_steps" USING btree ("updated_by_user_id");--> statement-breakpoint
CREATE INDEX "cv_travel_steps_travel_idx" ON "cv_travel_steps" USING btree ("travel_on") WHERE "cv_travel_steps"."travel_on" is not null;