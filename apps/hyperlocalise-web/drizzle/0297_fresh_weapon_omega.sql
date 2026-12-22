CREATE TABLE "reporting_counted_analyses" (
	"analysis_id" uuid PRIMARY KEY NOT NULL,
	"payable" boolean NOT NULL,
	"arrived" boolean NOT NULL,
	"representative" boolean NOT NULL,
	"done" boolean NOT NULL,
	"abandoned" boolean NOT NULL,
	"project_arrived" boolean NOT NULL,
	"project_representative" boolean NOT NULL,
	"project_done" boolean NOT NULL,
	"project_abandoned" boolean NOT NULL,
	"newest" boolean NOT NULL,
	"finished_day" date,
	"finished_by" uuid,
	"finished_source" text,
	"finished_unchanged" boolean,
	"finished_post_edit_bucket" text
);
--> statement-breakpoint
CREATE TABLE "reporting_summary_projects" (
	"project_id" text PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"rebuilding" boolean DEFAULT false NOT NULL,
	"rebuilt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"refreshed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"string_limit" integer,
	"timed_out_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "reporting_summary_strings" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"segment_id" text NOT NULL,
	"marked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reporting_counted_analyses" ADD CONSTRAINT "reporting_counted_analyses_analysis_id_reporting_analyses_id_fk" FOREIGN KEY ("analysis_id") REFERENCES "public"."reporting_analyses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reporting_summary_projects" ADD CONSTRAINT "reporting_summary_projects_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reporting_summary_projects" ADD CONSTRAINT "reporting_summary_projects_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reporting_summary_strings" ADD CONSTRAINT "reporting_summary_strings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reporting_summary_projects_organization" ON "reporting_summary_projects" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "reporting_summary_projects_rebuilt" ON "reporting_summary_projects" USING btree ("rebuilt_at");--> statement-breakpoint
CREATE INDEX "reporting_summary_strings_project" ON "reporting_summary_strings" USING btree ("organization_id","project_id","segment_id");