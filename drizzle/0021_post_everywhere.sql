CREATE TABLE "social_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"channel" text NOT NULL,
	"action" text DEFAULT 'post' NOT NULL,
	"source_type" text NOT NULL,
	"source_id" uuid,
	"title" text NOT NULL,
	"url" text,
	"caption" text,
	"image_file_id" uuid,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"posted_at" timestamp with time zone,
	"external_id" text,
	"external_url" text,
	"error" text,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_posts_source_chk" CHECK (("social_posts"."source_type" = 'test') = ("social_posts"."source_id" is null)),
	CONSTRAINT "social_posts_google_action_chk" CHECK (("social_posts"."channel" = 'google') = ("social_posts"."action" <> 'post')),
	CONSTRAINT "social_posts_job_google_chk" CHECK ("social_posts"."source_type" <> 'job' or "social_posts"."channel" = 'google'),
	CONSTRAINT "social_posts_title_chk" CHECK (btrim("social_posts"."title") <> '' and char_length("social_posts"."title") <= 300),
	CONSTRAINT "social_posts_posted_chk" CHECK (("social_posts"."status" = 'posted') = ("social_posts"."posted_at" is not null)),
	CONSTRAINT "social_posts_attempts_chk" CHECK ("social_posts"."attempts" >= 0),
	CONSTRAINT "social_posts_error_chk" CHECK ("social_posts"."error" is null or char_length("social_posts"."error") <= 1000)
);
--> statement-breakpoint
CREATE TABLE "social_post_choices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_type" text NOT NULL,
	"source_id" uuid NOT NULL,
	"channels" text[] DEFAULT '{}'::text[] NOT NULL,
	"chosen_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_post_choices_type_chk" CHECK ("social_post_choices"."source_type" <> 'test')
);
--> statement-breakpoint
CREATE TABLE "share_kit_visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entry_id" uuid NOT NULL,
	"site_key" text NOT NULL,
	"day" date NOT NULL,
	"visits" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_kit_visits_site_chk" CHECK ("share_kit_visits"."site_key" ~ '^[a-z0-9_]{2,32}$'),
	CONSTRAINT "share_kit_visits_visits_chk" CHECK ("share_kit_visits"."visits" >= 0)
);
--> statement-breakpoint
ALTER TABLE "cv_submissions" ADD COLUMN "share_site" text;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_image_file_id_files_id_fk" FOREIGN KEY ("image_file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_post_choices" ADD CONSTRAINT "social_post_choices_chosen_by_user_id_users_id_fk" FOREIGN KEY ("chosen_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_kit_visits" ADD CONSTRAINT "share_kit_visits_entry_id_cms_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."cms_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "social_posts_due_idx" ON "social_posts" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "social_posts_source_idx" ON "social_posts" USING btree ("source_type","source_id");--> statement-breakpoint
CREATE INDEX "social_posts_channel_posted_idx" ON "social_posts" USING btree ("channel","posted_at");--> statement-breakpoint
CREATE INDEX "social_posts_created_idx" ON "social_posts" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "social_posts_image_idx" ON "social_posts" USING btree ("image_file_id");--> statement-breakpoint
CREATE INDEX "social_posts_created_by_idx" ON "social_posts" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "social_posts_one_post_uq" ON "social_posts" USING btree ("channel","source_type","source_id") WHERE "social_posts"."action" = 'post' and "social_posts"."source_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "social_post_choices_source_uq" ON "social_post_choices" USING btree ("source_type","source_id");--> statement-breakpoint
CREATE INDEX "social_post_choices_chosen_by_idx" ON "social_post_choices" USING btree ("chosen_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "share_kit_visits_entry_site_day_uq" ON "share_kit_visits" USING btree ("entry_id","site_key","day");--> statement-breakpoint
CREATE INDEX "share_kit_visits_day_idx" ON "share_kit_visits" USING btree ("day");--> statement-breakpoint
CREATE INDEX "cv_submissions_share_site_idx" ON "cv_submissions" USING btree ("requirement_entry_id","share_site") WHERE "cv_submissions"."share_site" is not null;--> statement-breakpoint
ALTER TABLE "cv_submissions" ADD CONSTRAINT "cv_submissions_share_site_chk" CHECK ("cv_submissions"."share_site" is null or "cv_submissions"."share_site" ~ '^[a-z0-9_]{2,32}$');