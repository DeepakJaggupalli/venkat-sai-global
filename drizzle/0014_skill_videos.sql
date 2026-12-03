CREATE TABLE "skill_videos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cv_submission_id" uuid,
	"candidate_id" uuid,
	"url" text NOT NULL,
	"provider" text NOT NULL,
	"title" text NOT NULL,
	"trade" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"reject_reason" text,
	"reviewed_at" timestamp with time zone,
	"reviewed_by_user_id" uuid,
	"added_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "skill_videos_owner_chk" CHECK ("skill_videos"."cv_submission_id" is not null or "skill_videos"."candidate_id" is not null),
	CONSTRAINT "skill_videos_url_chk" CHECK ("skill_videos"."url" ~ '^https://' and char_length("skill_videos"."url") <= 500),
	CONSTRAINT "skill_videos_title_chk" CHECK (btrim("skill_videos"."title") <> '' and char_length("skill_videos"."title") <= 120),
	CONSTRAINT "skill_videos_trade_chk" CHECK ("skill_videos"."trade" is null or char_length("skill_videos"."trade") <= 80),
	CONSTRAINT "skill_videos_reason_chk" CHECK ("skill_videos"."reject_reason" is null or char_length("skill_videos"."reject_reason") <= 300)
);
--> statement-breakpoint
ALTER TABLE "skill_videos" ADD CONSTRAINT "skill_videos_cv_submission_id_cv_submissions_id_fk" FOREIGN KEY ("cv_submission_id") REFERENCES "public"."cv_submissions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_videos" ADD CONSTRAINT "skill_videos_candidate_id_candidate_profiles_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_videos" ADD CONSTRAINT "skill_videos_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_videos" ADD CONSTRAINT "skill_videos_added_by_user_id_users_id_fk" FOREIGN KEY ("added_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "skill_videos_cv_idx" ON "skill_videos" USING btree ("cv_submission_id");--> statement-breakpoint
CREATE INDEX "skill_videos_candidate_idx" ON "skill_videos" USING btree ("candidate_id");--> statement-breakpoint
CREATE INDEX "skill_videos_status_idx" ON "skill_videos" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "skill_videos_reviewed_by_idx" ON "skill_videos" USING btree ("reviewed_by_user_id");--> statement-breakpoint
CREATE INDEX "skill_videos_added_by_idx" ON "skill_videos" USING btree ("added_by_user_id");