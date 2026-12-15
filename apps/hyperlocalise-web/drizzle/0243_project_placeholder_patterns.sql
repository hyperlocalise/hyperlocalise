ALTER TABLE "repository_source_files" ALTER COLUMN "placeholder_patterns" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "repository_source_files" ALTER COLUMN "placeholder_patterns" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "placeholder_patterns" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
-- Files without their own patterns now use the project's list (empty until someone sets it).
UPDATE "repository_source_files" SET "placeholder_patterns" = NULL WHERE "placeholder_patterns" = '[]'::jsonb;
