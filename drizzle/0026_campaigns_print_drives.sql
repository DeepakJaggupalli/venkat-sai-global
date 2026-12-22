CREATE TABLE "qr_campaign_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"cv_submission_id" uuid,
	"slot_booking_id" uuid,
	"callback_request_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "qr_campaign_results_one_target_chk" CHECK (num_nonnulls("qr_campaign_results"."cv_submission_id", "qr_campaign_results"."slot_booking_id", "qr_campaign_results"."callback_request_id") <= 1),
	CONSTRAINT "qr_campaign_results_kind_chk" CHECK (("qr_campaign_results"."kind" = 'cv' or "qr_campaign_results"."cv_submission_id" is null) and ("qr_campaign_results"."kind" = 'booking' or "qr_campaign_results"."slot_booking_id" is null) and ("qr_campaign_results"."kind" = 'call_back' or "qr_campaign_results"."callback_request_id" is null))
);
--> statement-breakpoint
CREATE TABLE "qr_campaign_visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"day" date NOT NULL,
	"channel" text DEFAULT 'link' NOT NULL,
	"visits" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "qr_campaign_visits_visits_chk" CHECK ("qr_campaign_visits"."visits" >= 0)
);
--> statement-breakpoint
CREATE TABLE "qr_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'other' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"place" text,
	"landing_path" text DEFAULT '/' NOT NULL,
	"starts_on" date,
	"ends_on" date,
	"cost_minor" bigint,
	"cost_currency" char(3),
	"notes" text,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "qr_campaigns_code_chk" CHECK ("qr_campaigns"."code" ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
	CONSTRAINT "qr_campaigns_name_chk" CHECK (btrim("qr_campaigns"."name") <> '' and char_length("qr_campaigns"."name") <= 120),
	CONSTRAINT "qr_campaigns_place_chk" CHECK ("qr_campaigns"."place" is null or char_length("qr_campaigns"."place") <= 120),
	CONSTRAINT "qr_campaigns_notes_chk" CHECK ("qr_campaigns"."notes" is null or char_length("qr_campaigns"."notes") <= 1000),
	CONSTRAINT "qr_campaigns_landing_chk" CHECK (left("qr_campaigns"."landing_path", 1) = '/' and left("qr_campaigns"."landing_path", 2) <> '//' and char_length("qr_campaigns"."landing_path") <= 200),
	CONSTRAINT "qr_campaigns_dates_chk" CHECK ("qr_campaigns"."ends_on" is null or "qr_campaigns"."starts_on" is null or "qr_campaigns"."ends_on" >= "qr_campaigns"."starts_on"),
	CONSTRAINT "qr_campaigns_cost_chk" CHECK (("qr_campaigns"."cost_minor" is null) = ("qr_campaigns"."cost_currency" is null) and ("qr_campaigns"."cost_minor" is null or "qr_campaigns"."cost_minor" >= 0))
);
--> statement-breakpoint
CREATE TABLE "campus_drive_links" (
	"drive_id" uuid PRIMARY KEY NOT NULL,
	"link_version" integer DEFAULT 0 NOT NULL,
	"link_issued_at" timestamp with time zone,
	"signups_open" boolean DEFAULT true NOT NULL,
	"results_shared_at" timestamp with time zone,
	"results_shared_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campus_drive_links_version_chk" CHECK ("campus_drive_links"."link_version" >= 0)
);
--> statement-breakpoint
CREATE TABLE "campus_drive_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"requested_by_user_id" uuid,
	"trades" text NOT NULL,
	"students_expected" integer NOT NULL,
	"preferred_from" date,
	"preferred_to" date,
	"venue" text,
	"notes" text,
	"status" text DEFAULT 'requested' NOT NULL,
	"drive_id" uuid,
	"decline_reason" text,
	"decided_by_user_id" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campus_drive_requests_trades_chk" CHECK (btrim("campus_drive_requests"."trades") <> '' and char_length("campus_drive_requests"."trades") <= 300),
	CONSTRAINT "campus_drive_requests_students_chk" CHECK ("campus_drive_requests"."students_expected" between 1 and 5000),
	CONSTRAINT "campus_drive_requests_dates_chk" CHECK ("campus_drive_requests"."preferred_to" is null or "campus_drive_requests"."preferred_from" is null or "campus_drive_requests"."preferred_to" >= "campus_drive_requests"."preferred_from"),
	CONSTRAINT "campus_drive_requests_venue_chk" CHECK ("campus_drive_requests"."venue" is null or char_length("campus_drive_requests"."venue") <= 300),
	CONSTRAINT "campus_drive_requests_notes_chk" CHECK ("campus_drive_requests"."notes" is null or char_length("campus_drive_requests"."notes") <= 1000),
	CONSTRAINT "campus_drive_requests_reason_chk" CHECK ("campus_drive_requests"."decline_reason" is null or char_length("campus_drive_requests"."decline_reason") <= 500),
	CONSTRAINT "campus_drive_requests_declined_chk" CHECK ("campus_drive_requests"."status" <> 'declined' or ("campus_drive_requests"."decline_reason" is not null and btrim("campus_drive_requests"."decline_reason") <> ''))
);
--> statement-breakpoint
CREATE TABLE "campus_drive_signups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"drive_id" uuid NOT NULL,
	"full_name" text NOT NULL,
	"phone" text NOT NULL,
	"job_category_id" uuid,
	"trade_label" text NOT NULL,
	"course" text,
	"adult_confirmed" boolean NOT NULL,
	"consent_to_contact" boolean NOT NULL,
	"share_result_with_institution" boolean DEFAULT false NOT NULL,
	"privacy_notice_version" text,
	"locale" text DEFAULT 'en' NOT NULL,
	"status" text DEFAULT 'registered' NOT NULL,
	"result_note" text,
	"result_by_user_id" uuid,
	"cv_submission_id" uuid,
	"ip_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campus_drive_signups_name_chk" CHECK (btrim("campus_drive_signups"."full_name") <> '' and char_length("campus_drive_signups"."full_name") <= 120),
	CONSTRAINT "campus_drive_signups_phone_chk" CHECK ("campus_drive_signups"."phone" ~ '^[+][1-9][0-9]{6,14}$'),
	CONSTRAINT "campus_drive_signups_trade_chk" CHECK (btrim("campus_drive_signups"."trade_label") <> '' and char_length("campus_drive_signups"."trade_label") <= 120),
	CONSTRAINT "campus_drive_signups_course_chk" CHECK ("campus_drive_signups"."course" is null or char_length("campus_drive_signups"."course") <= 120),
	CONSTRAINT "campus_drive_signups_adult_chk" CHECK ("campus_drive_signups"."adult_confirmed"),
	CONSTRAINT "campus_drive_signups_consent_chk" CHECK ("campus_drive_signups"."consent_to_contact"),
	CONSTRAINT "campus_drive_signups_locale_chk" CHECK ("campus_drive_signups"."locale" in ('en', 'hi', 'te')),
	CONSTRAINT "campus_drive_signups_result_note_chk" CHECK ("campus_drive_signups"."result_note" is null or char_length("campus_drive_signups"."result_note") <= 500)
);
--> statement-breakpoint
ALTER TABLE "qr_campaign_results" ADD CONSTRAINT "qr_campaign_results_campaign_id_qr_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."qr_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qr_campaign_results" ADD CONSTRAINT "qr_campaign_results_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qr_campaign_results" ADD CONSTRAINT "qr_campaign_results_slot_booking_id_slot_bookings_id_fk" FOREIGN KEY ("slot_booking_id") REFERENCES "public"."slot_bookings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qr_campaign_results" ADD CONSTRAINT "qr_campaign_results_callback_request_id_callback_requests_id_fk" FOREIGN KEY ("callback_request_id") REFERENCES "public"."callback_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qr_campaign_visits" ADD CONSTRAINT "qr_campaign_visits_campaign_id_qr_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."qr_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qr_campaigns" ADD CONSTRAINT "qr_campaigns_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_drive_links" ADD CONSTRAINT "campus_drive_links_drive_id_campus_drives_id_fk" FOREIGN KEY ("drive_id") REFERENCES "public"."campus_drives"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_drive_links" ADD CONSTRAINT "campus_drive_links_results_shared_by_user_id_users_id_fk" FOREIGN KEY ("results_shared_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_drive_requests" ADD CONSTRAINT "campus_drive_requests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_drive_requests" ADD CONSTRAINT "campus_drive_requests_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_drive_requests" ADD CONSTRAINT "campus_drive_requests_drive_id_campus_drives_id_fk" FOREIGN KEY ("drive_id") REFERENCES "public"."campus_drives"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_drive_requests" ADD CONSTRAINT "campus_drive_requests_decided_by_user_id_users_id_fk" FOREIGN KEY ("decided_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_drive_signups" ADD CONSTRAINT "campus_drive_signups_drive_id_campus_drives_id_fk" FOREIGN KEY ("drive_id") REFERENCES "public"."campus_drives"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_drive_signups" ADD CONSTRAINT "campus_drive_signups_job_category_id_job_categories_id_fk" FOREIGN KEY ("job_category_id") REFERENCES "public"."job_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_drive_signups" ADD CONSTRAINT "campus_drive_signups_result_by_user_id_users_id_fk" FOREIGN KEY ("result_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_drive_signups" ADD CONSTRAINT "campus_drive_signups_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "qr_campaign_results_campaign_idx" ON "qr_campaign_results" USING btree ("campaign_id","kind","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "qr_campaign_results_cv_uq" ON "qr_campaign_results" USING btree ("cv_submission_id") WHERE "qr_campaign_results"."cv_submission_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "qr_campaign_results_booking_uq" ON "qr_campaign_results" USING btree ("slot_booking_id") WHERE "qr_campaign_results"."slot_booking_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "qr_campaign_results_callback_uq" ON "qr_campaign_results" USING btree ("callback_request_id") WHERE "qr_campaign_results"."callback_request_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "qr_campaign_visits_campaign_day_channel_uq" ON "qr_campaign_visits" USING btree ("campaign_id","day","channel");--> statement-breakpoint
CREATE INDEX "qr_campaign_visits_day_idx" ON "qr_campaign_visits" USING btree ("day");--> statement-breakpoint
CREATE UNIQUE INDEX "qr_campaigns_code_uq" ON "qr_campaigns" USING btree ("code");--> statement-breakpoint
CREATE INDEX "qr_campaigns_status_idx" ON "qr_campaigns" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "qr_campaigns_created_by_idx" ON "qr_campaigns" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE INDEX "campus_drive_links_shared_by_idx" ON "campus_drive_links" USING btree ("results_shared_by_user_id");--> statement-breakpoint
CREATE INDEX "campus_drive_requests_org_idx" ON "campus_drive_requests" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "campus_drive_requests_status_idx" ON "campus_drive_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "campus_drive_requests_drive_idx" ON "campus_drive_requests" USING btree ("drive_id");--> statement-breakpoint
CREATE INDEX "campus_drive_requests_requested_by_idx" ON "campus_drive_requests" USING btree ("requested_by_user_id");--> statement-breakpoint
CREATE INDEX "campus_drive_requests_decided_by_idx" ON "campus_drive_requests" USING btree ("decided_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "campus_drive_signups_drive_phone_uq" ON "campus_drive_signups" USING btree ("drive_id","phone");--> statement-breakpoint
CREATE INDEX "campus_drive_signups_drive_status_idx" ON "campus_drive_signups" USING btree ("drive_id","status");--> statement-breakpoint
CREATE INDEX "campus_drive_signups_category_idx" ON "campus_drive_signups" USING btree ("job_category_id");--> statement-breakpoint
CREATE INDEX "campus_drive_signups_result_by_idx" ON "campus_drive_signups" USING btree ("result_by_user_id");--> statement-breakpoint
CREATE INDEX "campus_drive_signups_cv_idx" ON "campus_drive_signups" USING btree ("cv_submission_id");--> statement-breakpoint
CREATE INDEX "campus_drive_signups_created_idx" ON "campus_drive_signups" USING btree ("created_at");