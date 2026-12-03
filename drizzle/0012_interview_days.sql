ALTER TABLE "booking_slots" ADD COLUMN "employer_name" text;--> statement-breakpoint
ALTER TABLE "booking_slots" ADD COLUMN "country_code" text;--> statement-breakpoint
ALTER TABLE "booking_slots" ADD COLUMN "requirement_id" uuid;--> statement-breakpoint
ALTER TABLE "slot_bookings" ADD COLUMN "outcome" text;--> statement-breakpoint
ALTER TABLE "slot_bookings" ADD COLUMN "outcome_note" text;--> statement-breakpoint
ALTER TABLE "slot_bookings" ADD COLUMN "outcome_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "slot_bookings" ADD COLUMN "outcome_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "issued_documents" ADD COLUMN "slot_booking_id" uuid;--> statement-breakpoint
ALTER TABLE "booking_slots" ADD CONSTRAINT "booking_slots_requirement_id_requirement_requests_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "public"."requirement_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slot_bookings" ADD CONSTRAINT "slot_bookings_outcome_by_user_id_users_id_fk" FOREIGN KEY ("outcome_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issued_documents" ADD CONSTRAINT "issued_documents_slot_booking_id_slot_bookings_id_fk" FOREIGN KEY ("slot_booking_id") REFERENCES "public"."slot_bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_slots_requirement_idx" ON "booking_slots" USING btree ("requirement_id");--> statement-breakpoint
CREATE INDEX "slot_bookings_outcome_by_idx" ON "slot_bookings" USING btree ("outcome_by_user_id");--> statement-breakpoint
CREATE INDEX "issued_documents_slot_booking_idx" ON "issued_documents" USING btree ("slot_booking_id");--> statement-breakpoint
CREATE UNIQUE INDEX "issued_documents_live_slot_booking_uq" ON "issued_documents" USING btree ("slot_booking_id","kind") WHERE status in ('pending', 'approved') and slot_booking_id is not null;--> statement-breakpoint
ALTER TABLE "booking_slots" ADD CONSTRAINT "booking_slots_employer_chk" CHECK ("booking_slots"."employer_name" is null or char_length("booking_slots"."employer_name") <= 160);--> statement-breakpoint
ALTER TABLE "booking_slots" ADD CONSTRAINT "booking_slots_country_chk" CHECK ("booking_slots"."country_code" is null or "booking_slots"."country_code" ~ '^[A-Z]{2}$');--> statement-breakpoint
ALTER TABLE "slot_bookings" ADD CONSTRAINT "slot_bookings_outcome_note_chk" CHECK ("slot_bookings"."outcome_note" is null or char_length("slot_bookings"."outcome_note") <= 500);