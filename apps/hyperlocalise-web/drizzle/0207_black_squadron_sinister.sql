ALTER TABLE "translation_qa_runs" ADD COLUMN "lease_id" uuid;--> statement-breakpoint
ALTER TABLE "translation_qa_runs" ADD COLUMN "progress" jsonb;--> statement-breakpoint
ALTER TABLE "translation_qa_runs" ADD COLUMN "resume_count" integer DEFAULT 0 NOT NULL;