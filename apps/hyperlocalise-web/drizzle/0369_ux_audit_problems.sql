CREATE TABLE "ux_audit_issue_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"problem_id" uuid NOT NULL,
	"tracker" text NOT NULL,
	"identifier" text,
	"url" text,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ux_audit_problems" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"site_key" text NOT NULL,
	"country" text NOT NULL,
	"dismissed_at" timestamp with time zone,
	"dismissed_by_user_id" uuid,
	"fixed_by_market_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ux_audit_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_by_user_id" uuid,
	"site_url" text NOT NULL,
	"site_key" text NOT NULL,
	"markets" jsonb NOT NULL,
	"includes_checkout" boolean DEFAULT false NOT NULL,
	"next_run_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "issue_notifications" DROP CONSTRAINT "issue_notifications_single_subject";--> statement-breakpoint
ALTER TABLE "issue_notifications" DROP CONSTRAINT "issue_notifications_project_or_organization_subject";--> statement-breakpoint
ALTER TABLE "ux_audit_findings" ADD COLUMN "problem_id" uuid;--> statement-breakpoint
-- Each finding made before problems existed becomes a problem of its own, with the same id.
INSERT INTO "ux_audit_problems" ("id", "organization_id", "site_key", "country", "created_at")
SELECT f."id", a."organization_id", a."site_key", m."country", f."created_at"
FROM "ux_audit_findings" f
JOIN "ux_audit_markets" m ON m."id" = f."audit_market_id"
JOIN "ux_audits" a ON a."id" = m."audit_id";--> statement-breakpoint
UPDATE "ux_audit_findings" SET "problem_id" = "id";--> statement-breakpoint
ALTER TABLE "ux_audit_findings" ALTER COLUMN "problem_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "ux_audit_findings" ADD COLUMN "is_new" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "ux_audit_markets" ADD COLUMN "checkout" text;--> statement-breakpoint
ALTER TABLE "ux_audits" ADD COLUMN "includes_checkout" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "ux_audits" ADD COLUMN "trigger" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "ux_audit_issue_links" ADD CONSTRAINT "ux_audit_issue_links_problem_id_ux_audit_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."ux_audit_problems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ux_audit_issue_links" ADD CONSTRAINT "ux_audit_issue_links_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ux_audit_problems" ADD CONSTRAINT "ux_audit_problems_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ux_audit_problems" ADD CONSTRAINT "ux_audit_problems_dismissed_by_user_id_users_id_fk" FOREIGN KEY ("dismissed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ux_audit_problems" ADD CONSTRAINT "ux_audit_problems_fixed_by_market_id_ux_audit_markets_id_fk" FOREIGN KEY ("fixed_by_market_id") REFERENCES "public"."ux_audit_markets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ux_audit_schedules" ADD CONSTRAINT "ux_audit_schedules_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ux_audit_schedules" ADD CONSTRAINT "ux_audit_schedules_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_ux_audit_issue_links_problem" ON "ux_audit_issue_links" USING btree ("problem_id","tracker");--> statement-breakpoint
CREATE INDEX "idx_ux_audit_problems_site" ON "ux_audit_problems" USING btree ("organization_id","site_key","country");--> statement-breakpoint
CREATE INDEX "idx_ux_audit_problems_fixed_by" ON "ux_audit_problems" USING btree ("fixed_by_market_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_ux_audit_schedules_organization" ON "ux_audit_schedules" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "idx_ux_audit_schedules_next_run" ON "ux_audit_schedules" USING btree ("next_run_at");--> statement-breakpoint
ALTER TABLE "ux_audit_findings" ADD CONSTRAINT "ux_audit_findings_problem_id_ux_audit_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."ux_audit_problems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_ux_audit_findings_problem" ON "ux_audit_findings" USING btree ("problem_id");--> statement-breakpoint
ALTER TABLE "issue_notifications" ADD CONSTRAINT "issue_notifications_single_subject" CHECK (num_nonnulls("issue_notifications"."issue_id", "issue_notifications"."qa_run_id", "issue_notifications"."job_id", "issue_notifications"."translation_comment_id", "issue_notifications"."glossary_id", "issue_notifications"."approval_request_id", "issue_notifications"."visual_workflow_id", "issue_notifications"."automation_id", "issue_notifications"."guideline_document_id", "issue_notifications"."webhook_endpoint_id", "issue_notifications"."content_sync_id") = case when "issue_notifications"."type" in ('project_due_soon', 'project_overdue', 'ai_credit_low', 'ai_credit_used_up', 'ux_audit_changed') or ("issue_notifications"."type" = 'source_changed' and "issue_notifications"."job_id" is null) then 0 else 1 end);--> statement-breakpoint
ALTER TABLE "issue_notifications" ADD CONSTRAINT "issue_notifications_project_or_organization_subject" CHECK ("issue_notifications"."project_id" is not null or "issue_notifications"."glossary_id" is not null or "issue_notifications"."approval_request_id" is not null or "issue_notifications"."visual_workflow_id" is not null or "issue_notifications"."automation_id" is not null or "issue_notifications"."guideline_document_id" is not null or "issue_notifications"."webhook_endpoint_id" is not null or "issue_notifications"."type" in ('ai_credit_low', 'ai_credit_used_up', 'ux_audit_changed'));