ALTER TABLE "jobs" ADD COLUMN "failure_dismissed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "failure_dismissed_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_failure_dismissed_by_user_id_users_id_fk" FOREIGN KEY ("failure_dismissed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;