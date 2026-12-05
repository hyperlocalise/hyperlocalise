DROP INDEX "project_file_string_repository_contexts_lookup";--> statement-breakpoint
DROP INDEX "idx_project_file_string_repository_contexts_file";--> statement-breakpoint
ALTER TABLE "project_file_string_repository_contexts" ADD COLUMN "branch_name" text DEFAULT 'main' NOT NULL;--> statement-breakpoint
ALTER TABLE "project_file_string_repository_contexts" ADD COLUMN "status" text DEFAULT 'found' NOT NULL;--> statement-breakpoint
ALTER TABLE "project_file_string_repository_contexts" ADD COLUMN "visual_workflow_run_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "project_file_string_repository_contexts_branch_lookup" ON "project_file_string_repository_contexts" USING btree ("organization_id","project_id","branch_name","source_path","string_key","repository_full_name");--> statement-breakpoint
CREATE INDEX "idx_project_file_string_repository_contexts_run" ON "project_file_string_repository_contexts" USING btree ("visual_workflow_run_id");--> statement-breakpoint
CREATE INDEX "idx_project_file_string_repository_contexts_file" ON "project_file_string_repository_contexts" USING btree ("organization_id","project_id","branch_name","source_path");--> statement-breakpoint
ALTER TABLE "project_file_string_repository_contexts" ADD CONSTRAINT "project_file_string_repository_contexts_status_check" CHECK ("project_file_string_repository_contexts"."status" in ('found', 'not_found'));