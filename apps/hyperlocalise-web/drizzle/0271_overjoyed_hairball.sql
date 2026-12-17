CREATE TABLE "memory_match_checkpoints" (
	"job_id" text NOT NULL,
	"target_locale" text NOT NULL,
	"chunk" integer NOT NULL,
	"chunk_count" integer NOT NULL,
	"status" text NOT NULL,
	"matches" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memory_match_checkpoints_job_id_target_locale_chunk_pk" PRIMARY KEY("job_id","target_locale","chunk"),
	CONSTRAINT "memory_match_checkpoints_status_check" CHECK ("memory_match_checkpoints"."status" in ('matched', 'unavailable'))
);
--> statement-breakpoint
CREATE TABLE "file_translation_chunks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" text NOT NULL,
	"locale" text NOT NULL,
	"status" text NOT NULL,
	"ordinal" integer NOT NULL,
	"segment_count" integer NOT NULL,
	"prompt_input" jsonb NOT NULL,
	"retry_feedback" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"translated_count" integer DEFAULT 0 NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"sent_at" timestamp with time zone,
	"received_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "file_translation_chunks_status_check" CHECK ("file_translation_chunks"."status" in ('queued', 'done', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "file_translation_runs" (
	"job_id" text PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"workflow_run_id" text NOT NULL,
	"status" text DEFAULT 'preparing' NOT NULL,
	"model" text NOT NULL,
	"source_locale" text NOT NULL,
	"source_extension" text NOT NULL,
	"strict_terminology" boolean DEFAULT false NOT NULL,
	"plan" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"string_count" integer DEFAULT 0 NOT NULL,
	"locale_count" integer DEFAULT 0 NOT NULL,
	"chunks_total" integer DEFAULT 0 NOT NULL,
	"chunks_settled" integer DEFAULT 0 NOT NULL,
	"chunks_failed" integer DEFAULT 0 NOT NULL,
	"progress_step" integer DEFAULT 1 NOT NULL,
	"progress_reported" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"last_progress_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finish_requested_at" timestamp with time zone,
	"finish_started_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "file_translation_runs_status_check" CHECK ("file_translation_runs"."status" in ('preparing', 'translating', 'finishing', 'done', 'failed', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "file_translation_segments" (
	"job_id" text NOT NULL,
	"locale" text NOT NULL,
	"key" text NOT NULL,
	"status" text NOT NULL,
	"origin" text,
	"text" text,
	"tm_score" integer,
	"approved" boolean DEFAULT false NOT NULL,
	"locked" boolean DEFAULT false NOT NULL,
	"project_approved" boolean DEFAULT false NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"glossary_retried" boolean DEFAULT false NOT NULL,
	"chunk_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "file_translation_segments_job_id_locale_key_pk" PRIMARY KEY("job_id","locale","key"),
	CONSTRAINT "file_translation_segments_status_check" CHECK ("file_translation_segments"."status" in ('pending', 'prefilled', 'accepted', 'review', 'held', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "file_translation_strings" (
	"job_id" text NOT NULL,
	"key" text NOT NULL,
	"ordinal" integer NOT NULL,
	"source_text" text NOT NULL,
	CONSTRAINT "file_translation_strings_job_id_key_pk" PRIMARY KEY("job_id","key")
);
--> statement-breakpoint
ALTER TABLE "memory_match_checkpoints" ADD CONSTRAINT "memory_match_checkpoints_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_translation_chunks" ADD CONSTRAINT "file_translation_chunks_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_translation_runs" ADD CONSTRAINT "file_translation_runs_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_translation_segments" ADD CONSTRAINT "file_translation_segments_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_translation_strings" ADD CONSTRAINT "file_translation_strings_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_file_translation_chunks_job_status" ON "file_translation_chunks" USING btree ("job_id","status","ordinal");--> statement-breakpoint
CREATE INDEX "idx_file_translation_runs_status" ON "file_translation_runs" USING btree ("status","last_progress_at");--> statement-breakpoint
CREATE INDEX "idx_file_translation_segments_job_locale_status" ON "file_translation_segments" USING btree ("job_id","locale","status");--> statement-breakpoint
CREATE INDEX "idx_file_translation_segments_chunk" ON "file_translation_segments" USING btree ("chunk_id");