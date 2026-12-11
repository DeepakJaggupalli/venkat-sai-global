CREATE TABLE "walkin_queue_days" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"date" date NOT NULL,
	"venue" text NOT NULL,
	"title" text,
	"counters" text[] NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"last_number" integer DEFAULT 0 NOT NULL,
	"door_open" boolean DEFAULT false NOT NULL,
	"display_link_version" integer DEFAULT 1 NOT NULL,
	"door_link_version" integer DEFAULT 1 NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_by_user_id" uuid,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "walkin_queue_days_venue_chk" CHECK (btrim("walkin_queue_days"."venue") <> '' and char_length("walkin_queue_days"."venue") <= 300),
	CONSTRAINT "walkin_queue_days_title_chk" CHECK ("walkin_queue_days"."title" is null or (btrim("walkin_queue_days"."title") <> '' and char_length("walkin_queue_days"."title") <= 80)),
	CONSTRAINT "walkin_queue_days_counters_chk" CHECK (cardinality("walkin_queue_days"."counters") between 1 and 12),
	CONSTRAINT "walkin_queue_days_last_number_chk" CHECK ("walkin_queue_days"."last_number" between 0 and 999),
	CONSTRAINT "walkin_queue_days_versions_chk" CHECK ("walkin_queue_days"."display_link_version" >= 1 and "walkin_queue_days"."door_link_version" >= 1),
	CONSTRAINT "walkin_queue_days_closed_chk" CHECK ("walkin_queue_days"."status" <> 'closed' or "walkin_queue_days"."closed_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "walkin_queue_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"day_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"source" text NOT NULL,
	"slot_booking_id" uuid,
	"slot_id" uuid,
	"first_name" text,
	"phone" text,
	"consent_to_contact" boolean DEFAULT false NOT NULL,
	"privacy_notice_version" text,
	"status" text DEFAULT 'waiting' NOT NULL,
	"queued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"counter" text,
	"call_count" smallint DEFAULT 0 NOT NULL,
	"called_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"status_changed_by_user_id" uuid,
	"issued_by_user_id" uuid,
	"ip_hash" text,
	"personal_data_cleared_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "walkin_queue_tokens_number_chk" CHECK ("walkin_queue_tokens"."number" between 1 and 999),
	CONSTRAINT "walkin_queue_tokens_first_name_chk" CHECK ("walkin_queue_tokens"."first_name" is null or (btrim("walkin_queue_tokens"."first_name") <> '' and char_length("walkin_queue_tokens"."first_name") <= 40)),
	CONSTRAINT "walkin_queue_tokens_phone_chk" CHECK ("walkin_queue_tokens"."phone" is null or "walkin_queue_tokens"."phone" ~ '^[+][1-9][0-9]{6,14}$'),
	CONSTRAINT "walkin_queue_tokens_door_consent_chk" CHECK ("walkin_queue_tokens"."source" <> 'door' or "walkin_queue_tokens"."consent_to_contact" = true),
	CONSTRAINT "walkin_queue_tokens_counter_chk" CHECK ("walkin_queue_tokens"."counter" is null or (btrim("walkin_queue_tokens"."counter") <> '' and char_length("walkin_queue_tokens"."counter") <= 30)),
	CONSTRAINT "walkin_queue_tokens_called_chk" CHECK ("walkin_queue_tokens"."status" <> 'called' or ("walkin_queue_tokens"."counter" is not null and "walkin_queue_tokens"."called_at" is not null)),
	CONSTRAINT "walkin_queue_tokens_call_count_chk" CHECK ("walkin_queue_tokens"."call_count" between 0 and 50),
	CONSTRAINT "walkin_queue_tokens_finished_chk" CHECK ("walkin_queue_tokens"."status" in ('waiting', 'called') or "walkin_queue_tokens"."finished_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "partner_check_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"public_name" text NOT NULL,
	"public_area" text,
	"is_listed" boolean DEFAULT true NOT NULL,
	"created_by_user_id" uuid,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "partner_check_entries_name_chk" CHECK (btrim("partner_check_entries"."public_name") <> '' and char_length("partner_check_entries"."public_name") <= 120),
	CONSTRAINT "partner_check_entries_area_chk" CHECK ("partner_check_entries"."public_area" is null or (btrim("partner_check_entries"."public_area") <> '' and char_length("partner_check_entries"."public_area") <= 120))
);
--> statement-breakpoint
CREATE TABLE "partner_check_identifiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entry_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"value" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "partner_check_identifiers_value_chk" CHECK (("partner_check_identifiers"."kind" = 'phone' and "partner_check_identifiers"."value" ~ '^[+][1-9][0-9]{7,14}$') or ("partner_check_identifiers"."kind" = 'email' and "partner_check_identifiers"."value" = lower("partner_check_identifiers"."value") and "partner_check_identifiers"."value" ~ '^[^@[:space:]]+@[^@[:space:]]+$' and char_length("partner_check_identifiers"."value") <= 254) or ("partner_check_identifiers"."kind" = 'partner_id' and "partner_check_identifiers"."value" ~ '^[0-9A-Z]{4,20}$'))
);
--> statement-breakpoint
CREATE TABLE "partner_conduct_acceptances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid,
	"version" text NOT NULL,
	"text_sha256" char(64) NOT NULL,
	"accepted_by_name" text NOT NULL,
	"ip_hash" text,
	"user_agent" text,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "partner_conduct_acceptances_version_chk" CHECK ("partner_conduct_acceptances"."version" ~ '^[0-9]{4}[.][0-9]{1,2}$'),
	CONSTRAINT "partner_conduct_acceptances_sha_chk" CHECK ("partner_conduct_acceptances"."text_sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "partner_conduct_acceptances_name_chk" CHECK (char_length(btrim("partner_conduct_acceptances"."accepted_by_name")) between 2 and 120),
	CONSTRAINT "partner_conduct_acceptances_user_agent_chk" CHECK ("partner_conduct_acceptances"."user_agent" is null or char_length("partner_conduct_acceptances"."user_agent") <= 400)
);
--> statement-breakpoint
CREATE TABLE "referral_attributions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cv_submission_id" uuid NOT NULL,
	"referrer_id" uuid NOT NULL,
	"phone_hash" text NOT NULL,
	"outcome" text NOT NULL,
	"by_staff" boolean DEFAULT false NOT NULL,
	"decided_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referral_attributions_phone_hash_chk" CHECK (char_length("referral_attributions"."phone_hash") between 16 and 128),
	CONSTRAINT "referral_attributions_staff_chk" CHECK ("referral_attributions"."by_staff" or "referral_attributions"."decided_by_user_id" is null)
);
--> statement-breakpoint
ALTER TABLE "batches" ADD COLUMN "trade" text;--> statement-breakpoint
ALTER TABLE "batches" ADD COLUMN "trade_slug" text;--> statement-breakpoint
ALTER TABLE "batches" ADD COLUMN "class_days" smallint[];--> statement-breakpoint
ALTER TABLE "batches" ADD COLUMN "class_start_time" text;--> statement-breakpoint
ALTER TABLE "batches" ADD COLUMN "class_end_time" text;--> statement-breakpoint
ALTER TABLE "referrers" ADD COLUMN "source" text DEFAULT 'refer_page' NOT NULL;--> statement-breakpoint
ALTER TABLE "walkin_queue_days" ADD CONSTRAINT "walkin_queue_days_closed_by_user_id_users_id_fk" FOREIGN KEY ("closed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "walkin_queue_days" ADD CONSTRAINT "walkin_queue_days_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "walkin_queue_tokens" ADD CONSTRAINT "walkin_queue_tokens_day_id_walkin_queue_days_id_fk" FOREIGN KEY ("day_id") REFERENCES "public"."walkin_queue_days"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "walkin_queue_tokens" ADD CONSTRAINT "walkin_queue_tokens_slot_booking_id_slot_bookings_id_fk" FOREIGN KEY ("slot_booking_id") REFERENCES "public"."slot_bookings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "walkin_queue_tokens" ADD CONSTRAINT "walkin_queue_tokens_slot_id_booking_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."booking_slots"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "walkin_queue_tokens" ADD CONSTRAINT "walkin_queue_tokens_status_changed_by_user_id_users_id_fk" FOREIGN KEY ("status_changed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "walkin_queue_tokens" ADD CONSTRAINT "walkin_queue_tokens_issued_by_user_id_users_id_fk" FOREIGN KEY ("issued_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_check_entries" ADD CONSTRAINT "partner_check_entries_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_check_entries" ADD CONSTRAINT "partner_check_entries_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_check_entries" ADD CONSTRAINT "partner_check_entries_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_check_identifiers" ADD CONSTRAINT "partner_check_identifiers_entry_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."partner_check_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_conduct_acceptances" ADD CONSTRAINT "partner_conduct_acceptances_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_conduct_acceptances" ADD CONSTRAINT "partner_conduct_acceptances_org_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_attributions" ADD CONSTRAINT "referral_attributions_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_attributions" ADD CONSTRAINT "referral_attributions_referrer_id_referrers_id_fk" FOREIGN KEY ("referrer_id") REFERENCES "public"."referrers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_attributions" ADD CONSTRAINT "referral_attributions_decided_by_user_id_users_id_fk" FOREIGN KEY ("decided_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "walkin_queue_days_date_venue_uq" ON "walkin_queue_days" USING btree ("date",lower(btrim("venue")));--> statement-breakpoint
CREATE INDEX "walkin_queue_days_open_idx" ON "walkin_queue_days" USING btree ("date") WHERE status = 'open';--> statement-breakpoint
CREATE INDEX "walkin_queue_days_closed_by_idx" ON "walkin_queue_days" USING btree ("closed_by_user_id");--> statement-breakpoint
CREATE INDEX "walkin_queue_days_created_by_idx" ON "walkin_queue_days" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "walkin_queue_tokens_number_uq" ON "walkin_queue_tokens" USING btree ("day_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "walkin_queue_tokens_booking_uq" ON "walkin_queue_tokens" USING btree ("day_id","slot_booking_id") WHERE slot_booking_id is not null and status <> 'cancelled';--> statement-breakpoint
CREATE UNIQUE INDEX "walkin_queue_tokens_phone_uq" ON "walkin_queue_tokens" USING btree ("day_id","phone") WHERE phone is not null and status <> 'cancelled';--> statement-breakpoint
CREATE INDEX "walkin_queue_tokens_waiting_idx" ON "walkin_queue_tokens" USING btree ("day_id","queued_at","number") WHERE status = 'waiting';--> statement-breakpoint
CREATE INDEX "walkin_queue_tokens_day_status_idx" ON "walkin_queue_tokens" USING btree ("day_id","status");--> statement-breakpoint
CREATE INDEX "walkin_queue_tokens_booking_idx" ON "walkin_queue_tokens" USING btree ("slot_booking_id");--> statement-breakpoint
CREATE INDEX "walkin_queue_tokens_slot_idx" ON "walkin_queue_tokens" USING btree ("slot_id");--> statement-breakpoint
CREATE INDEX "walkin_queue_tokens_status_changed_by_idx" ON "walkin_queue_tokens" USING btree ("status_changed_by_user_id");--> statement-breakpoint
CREATE INDEX "walkin_queue_tokens_issued_by_idx" ON "walkin_queue_tokens" USING btree ("issued_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "partner_check_entries_org_uq" ON "partner_check_entries" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "partner_check_entries_created_by_idx" ON "partner_check_entries" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE INDEX "partner_check_entries_updated_by_idx" ON "partner_check_entries" USING btree ("updated_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "partner_check_identifiers_value_uq" ON "partner_check_identifiers" USING btree ("kind","value");--> statement-breakpoint
CREATE INDEX "partner_check_identifiers_entry_idx" ON "partner_check_identifiers" USING btree ("entry_id");--> statement-breakpoint
CREATE UNIQUE INDEX "partner_conduct_acceptances_org_user_version_uq" ON "partner_conduct_acceptances" USING btree ("organization_id","user_id","version");--> statement-breakpoint
CREATE INDEX "partner_conduct_acceptances_org_idx" ON "partner_conduct_acceptances" USING btree ("organization_id","accepted_at");--> statement-breakpoint
CREATE INDEX "partner_conduct_acceptances_user_idx" ON "partner_conduct_acceptances" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "referral_attributions_cv_submission_uq" ON "referral_attributions" USING btree ("cv_submission_id");--> statement-breakpoint
CREATE UNIQUE INDEX "referral_attributions_counted_phone_uq" ON "referral_attributions" USING btree ("phone_hash") WHERE "referral_attributions"."outcome" = 'counted';--> statement-breakpoint
CREATE INDEX "referral_attributions_referrer_idx" ON "referral_attributions" USING btree ("referrer_id","outcome","created_at");--> statement-breakpoint
CREATE INDEX "referral_attributions_outcome_idx" ON "referral_attributions" USING btree ("outcome","created_at");--> statement-breakpoint
CREATE INDEX "referral_attributions_decided_by_idx" ON "referral_attributions" USING btree ("decided_by_user_id");--> statement-breakpoint
CREATE INDEX "referrers_source_idx" ON "referrers" USING btree ("source","created_at");--> statement-breakpoint
ALTER TABLE "batches" ADD CONSTRAINT "batches_trade_chk" CHECK ("batches"."trade" is null or (btrim("batches"."trade") <> '' and char_length("batches"."trade") <= 80));--> statement-breakpoint
ALTER TABLE "batches" ADD CONSTRAINT "batches_trade_slug_chk" CHECK ("batches"."trade_slug" is null or "batches"."trade_slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');--> statement-breakpoint
ALTER TABLE "batches" ADD CONSTRAINT "batches_class_days_chk" CHECK ("batches"."class_days" is null or (cardinality("batches"."class_days") between 1 and 7 and "batches"."class_days" <@ array[1,2,3,4,5,6,7]::smallint[]));--> statement-breakpoint
ALTER TABLE "batches" ADD CONSTRAINT "batches_class_start_time_chk" CHECK ("batches"."class_start_time" is null or "batches"."class_start_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');--> statement-breakpoint
ALTER TABLE "batches" ADD CONSTRAINT "batches_class_end_time_chk" CHECK ("batches"."class_end_time" is null or ("batches"."class_start_time" is not null and "batches"."class_end_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and "batches"."class_end_time" > "batches"."class_start_time"));