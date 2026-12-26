CREATE TABLE "notion_import_progress" (
	"automation_id" uuid PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"pending" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notion_page_sync_states" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"automation_id" uuid NOT NULL,
	"page_id" text NOT NULL,
	"data_source_id" text,
	"source_path" text NOT NULL,
	"source_hash" text NOT NULL,
	"remote_edited_at" text NOT NULL,
	"last_imported_at" timestamp with time zone,
	"last_pushed_at" timestamp with time zone,
	"last_push_run_at" timestamp with time zone,
	"push_claimed_until" timestamp with time zone,
	"push_records" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notion_import_progress" ADD CONSTRAINT "notion_import_progress_automation_id_workspace_automations_id_fk" FOREIGN KEY ("automation_id") REFERENCES "public"."workspace_automations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notion_page_sync_states" ADD CONSTRAINT "notion_page_sync_states_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notion_page_sync_states" ADD CONSTRAINT "notion_page_sync_states_automation_id_workspace_automations_id_fk" FOREIGN KEY ("automation_id") REFERENCES "public"."workspace_automations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notion_page_sync_states_automation_page_key" ON "notion_page_sync_states" USING btree ("automation_id","page_id");--> statement-breakpoint
CREATE INDEX "idx_notion_page_sync_states_org" ON "notion_page_sync_states" USING btree ("organization_id");