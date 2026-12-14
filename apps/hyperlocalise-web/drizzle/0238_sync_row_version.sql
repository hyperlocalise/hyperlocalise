ALTER TABLE "project_translation_comments" ADD COLUMN "version" bigint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "project_translation_keys" ADD COLUMN "version" bigint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "project_translations" ADD COLUMN "version" bigint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "project_cat_segment_locks" ADD COLUMN "version" bigint DEFAULT 1 NOT NULL;