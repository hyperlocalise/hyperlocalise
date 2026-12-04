ALTER TABLE "issue_notifications" DROP CONSTRAINT "issue_notifications_single_subject";--> statement-breakpoint
ALTER TABLE "project_translation_comments" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "project_translation_comments" ADD COLUMN "mentioned_user_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "project_translation_comments" ADD COLUMN "resolved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "project_translation_comments" ADD COLUMN "resolved_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "issue_notifications" ADD COLUMN "job_id" text;--> statement-breakpoint
ALTER TABLE "issue_notifications" ADD COLUMN "translation_comment_id" uuid;--> statement-breakpoint
ALTER TABLE "job_change_events" ADD COLUMN "actor_user_id" uuid;--> statement-breakpoint
ALTER TABLE "project_translation_comments" ADD CONSTRAINT "project_translation_comments_resolved_by_user_id_users_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_translation_comments" ADD CONSTRAINT "project_translation_comments_parent_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."project_translation_comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_notifications" ADD CONSTRAINT "issue_notifications_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_notifications" ADD CONSTRAINT "issue_notifications_translation_comment_id_project_translation_comments_id_fk" FOREIGN KEY ("translation_comment_id") REFERENCES "public"."project_translation_comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_jobs_open_owned_due_at" ON "jobs" USING btree ("due_at") WHERE "jobs"."due_at" IS NOT NULL AND "jobs"."owner_user_id" IS NOT NULL AND "jobs"."status" IN ('queued', 'running', 'waiting_for_review');--> statement-breakpoint
CREATE INDEX "idx_project_translation_comments_parent" ON "project_translation_comments" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "idx_issue_notifications_job" ON "issue_notifications" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "idx_issue_notifications_translation_comment" ON "issue_notifications" USING btree ("translation_comment_id");--> statement-breakpoint
ALTER TABLE "issue_notifications" ADD CONSTRAINT "issue_notifications_single_subject" CHECK (num_nonnulls("issue_notifications"."issue_id", "issue_notifications"."qa_run_id", "issue_notifications"."job_id", "issue_notifications"."translation_comment_id") = 1);