CREATE TABLE "translation_job_key_inputs" (
	"job_id" text NOT NULL,
	"translation_key_id" uuid NOT NULL,
	"target_locale" text NOT NULL,
	"input" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "translation_job_key_inputs_job_id_translation_key_id_target_locale_pk" PRIMARY KEY("job_id","translation_key_id","target_locale")
);
--> statement-breakpoint
ALTER TABLE "file_translation_segments" ADD COLUMN "examples" jsonb;--> statement-breakpoint
ALTER TABLE "translation_job_key_inputs" ADD CONSTRAINT "translation_job_key_inputs_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "translation_job_key_inputs" ADD CONSTRAINT "translation_job_key_inputs_translation_key_id_project_translation_keys_id_fk" FOREIGN KEY ("translation_key_id") REFERENCES "public"."project_translation_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_translation_job_key_inputs_translation_key" ON "translation_job_key_inputs" USING btree ("translation_key_id");