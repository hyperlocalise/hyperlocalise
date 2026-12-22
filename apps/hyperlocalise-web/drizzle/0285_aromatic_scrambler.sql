ALTER TABLE "ota_distributions" ADD COLUMN "disabled_locales" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "ota_distributions" ADD COLUMN "locale_display_names" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "ota_distributions" ADD COLUMN "language_mapping" jsonb DEFAULT '{}'::jsonb NOT NULL;