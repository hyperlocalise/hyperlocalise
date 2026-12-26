CREATE TABLE "quality_sample_errors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sample_string_id" uuid NOT NULL,
	"mqm_dimension" text NOT NULL,
	"mqm_subcategory" text,
	"mqm_severity" text NOT NULL,
	"span_start" integer,
	"span_end" integer,
	"comment" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quality_sample_strings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" text NOT NULL,
	"translation_key_id" uuid,
	"part" text NOT NULL,
	"position" integer NOT NULL,
	"words" integer NOT NULL,
	"source_text" text NOT NULL,
	"target_text" text NOT NULL,
	"estimate" integer,
	"checked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "quality_samples" (
	"job_id" text PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"checked_job_id" text NOT NULL,
	"target_locale" text NOT NULL,
	"percent" integer NOT NULL,
	"pass_mark" numeric(5, 2) NOT NULL,
	"severity_points" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"dimension_weights" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"finished_at" timestamp with time zone,
	"stopped_early" boolean DEFAULT false NOT NULL,
	"score" numeric(5, 2),
	"passed" boolean,
	"outcome" text,
	"acted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "quality_sample_errors" ADD CONSTRAINT "quality_sample_errors_sample_string_id_quality_sample_strings_id_fk" FOREIGN KEY ("sample_string_id") REFERENCES "public"."quality_sample_strings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_sample_strings" ADD CONSTRAINT "quality_sample_strings_job_id_quality_samples_job_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."quality_samples"("job_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_sample_strings" ADD CONSTRAINT "quality_sample_strings_translation_key_id_project_translation_keys_id_fk" FOREIGN KEY ("translation_key_id") REFERENCES "public"."project_translation_keys"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_samples" ADD CONSTRAINT "quality_samples_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_samples" ADD CONSTRAINT "quality_samples_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_samples" ADD CONSTRAINT "quality_samples_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_samples" ADD CONSTRAINT "quality_samples_checked_job_id_jobs_id_fk" FOREIGN KEY ("checked_job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_quality_sample_errors_string" ON "quality_sample_errors" USING btree ("sample_string_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "quality_sample_strings_position" ON "quality_sample_strings" USING btree ("job_id","position");--> statement-breakpoint
CREATE INDEX "idx_quality_sample_strings_translation_key" ON "quality_sample_strings" USING btree ("translation_key_id");--> statement-breakpoint
CREATE INDEX "idx_quality_samples_checked_job" ON "quality_samples" USING btree ("checked_job_id","target_locale");--> statement-breakpoint
CREATE INDEX "idx_quality_samples_organization" ON "quality_samples" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "idx_quality_samples_project" ON "quality_samples" USING btree ("project_id");