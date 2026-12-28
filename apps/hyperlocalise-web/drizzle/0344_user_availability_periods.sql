CREATE TABLE "user_availability_periods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"timezone" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_availability_periods_kind" CHECK ("user_availability_periods"."kind" IN ('away', 'has_time')),
	CONSTRAINT "user_availability_periods_days" CHECK ("user_availability_periods"."ends_on" >= "user_availability_periods"."starts_on")
);
--> statement-breakpoint
ALTER TABLE "user_availability_periods" ADD CONSTRAINT "user_availability_periods_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_user_availability_periods_user" ON "user_availability_periods" USING btree ("user_id","ends_on");