CREATE TABLE "telegram_alert_sends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subscriber_id" uuid NOT NULL,
	"source_type" text NOT NULL,
	"source_id" uuid NOT NULL,
	"status" text NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "telegram_alert_sends_error_chk" CHECK ("telegram_alert_sends"."error" is null or char_length("telegram_alert_sends"."error") <= 300)
);
--> statement-breakpoint
CREATE TABLE "telegram_subscribers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chat_id" bigint NOT NULL,
	"status" text DEFAULT 'setting_up' NOT NULL,
	"locale" text DEFAULT 'en' NOT NULL,
	"setup_step" text DEFAULT 'language' NOT NULL,
	"trades" text[] DEFAULT '{}'::text[] NOT NULL,
	"country_codes" text[] DEFAULT '{}'::text[] NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"stopped_at" timestamp with time zone,
	"last_alert_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "telegram_subscribers_trades_chk" CHECK (cardinality("telegram_subscribers"."trades") <= 10),
	CONSTRAINT "telegram_subscribers_countries_chk" CHECK (cardinality("telegram_subscribers"."country_codes") <= 10),
	CONSTRAINT "telegram_subscribers_stopped_chk" CHECK (("telegram_subscribers"."status" in ('stopped', 'blocked')) = ("telegram_subscribers"."stopped_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "worker_checkins" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "worker_checkins" ADD COLUMN "accommodation_ok" boolean;--> statement-breakpoint
ALTER TABLE "worker_checkins" ADD COLUMN "notified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "telegram_alert_sends" ADD CONSTRAINT "telegram_alert_sends_subscriber_id_telegram_subscribers_id_fk" FOREIGN KEY ("subscriber_id") REFERENCES "public"."telegram_subscribers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "telegram_alert_sends_one_uq" ON "telegram_alert_sends" USING btree ("subscriber_id","source_type","source_id");--> statement-breakpoint
CREATE INDEX "telegram_alert_sends_subscriber_created_idx" ON "telegram_alert_sends" USING btree ("subscriber_id","created_at");--> statement-breakpoint
CREATE INDEX "telegram_alert_sends_source_idx" ON "telegram_alert_sends" USING btree ("source_type","source_id");--> statement-breakpoint
CREATE INDEX "telegram_alert_sends_created_idx" ON "telegram_alert_sends" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "telegram_subscribers_chat_uq" ON "telegram_subscribers" USING btree ("chat_id");--> statement-breakpoint
CREATE INDEX "telegram_subscribers_status_idx" ON "telegram_subscribers" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "worker_checkins_cv_kind_uq" ON "worker_checkins" USING btree ("cv_submission_id","kind") WHERE "worker_checkins"."kind" is not null;