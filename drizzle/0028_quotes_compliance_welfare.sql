CREATE TABLE "employer_quote_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"quote_id" uuid NOT NULL,
	"requirement_line_id" uuid,
	"kind" text DEFAULT 'per_worker' NOT NULL,
	"label" text NOT NULL,
	"workers" integer,
	"unit_amount_minor" bigint NOT NULL,
	"amount_minor" bigint NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employer_quote_lines_label_chk" CHECK (btrim("employer_quote_lines"."label") <> '' and char_length("employer_quote_lines"."label") <= 160),
	CONSTRAINT "employer_quote_lines_amount_chk" CHECK ("employer_quote_lines"."unit_amount_minor" >= 0 and "employer_quote_lines"."amount_minor" >= 0),
	CONSTRAINT "employer_quote_lines_workers_chk" CHECK (("employer_quote_lines"."kind" = 'per_worker' and "employer_quote_lines"."workers" is not null and "employer_quote_lines"."workers" between 1 and 10000) or ("employer_quote_lines"."kind" = 'fixed' and "employer_quote_lines"."workers" is null))
);
--> statement-breakpoint
CREATE TABLE "employer_quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"requirement_id" uuid NOT NULL,
	"organization_id" uuid,
	"replaces_quote_id" uuid,
	"title" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"currency" char(3) NOT NULL,
	"total_minor" bigint DEFAULT 0 NOT NULL,
	"valid_until" date NOT NULL,
	"payment_terms_days" smallint,
	"advance_basis_points" integer,
	"replacement_days" smallint,
	"terms" text,
	"tax_note" text,
	"recipient_name" text,
	"recipient_email" text,
	"link_version" integer DEFAULT 0 NOT NULL,
	"link_issued_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"sent_by_user_id" uuid,
	"last_viewed_at" timestamp with time zone,
	"accept_code_hash" text,
	"accept_code_expires_at" timestamp with time zone,
	"accept_code_tries" smallint DEFAULT 0 NOT NULL,
	"accept_code_sent_at" timestamp with time zone,
	"accepted_via" text,
	"accepted_name" text,
	"accepted_email" text,
	"accepted_designation" text,
	"accepted_at" timestamp with time zone,
	"accepted_by_user_id" uuid,
	"accept_ip_hash" text,
	"declined_at" timestamp with time zone,
	"decline_reason" text,
	"withdrawn_at" timestamp with time zone,
	"withdrawn_by_user_id" uuid,
	"contract_id" uuid,
	"advance_invoice_id" uuid,
	"internal_note" text,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employer_quotes_replaces_chk" CHECK ("employer_quotes"."replaces_quote_id" is null or "employer_quotes"."replaces_quote_id" <> "employer_quotes"."id"),
	CONSTRAINT "employer_quotes_title_chk" CHECK (btrim("employer_quotes"."title") <> '' and char_length("employer_quotes"."title") <= 160),
	CONSTRAINT "employer_quotes_total_chk" CHECK ("employer_quotes"."total_minor" >= 0),
	CONSTRAINT "employer_quotes_payment_terms_chk" CHECK ("employer_quotes"."payment_terms_days" is null or "employer_quotes"."payment_terms_days" between 0 and 365),
	CONSTRAINT "employer_quotes_advance_chk" CHECK ("employer_quotes"."advance_basis_points" is null or "employer_quotes"."advance_basis_points" between 1 and 10000),
	CONSTRAINT "employer_quotes_replacement_chk" CHECK ("employer_quotes"."replacement_days" is null or "employer_quotes"."replacement_days" between 1 and 730),
	CONSTRAINT "employer_quotes_text_chk" CHECK (("employer_quotes"."terms" is null or char_length("employer_quotes"."terms") <= 4000) and ("employer_quotes"."tax_note" is null or char_length("employer_quotes"."tax_note") <= 300) and ("employer_quotes"."internal_note" is null or char_length("employer_quotes"."internal_note") <= 1000) and ("employer_quotes"."decline_reason" is null or char_length("employer_quotes"."decline_reason") <= 500)),
	CONSTRAINT "employer_quotes_people_chk" CHECK (("employer_quotes"."recipient_name" is null or char_length("employer_quotes"."recipient_name") <= 120) and ("employer_quotes"."accepted_name" is null or char_length("employer_quotes"."accepted_name") <= 120) and ("employer_quotes"."accepted_designation" is null or char_length("employer_quotes"."accepted_designation") <= 120)),
	CONSTRAINT "employer_quotes_email_chk" CHECK (("employer_quotes"."recipient_email" is null or "employer_quotes"."recipient_email" = lower("employer_quotes"."recipient_email")) and ("employer_quotes"."accepted_email" is null or "employer_quotes"."accepted_email" = lower("employer_quotes"."accepted_email"))),
	CONSTRAINT "employer_quotes_link_version_chk" CHECK ("employer_quotes"."link_version" >= 0),
	CONSTRAINT "employer_quotes_code_tries_chk" CHECK ("employer_quotes"."accept_code_tries" between 0 and 20),
	CONSTRAINT "employer_quotes_code_chk" CHECK (("employer_quotes"."accept_code_hash" is null) = ("employer_quotes"."accept_code_expires_at" is null)),
	CONSTRAINT "employer_quotes_sent_chk" CHECK ("employer_quotes"."status" = 'draft' or ("employer_quotes"."sent_at" is not null and "employer_quotes"."link_version" > 0)),
	CONSTRAINT "employer_quotes_accepted_chk" CHECK (("employer_quotes"."status" = 'accepted') = ("employer_quotes"."accepted_at" is not null) and ("employer_quotes"."accepted_at" is null or ("employer_quotes"."accepted_via" is not null and "employer_quotes"."accepted_name" is not null and "employer_quotes"."accepted_email" is not null))),
	CONSTRAINT "employer_quotes_portal_chk" CHECK ("employer_quotes"."accepted_via" is distinct from 'portal' or "employer_quotes"."accepted_by_user_id" is not null),
	CONSTRAINT "employer_quotes_declined_chk" CHECK (("employer_quotes"."status" = 'declined') = ("employer_quotes"."declined_at" is not null)),
	CONSTRAINT "employer_quotes_withdrawn_chk" CHECK (("employer_quotes"."status" = 'withdrawn') = ("employer_quotes"."withdrawn_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "compliance_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"reference" text,
	"authority" text,
	"due_on" date NOT NULL,
	"remind_days_before" smallint,
	"repeat" text DEFAULT 'none' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"done_on" date,
	"done_by_user_id" uuid,
	"amount_minor" bigint,
	"currency" char(3),
	"file_id" uuid,
	"official_url" text,
	"owner_user_id" uuid,
	"previous_item_id" uuid,
	"alerted_for" date,
	"overdue_alerted_for" date,
	"notes" text,
	"created_by_user_id" uuid,
	"updated_by_user_id" uuid,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "compliance_items_title_chk" CHECK (btrim("compliance_items"."title") <> '' and char_length("compliance_items"."title") <= 160),
	CONSTRAINT "compliance_items_text_chk" CHECK (("compliance_items"."reference" is null or char_length("compliance_items"."reference") <= 80) and ("compliance_items"."authority" is null or char_length("compliance_items"."authority") <= 120) and ("compliance_items"."notes" is null or char_length("compliance_items"."notes") <= 1000)),
	CONSTRAINT "compliance_items_remind_chk" CHECK ("compliance_items"."remind_days_before" is null or "compliance_items"."remind_days_before" between 0 and 365),
	CONSTRAINT "compliance_items_done_chk" CHECK (("compliance_items"."status" = 'done') = ("compliance_items"."done_on" is not null)),
	CONSTRAINT "compliance_items_amount_chk" CHECK (("compliance_items"."amount_minor" is null) = ("compliance_items"."currency" is null) and coalesce("compliance_items"."amount_minor", 0) >= 0),
	CONSTRAINT "compliance_items_url_chk" CHECK ("compliance_items"."official_url" is null or ("compliance_items"."official_url" ~ '^https://' and char_length("compliance_items"."official_url") <= 500)),
	CONSTRAINT "compliance_items_previous_chk" CHECK ("compliance_items"."previous_item_id" is null or "compliance_items"."previous_item_id" <> "compliance_items"."id")
);
--> statement-breakpoint
CREATE TABLE "emigrate_permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requirement_id" uuid NOT NULL,
	"demand_reference" text NOT NULL,
	"permission_number" text,
	"status" text DEFAULT 'applied' NOT NULL,
	"applied_on" date,
	"approved_on" date,
	"valid_until" date,
	"approved_workers" integer,
	"employer_paper_id" uuid,
	"file_id" uuid,
	"expiry_alerted_for" date,
	"notes" text,
	"created_by_user_id" uuid,
	"updated_by_user_id" uuid,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "emigrate_permissions_demand_chk" CHECK (btrim("emigrate_permissions"."demand_reference") <> '' and char_length("emigrate_permissions"."demand_reference") <= 80),
	CONSTRAINT "emigrate_permissions_number_chk" CHECK ("emigrate_permissions"."permission_number" is null or (btrim("emigrate_permissions"."permission_number") <> '' and char_length("emigrate_permissions"."permission_number") <= 80)),
	CONSTRAINT "emigrate_permissions_workers_chk" CHECK ("emigrate_permissions"."approved_workers" is null or "emigrate_permissions"."approved_workers" between 1 and 10000),
	CONSTRAINT "emigrate_permissions_dates_chk" CHECK ("emigrate_permissions"."approved_on" is null or "emigrate_permissions"."applied_on" is null or "emigrate_permissions"."approved_on" >= "emigrate_permissions"."applied_on"),
	CONSTRAINT "emigrate_permissions_valid_chk" CHECK ("emigrate_permissions"."valid_until" is null or "emigrate_permissions"."approved_on" is null or "emigrate_permissions"."valid_until" >= "emigrate_permissions"."approved_on"),
	CONSTRAINT "emigrate_permissions_notes_chk" CHECK ("emigrate_permissions"."notes" is null or char_length("emigrate_permissions"."notes") <= 1000)
);
--> statement-breakpoint
CREATE TABLE "emergency_case_updates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"step_key" text,
	"body" text,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "emergency_case_updates_body_chk" CHECK ("emergency_case_updates"."body" is null or char_length("emergency_case_updates"."body") <= 2000),
	CONSTRAINT "emergency_case_updates_step_chk" CHECK (("emergency_case_updates"."kind" = 'step') = ("emergency_case_updates"."step_key" is not null) and ("emergency_case_updates"."step_key" is null or "emergency_case_updates"."step_key" ~ '^[a-z][a-z0-9_]{1,40}$')),
	CONSTRAINT "emergency_case_updates_content_chk" CHECK ("emergency_case_updates"."kind" = 'step' or "emergency_case_updates"."body" is not null)
);
--> statement-breakpoint
CREATE TABLE "emergency_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"person_name" text NOT NULL,
	"cv_submission_id" uuid,
	"placement_id" uuid,
	"help_request_id" uuid,
	"country_code" char(2),
	"place" text,
	"employer_name" text,
	"reported_by" text,
	"checklist" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"owner_user_id" uuid,
	"last_update_at" timestamp with time zone DEFAULT now() NOT NULL,
	"stale_alerted_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"outcome" text,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "emergency_cases_name_chk" CHECK (btrim("emergency_cases"."person_name") <> '' and char_length("emergency_cases"."person_name") <= 120),
	CONSTRAINT "emergency_cases_text_chk" CHECK (("emergency_cases"."place" is null or char_length("emergency_cases"."place") <= 200) and ("emergency_cases"."employer_name" is null or char_length("emergency_cases"."employer_name") <= 160) and ("emergency_cases"."reported_by" is null or char_length("emergency_cases"."reported_by") <= 120) and ("emergency_cases"."outcome" is null or char_length("emergency_cases"."outcome") <= 500)),
	CONSTRAINT "emergency_cases_checklist_chk" CHECK (jsonb_typeof("emergency_cases"."checklist") = 'object'),
	CONSTRAINT "emergency_cases_closed_chk" CHECK (("emergency_cases"."status" = 'closed') = ("emergency_cases"."closed_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "worker_welfare" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cv_submission_id" uuid,
	"mobilisation_id" uuid,
	"insurance_scheme" text,
	"policy_number" text,
	"insurer_name" text,
	"insurer_helpline" text,
	"policy_starts_on" date,
	"policy_ends_on" date,
	"pdot_status" text,
	"pdot_on" date,
	"pdot_centre" text,
	"insurance_expiry_alerted_for" date,
	"notes" text,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "worker_welfare_subject_chk" CHECK (("worker_welfare"."cv_submission_id" is null) <> ("worker_welfare"."mobilisation_id" is null)),
	CONSTRAINT "worker_welfare_pdot_track_chk" CHECK ("worker_welfare"."mobilisation_id" is null or ("worker_welfare"."pdot_status" is null and "worker_welfare"."pdot_on" is null and "worker_welfare"."pdot_centre" is null)),
	CONSTRAINT "worker_welfare_policy_dates_chk" CHECK ("worker_welfare"."policy_ends_on" is null or "worker_welfare"."policy_starts_on" is null or "worker_welfare"."policy_ends_on" >= "worker_welfare"."policy_starts_on"),
	CONSTRAINT "worker_welfare_policy_scheme_chk" CHECK ("worker_welfare"."policy_number" is null or "worker_welfare"."insurance_scheme" is not null),
	CONSTRAINT "worker_welfare_text_chk" CHECK (("worker_welfare"."policy_number" is null or char_length("worker_welfare"."policy_number") <= 80) and ("worker_welfare"."insurer_name" is null or char_length("worker_welfare"."insurer_name") <= 120) and ("worker_welfare"."insurer_helpline" is null or char_length("worker_welfare"."insurer_helpline") <= 200) and ("worker_welfare"."pdot_centre" is null or char_length("worker_welfare"."pdot_centre") <= 200) and ("worker_welfare"."notes" is null or char_length("worker_welfare"."notes") <= 1000))
);
--> statement-breakpoint
CREATE TABLE "online_interview_times" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"online_interview_id" uuid NOT NULL,
	"slot_booking_id" uuid NOT NULL,
	"start_time" text NOT NULL,
	"join_result" text,
	"join_note" text,
	"worker_reminded_at" timestamp with time zone,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "online_interview_times_start_chk" CHECK ("online_interview_times"."start_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "online_interview_times_note_chk" CHECK ("online_interview_times"."join_note" is null or char_length("online_interview_times"."join_note") <= 200)
);
--> statement-breakpoint
CREATE TABLE "online_interviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slot_id" uuid NOT NULL,
	"meeting_url" text NOT NULL,
	"meeting_note" text,
	"employer_time_zone" text NOT NULL,
	"employer_contact_name" text,
	"employer_email" text,
	"worker_joins" text DEFAULT 'office' NOT NULL,
	"minutes_per_person" smallint,
	"staff_reminded_at" timestamp with time zone,
	"employer_reminded_at" timestamp with time zone,
	"created_by_user_id" uuid,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "online_interviews_url_chk" CHECK ("online_interviews"."meeting_url" ~ '^https://' and char_length("online_interviews"."meeting_url") <= 500),
	CONSTRAINT "online_interviews_note_chk" CHECK ("online_interviews"."meeting_note" is null or char_length("online_interviews"."meeting_note") <= 300),
	CONSTRAINT "online_interviews_zone_chk" CHECK (char_length("online_interviews"."employer_time_zone") between 1 and 64),
	CONSTRAINT "online_interviews_contact_chk" CHECK ("online_interviews"."employer_contact_name" is null or char_length("online_interviews"."employer_contact_name") <= 120),
	CONSTRAINT "online_interviews_email_chk" CHECK ("online_interviews"."employer_email" is null or ("online_interviews"."employer_email" = lower("online_interviews"."employer_email") and char_length("online_interviews"."employer_email") <= 254)),
	CONSTRAINT "online_interviews_minutes_chk" CHECK ("online_interviews"."minutes_per_person" is null or "online_interviews"."minutes_per_person" between 5 and 120)
);
--> statement-breakpoint
ALTER TABLE "employer_quote_lines" ADD CONSTRAINT "employer_quote_lines_quote_id_employer_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."employer_quotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_quote_lines" ADD CONSTRAINT "employer_quote_lines_requirement_line_id_requirement_lines_id_fk" FOREIGN KEY ("requirement_line_id") REFERENCES "public"."requirement_lines"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_quotes" ADD CONSTRAINT "employer_quotes_requirement_id_requirement_requests_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "public"."requirement_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_quotes" ADD CONSTRAINT "employer_quotes_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_quotes" ADD CONSTRAINT "employer_quotes_currency_currencies_code_fk" FOREIGN KEY ("currency") REFERENCES "public"."currencies"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_quotes" ADD CONSTRAINT "employer_quotes_sent_by_user_id_users_id_fk" FOREIGN KEY ("sent_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_quotes" ADD CONSTRAINT "employer_quotes_accepted_by_user_id_users_id_fk" FOREIGN KEY ("accepted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_quotes" ADD CONSTRAINT "employer_quotes_withdrawn_by_user_id_users_id_fk" FOREIGN KEY ("withdrawn_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_quotes" ADD CONSTRAINT "employer_quotes_contract_id_employer_contracts_id_fk" FOREIGN KEY ("contract_id") REFERENCES "public"."employer_contracts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_quotes" ADD CONSTRAINT "employer_quotes_advance_invoice_id_invoices_id_fk" FOREIGN KEY ("advance_invoice_id") REFERENCES "public"."invoices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_quotes" ADD CONSTRAINT "employer_quotes_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_quotes" ADD CONSTRAINT "employer_quotes_replaces_fk" FOREIGN KEY ("replaces_quote_id") REFERENCES "public"."employer_quotes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_items" ADD CONSTRAINT "compliance_items_done_by_user_id_users_id_fk" FOREIGN KEY ("done_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_items" ADD CONSTRAINT "compliance_items_currency_currencies_code_fk" FOREIGN KEY ("currency") REFERENCES "public"."currencies"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_items" ADD CONSTRAINT "compliance_items_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_items" ADD CONSTRAINT "compliance_items_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_items" ADD CONSTRAINT "compliance_items_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_items" ADD CONSTRAINT "compliance_items_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_items" ADD CONSTRAINT "compliance_items_previous_fk" FOREIGN KEY ("previous_item_id") REFERENCES "public"."compliance_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emigrate_permissions" ADD CONSTRAINT "emigrate_permissions_requirement_id_requirement_requests_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "public"."requirement_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emigrate_permissions" ADD CONSTRAINT "emigrate_permissions_employer_paper_id_employer_papers_id_fk" FOREIGN KEY ("employer_paper_id") REFERENCES "public"."employer_papers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emigrate_permissions" ADD CONSTRAINT "emigrate_permissions_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emigrate_permissions" ADD CONSTRAINT "emigrate_permissions_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emigrate_permissions" ADD CONSTRAINT "emigrate_permissions_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emergency_case_updates" ADD CONSTRAINT "emergency_case_updates_case_id_emergency_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."emergency_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emergency_case_updates" ADD CONSTRAINT "emergency_case_updates_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emergency_cases" ADD CONSTRAINT "emergency_cases_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emergency_cases" ADD CONSTRAINT "emergency_cases_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emergency_cases" ADD CONSTRAINT "emergency_cases_help_request_id_help_requests_id_fk" FOREIGN KEY ("help_request_id") REFERENCES "public"."help_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emergency_cases" ADD CONSTRAINT "emergency_cases_country_code_countries_code_fk" FOREIGN KEY ("country_code") REFERENCES "public"."countries"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emergency_cases" ADD CONSTRAINT "emergency_cases_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emergency_cases" ADD CONSTRAINT "emergency_cases_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_welfare" ADD CONSTRAINT "worker_welfare_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_welfare" ADD CONSTRAINT "worker_welfare_mobilisation_id_mobilisation_records_id_fk" FOREIGN KEY ("mobilisation_id") REFERENCES "public"."mobilisation_records"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_welfare" ADD CONSTRAINT "worker_welfare_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_interview_times" ADD CONSTRAINT "online_interview_times_online_interview_id_online_interviews_id_fk" FOREIGN KEY ("online_interview_id") REFERENCES "public"."online_interviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_interview_times" ADD CONSTRAINT "online_interview_times_slot_booking_id_slot_bookings_id_fk" FOREIGN KEY ("slot_booking_id") REFERENCES "public"."slot_bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_interview_times" ADD CONSTRAINT "online_interview_times_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_interviews" ADD CONSTRAINT "online_interviews_slot_id_booking_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."booking_slots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_interviews" ADD CONSTRAINT "online_interviews_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_interviews" ADD CONSTRAINT "online_interviews_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "employer_quote_lines_quote_idx" ON "employer_quote_lines" USING btree ("quote_id","sort_order");--> statement-breakpoint
CREATE INDEX "employer_quote_lines_requirement_line_idx" ON "employer_quote_lines" USING btree ("requirement_line_id");--> statement-breakpoint
CREATE UNIQUE INDEX "employer_quotes_code_uq" ON "employer_quotes" USING btree ("code");--> statement-breakpoint
CREATE INDEX "employer_quotes_requirement_idx" ON "employer_quotes" USING btree ("requirement_id","created_at");--> statement-breakpoint
CREATE INDEX "employer_quotes_org_idx" ON "employer_quotes" USING btree ("organization_id","status");--> statement-breakpoint
CREATE INDEX "employer_quotes_status_idx" ON "employer_quotes" USING btree ("status","valid_until");--> statement-breakpoint
CREATE INDEX "employer_quotes_currency_idx" ON "employer_quotes" USING btree ("currency");--> statement-breakpoint
CREATE INDEX "employer_quotes_replaces_idx" ON "employer_quotes" USING btree ("replaces_quote_id");--> statement-breakpoint
CREATE INDEX "employer_quotes_sent_by_idx" ON "employer_quotes" USING btree ("sent_by_user_id");--> statement-breakpoint
CREATE INDEX "employer_quotes_accepted_by_idx" ON "employer_quotes" USING btree ("accepted_by_user_id");--> statement-breakpoint
CREATE INDEX "employer_quotes_withdrawn_by_idx" ON "employer_quotes" USING btree ("withdrawn_by_user_id");--> statement-breakpoint
CREATE INDEX "employer_quotes_contract_idx" ON "employer_quotes" USING btree ("contract_id");--> statement-breakpoint
CREATE INDEX "employer_quotes_invoice_idx" ON "employer_quotes" USING btree ("advance_invoice_id");--> statement-breakpoint
CREATE INDEX "employer_quotes_created_by_idx" ON "employer_quotes" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "employer_quotes_one_accepted_uq" ON "employer_quotes" USING btree ("requirement_id") WHERE "employer_quotes"."status" = 'accepted';--> statement-breakpoint
CREATE INDEX "compliance_items_due_idx" ON "compliance_items" USING btree ("due_on") WHERE "compliance_items"."deleted_at" is null and "compliance_items"."status" = 'open';--> statement-breakpoint
CREATE INDEX "compliance_items_kind_idx" ON "compliance_items" USING btree ("kind","due_on");--> statement-breakpoint
CREATE INDEX "compliance_items_done_by_idx" ON "compliance_items" USING btree ("done_by_user_id");--> statement-breakpoint
CREATE INDEX "compliance_items_currency_idx" ON "compliance_items" USING btree ("currency");--> statement-breakpoint
CREATE INDEX "compliance_items_file_idx" ON "compliance_items" USING btree ("file_id");--> statement-breakpoint
CREATE INDEX "compliance_items_owner_idx" ON "compliance_items" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "compliance_items_previous_idx" ON "compliance_items" USING btree ("previous_item_id");--> statement-breakpoint
CREATE INDEX "compliance_items_created_by_idx" ON "compliance_items" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE INDEX "compliance_items_updated_by_idx" ON "compliance_items" USING btree ("updated_by_user_id");--> statement-breakpoint
CREATE INDEX "emigrate_permissions_requirement_idx" ON "emigrate_permissions" USING btree ("requirement_id","created_at");--> statement-breakpoint
CREATE INDEX "emigrate_permissions_paper_idx" ON "emigrate_permissions" USING btree ("employer_paper_id");--> statement-breakpoint
CREATE INDEX "emigrate_permissions_file_idx" ON "emigrate_permissions" USING btree ("file_id");--> statement-breakpoint
CREATE INDEX "emigrate_permissions_created_by_idx" ON "emigrate_permissions" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE INDEX "emigrate_permissions_updated_by_idx" ON "emigrate_permissions" USING btree ("updated_by_user_id");--> statement-breakpoint
CREATE INDEX "emigrate_permissions_valid_until_idx" ON "emigrate_permissions" USING btree ("valid_until") WHERE "emigrate_permissions"."deleted_at" is null and "emigrate_permissions"."status" = 'approved';--> statement-breakpoint
CREATE INDEX "emergency_case_updates_case_idx" ON "emergency_case_updates" USING btree ("case_id","created_at");--> statement-breakpoint
CREATE INDEX "emergency_case_updates_created_by_idx" ON "emergency_case_updates" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "emergency_cases_code_uq" ON "emergency_cases" USING btree ("code");--> statement-breakpoint
CREATE INDEX "emergency_cases_status_idx" ON "emergency_cases" USING btree ("status","last_update_at");--> statement-breakpoint
CREATE INDEX "emergency_cases_cv_idx" ON "emergency_cases" USING btree ("cv_submission_id");--> statement-breakpoint
CREATE INDEX "emergency_cases_placement_idx" ON "emergency_cases" USING btree ("placement_id");--> statement-breakpoint
CREATE INDEX "emergency_cases_help_request_idx" ON "emergency_cases" USING btree ("help_request_id");--> statement-breakpoint
CREATE INDEX "emergency_cases_country_idx" ON "emergency_cases" USING btree ("country_code");--> statement-breakpoint
CREATE INDEX "emergency_cases_owner_idx" ON "emergency_cases" USING btree ("owner_user_id","status");--> statement-breakpoint
CREATE INDEX "emergency_cases_created_by_idx" ON "emergency_cases" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "worker_welfare_cv_uq" ON "worker_welfare" USING btree ("cv_submission_id");--> statement-breakpoint
CREATE UNIQUE INDEX "worker_welfare_mobilisation_uq" ON "worker_welfare" USING btree ("mobilisation_id");--> statement-breakpoint
CREATE INDEX "worker_welfare_updated_by_idx" ON "worker_welfare" USING btree ("updated_by_user_id");--> statement-breakpoint
CREATE INDEX "worker_welfare_policy_ends_idx" ON "worker_welfare" USING btree ("policy_ends_on") WHERE "worker_welfare"."policy_ends_on" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "online_interview_times_booking_uq" ON "online_interview_times" USING btree ("slot_booking_id");--> statement-breakpoint
CREATE INDEX "online_interview_times_interview_idx" ON "online_interview_times" USING btree ("online_interview_id","start_time");--> statement-breakpoint
CREATE INDEX "online_interview_times_updated_by_idx" ON "online_interview_times" USING btree ("updated_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "online_interviews_slot_uq" ON "online_interviews" USING btree ("slot_id");--> statement-breakpoint
CREATE INDEX "online_interviews_created_by_idx" ON "online_interviews" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE INDEX "online_interviews_updated_by_idx" ON "online_interviews" USING btree ("updated_by_user_id");