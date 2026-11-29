ALTER TABLE "translation_qa_findings" ADD COLUMN "origin" text DEFAULT 'automatic' NOT NULL;--> statement-breakpoint
ALTER TABLE "translation_qa_findings" ADD COLUMN "mqm_dimension" text;--> statement-breakpoint
ALTER TABLE "translation_qa_findings" ADD COLUMN "mqm_subcategory" text;--> statement-breakpoint
ALTER TABLE "translation_qa_findings" ADD COLUMN "mqm_severity" text;--> statement-breakpoint
ALTER TABLE "translation_qa_findings" ADD COLUMN "span_start" integer;--> statement-breakpoint
ALTER TABLE "translation_qa_findings" ADD COLUMN "span_end" integer;--> statement-breakpoint
ALTER TABLE "translation_qa_findings" ADD COLUMN "classified_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "translation_qa_findings" ADD COLUMN "classified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "translation_quality_estimates" ADD COLUMN "errors" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "translation_qa_findings" ADD CONSTRAINT "translation_qa_findings_classified_by_user_id_users_id_fk" FOREIGN KEY ("classified_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;