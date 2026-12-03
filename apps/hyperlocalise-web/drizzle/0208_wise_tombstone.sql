CREATE TABLE "workspace_migrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_by_user_id" uuid,
	"provider_credential_id" uuid,
	"provider_kind" "external_tms_provider_kind" NOT NULL,
	"resource_kind" text NOT NULL,
	"external_id" text NOT NULL,
	"external_name" text NOT NULL,
	"target_id" text,
	"status" text DEFAULT 'queued' NOT NULL,
	"stage" text DEFAULT 'queued' NOT NULL,
	"options" jsonb,
	"progress" jsonb,
	"failures" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error_code" text,
	"workflow_run_id" text,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workspace_migrations" ADD CONSTRAINT "workspace_migrations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_migrations" ADD CONSTRAINT "workspace_migrations_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_migrations" ADD CONSTRAINT "workspace_migrations_provider_credential_id_organization_external_tms_provider_credentials_id_fk" FOREIGN KEY ("provider_credential_id") REFERENCES "public"."organization_external_tms_provider_credentials"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_workspace_migrations_org_created" ON "workspace_migrations" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_migrations_active_resource_key" ON "workspace_migrations" USING btree ("organization_id","provider_kind","resource_kind","external_id") WHERE "workspace_migrations"."status" in ('queued', 'running');