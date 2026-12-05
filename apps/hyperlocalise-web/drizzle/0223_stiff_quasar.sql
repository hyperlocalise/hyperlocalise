CREATE TABLE "visual_workflow_pending_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"workflow_id" uuid NOT NULL,
	"run_id" uuid,
	"node_id" text NOT NULL,
	"gather_key" text NOT NULL,
	"step_key" text NOT NULL,
	"target" jsonb NOT NULL,
	"message" text NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visual_workflow_slack_threads" (
	"run_id" uuid NOT NULL,
	"channel_id" text NOT NULL,
	"thread_ts" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "visual_workflow_slack_threads_run_id_channel_id_pk" PRIMARY KEY("run_id","channel_id")
);
--> statement-breakpoint
CREATE TABLE "workspace_language_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"locales" text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "repository_source_file_versions" ADD COLUMN "automation_batch_dispatched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "project_translation_keys" ADD COLUMN "source_changed_version_id" uuid;--> statement-breakpoint
ALTER TABLE "visual_workflow_pending_messages" ADD CONSTRAINT "visual_workflow_pending_messages_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visual_workflow_pending_messages" ADD CONSTRAINT "visual_workflow_pending_messages_workflow_id_visual_workflows_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."visual_workflows"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visual_workflow_pending_messages" ADD CONSTRAINT "visual_workflow_pending_messages_run_id_visual_workflow_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."visual_workflow_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visual_workflow_slack_threads" ADD CONSTRAINT "visual_workflow_slack_threads_run_id_visual_workflow_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."visual_workflow_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_language_groups" ADD CONSTRAINT "workspace_language_groups_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "visual_workflow_pending_messages_step_key" ON "visual_workflow_pending_messages" USING btree ("workflow_id","step_key");--> statement-breakpoint
CREATE INDEX "idx_visual_workflow_pending_messages_due" ON "visual_workflow_pending_messages" USING btree ("sent_at","due_at");--> statement-breakpoint
CREATE INDEX "idx_visual_workflow_pending_messages_gather" ON "visual_workflow_pending_messages" USING btree ("gather_key","sent_at");--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_language_groups_org_name" ON "workspace_language_groups" USING btree ("organization_id","name");--> statement-breakpoint
ALTER TABLE "project_translation_keys" ADD CONSTRAINT "project_translation_keys_source_changed_version_id_repository_source_file_versions_id_fk" FOREIGN KEY ("source_changed_version_id") REFERENCES "public"."repository_source_file_versions"("id") ON DELETE set null ON UPDATE no action;