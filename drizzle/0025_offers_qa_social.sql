CREATE TABLE "worker_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"asked_by_user_id" uuid,
	"asked_locale" text DEFAULT 'en' NOT NULL,
	"topic" text DEFAULT 'other' NOT NULL,
	"question" text,
	"status" text DEFAULT 'new' NOT NULL,
	"answer" text,
	"answered_by_user_id" uuid,
	"answered_at" timestamp with time zone,
	"public_question" text,
	"public_answer" text,
	"translations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"published_at" timestamp with time zone,
	"published_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "worker_questions_question_chk" CHECK ("worker_questions"."question" is null or (btrim("worker_questions"."question") <> '' and char_length("worker_questions"."question") <= 600)),
	CONSTRAINT "worker_questions_answer_chk" CHECK ("worker_questions"."answer" is null or char_length("worker_questions"."answer") <= 2000),
	CONSTRAINT "worker_questions_answered_chk" CHECK ("worker_questions"."status" <> 'answered' or ("worker_questions"."answer" is not null and btrim("worker_questions"."answer") <> '')),
	CONSTRAINT "worker_questions_public_question_chk" CHECK ("worker_questions"."public_question" is null or char_length("worker_questions"."public_question") <= 300),
	CONSTRAINT "worker_questions_public_answer_chk" CHECK ("worker_questions"."public_answer" is null or char_length("worker_questions"."public_answer") <= 3000),
	CONSTRAINT "worker_questions_published_chk" CHECK ("worker_questions"."published_at" is null or ("worker_questions"."status" = 'answered' and "worker_questions"."public_question" is not null and btrim("worker_questions"."public_question") <> '' and "worker_questions"."public_answer" is not null and btrim("worker_questions"."public_answer") <> '')),
	CONSTRAINT "worker_questions_translations_chk" CHECK (jsonb_typeof("worker_questions"."translations") = 'object')
);
--> statement-breakpoint
CREATE TABLE "staff_table_views" (
	"user_id" uuid NOT NULL,
	"table_key" text NOT NULL,
	"hidden_columns" text[] DEFAULT '{}'::text[] NOT NULL,
	"density" text,
	"saved_filters" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_table_views_user_id_table_key_pk" PRIMARY KEY("user_id","table_key"),
	CONSTRAINT "staff_table_views_saved_filters_chk" CHECK (jsonb_typeof("staff_table_views"."saved_filters") = 'array'),
	CONSTRAINT "staff_table_views_hidden_columns_chk" CHECK (cardinality("staff_table_views"."hidden_columns") <= 40)
);
--> statement-breakpoint
ALTER TABLE "worker_questions" ADD CONSTRAINT "worker_questions_asked_by_user_id_users_id_fk" FOREIGN KEY ("asked_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_questions" ADD CONSTRAINT "worker_questions_answered_by_user_id_users_id_fk" FOREIGN KEY ("answered_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_questions" ADD CONSTRAINT "worker_questions_published_by_user_id_users_id_fk" FOREIGN KEY ("published_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_table_views" ADD CONSTRAINT "staff_table_views_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "worker_questions_status_idx" ON "worker_questions" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "worker_questions_asked_by_idx" ON "worker_questions" USING btree ("asked_by_user_id");--> statement-breakpoint
CREATE INDEX "worker_questions_answered_by_idx" ON "worker_questions" USING btree ("answered_by_user_id");--> statement-breakpoint
CREATE INDEX "worker_questions_published_by_idx" ON "worker_questions" USING btree ("published_by_user_id");--> statement-breakpoint
CREATE INDEX "worker_questions_public_idx" ON "worker_questions" USING btree ("topic","published_at") WHERE "worker_questions"."published_at" is not null;--> statement-breakpoint
CREATE INDEX "staff_table_views_table_idx" ON "staff_table_views" USING btree ("table_key");