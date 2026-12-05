CREATE TYPE "public"."job_assignment_mode" AS ENUM('direct', 'claim', 'auto');--> statement-breakpoint
CREATE TYPE "public"."job_audience_entry_kind" AS ENUM('user', 'team');--> statement-breakpoint
CREATE TYPE "public"."job_auto_assign_strategy" AS ENUM('least_busy', 'round_robin', 'first');--> statement-breakpoint
CREATE TABLE "job_audience_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"job_id" text NOT NULL,
	"kind" "job_audience_entry_kind" NOT NULL,
	"user_id" uuid,
	"team_id" uuid,
	"roles" "organization_membership_role"[],
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_audience_entries_one_target" CHECK (("job_audience_entries"."kind" = 'user' AND "job_audience_entries"."user_id" IS NOT NULL AND "job_audience_entries"."team_id" IS NULL) OR ("job_audience_entries"."kind" = 'team' AND "job_audience_entries"."team_id" IS NOT NULL AND "job_audience_entries"."user_id" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "assignment_mode" "job_assignment_mode" DEFAULT 'direct' NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "auto_strategy" "job_auto_assign_strategy";--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "exclude_after_job_owner" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "excluded_user_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "claim_within_hours" integer;--> statement-breakpoint
ALTER TABLE "user_notification_preferences" ADD COLUMN "available_tasks_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "job_audience_entries" ADD CONSTRAINT "job_audience_entries_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_audience_entries" ADD CONSTRAINT "job_audience_entries_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_audience_entries" ADD CONSTRAINT "job_audience_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_audience_entries" ADD CONSTRAINT "job_audience_entries_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "job_audience_entries_job_user_key" ON "job_audience_entries" USING btree ("job_id","user_id") WHERE "job_audience_entries"."user_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "job_audience_entries_job_team_key" ON "job_audience_entries" USING btree ("job_id","team_id") WHERE "job_audience_entries"."team_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_job_audience_entries_user" ON "job_audience_entries" USING btree ("user_id") WHERE "job_audience_entries"."user_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_job_audience_entries_team" ON "job_audience_entries" USING btree ("team_id") WHERE "job_audience_entries"."team_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_jobs_unclaimed" ON "jobs" USING btree ("organization_id","status") WHERE "jobs"."assignment_mode" <> 'direct' AND "jobs"."owner_user_id" IS NULL;