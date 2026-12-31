ALTER TABLE "user_preferences" ADD COLUMN "table_row_size" text;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN "table_layouts" jsonb DEFAULT '{}'::jsonb NOT NULL;