ALTER TABLE "memories" ADD COLUMN "source_locale" text;--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "target_locales" jsonb;