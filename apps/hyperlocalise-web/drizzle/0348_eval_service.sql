CREATE TABLE "eval_chunks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"ordinal" integer NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"usage" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"active_at" timestamp with time zone,
	CONSTRAINT "eval_chunks_run_ordinal" UNIQUE("run_id","ordinal"),
	CONSTRAINT "eval_chunks_status_check" CHECK ("eval_chunks"."status" in ('queued', 'done'))
);
--> statement-breakpoint
CREATE TABLE "eval_human_choices" (
	"run_id" uuid NOT NULL,
	"test_string_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"choice" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "eval_human_choices_run_id_test_string_id_user_id_pk" PRIMARY KEY("run_id","test_string_id","user_id"),
	CONSTRAINT "eval_human_choices_choice_check" CHECK ("eval_human_choices"."choice" in ('baseline', 'candidate', 'tie'))
);
--> statement-breakpoint
CREATE TABLE "eval_results" (
	"run_id" uuid NOT NULL,
	"test_string_id" uuid NOT NULL,
	"chunk_id" uuid NOT NULL,
	"baseline" jsonb,
	"candidate" jsonb,
	"judge_baseline_first" text,
	"judge_candidate_first" text,
	"winner" text,
	"decided_by" text,
	"failure_code" text,
	CONSTRAINT "eval_results_run_id_test_string_id_pk" PRIMARY KEY("run_id","test_string_id"),
	CONSTRAINT "eval_results_winner_check" CHECK ("eval_results"."winner" is null or "eval_results"."winner" in ('baseline', 'candidate', 'tie'))
);
--> statement-breakpoint
CREATE TABLE "eval_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"test_set_id" uuid NOT NULL,
	"baseline_version_id" uuid NOT NULL,
	"candidate_version_id" uuid NOT NULL,
	"judge_model" text NOT NULL,
	"status" text DEFAULT 'preparing' NOT NULL,
	"failure_code" text,
	"call_limit" integer NOT NULL,
	"calls_used" integer DEFAULT 0 NOT NULL,
	"context" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"prompt_version" text DEFAULT '' NOT NULL,
	"chunks_total" integer DEFAULT 0 NOT NULL,
	"chunks_settled" integer DEFAULT 0 NOT NULL,
	"summary" jsonb,
	"last_progress_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "eval_runs_status_check" CHECK ("eval_runs"."status" in ('preparing', 'running', 'done', 'failed', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "eval_test_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"name" text NOT NULL,
	"source_locale" text NOT NULL,
	"target_locale" text NOT NULL,
	"string_count" integer NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "eval_test_strings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"test_set_id" uuid NOT NULL,
	"ordinal" integer NOT NULL,
	"key" text NOT NULL,
	"source_extension" text NOT NULL,
	"source_text" text NOT NULL,
	"normalized_source_text" text NOT NULL,
	"reference_text" text NOT NULL,
	CONSTRAINT "eval_test_strings_set_ordinal" UNIQUE("test_set_id","ordinal")
);
--> statement-breakpoint
CREATE TABLE "eval_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"model" text NOT NULL,
	"base_prompt" text,
	"instructions" text DEFAULT '' NOT NULL,
	"example_count" integer DEFAULT 0 NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "eval_versions_example_count" CHECK ("eval_versions"."example_count" between 0 and 10)
);
--> statement-breakpoint
ALTER TABLE "eval_chunks" ADD CONSTRAINT "eval_chunks_run_id_eval_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."eval_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_human_choices" ADD CONSTRAINT "eval_human_choices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_human_choices" ADD CONSTRAINT "eval_human_choices_result_fk" FOREIGN KEY ("run_id","test_string_id") REFERENCES "public"."eval_results"("run_id","test_string_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_results" ADD CONSTRAINT "eval_results_run_id_eval_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."eval_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_results" ADD CONSTRAINT "eval_results_test_string_id_eval_test_strings_id_fk" FOREIGN KEY ("test_string_id") REFERENCES "public"."eval_test_strings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_results" ADD CONSTRAINT "eval_results_chunk_id_eval_chunks_id_fk" FOREIGN KEY ("chunk_id") REFERENCES "public"."eval_chunks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_test_set_id_eval_test_sets_id_fk" FOREIGN KEY ("test_set_id") REFERENCES "public"."eval_test_sets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_baseline_version_id_eval_versions_id_fk" FOREIGN KEY ("baseline_version_id") REFERENCES "public"."eval_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_candidate_version_id_eval_versions_id_fk" FOREIGN KEY ("candidate_version_id") REFERENCES "public"."eval_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_test_sets" ADD CONSTRAINT "eval_test_sets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_test_sets" ADD CONSTRAINT "eval_test_sets_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_test_sets" ADD CONSTRAINT "eval_test_sets_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_test_strings" ADD CONSTRAINT "eval_test_strings_test_set_id_eval_test_sets_id_fk" FOREIGN KEY ("test_set_id") REFERENCES "public"."eval_test_sets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_versions" ADD CONSTRAINT "eval_versions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_versions" ADD CONSTRAINT "eval_versions_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_eval_results_chunk" ON "eval_results" USING btree ("chunk_id");--> statement-breakpoint
CREATE INDEX "idx_eval_results_test_string" ON "eval_results" USING btree ("test_string_id");--> statement-breakpoint
CREATE INDEX "idx_eval_runs_org" ON "eval_runs" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_eval_runs_working" ON "eval_runs" USING btree ("last_progress_at") WHERE "eval_runs"."status" in ('preparing', 'running');--> statement-breakpoint
CREATE INDEX "idx_eval_test_sets_org" ON "eval_test_sets" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_eval_versions_org" ON "eval_versions" USING btree ("organization_id","created_at");