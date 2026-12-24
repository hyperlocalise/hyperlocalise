ALTER TABLE "sync_changes" DROP CONSTRAINT "sync_changes_project_check";--> statement-breakpoint
ALTER TABLE "sync_changes" ADD COLUMN "topic" text;--> statement-breakpoint
ALTER TABLE "sync_changes" ADD COLUMN "reset_family" text DEFAULT 'editor' NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_repository_source_file_versions_project_importing" ON "repository_source_file_versions" USING btree ("project_id") WHERE "repository_source_file_versions"."ingest_state" in ('pending', 'ingesting');--> statement-breakpoint
ALTER TABLE "sync_changes" ADD CONSTRAINT "sync_changes_project_check" CHECK ("sync_changes"."project_id" IS NOT NULL OR "sync_changes"."topic" IS NOT NULL OR "sync_changes"."entity_kind" = 'reset');