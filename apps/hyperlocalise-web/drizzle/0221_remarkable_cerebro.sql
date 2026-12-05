DROP INDEX "idx_translation_qa_findings_key";--> statement-breakpoint
ALTER TABLE "translation_qa_runs" ADD COLUMN "source" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "translation_qa_runs" ADD COLUMN "source_ref" text;--> statement-breakpoint
CREATE INDEX "idx_translation_qa_findings_key_locale_run" ON "translation_qa_findings" USING btree ("translation_key_id","target_locale","run_id");