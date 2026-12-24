CREATE TABLE "guideline_document_sources" (
	"document_id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"external_id" text NOT NULL,
	"url" text NOT NULL,
	"title" text NOT NULL,
	"connected_by_workos_user_id" text NOT NULL,
	"content_hash" text NOT NULL,
	"incomplete" boolean DEFAULT false NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "issue_notifications" DROP CONSTRAINT "issue_notifications_single_subject";--> statement-breakpoint
ALTER TABLE "issue_notifications" DROP CONSTRAINT "issue_notifications_project_or_organization_subject";--> statement-breakpoint
ALTER TABLE "issue_notifications" ADD COLUMN "guideline_document_id" uuid;--> statement-breakpoint
ALTER TABLE "guideline_document_sources" ADD CONSTRAINT "guideline_document_sources_document_id_guideline_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."guideline_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guideline_document_sources" ADD CONSTRAINT "guideline_document_sources_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "guideline_document_sources_org_document_key" ON "guideline_document_sources" USING btree ("organization_id","provider","external_id");--> statement-breakpoint
CREATE INDEX "idx_guideline_document_sources_attempted_at" ON "guideline_document_sources" USING btree ("attempted_at");--> statement-breakpoint
ALTER TABLE "issue_notifications" ADD CONSTRAINT "issue_notifications_guideline_document_id_guideline_documents_id_fk" FOREIGN KEY ("guideline_document_id") REFERENCES "public"."guideline_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_issue_notifications_guideline_document" ON "issue_notifications" USING btree ("guideline_document_id");--> statement-breakpoint
ALTER TABLE "issue_notifications" ADD CONSTRAINT "issue_notifications_single_subject" CHECK (num_nonnulls("issue_notifications"."issue_id", "issue_notifications"."qa_run_id", "issue_notifications"."job_id", "issue_notifications"."translation_comment_id", "issue_notifications"."glossary_id", "issue_notifications"."approval_request_id", "issue_notifications"."visual_workflow_id", "issue_notifications"."automation_id", "issue_notifications"."guideline_document_id") = case when "issue_notifications"."type" = 'source_changed' and "issue_notifications"."job_id" is null then 0 else 1 end);--> statement-breakpoint
ALTER TABLE "issue_notifications" ADD CONSTRAINT "issue_notifications_project_or_organization_subject" CHECK ("issue_notifications"."project_id" is not null or "issue_notifications"."glossary_id" is not null or "issue_notifications"."approval_request_id" is not null or "issue_notifications"."visual_workflow_id" is not null or "issue_notifications"."automation_id" is not null or "issue_notifications"."guideline_document_id" is not null);