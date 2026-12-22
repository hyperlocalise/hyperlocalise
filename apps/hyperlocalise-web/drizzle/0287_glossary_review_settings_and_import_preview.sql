ALTER TABLE "issue_notifications" DROP CONSTRAINT "issue_notifications_single_subject";--> statement-breakpoint
ALTER TABLE "issue_notifications" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "glossaries" ADD COLUMN "default_include_word_forms" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "glossaries" ADD COLUMN "default_case_sensitive" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "glossaries" ADD COLUMN "required_locales" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "glossaries" ADD COLUMN "allow_proposals" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "glossaries" ADD COLUMN "updated_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "glossary_terms" ADD COLUMN "include_word_forms" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "glossary_terms" ADD COLUMN "proposal_source" text;--> statement-breakpoint
ALTER TABLE "glossary_terms" ADD COLUMN "proposal_reason" text;--> statement-breakpoint
ALTER TABLE "glossary_import_runs" ADD COLUMN "preview" jsonb;--> statement-breakpoint
ALTER TABLE "glossary_import_runs" ADD COLUMN "committed_run_id" uuid;--> statement-breakpoint
ALTER TABLE "issue_notifications" ADD COLUMN "glossary_id" uuid;--> statement-breakpoint
ALTER TABLE "glossaries" ADD CONSTRAINT "glossaries_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_notifications" ADD CONSTRAINT "issue_notifications_glossary_id_glossaries_id_fk" FOREIGN KEY ("glossary_id") REFERENCES "public"."glossaries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_glossaries_org_updated_at" ON "glossaries" USING btree ("organization_id","updated_at");--> statement-breakpoint
CREATE INDEX "idx_issue_notifications_glossary" ON "issue_notifications" USING btree ("glossary_id");--> statement-breakpoint
ALTER TABLE "issue_notifications" ADD CONSTRAINT "issue_notifications_project_or_glossary" CHECK ("issue_notifications"."project_id" is not null or "issue_notifications"."glossary_id" is not null);--> statement-breakpoint
ALTER TABLE "issue_notifications" ADD CONSTRAINT "issue_notifications_single_subject" CHECK (num_nonnulls("issue_notifications"."issue_id", "issue_notifications"."qa_run_id", "issue_notifications"."job_id", "issue_notifications"."translation_comment_id", "issue_notifications"."glossary_id") = 1);