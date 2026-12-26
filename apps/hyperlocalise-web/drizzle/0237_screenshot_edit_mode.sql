ALTER TABLE "project_visual_context_bindings" ADD COLUMN "missing_from_image" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "project_visual_context_match_processes" ADD COLUMN "relocate_bindings" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "project_visual_context_match_processes" ADD COLUMN "missing_strings_count" integer;