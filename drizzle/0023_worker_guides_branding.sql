CREATE TABLE "office_holidays" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"day" date NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'closed' NOT NULL,
	"opens_at" text,
	"closes_at" text,
	"note" text,
	"created_by_user_id" uuid,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "office_holidays_name_len_chk" CHECK (char_length(btrim("office_holidays"."name")) between 1 and 80),
	CONSTRAINT "office_holidays_note_len_chk" CHECK ("office_holidays"."note" is null or char_length("office_holidays"."note") <= 200),
	CONSTRAINT "office_holidays_opens_fmt_chk" CHECK ("office_holidays"."opens_at" is null or "office_holidays"."opens_at" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "office_holidays_closes_fmt_chk" CHECK ("office_holidays"."closes_at" is null or "office_holidays"."closes_at" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "office_holidays_kind_hours_chk" CHECK (("office_holidays"."kind" = 'closed' and "office_holidays"."opens_at" is null and "office_holidays"."closes_at" is null) or ("office_holidays"."kind" = 'special_hours' and "office_holidays"."opens_at" is not null and "office_holidays"."closes_at" is not null and "office_holidays"."opens_at" < "office_holidays"."closes_at"))
);
--> statement-breakpoint
ALTER TABLE "office_holidays" ADD CONSTRAINT "office_holidays_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "office_holidays" ADD CONSTRAINT "office_holidays_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "office_holidays_day_uq" ON "office_holidays" USING btree ("day");--> statement-breakpoint
CREATE INDEX "office_holidays_created_by_idx" ON "office_holidays" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE INDEX "office_holidays_updated_by_idx" ON "office_holidays" USING btree ("updated_by_user_id");