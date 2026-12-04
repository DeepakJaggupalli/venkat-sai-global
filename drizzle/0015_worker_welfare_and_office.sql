CREATE TABLE "worker_family_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cv_submission_id" uuid NOT NULL,
	"slot" smallint NOT NULL,
	"name" text NOT NULL,
	"relation" text NOT NULL,
	"phone" text NOT NULL,
	"channel" text DEFAULT 'whatsapp' NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"consent_version" text NOT NULL,
	"consented_at" timestamp with time zone DEFAULT now() NOT NULL,
	"consent_source" text NOT NULL,
	"added_by_user_id" uuid,
	"messages_stopped_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "worker_family_contacts_slot_chk" CHECK ("worker_family_contacts"."slot" in (1, 2)),
	CONSTRAINT "worker_family_contacts_name_chk" CHECK (btrim("worker_family_contacts"."name") <> '' and char_length("worker_family_contacts"."name") <= 80),
	CONSTRAINT "worker_family_contacts_phone_chk" CHECK ("worker_family_contacts"."phone" ~ '^[+][1-9][0-9]{6,14}$'),
	CONSTRAINT "worker_family_contacts_consent_version_chk" CHECK (btrim("worker_family_contacts"."consent_version") <> '' and char_length("worker_family_contacts"."consent_version") <= 40)
);
--> statement-breakpoint
CREATE TABLE "worker_family_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contact_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"checkin_id" uuid,
	"route" text NOT NULL,
	"status" text DEFAULT 'to_send' NOT NULL,
	"sent_at" timestamp with time zone,
	"sent_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "worker_family_messages_checkin_chk" CHECK (("worker_family_messages"."kind" = 'checkin_safe') = ("worker_family_messages"."checkin_id" is not null)),
	CONSTRAINT "worker_family_messages_sent_chk" CHECK (("worker_family_messages"."status" = 'sent') = ("worker_family_messages"."sent_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "help_request_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"help_request_id" uuid NOT NULL,
	"action" text NOT NULL,
	"actor_user_id" uuid,
	"note" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "help_request_events_note_chk" CHECK ("help_request_events"."note" is null or char_length("help_request_events"."note") <= 1000)
);
--> statement-breakpoint
CREATE TABLE "help_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"source" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"cv_submission_id" uuid,
	"requester_user_id" uuid,
	"family_contact_id" uuid,
	"message" text,
	"contact_phone" text NOT NULL,
	"whatsapp_phone" text,
	"country_code" char(2),
	"locale" text,
	"assigned_to_user_id" uuid,
	"acknowledged_at" timestamp with time zone,
	"last_alerted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reminded_at" timestamp with time zone,
	"outcome" text,
	"resolution_note" text,
	"resolved_at" timestamp with time zone,
	"resolved_by_user_id" uuid,
	"ip_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "help_requests_owner_chk" CHECK (("help_requests"."cv_submission_id" is not null or "help_requests"."requester_user_id" is not null) and ("help_requests"."source" <> 'checkin_link' or "help_requests"."cv_submission_id" is not null) and ("help_requests"."source" <> 'talent_portal' or "help_requests"."requester_user_id" is not null) and ("help_requests"."source" <> 'family' or "help_requests"."cv_submission_id" is not null)),
	CONSTRAINT "help_requests_phones_chk" CHECK ("help_requests"."contact_phone" ~ '^[+][1-9][0-9]{6,14}$' and ("help_requests"."whatsapp_phone" is null or "help_requests"."whatsapp_phone" ~ '^[+][1-9][0-9]{6,14}$')),
	CONSTRAINT "help_requests_text_chk" CHECK (("help_requests"."message" is null or char_length("help_requests"."message") <= 1000) and ("help_requests"."resolution_note" is null or char_length("help_requests"."resolution_note") <= 1000) and ("help_requests"."locale" is null or char_length("help_requests"."locale") <= 12)),
	CONSTRAINT "help_requests_resolved_chk" CHECK (("help_requests"."status" = 'resolved') = ("help_requests"."resolved_at" is not null) and ("help_requests"."status" = 'resolved') = ("help_requests"."outcome" is not null) and ("help_requests"."status" <> 'resolved' or "help_requests"."resolution_note" is not null))
);
--> statement-breakpoint
CREATE TABLE "worker_contract_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cv_submission_id" uuid NOT NULL,
	"organization_id" uuid,
	"answer" text NOT NULL,
	"comment" text,
	"source" text NOT NULL,
	"checkin_id" uuid,
	"answered_by_user_id" uuid,
	"answered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text NOT NULL,
	"outcome" text,
	"staff_note" text,
	"resolved_at" timestamp with time zone,
	"resolved_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "worker_contract_checks_comment_chk" CHECK ("worker_contract_checks"."comment" is null or char_length("worker_contract_checks"."comment") <= 1000),
	CONSTRAINT "worker_contract_checks_note_chk" CHECK ("worker_contract_checks"."staff_note" is null or char_length("worker_contract_checks"."staff_note") <= 1000),
	CONSTRAINT "worker_contract_checks_status_chk" CHECK (("worker_contract_checks"."answer" = 'yes') = ("worker_contract_checks"."status" = 'ok')),
	CONSTRAINT "worker_contract_checks_resolved_chk" CHECK (("worker_contract_checks"."status" = 'resolved') = ("worker_contract_checks"."resolved_at" is not null and "worker_contract_checks"."outcome" is not null))
);
--> statement-breakpoint
CREATE TABLE "employer_papers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requirement_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text,
	"file_id" uuid NOT NULL,
	"reference_number" text,
	"issued_on" date,
	"expires_on" date,
	"attestation_status" text DEFAULT 'pending' NOT NULL,
	"attested_on" date,
	"notes" text,
	"expiry_alerted_for" date,
	"expired_alerted_for" date,
	"uploaded_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employer_papers_title_chk" CHECK ("employer_papers"."title" is null or (btrim("employer_papers"."title") <> '' and char_length("employer_papers"."title") <= 120)),
	CONSTRAINT "employer_papers_other_title_chk" CHECK ("employer_papers"."kind" <> 'other' or "employer_papers"."title" is not null),
	CONSTRAINT "employer_papers_reference_chk" CHECK ("employer_papers"."reference_number" is null or (btrim("employer_papers"."reference_number") <> '' and char_length("employer_papers"."reference_number") <= 80)),
	CONSTRAINT "employer_papers_notes_chk" CHECK ("employer_papers"."notes" is null or char_length("employer_papers"."notes") <= 1000),
	CONSTRAINT "employer_papers_dates_chk" CHECK ("employer_papers"."issued_on" is null or "employer_papers"."expires_on" is null or "employer_papers"."expires_on" >= "employer_papers"."issued_on"),
	CONSTRAINT "employer_papers_attested_chk" CHECK ("employer_papers"."attested_on" is null or ("employer_papers"."attestation_status" = 'attested' and ("employer_papers"."issued_on" is null or "employer_papers"."attested_on" >= "employer_papers"."issued_on")))
);
--> statement-breakpoint
CREATE TABLE "requirement_costs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requirement_id" uuid NOT NULL,
	"category" text NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"spent_on" date NOT NULL,
	"paid_to" text NOT NULL,
	"note" text,
	"receipt_file_id" uuid,
	"created_by_user_id" uuid,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "requirement_costs_amount_chk" CHECK ("requirement_costs"."amount_minor" > 0),
	CONSTRAINT "requirement_costs_paid_to_chk" CHECK (btrim("requirement_costs"."paid_to") <> '' and char_length("requirement_costs"."paid_to") <= 120),
	CONSTRAINT "requirement_costs_note_chk" CHECK ("requirement_costs"."note" is null or char_length("requirement_costs"."note") <= 500)
);
--> statement-breakpoint
CREATE TABLE "requirement_invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requirement_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"linked_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employer_watch_allowances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"flag_id" uuid NOT NULL,
	"requirement_id" uuid,
	"candidate_id" uuid,
	"cv_submission_id" uuid,
	"reason" text NOT NULL,
	"allowed_by_user_id" uuid,
	"revoked_at" timestamp with time zone,
	"revoked_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employer_watch_allowances_subject_chk" CHECK (num_nonnulls("employer_watch_allowances"."requirement_id", "employer_watch_allowances"."candidate_id", "employer_watch_allowances"."cv_submission_id") = 1),
	CONSTRAINT "employer_watch_allowances_reason_chk" CHECK (btrim("employer_watch_allowances"."reason") <> '' and char_length("employer_watch_allowances"."reason") <= 500),
	CONSTRAINT "employer_watch_allowances_revoked_chk" CHECK ("employer_watch_allowances"."revoked_by_user_id" is null or "employer_watch_allowances"."revoked_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "employer_watch_flags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"level" text NOT NULL,
	"reason" text NOT NULL,
	"details" text NOT NULL,
	"source" text DEFAULT 'staff' NOT NULL,
	"cv_submission_id" uuid,
	"flagged_by_user_id" uuid,
	"cleared_at" timestamp with time zone,
	"cleared_by_user_id" uuid,
	"clear_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employer_watch_flags_details_chk" CHECK (btrim("employer_watch_flags"."details") <> '' and char_length("employer_watch_flags"."details") <= 1000),
	CONSTRAINT "employer_watch_flags_cleared_chk" CHECK (("employer_watch_flags"."cleared_at" is null) = ("employer_watch_flags"."clear_reason" is null)),
	CONSTRAINT "employer_watch_flags_clear_reason_chk" CHECK ("employer_watch_flags"."clear_reason" is null or (btrim("employer_watch_flags"."clear_reason") <> '' and char_length("employer_watch_flags"."clear_reason") <= 500))
);
--> statement-breakpoint
ALTER TABLE "worker_family_contacts" ADD CONSTRAINT "worker_family_contacts_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_family_contacts" ADD CONSTRAINT "worker_family_contacts_added_by_user_id_users_id_fk" FOREIGN KEY ("added_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_family_messages" ADD CONSTRAINT "worker_family_messages_contact_id_worker_family_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."worker_family_contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_family_messages" ADD CONSTRAINT "worker_family_messages_checkin_id_worker_checkins_id_fk" FOREIGN KEY ("checkin_id") REFERENCES "public"."worker_checkins"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_family_messages" ADD CONSTRAINT "worker_family_messages_sent_by_user_id_users_id_fk" FOREIGN KEY ("sent_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_request_events" ADD CONSTRAINT "help_request_events_help_request_id_help_requests_id_fk" FOREIGN KEY ("help_request_id") REFERENCES "public"."help_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_request_events" ADD CONSTRAINT "help_request_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_requests" ADD CONSTRAINT "help_requests_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_requests" ADD CONSTRAINT "help_requests_requester_user_id_users_id_fk" FOREIGN KEY ("requester_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_requests" ADD CONSTRAINT "help_requests_family_contact_id_worker_family_contacts_id_fk" FOREIGN KEY ("family_contact_id") REFERENCES "public"."worker_family_contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_requests" ADD CONSTRAINT "help_requests_country_code_countries_code_fk" FOREIGN KEY ("country_code") REFERENCES "public"."countries"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_requests" ADD CONSTRAINT "help_requests_assigned_to_user_id_users_id_fk" FOREIGN KEY ("assigned_to_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_requests" ADD CONSTRAINT "help_requests_resolved_by_user_id_users_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_contract_checks" ADD CONSTRAINT "worker_contract_checks_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_contract_checks" ADD CONSTRAINT "worker_contract_checks_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_contract_checks" ADD CONSTRAINT "worker_contract_checks_checkin_id_worker_checkins_id_fk" FOREIGN KEY ("checkin_id") REFERENCES "public"."worker_checkins"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_contract_checks" ADD CONSTRAINT "worker_contract_checks_answered_by_user_id_users_id_fk" FOREIGN KEY ("answered_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_contract_checks" ADD CONSTRAINT "worker_contract_checks_resolved_by_user_id_users_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_papers" ADD CONSTRAINT "employer_papers_requirement_id_requirement_requests_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "public"."requirement_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_papers" ADD CONSTRAINT "employer_papers_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_papers" ADD CONSTRAINT "employer_papers_uploaded_by_user_id_users_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_costs" ADD CONSTRAINT "requirement_costs_requirement_id_requirement_requests_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "public"."requirement_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_costs" ADD CONSTRAINT "requirement_costs_currency_currencies_code_fk" FOREIGN KEY ("currency") REFERENCES "public"."currencies"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_costs" ADD CONSTRAINT "requirement_costs_receipt_file_id_files_id_fk" FOREIGN KEY ("receipt_file_id") REFERENCES "public"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_costs" ADD CONSTRAINT "requirement_costs_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_invoices" ADD CONSTRAINT "requirement_invoices_requirement_id_requirement_requests_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "public"."requirement_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_invoices" ADD CONSTRAINT "requirement_invoices_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_invoices" ADD CONSTRAINT "requirement_invoices_linked_by_user_id_users_id_fk" FOREIGN KEY ("linked_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_watch_allowances" ADD CONSTRAINT "employer_watch_allowances_flag_id_employer_watch_flags_id_fk" FOREIGN KEY ("flag_id") REFERENCES "public"."employer_watch_flags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_watch_allowances" ADD CONSTRAINT "employer_watch_allowances_allowed_by_user_id_users_id_fk" FOREIGN KEY ("allowed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_watch_allowances" ADD CONSTRAINT "employer_watch_allowances_revoked_by_user_id_users_id_fk" FOREIGN KEY ("revoked_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_watch_allowances" ADD CONSTRAINT "employer_watch_allowances_requirement_fk" FOREIGN KEY ("requirement_id") REFERENCES "public"."requirement_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_watch_allowances" ADD CONSTRAINT "employer_watch_allowances_candidate_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_watch_allowances" ADD CONSTRAINT "employer_watch_allowances_cv_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_watch_flags" ADD CONSTRAINT "employer_watch_flags_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_watch_flags" ADD CONSTRAINT "employer_watch_flags_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_watch_flags" ADD CONSTRAINT "employer_watch_flags_flagged_by_user_id_users_id_fk" FOREIGN KEY ("flagged_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_watch_flags" ADD CONSTRAINT "employer_watch_flags_cleared_by_user_id_users_id_fk" FOREIGN KEY ("cleared_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "worker_family_contacts_cv_slot_uq" ON "worker_family_contacts" USING btree ("cv_submission_id","slot");--> statement-breakpoint
CREATE UNIQUE INDEX "worker_family_contacts_cv_phone_uq" ON "worker_family_contacts" USING btree ("cv_submission_id","phone");--> statement-breakpoint
CREATE INDEX "worker_family_contacts_added_by_idx" ON "worker_family_contacts" USING btree ("added_by_user_id");--> statement-breakpoint
CREATE INDEX "worker_family_messages_contact_idx" ON "worker_family_messages" USING btree ("contact_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "worker_family_messages_welcome_uq" ON "worker_family_messages" USING btree ("contact_id") WHERE "worker_family_messages"."kind" = 'welcome';--> statement-breakpoint
CREATE UNIQUE INDEX "worker_family_messages_checkin_uq" ON "worker_family_messages" USING btree ("contact_id","checkin_id") WHERE "worker_family_messages"."checkin_id" is not null;--> statement-breakpoint
CREATE INDEX "worker_family_messages_status_idx" ON "worker_family_messages" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "worker_family_messages_checkin_idx" ON "worker_family_messages" USING btree ("checkin_id");--> statement-breakpoint
CREATE INDEX "worker_family_messages_sent_by_idx" ON "worker_family_messages" USING btree ("sent_by_user_id");--> statement-breakpoint
CREATE INDEX "help_request_events_request_idx" ON "help_request_events" USING btree ("help_request_id","created_at");--> statement-breakpoint
CREATE INDEX "help_request_events_actor_idx" ON "help_request_events" USING btree ("actor_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "help_requests_code_uq" ON "help_requests" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "help_requests_open_cv_uq" ON "help_requests" USING btree ("cv_submission_id") WHERE "help_requests"."status" <> 'resolved';--> statement-breakpoint
CREATE UNIQUE INDEX "help_requests_open_user_uq" ON "help_requests" USING btree ("requester_user_id") WHERE "help_requests"."status" <> 'resolved';--> statement-breakpoint
CREATE INDEX "help_requests_status_idx" ON "help_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "help_requests_cv_idx" ON "help_requests" USING btree ("cv_submission_id","created_at");--> statement-breakpoint
CREATE INDEX "help_requests_requester_idx" ON "help_requests" USING btree ("requester_user_id","created_at");--> statement-breakpoint
CREATE INDEX "help_requests_family_contact_idx" ON "help_requests" USING btree ("family_contact_id","created_at");--> statement-breakpoint
CREATE INDEX "help_requests_assignee_idx" ON "help_requests" USING btree ("assigned_to_user_id","status");--> statement-breakpoint
CREATE INDEX "help_requests_resolved_by_idx" ON "help_requests" USING btree ("resolved_by_user_id");--> statement-breakpoint
CREATE INDEX "help_requests_country_idx" ON "help_requests" USING btree ("country_code");--> statement-breakpoint
CREATE UNIQUE INDEX "worker_contract_checks_cv_uq" ON "worker_contract_checks" USING btree ("cv_submission_id");--> statement-breakpoint
CREATE INDEX "worker_contract_checks_status_idx" ON "worker_contract_checks" USING btree ("status","answered_at");--> statement-breakpoint
CREATE INDEX "worker_contract_checks_org_idx" ON "worker_contract_checks" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "worker_contract_checks_checkin_idx" ON "worker_contract_checks" USING btree ("checkin_id");--> statement-breakpoint
CREATE INDEX "worker_contract_checks_answered_by_idx" ON "worker_contract_checks" USING btree ("answered_by_user_id");--> statement-breakpoint
CREATE INDEX "worker_contract_checks_resolved_by_idx" ON "worker_contract_checks" USING btree ("resolved_by_user_id");--> statement-breakpoint
CREATE INDEX "employer_papers_requirement_idx" ON "employer_papers" USING btree ("requirement_id","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "employer_papers_file_uq" ON "employer_papers" USING btree ("file_id");--> statement-breakpoint
CREATE INDEX "employer_papers_uploaded_by_idx" ON "employer_papers" USING btree ("uploaded_by_user_id");--> statement-breakpoint
CREATE INDEX "employer_papers_expiry_idx" ON "employer_papers" USING btree ("expires_on");--> statement-breakpoint
CREATE INDEX "requirement_costs_requirement_idx" ON "requirement_costs" USING btree ("requirement_id","spent_on");--> statement-breakpoint
CREATE INDEX "requirement_costs_spent_on_idx" ON "requirement_costs" USING btree ("spent_on") WHERE "requirement_costs"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "requirement_costs_currency_idx" ON "requirement_costs" USING btree ("currency");--> statement-breakpoint
CREATE INDEX "requirement_costs_receipt_file_idx" ON "requirement_costs" USING btree ("receipt_file_id");--> statement-breakpoint
CREATE INDEX "requirement_costs_created_by_idx" ON "requirement_costs" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "requirement_invoices_invoice_uq" ON "requirement_invoices" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "requirement_invoices_requirement_idx" ON "requirement_invoices" USING btree ("requirement_id");--> statement-breakpoint
CREATE INDEX "requirement_invoices_linked_by_idx" ON "requirement_invoices" USING btree ("linked_by_user_id");--> statement-breakpoint
CREATE INDEX "employer_watch_allowances_flag_idx" ON "employer_watch_allowances" USING btree ("flag_id");--> statement-breakpoint
CREATE UNIQUE INDEX "employer_watch_allowances_live_uq" ON "employer_watch_allowances" USING btree ("flag_id",coalesce("requirement_id", "candidate_id", "cv_submission_id")) WHERE "employer_watch_allowances"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX "employer_watch_allowances_requirement_idx" ON "employer_watch_allowances" USING btree ("requirement_id");--> statement-breakpoint
CREATE INDEX "employer_watch_allowances_candidate_idx" ON "employer_watch_allowances" USING btree ("candidate_id");--> statement-breakpoint
CREATE INDEX "employer_watch_allowances_cv_idx" ON "employer_watch_allowances" USING btree ("cv_submission_id");--> statement-breakpoint
CREATE INDEX "employer_watch_allowances_allowed_by_idx" ON "employer_watch_allowances" USING btree ("allowed_by_user_id");--> statement-breakpoint
CREATE INDEX "employer_watch_allowances_revoked_by_idx" ON "employer_watch_allowances" USING btree ("revoked_by_user_id");--> statement-breakpoint
CREATE INDEX "employer_watch_flags_org_idx" ON "employer_watch_flags" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "employer_watch_flags_active_idx" ON "employer_watch_flags" USING btree ("organization_id","level") WHERE "employer_watch_flags"."cleared_at" is null;--> statement-breakpoint
CREATE INDEX "employer_watch_flags_cv_idx" ON "employer_watch_flags" USING btree ("cv_submission_id");--> statement-breakpoint
CREATE INDEX "employer_watch_flags_flagged_by_idx" ON "employer_watch_flags" USING btree ("flagged_by_user_id");--> statement-breakpoint
CREATE INDEX "employer_watch_flags_cleared_by_idx" ON "employer_watch_flags" USING btree ("cleared_by_user_id");