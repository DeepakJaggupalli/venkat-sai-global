CREATE TABLE "staff_verification_identifiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"verification_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"value" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_verification_identifiers_value_chk" CHECK (("staff_verification_identifiers"."kind" = 'phone' and "staff_verification_identifiers"."value" ~ '^[+][1-9][0-9]{7,14}$') or ("staff_verification_identifiers"."kind" = 'email' and "staff_verification_identifiers"."value" = lower("staff_verification_identifiers"."value") and "staff_verification_identifiers"."value" ~ '^[^@[:space:]]+@[^@[:space:]]+$' and char_length("staff_verification_identifiers"."value") <= 254) or ("staff_verification_identifiers"."kind" = 'staff_id' and "staff_verification_identifiers"."value" ~ '^[0-9A-Z]{4,20}$'))
);
--> statement-breakpoint
CREATE TABLE "staff_verifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"public_name" text NOT NULL,
	"public_role" text NOT NULL,
	"is_listed" boolean DEFAULT true NOT NULL,
	"created_by_user_id" uuid,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_verifications_name_chk" CHECK (btrim("staff_verifications"."public_name") <> '' and char_length("staff_verifications"."public_name") <= 80),
	CONSTRAINT "staff_verifications_role_chk" CHECK (btrim("staff_verifications"."public_role") <> '' and char_length("staff_verifications"."public_role") <= 80)
);
--> statement-breakpoint
CREATE TABLE "employer_shortlist_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shortlist_id" uuid NOT NULL,
	"item_id" uuid,
	"kind" text NOT NULL,
	"ip_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employer_shortlist_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shortlist_id" uuid NOT NULL,
	"cv_submission_id" uuid,
	"candidate_id" uuid,
	"number" smallint NOT NULL,
	"trade" text NOT NULL,
	"experience_summary" text,
	"assessment_note" text,
	"include_documents" boolean DEFAULT true NOT NULL,
	"cv_copy_file_id" uuid,
	"consent_method" text,
	"consent_at" timestamp with time zone,
	"consent_by_user_id" uuid,
	"decision" text,
	"employer_note" text,
	"decided_at" timestamp with time zone,
	"added_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employer_shortlist_items_owner_chk" CHECK (("employer_shortlist_items"."cv_submission_id" is null) <> ("employer_shortlist_items"."candidate_id" is null)),
	CONSTRAINT "employer_shortlist_items_number_chk" CHECK ("employer_shortlist_items"."number" between 1 and 999),
	CONSTRAINT "employer_shortlist_items_trade_chk" CHECK (btrim("employer_shortlist_items"."trade") <> '' and char_length("employer_shortlist_items"."trade") <= 80),
	CONSTRAINT "employer_shortlist_items_experience_chk" CHECK ("employer_shortlist_items"."experience_summary" is null or char_length("employer_shortlist_items"."experience_summary") <= 300),
	CONSTRAINT "employer_shortlist_items_assessment_chk" CHECK ("employer_shortlist_items"."assessment_note" is null or char_length("employer_shortlist_items"."assessment_note") <= 300),
	CONSTRAINT "employer_shortlist_items_consent_chk" CHECK (("employer_shortlist_items"."consent_method" is null) = ("employer_shortlist_items"."consent_at" is null)),
	CONSTRAINT "employer_shortlist_items_note_chk" CHECK ("employer_shortlist_items"."employer_note" is null or char_length("employer_shortlist_items"."employer_note") <= 500),
	CONSTRAINT "employer_shortlist_items_decided_chk" CHECK ("employer_shortlist_items"."decision" is null or "employer_shortlist_items"."decided_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "employer_shortlists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"requirement_id" uuid NOT NULL,
	"title" text NOT NULL,
	"message_to_employer" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"detail_level" text DEFAULT 'initials' NOT NULL,
	"link_version" integer DEFAULT 0 NOT NULL,
	"link_issued_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"shared_at" timestamp with time zone,
	"shared_by_user_id" uuid,
	"stopped_at" timestamp with time zone,
	"stopped_by_user_id" uuid,
	"respondent_name" text,
	"respondent_role" text,
	"last_opened_at" timestamp with time zone,
	"last_answered_at" timestamp with time zone,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employer_shortlists_title_chk" CHECK (btrim("employer_shortlists"."title") <> '' and char_length("employer_shortlists"."title") <= 120),
	CONSTRAINT "employer_shortlists_message_chk" CHECK ("employer_shortlists"."message_to_employer" is null or char_length("employer_shortlists"."message_to_employer") <= 1000),
	CONSTRAINT "employer_shortlists_link_version_chk" CHECK ("employer_shortlists"."link_version" >= 0),
	CONSTRAINT "employer_shortlists_shared_chk" CHECK ("employer_shortlists"."status" = 'draft' or ("employer_shortlists"."link_version" > 0 and "employer_shortlists"."shared_at" is not null and "employer_shortlists"."link_issued_at" is not null and "employer_shortlists"."expires_at" is not null)),
	CONSTRAINT "employer_shortlists_stopped_chk" CHECK ("employer_shortlists"."status" <> 'stopped' or "employer_shortlists"."stopped_at" is not null),
	CONSTRAINT "employer_shortlists_respondent_chk" CHECK (("employer_shortlists"."respondent_name" is null or char_length("employer_shortlists"."respondent_name") <= 120) and ("employer_shortlists"."respondent_role" is null or char_length("employer_shortlists"."respondent_role") <= 120))
);
--> statement-breakpoint
CREATE TABLE "worker_returns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cv_submission_id" uuid NOT NULL,
	"status" text NOT NULL,
	"source" text NOT NULL,
	"contract_ends_on" date,
	"returned_on" date,
	"available_from" date,
	"available_since" timestamp with time zone,
	"country_codes" text[] DEFAULT '{}'::text[] NOT NULL,
	"trades" text[] DEFAULT '{}'::text[] NOT NULL,
	"worker_note" text,
	"staff_note" text,
	"updated_by_user_id" uuid,
	"reminded_at" timestamp with time zone,
	"outcome" text,
	"new_cv_submission_id" uuid,
	"closed_at" timestamp with time zone,
	"closed_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "worker_returns_available_chk" CHECK ("worker_returns"."status" <> 'available' or ("worker_returns"."available_from" is not null and "worker_returns"."available_since" is not null)),
	CONSTRAINT "worker_returns_abroad_chk" CHECK ("worker_returns"."status" <> 'abroad' or "worker_returns"."contract_ends_on" is not null),
	CONSTRAINT "worker_returns_closed_chk" CHECK (("worker_returns"."status" = 'closed') = ("worker_returns"."closed_at" is not null and "worker_returns"."outcome" is not null)),
	CONSTRAINT "worker_returns_new_cv_chk" CHECK ("worker_returns"."new_cv_submission_id" is null or ("worker_returns"."outcome" = 'redeployed' and "worker_returns"."new_cv_submission_id" <> "worker_returns"."cv_submission_id")),
	CONSTRAINT "worker_returns_lists_chk" CHECK (cardinality("worker_returns"."country_codes") <= 5 and cardinality("worker_returns"."trades") <= 3),
	CONSTRAINT "worker_returns_notes_chk" CHECK (("worker_returns"."worker_note" is null or char_length("worker_returns"."worker_note") <= 500) and ("worker_returns"."staff_note" is null or char_length("worker_returns"."staff_note") <= 1000))
);
--> statement-breakpoint
ALTER TABLE "staff_verification_identifiers" ADD CONSTRAINT "staff_verification_identifiers_verification_fk" FOREIGN KEY ("verification_id") REFERENCES "public"."staff_verifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_verifications" ADD CONSTRAINT "staff_verifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_verifications" ADD CONSTRAINT "staff_verifications_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_verifications" ADD CONSTRAINT "staff_verifications_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_shortlist_events" ADD CONSTRAINT "employer_shortlist_events_shortlist_fk" FOREIGN KEY ("shortlist_id") REFERENCES "public"."employer_shortlists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_shortlist_events" ADD CONSTRAINT "employer_shortlist_events_item_fk" FOREIGN KEY ("item_id") REFERENCES "public"."employer_shortlist_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_shortlist_items" ADD CONSTRAINT "employer_shortlist_items_shortlist_id_employer_shortlists_id_fk" FOREIGN KEY ("shortlist_id") REFERENCES "public"."employer_shortlists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_shortlist_items" ADD CONSTRAINT "employer_shortlist_items_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_shortlist_items" ADD CONSTRAINT "employer_shortlist_items_candidate_id_candidate_profiles_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_shortlist_items" ADD CONSTRAINT "employer_shortlist_items_cv_copy_file_id_files_id_fk" FOREIGN KEY ("cv_copy_file_id") REFERENCES "public"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_shortlist_items" ADD CONSTRAINT "employer_shortlist_items_consent_by_user_id_users_id_fk" FOREIGN KEY ("consent_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_shortlist_items" ADD CONSTRAINT "employer_shortlist_items_added_by_user_id_users_id_fk" FOREIGN KEY ("added_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_shortlists" ADD CONSTRAINT "employer_shortlists_requirement_id_requirement_requests_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "public"."requirement_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_shortlists" ADD CONSTRAINT "employer_shortlists_shared_by_user_id_users_id_fk" FOREIGN KEY ("shared_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_shortlists" ADD CONSTRAINT "employer_shortlists_stopped_by_user_id_users_id_fk" FOREIGN KEY ("stopped_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_shortlists" ADD CONSTRAINT "employer_shortlists_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_returns" ADD CONSTRAINT "worker_returns_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_returns" ADD CONSTRAINT "worker_returns_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_returns" ADD CONSTRAINT "worker_returns_new_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("new_cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_returns" ADD CONSTRAINT "worker_returns_closed_by_user_id_users_id_fk" FOREIGN KEY ("closed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "staff_verification_identifiers_value_uq" ON "staff_verification_identifiers" USING btree ("kind","value");--> statement-breakpoint
CREATE INDEX "staff_verification_identifiers_verification_idx" ON "staff_verification_identifiers" USING btree ("verification_id");--> statement-breakpoint
CREATE UNIQUE INDEX "staff_verifications_user_uq" ON "staff_verifications" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "staff_verifications_created_by_idx" ON "staff_verifications" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE INDEX "staff_verifications_updated_by_idx" ON "staff_verifications" USING btree ("updated_by_user_id");--> statement-breakpoint
CREATE INDEX "employer_shortlist_events_shortlist_idx" ON "employer_shortlist_events" USING btree ("shortlist_id","created_at");--> statement-breakpoint
CREATE INDEX "employer_shortlist_events_item_idx" ON "employer_shortlist_events" USING btree ("item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "employer_shortlist_items_number_uq" ON "employer_shortlist_items" USING btree ("shortlist_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "employer_shortlist_items_cv_uq" ON "employer_shortlist_items" USING btree ("shortlist_id","cv_submission_id") WHERE "employer_shortlist_items"."cv_submission_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "employer_shortlist_items_candidate_uq" ON "employer_shortlist_items" USING btree ("shortlist_id","candidate_id") WHERE "employer_shortlist_items"."candidate_id" is not null;--> statement-breakpoint
CREATE INDEX "employer_shortlist_items_cv_idx" ON "employer_shortlist_items" USING btree ("cv_submission_id");--> statement-breakpoint
CREATE INDEX "employer_shortlist_items_candidate_idx" ON "employer_shortlist_items" USING btree ("candidate_id");--> statement-breakpoint
CREATE INDEX "employer_shortlist_items_cv_copy_file_idx" ON "employer_shortlist_items" USING btree ("cv_copy_file_id");--> statement-breakpoint
CREATE INDEX "employer_shortlist_items_consent_by_idx" ON "employer_shortlist_items" USING btree ("consent_by_user_id");--> statement-breakpoint
CREATE INDEX "employer_shortlist_items_added_by_idx" ON "employer_shortlist_items" USING btree ("added_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "employer_shortlists_code_uq" ON "employer_shortlists" USING btree ("code");--> statement-breakpoint
CREATE INDEX "employer_shortlists_requirement_idx" ON "employer_shortlists" USING btree ("requirement_id","created_at");--> statement-breakpoint
CREATE INDEX "employer_shortlists_shared_by_idx" ON "employer_shortlists" USING btree ("shared_by_user_id");--> statement-breakpoint
CREATE INDEX "employer_shortlists_stopped_by_idx" ON "employer_shortlists" USING btree ("stopped_by_user_id");--> statement-breakpoint
CREATE INDEX "employer_shortlists_created_by_idx" ON "employer_shortlists" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "worker_returns_cv_uq" ON "worker_returns" USING btree ("cv_submission_id");--> statement-breakpoint
CREATE INDEX "worker_returns_status_idx" ON "worker_returns" USING btree ("status","available_from");--> statement-breakpoint
CREATE INDEX "worker_returns_contract_end_idx" ON "worker_returns" USING btree ("contract_ends_on") WHERE "worker_returns"."status" = 'abroad';--> statement-breakpoint
CREATE INDEX "worker_returns_closed_idx" ON "worker_returns" USING btree ("closed_at") WHERE "worker_returns"."status" = 'closed';--> statement-breakpoint
CREATE INDEX "worker_returns_new_cv_idx" ON "worker_returns" USING btree ("new_cv_submission_id");--> statement-breakpoint
CREATE INDEX "worker_returns_updated_by_idx" ON "worker_returns" USING btree ("updated_by_user_id");--> statement-breakpoint
CREATE INDEX "worker_returns_closed_by_idx" ON "worker_returns" USING btree ("closed_by_user_id");