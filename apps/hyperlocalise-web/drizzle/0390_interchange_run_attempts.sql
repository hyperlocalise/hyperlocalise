ALTER TABLE "memory_import_attempts" ADD COLUMN "queued_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "memory_import_attempts" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "memory_import_attempts" ADD COLUMN "send_after" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "glossary_import_runs" ADD COLUMN "queued_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "glossary_import_runs" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "glossary_import_runs" ADD COLUMN "send_after" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "idx_memory_import_attempts_waiting" ON "memory_import_attempts" USING btree ("send_after") WHERE "memory_import_attempts"."status" in ('queued', 'running');--> statement-breakpoint
CREATE INDEX "idx_glossary_import_runs_waiting" ON "glossary_import_runs" USING btree ("send_after") WHERE "glossary_import_runs"."status" in ('queued', 'running');