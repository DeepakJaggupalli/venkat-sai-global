CREATE TABLE "employer_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cv_submission_id" uuid NOT NULL,
	"code" text NOT NULL,
	"status" text DEFAULT 'due' NOT NULL,
	"sent_at" timestamp with time zone,
	"answered_at" timestamp with time zone,
	"work_quality" smallint,
	"conduct" smallint,
	"would_rehire" boolean,
	"comments" text,
	"respondent_name" text,
	"respondent_role" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employer_feedback_work_quality_chk" CHECK ("employer_feedback"."work_quality" is null or "employer_feedback"."work_quality" between 1 and 5),
	CONSTRAINT "employer_feedback_conduct_chk" CHECK ("employer_feedback"."conduct" is null or "employer_feedback"."conduct" between 1 and 5),
	CONSTRAINT "employer_feedback_comments_chk" CHECK ("employer_feedback"."comments" is null or char_length("employer_feedback"."comments") <= 1500),
	CONSTRAINT "employer_feedback_names_chk" CHECK (("employer_feedback"."respondent_name" is null or char_length("employer_feedback"."respondent_name") <= 120) and ("employer_feedback"."respondent_role" is null or char_length("employer_feedback"."respondent_role") <= 120))
);
--> statement-breakpoint
ALTER TABLE "employer_feedback" ADD CONSTRAINT "employer_feedback_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "employer_feedback_code_uq" ON "employer_feedback" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "employer_feedback_cv_uq" ON "employer_feedback" USING btree ("cv_submission_id");--> statement-breakpoint
CREATE INDEX "employer_feedback_status_idx" ON "employer_feedback" USING btree ("status");