ALTER TABLE "project_visual_context_asset_revisions" ADD COLUMN "thumbnail_object_key" text;--> statement-breakpoint
ALTER TABLE "project_visual_context_asset_revisions" ADD COLUMN "validation_problems" jsonb;--> statement-breakpoint
ALTER TABLE "project_visual_context_occurrences" ADD COLUMN "chosen_for_key" text;