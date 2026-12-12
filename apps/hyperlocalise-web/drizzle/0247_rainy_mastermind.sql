ALTER TABLE "projects" ALTER COLUMN "approved_translations_on_source_change" SET DEFAULT 'needs_review';--> statement-breakpoint
ALTER TABLE "project_templates" ALTER COLUMN "approved_translations_on_source_change" SET DEFAULT 'needs_review';--> statement-breakpoint
ALTER TABLE "project_translation_keys" ADD COLUMN "branch_base_source_text" text;--> statement-breakpoint
ALTER TABLE "project_translation_keys" ADD COLUMN "plural_category" text;--> statement-breakpoint
ALTER TABLE "project_translation_keys" ADD COLUMN "plural_target_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "project_translations" ADD COLUMN "source_outdated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "project_translations" ADD COLUMN "branch_base_text" text;--> statement-breakpoint
ALTER TABLE "project_translations" ADD COLUMN "branch_base_status" "project_translation_status";