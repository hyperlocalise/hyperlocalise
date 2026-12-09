ALTER TABLE "projects" ADD COLUMN "pretranslation_memory_threshold" integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "pretranslation_confirm_exact_matches" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "pretranslation_lock_exact_matches" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "pretranslation_ai_fill" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "project_templates" ADD COLUMN "pretranslation_memory_threshold" integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "project_templates" ADD COLUMN "pretranslation_confirm_exact_matches" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "project_templates" ADD COLUMN "pretranslation_lock_exact_matches" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "project_templates" ADD COLUMN "pretranslation_ai_fill" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_pretranslation_memory_threshold_check" CHECK ("projects"."pretranslation_memory_threshold" between 50 and 100);--> statement-breakpoint
ALTER TABLE "project_templates" ADD CONSTRAINT "project_templates_pretranslation_memory_threshold_check" CHECK ("project_templates"."pretranslation_memory_threshold" between 50 and 100);