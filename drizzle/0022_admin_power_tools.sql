CREATE TABLE "public_text_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"override_id" uuid NOT NULL,
	"action" text NOT NULL,
	"value" text,
	"previous_value" text,
	"actor_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "public_text_history_value_len_chk" CHECK ("public_text_history"."value" is null or char_length("public_text_history"."value") <= 2000),
	CONSTRAINT "public_text_history_previous_len_chk" CHECK ("public_text_history"."previous_value" is null or char_length("public_text_history"."previous_value") <= 2000)
);
--> statement-breakpoint
CREATE TABLE "public_text_overrides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scope" text NOT NULL,
	"key" text NOT NULL,
	"locale" text NOT NULL,
	"value" text,
	"draft_value" text,
	"draft_updated_at" timestamp with time zone,
	"draft_by_user_id" uuid,
	"published_at" timestamp with time zone,
	"published_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "public_text_overrides_scope_chk" CHECK ("public_text_overrides"."scope" ~ '^([a-z][a-z0-9-]{1,40}|page:/[a-z0-9/_-]{0,200})$'),
	CONSTRAINT "public_text_overrides_key_chk" CHECK ("public_text_overrides"."key" ~ '^[A-Za-z0-9_.-]{1,120}$'),
	CONSTRAINT "public_text_overrides_value_len_chk" CHECK ("public_text_overrides"."value" is null or char_length("public_text_overrides"."value") <= 2000),
	CONSTRAINT "public_text_overrides_draft_len_chk" CHECK ("public_text_overrides"."draft_value" is null or char_length("public_text_overrides"."draft_value") <= 2000)
);
--> statement-breakpoint
CREATE TABLE "form_custom_fields" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"form" text NOT NULL,
	"key" text NOT NULL,
	"kind" text NOT NULL,
	"label" text NOT NULL,
	"label_hi" text,
	"label_te" text,
	"help" text,
	"help_hi" text,
	"help_te" text,
	"options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"required" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"show_in_export" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_by_user_id" uuid,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "form_custom_fields_key_chk" CHECK ("form_custom_fields"."key" ~ '^[a-z][a-z0-9_]{1,39}$'),
	CONSTRAINT "form_custom_fields_label_chk" CHECK (char_length("form_custom_fields"."label") between 1 and 120),
	CONSTRAINT "form_custom_fields_options_chk" CHECK (jsonb_typeof("form_custom_fields"."options") = 'array' and ("form_custom_fields"."kind" <> 'choice' or jsonb_array_length("form_custom_fields"."options") between 1 and 20))
);
--> statement-breakpoint
CREATE TABLE "task_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_type" text NOT NULL,
	"job_id" bigint,
	"trigger" text DEFAULT 'schedule' NOT NULL,
	"outcome" text NOT NULL,
	"attempt" smallint DEFAULT 1 NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone NOT NULL,
	"duration_ms" integer NOT NULL,
	"error" text,
	"requested_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_runs_type_len_chk" CHECK (char_length("task_runs"."task_type") between 1 and 100),
	CONSTRAINT "task_runs_duration_chk" CHECK ("task_runs"."duration_ms" >= 0),
	CONSTRAINT "task_runs_attempt_chk" CHECK ("task_runs"."attempt" >= 1),
	CONSTRAINT "task_runs_error_len_chk" CHECK ("task_runs"."error" is null or char_length("task_runs"."error") <= 500)
);
--> statement-breakpoint
CREATE TABLE "notification_event_rules" (
	"event_key" text PRIMARY KEY NOT NULL,
	"in_app" boolean,
	"email" boolean,
	"sms" boolean,
	"whatsapp" boolean,
	"push" boolean,
	"staff_role_keys" text[] DEFAULT '{}'::text[] NOT NULL,
	"respect_quiet_hours" boolean DEFAULT true NOT NULL,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_event_rules_key_chk" CHECK (char_length("notification_event_rules"."event_key") between 3 and 100)
);
--> statement-breakpoint
CREATE TABLE "staff_push_choices" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"events" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "requirement_requests" ADD COLUMN "custom_answers" jsonb;--> statement-breakpoint
ALTER TABLE "cv_submissions" ADD COLUMN "custom_answers" jsonb;--> statement-breakpoint
ALTER TABLE "callback_requests" ADD COLUMN "custom_answers" jsonb;--> statement-breakpoint
ALTER TABLE "public_text_history" ADD CONSTRAINT "public_text_history_override_id_public_text_overrides_id_fk" FOREIGN KEY ("override_id") REFERENCES "public"."public_text_overrides"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_text_history" ADD CONSTRAINT "public_text_history_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_text_overrides" ADD CONSTRAINT "public_text_overrides_draft_by_user_id_users_id_fk" FOREIGN KEY ("draft_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_text_overrides" ADD CONSTRAINT "public_text_overrides_published_by_user_id_users_id_fk" FOREIGN KEY ("published_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_custom_fields" ADD CONSTRAINT "form_custom_fields_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_custom_fields" ADD CONSTRAINT "form_custom_fields_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_runs" ADD CONSTRAINT "task_runs_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_event_rules" ADD CONSTRAINT "notification_event_rules_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_push_choices" ADD CONSTRAINT "staff_push_choices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "public_text_history_override_idx" ON "public_text_history" USING btree ("override_id","created_at");--> statement-breakpoint
CREATE INDEX "public_text_history_actor_idx" ON "public_text_history" USING btree ("actor_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "public_text_overrides_scope_key_locale_uq" ON "public_text_overrides" USING btree ("scope","key","locale");--> statement-breakpoint
CREATE INDEX "public_text_overrides_draft_by_idx" ON "public_text_overrides" USING btree ("draft_by_user_id");--> statement-breakpoint
CREATE INDEX "public_text_overrides_published_by_idx" ON "public_text_overrides" USING btree ("published_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "form_custom_fields_form_key_uq" ON "form_custom_fields" USING btree ("form","key");--> statement-breakpoint
CREATE INDEX "form_custom_fields_form_order_idx" ON "form_custom_fields" USING btree ("form","active","sort_order");--> statement-breakpoint
CREATE INDEX "form_custom_fields_created_by_idx" ON "form_custom_fields" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE INDEX "form_custom_fields_updated_by_idx" ON "form_custom_fields" USING btree ("updated_by_user_id");--> statement-breakpoint
CREATE INDEX "task_runs_type_started_idx" ON "task_runs" USING btree ("task_type","started_at");--> statement-breakpoint
CREATE INDEX "task_runs_started_idx" ON "task_runs" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "task_runs_requested_by_idx" ON "task_runs" USING btree ("requested_by_user_id");--> statement-breakpoint
CREATE INDEX "notification_event_rules_updated_by_idx" ON "notification_event_rules" USING btree ("updated_by_user_id");