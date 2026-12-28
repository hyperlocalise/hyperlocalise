DROP INDEX "project_content_syncs_project_key";--> statement-breakpoint
CREATE INDEX "idx_project_content_syncs_project" ON "project_content_syncs" USING btree ("project_id");