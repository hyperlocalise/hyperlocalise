ALTER TABLE "jobs" ADD COLUMN "is_urgent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "urgent_source_file_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;