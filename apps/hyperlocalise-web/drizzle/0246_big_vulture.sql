DROP INDEX "idx_project_translation_keys_file";--> statement-breakpoint
ALTER TABLE "project_translation_keys" ADD COLUMN "position" integer;--> statement-breakpoint
CREATE INDEX "idx_repository_source_file_versions_pending_created" ON "repository_source_file_versions" USING btree ("created_at") WHERE "repository_source_file_versions"."ingest_state" = 'pending';--> statement-breakpoint
CREATE INDEX "idx_project_translation_keys_file_position" ON "project_translation_keys" USING btree ("repository_source_file_id","position");