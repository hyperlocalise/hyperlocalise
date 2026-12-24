ALTER TABLE "memories" ADD COLUMN "suggestion_min_score" integer DEFAULT 50 NOT NULL;--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "draft_penalty" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "auto_add_from_projects" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "locale_fallbacks" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "memories" ADD CONSTRAINT "memories_suggestion_min_score_check" CHECK ("memories"."suggestion_min_score" between 50 and 100);--> statement-breakpoint
ALTER TABLE "memories" ADD CONSTRAINT "memories_draft_penalty_check" CHECK ("memories"."draft_penalty" between 0 and 50);