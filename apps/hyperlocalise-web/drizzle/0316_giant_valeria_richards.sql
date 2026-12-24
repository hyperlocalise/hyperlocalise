CREATE TABLE "zendesk_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_by_user_id" uuid,
	"updated_by_user_id" uuid,
	"display_name" text NOT NULL,
	"subdomain" text NOT NULL,
	"help_center_subdomain" text NOT NULL,
	"client_id" text NOT NULL,
	"encryption_algorithm" text NOT NULL,
	"ciphertext" text NOT NULL,
	"iv" text NOT NULL,
	"auth_tag" text NOT NULL,
	"key_version" integer NOT NULL,
	"masked_secret_suffix" text NOT NULL,
	"last_validated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "zendesk_item_sync_states" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"automation_id" uuid NOT NULL,
	"help_center_subdomain" text NOT NULL,
	"item_kind" text NOT NULL,
	"item_id" text NOT NULL,
	"source_path" text NOT NULL,
	"source_hash" text NOT NULL,
	"last_imported_at" timestamp with time zone,
	"last_pushed_at" timestamp with time zone,
	"push_records" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "zendesk_connections" ADD CONSTRAINT "zendesk_connections_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zendesk_connections" ADD CONSTRAINT "zendesk_connections_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zendesk_connections" ADD CONSTRAINT "zendesk_connections_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zendesk_item_sync_states" ADD CONSTRAINT "zendesk_item_sync_states_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zendesk_item_sync_states" ADD CONSTRAINT "zendesk_item_sync_states_automation_id_workspace_automations_id_fk" FOREIGN KEY ("automation_id") REFERENCES "public"."workspace_automations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "zendesk_connections_org_help_center_key" ON "zendesk_connections" USING btree ("organization_id","help_center_subdomain");--> statement-breakpoint
CREATE UNIQUE INDEX "zendesk_item_sync_states_automation_item_key" ON "zendesk_item_sync_states" USING btree ("automation_id","help_center_subdomain","item_kind","item_id");--> statement-breakpoint
CREATE INDEX "idx_zendesk_item_sync_states_org" ON "zendesk_item_sync_states" USING btree ("organization_id");