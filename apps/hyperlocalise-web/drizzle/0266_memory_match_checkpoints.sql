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
ALTER TABLE "memory_match_checkpoints" ADD CONSTRAINT "memory_match_checkpoints_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;