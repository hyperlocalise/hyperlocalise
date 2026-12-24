ALTER TABLE "organizations" ADD COLUMN "ai_disabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "ai_disabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "ai_disabled" boolean DEFAULT false NOT NULL;