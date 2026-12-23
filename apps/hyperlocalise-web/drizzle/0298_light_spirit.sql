CREATE TABLE "reporting_summary_rebuilt_rows" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"summary_table" text NOT NULL,
	"counts" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reporting_summary_projects" ADD COLUMN "rebuilt_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reporting_summary_rebuilt_rows" ADD CONSTRAINT "reporting_summary_rebuilt_rows_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reporting_summary_rebuilt_rows_table" ON "reporting_summary_rebuilt_rows" USING btree ("project_id","summary_table");