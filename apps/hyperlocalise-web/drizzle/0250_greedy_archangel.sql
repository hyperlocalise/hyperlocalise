ALTER TABLE "project_translation_keys" ADD COLUMN "plural_category" text;--> statement-breakpoint
ALTER TABLE "project_translation_keys" ADD COLUMN "plural_target_only" boolean DEFAULT false NOT NULL;