CREATE TABLE "branch_members" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"branch_id" uuid NOT NULL,
	"assigned_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "branches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"city" text,
	"address" text NOT NULL,
	"phone_e_164" text,
	"whatsapp_e_164" text,
	"email" text,
	"map_url" text,
	"is_main" boolean DEFAULT false NOT NULL,
	"show_on_contact" boolean DEFAULT true NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"notes" text,
	"closed_at" timestamp with time zone,
	"created_by_user_id" uuid,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "branches_code_chk" CHECK ("branches"."code" ~ '^[A-Z0-9]{2,8}$'),
	CONSTRAINT "branches_name_chk" CHECK (btrim("branches"."name") <> '' and char_length("branches"."name") <= 80),
	CONSTRAINT "branches_city_chk" CHECK ("branches"."city" is null or char_length("branches"."city") <= 80),
	CONSTRAINT "branches_address_chk" CHECK (btrim("branches"."address") <> '' and char_length("branches"."address") <= 300),
	CONSTRAINT "branches_phone_chk" CHECK ("branches"."phone_e_164" is null or "branches"."phone_e_164" ~ '^[+][1-9][0-9]{6,14}$'),
	CONSTRAINT "branches_whatsapp_chk" CHECK ("branches"."whatsapp_e_164" is null or "branches"."whatsapp_e_164" ~ '^[+][1-9][0-9]{6,14}$'),
	CONSTRAINT "branches_email_chk" CHECK ("branches"."email" is null or (char_length("branches"."email") <= 254 and "branches"."email" = lower("branches"."email"))),
	CONSTRAINT "branches_map_url_chk" CHECK ("branches"."map_url" is null or ("branches"."map_url" ~ '^https://' and char_length("branches"."map_url") <= 500)),
	CONSTRAINT "branches_notes_chk" CHECK ("branches"."notes" is null or char_length("branches"."notes") <= 500),
	CONSTRAINT "branches_sort_chk" CHECK ("branches"."sort_order" between 0 and 999),
	CONSTRAINT "branches_closed_chk" CHECK (("branches"."status" = 'closed') = ("branches"."closed_at" is not null)),
	CONSTRAINT "branches_main_active_chk" CHECK (not ("branches"."is_main" and "branches"."status" = 'closed'))
);
--> statement-breakpoint
CREATE TABLE "cv_duplicate_dismissals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cv_submission_id" uuid NOT NULL,
	"other_cv_submission_id" uuid NOT NULL,
	"reason" text,
	"dismissed_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cv_duplicate_dismissals_distinct_chk" CHECK ("cv_duplicate_dismissals"."cv_submission_id" <> "cv_duplicate_dismissals"."other_cv_submission_id"),
	CONSTRAINT "cv_duplicate_dismissals_reason_chk" CHECK ("cv_duplicate_dismissals"."reason" is null or char_length("cv_duplicate_dismissals"."reason") <= 300)
);
--> statement-breakpoint
CREATE TABLE "cv_merges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kept_cv_submission_id" uuid NOT NULL,
	"merged_cv_submission_id" uuid NOT NULL,
	"merged_code" text NOT NULL,
	"matched_on" text[] NOT NULL,
	"moved_rows" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"field_changes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'merged' NOT NULL,
	"undo_until" timestamp with time zone NOT NULL,
	"notes" text,
	"merged_by_user_id" uuid,
	"undone_by_user_id" uuid,
	"undone_at" timestamp with time zone,
	"finalised_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cv_merges_distinct_chk" CHECK ("cv_merges"."kept_cv_submission_id" <> "cv_merges"."merged_cv_submission_id"),
	CONSTRAINT "cv_merges_matched_on_chk" CHECK (cardinality("cv_merges"."matched_on") > 0),
	CONSTRAINT "cv_merges_moved_rows_chk" CHECK (jsonb_typeof("cv_merges"."moved_rows") = 'object'),
	CONSTRAINT "cv_merges_field_changes_chk" CHECK (jsonb_typeof("cv_merges"."field_changes") = 'object'),
	CONSTRAINT "cv_merges_notes_chk" CHECK ("cv_merges"."notes" is null or char_length("cv_merges"."notes") <= 500),
	CONSTRAINT "cv_merges_undone_chk" CHECK (("cv_merges"."status" = 'undone') = ("cv_merges"."undone_at" is not null)),
	CONSTRAINT "cv_merges_final_chk" CHECK (("cv_merges"."status" = 'final') = ("cv_merges"."finalised_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "export_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"list_key" text NOT NULL,
	"columns" text[] DEFAULT '{}'::text[] NOT NULL,
	"query" text DEFAULT '' NOT NULL,
	"format" text DEFAULT 'xlsx' NOT NULL,
	"weekday" smallint NOT NULL,
	"hour" smallint DEFAULT 8 NOT NULL,
	"recipient_user_ids" uuid[] NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"last_sent_week_start" date,
	"last_sent_at" timestamp with time zone,
	"created_by_user_id" uuid,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "export_schedules_name_chk" CHECK (btrim("export_schedules"."name") <> '' and char_length("export_schedules"."name") <= 80),
	CONSTRAINT "export_schedules_list_key_chk" CHECK ("export_schedules"."list_key" ~ '^[a-z][a-z0-9_]{1,39}$'),
	CONSTRAINT "export_schedules_query_chk" CHECK (char_length("export_schedules"."query") <= 1000),
	CONSTRAINT "export_schedules_columns_chk" CHECK (cardinality("export_schedules"."columns") <= 60),
	CONSTRAINT "export_schedules_weekday_chk" CHECK ("export_schedules"."weekday" between 1 and 7),
	CONSTRAINT "export_schedules_hour_chk" CHECK ("export_schedules"."hour" between 0 and 23),
	CONSTRAINT "export_schedules_recipients_chk" CHECK (cardinality("export_schedules"."recipient_user_ids") between 1 and 20)
);
--> statement-breakpoint
CREATE TABLE "live_chat_agents" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"available" boolean DEFAULT false NOT NULL,
	"last_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "live_chat_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chat_id" uuid NOT NULL,
	"sender" text NOT NULL,
	"staff_user_id" uuid,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "live_chat_messages_body_chk" CHECK (btrim("live_chat_messages"."body") <> '' and char_length("live_chat_messages"."body") <= 1000)
);
--> statement-breakpoint
CREATE TABLE "live_chats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"visitor_token_hash" text NOT NULL,
	"visitor_name" text,
	"visitor_phone" text,
	"locale" text DEFAULT 'en' NOT NULL,
	"page_path" text,
	"status" text DEFAULT 'waiting' NOT NULL,
	"assigned_user_id" uuid,
	"consent_to_contact" boolean DEFAULT false NOT NULL,
	"privacy_notice_version" text,
	"ip_hash" text,
	"last_visitor_message_at" timestamp with time zone,
	"last_staff_message_at" timestamp with time zone,
	"staff_seen_at" timestamp with time zone,
	"visitor_seen_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"closed_by_user_id" uuid,
	"closed_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "live_chats_name_chk" CHECK ("live_chats"."visitor_name" is null or (btrim("live_chats"."visitor_name") <> '' and char_length("live_chats"."visitor_name") <= 80)),
	CONSTRAINT "live_chats_phone_chk" CHECK ("live_chats"."visitor_phone" is null or "live_chats"."visitor_phone" ~ '^[+][1-9][0-9]{6,14}$'),
	CONSTRAINT "live_chats_phone_consent_chk" CHECK ("live_chats"."visitor_phone" is null or "live_chats"."consent_to_contact"),
	CONSTRAINT "live_chats_page_chk" CHECK ("live_chats"."page_path" is null or ("live_chats"."page_path" ~ '^/' and char_length("live_chats"."page_path") <= 200)),
	CONSTRAINT "live_chats_closed_chk" CHECK (("live_chats"."status" = 'closed') = ("live_chats"."closed_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "cv_submissions" ADD COLUMN "merged_into_id" uuid;--> statement-breakpoint
ALTER TABLE "cv_submissions" ADD COLUMN "merged_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cv_submissions" ADD COLUMN "branch_id" uuid;--> statement-breakpoint
ALTER TABLE "booking_slots" ADD COLUMN "branch_id" uuid;--> statement-breakpoint
ALTER TABLE "walkin_queue_days" ADD COLUMN "branch_id" uuid;--> statement-breakpoint
ALTER TABLE "branch_members" ADD CONSTRAINT "branch_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_members" ADD CONSTRAINT "branch_members_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_members" ADD CONSTRAINT "branch_members_assigned_by_user_id_users_id_fk" FOREIGN KEY ("assigned_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cv_duplicate_dismissals" ADD CONSTRAINT "cv_duplicate_dismissals_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cv_duplicate_dismissals" ADD CONSTRAINT "cv_duplicate_dismissals_other_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("other_cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cv_duplicate_dismissals" ADD CONSTRAINT "cv_duplicate_dismissals_dismissed_by_user_id_users_id_fk" FOREIGN KEY ("dismissed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cv_merges" ADD CONSTRAINT "cv_merges_kept_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("kept_cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cv_merges" ADD CONSTRAINT "cv_merges_merged_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("merged_cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cv_merges" ADD CONSTRAINT "cv_merges_merged_by_user_id_users_id_fk" FOREIGN KEY ("merged_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cv_merges" ADD CONSTRAINT "cv_merges_undone_by_user_id_users_id_fk" FOREIGN KEY ("undone_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_schedules" ADD CONSTRAINT "export_schedules_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_schedules" ADD CONSTRAINT "export_schedules_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_chat_agents" ADD CONSTRAINT "live_chat_agents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_chat_messages" ADD CONSTRAINT "live_chat_messages_chat_id_live_chats_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."live_chats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_chat_messages" ADD CONSTRAINT "live_chat_messages_staff_user_id_users_id_fk" FOREIGN KEY ("staff_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_chats" ADD CONSTRAINT "live_chats_assigned_user_id_users_id_fk" FOREIGN KEY ("assigned_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_chats" ADD CONSTRAINT "live_chats_closed_by_user_id_users_id_fk" FOREIGN KEY ("closed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "branch_members_branch_idx" ON "branch_members" USING btree ("branch_id");--> statement-breakpoint
CREATE INDEX "branch_members_assigned_by_idx" ON "branch_members" USING btree ("assigned_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "branches_code_uq" ON "branches" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "branches_main_uq" ON "branches" USING btree ("is_main") WHERE "branches"."is_main";--> statement-breakpoint
CREATE INDEX "branches_status_idx" ON "branches" USING btree ("status","sort_order");--> statement-breakpoint
CREATE INDEX "branches_created_by_idx" ON "branches" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE INDEX "branches_updated_by_idx" ON "branches" USING btree ("updated_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cv_duplicate_dismissals_pair_uq" ON "cv_duplicate_dismissals" USING btree (least("cv_submission_id", "other_cv_submission_id"),greatest("cv_submission_id", "other_cv_submission_id"));--> statement-breakpoint
CREATE INDEX "cv_duplicate_dismissals_other_idx" ON "cv_duplicate_dismissals" USING btree ("other_cv_submission_id");--> statement-breakpoint
CREATE INDEX "cv_duplicate_dismissals_by_idx" ON "cv_duplicate_dismissals" USING btree ("dismissed_by_user_id");--> statement-breakpoint
CREATE INDEX "cv_merges_kept_idx" ON "cv_merges" USING btree ("kept_cv_submission_id","created_at");--> statement-breakpoint
CREATE INDEX "cv_merges_merged_idx" ON "cv_merges" USING btree ("merged_cv_submission_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cv_merges_live_merged_uq" ON "cv_merges" USING btree ("merged_cv_submission_id") WHERE "cv_merges"."status" <> 'undone';--> statement-breakpoint
CREATE INDEX "cv_merges_undo_idx" ON "cv_merges" USING btree ("undo_until") WHERE "cv_merges"."status" = 'merged';--> statement-breakpoint
CREATE INDEX "cv_merges_status_idx" ON "cv_merges" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "cv_merges_merged_by_idx" ON "cv_merges" USING btree ("merged_by_user_id");--> statement-breakpoint
CREATE INDEX "cv_merges_undone_by_idx" ON "cv_merges" USING btree ("undone_by_user_id");--> statement-breakpoint
CREATE INDEX "export_schedules_due_idx" ON "export_schedules" USING btree ("weekday","hour") WHERE "export_schedules"."enabled";--> statement-breakpoint
CREATE INDEX "export_schedules_list_idx" ON "export_schedules" USING btree ("list_key");--> statement-breakpoint
CREATE INDEX "export_schedules_created_by_idx" ON "export_schedules" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE INDEX "export_schedules_updated_by_idx" ON "export_schedules" USING btree ("updated_by_user_id");--> statement-breakpoint
CREATE INDEX "live_chat_messages_chat_idx" ON "live_chat_messages" USING btree ("chat_id","created_at");--> statement-breakpoint
CREATE INDEX "live_chat_messages_staff_idx" ON "live_chat_messages" USING btree ("staff_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "live_chats_code_uq" ON "live_chats" USING btree ("code");--> statement-breakpoint
CREATE INDEX "live_chats_visitor_idx" ON "live_chats" USING btree ("visitor_token_hash","created_at");--> statement-breakpoint
CREATE INDEX "live_chats_status_idx" ON "live_chats" USING btree ("status","updated_at");--> statement-breakpoint
CREATE INDEX "live_chats_assigned_idx" ON "live_chats" USING btree ("assigned_user_id");--> statement-breakpoint
CREATE INDEX "live_chats_closed_by_idx" ON "live_chats" USING btree ("closed_by_user_id");--> statement-breakpoint
CREATE INDEX "live_chats_closed_at_idx" ON "live_chats" USING btree ("closed_at") WHERE "live_chats"."status" = 'closed';--> statement-breakpoint
ALTER TABLE "cv_submissions" ADD CONSTRAINT "cv_submissions_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cv_submissions" ADD CONSTRAINT "cv_submissions_merged_into_fk" FOREIGN KEY ("merged_into_id") REFERENCES "public"."cv_submissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_slots" ADD CONSTRAINT "booking_slots_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "walkin_queue_days" ADD CONSTRAINT "walkin_queue_days_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cv_submissions_merged_into_idx" ON "cv_submissions" USING btree ("merged_into_id") WHERE "cv_submissions"."merged_into_id" is not null;--> statement-breakpoint
CREATE INDEX "cv_submissions_branch_idx" ON "cv_submissions" USING btree ("branch_id","created_at") WHERE "cv_submissions"."branch_id" is not null;--> statement-breakpoint
CREATE INDEX "booking_slots_branch_idx" ON "booking_slots" USING btree ("branch_id","date");--> statement-breakpoint
CREATE INDEX "walkin_queue_days_branch_idx" ON "walkin_queue_days" USING btree ("branch_id","date");--> statement-breakpoint
ALTER TABLE "cv_submissions" ADD CONSTRAINT "cv_submissions_merged_chk" CHECK (("cv_submissions"."merged_into_id" is null or "cv_submissions"."merged_into_id" <> "cv_submissions"."id") and (("cv_submissions"."merged_into_id" is null) = ("cv_submissions"."merged_at" is null)));