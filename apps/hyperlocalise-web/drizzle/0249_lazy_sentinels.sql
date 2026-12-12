ALTER TABLE "project_translation_keys" ADD COLUMN "branch_base_source_text" text;--> statement-breakpoint
ALTER TABLE "project_translations" ADD COLUMN "branch_base_text" text;--> statement-breakpoint
ALTER TABLE "project_translations" ADD COLUMN "branch_base_status" "project_translation_status";