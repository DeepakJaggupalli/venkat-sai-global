CREATE TABLE "office_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text DEFAULT 'expense' NOT NULL,
	"category" text,
	"method" text,
	"amount_minor" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"spent_on" date NOT NULL,
	"paid_to" text,
	"note" text,
	"receipt_file_id" uuid,
	"created_by_user_id" uuid,
	"updated_by_user_id" uuid,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "office_expenses_amount_chk" CHECK ("office_expenses"."amount_minor" > 0),
	CONSTRAINT "office_expenses_kind_fields_chk" CHECK (("office_expenses"."kind" = 'expense' and "office_expenses"."category" is not null and "office_expenses"."method" is not null and "office_expenses"."paid_to" is not null) or ("office_expenses"."kind" = 'petty_cash_in' and "office_expenses"."category" is null and "office_expenses"."method" is null)),
	CONSTRAINT "office_expenses_paid_to_chk" CHECK ("office_expenses"."paid_to" is null or (btrim("office_expenses"."paid_to") <> '' and char_length("office_expenses"."paid_to") <= 120)),
	CONSTRAINT "office_expenses_note_chk" CHECK ("office_expenses"."note" is null or char_length("office_expenses"."note") <= 500)
);
--> statement-breakpoint
ALTER TABLE "announcements" ADD COLUMN "kind" text DEFAULT 'general' NOT NULL;--> statement-breakpoint
ALTER TABLE "announcements" ADD COLUMN "translations" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "office_expenses" ADD CONSTRAINT "office_expenses_currency_currencies_code_fk" FOREIGN KEY ("currency") REFERENCES "public"."currencies"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "office_expenses" ADD CONSTRAINT "office_expenses_receipt_file_id_files_id_fk" FOREIGN KEY ("receipt_file_id") REFERENCES "public"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "office_expenses" ADD CONSTRAINT "office_expenses_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "office_expenses" ADD CONSTRAINT "office_expenses_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "office_expenses_spent_on_idx" ON "office_expenses" USING btree ("spent_on") WHERE "office_expenses"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "office_expenses_currency_idx" ON "office_expenses" USING btree ("currency");--> statement-breakpoint
CREATE INDEX "office_expenses_receipt_file_idx" ON "office_expenses" USING btree ("receipt_file_id");--> statement-breakpoint
CREATE INDEX "office_expenses_created_by_idx" ON "office_expenses" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE INDEX "office_expenses_updated_by_idx" ON "office_expenses" USING btree ("updated_by_user_id");--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_translations_chk" CHECK (jsonb_typeof("announcements"."translations") = 'object');