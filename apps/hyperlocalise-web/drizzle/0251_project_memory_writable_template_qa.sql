ALTER TABLE "project_memories" ADD COLUMN "writable" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "project_templates" ADD COLUMN "qa_check_policy" jsonb;--> statement-breakpoint
ALTER TABLE "project_templates" ADD COLUMN "qa_scoring_policy" jsonb;--> statement-breakpoint
ALTER TABLE "project_templates" ADD COLUMN "placeholder_patterns" jsonb DEFAULT '[]'::jsonb NOT NULL;