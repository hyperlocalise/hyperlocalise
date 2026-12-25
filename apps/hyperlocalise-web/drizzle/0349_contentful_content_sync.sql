CREATE TABLE "project_content_sync_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sync_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"entry_id" text NOT NULL,
	"source_path" text NOT NULL,
	"known_translations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "project_content_sync_entries" ADD CONSTRAINT "project_content_sync_entries_sync_id_project_content_syncs_id_fk" FOREIGN KEY ("sync_id") REFERENCES "public"."project_content_syncs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_content_sync_entries" ADD CONSTRAINT "project_content_sync_entries_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_content_sync_entries" ADD CONSTRAINT "project_content_sync_entries_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "project_content_sync_entries_sync_entry_key" ON "project_content_sync_entries" USING btree ("sync_id","entry_id");--> statement-breakpoint
CREATE INDEX "idx_project_content_sync_entries_project_path" ON "project_content_sync_entries" USING btree ("project_id","source_path");--> statement-breakpoint
CREATE INDEX "idx_project_content_sync_entries_org" ON "project_content_sync_entries" USING btree ("organization_id");