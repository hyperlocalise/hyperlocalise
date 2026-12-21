CREATE TABLE "ota_distribution_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"distribution_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"actor_user_id" uuid,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "ota_distribution_events_kind_check" CHECK ("ota_distribution_events"."kind" in ('created', 'updated', 'moved', 'rotated', 'revoked'))
);
--> statement-breakpoint
ALTER TABLE "ota_releases" ADD COLUMN "change_summary" jsonb;--> statement-breakpoint
ALTER TABLE "ota_distribution_events" ADD CONSTRAINT "ota_distribution_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ota_distribution_events" ADD CONSTRAINT "ota_distribution_events_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ota_distribution_events" ADD CONSTRAINT "ota_distribution_events_distribution_id_ota_distributions_id_fk" FOREIGN KEY ("distribution_id") REFERENCES "public"."ota_distributions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ota_distribution_events" ADD CONSTRAINT "ota_distribution_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_ota_distribution_events_project" ON "ota_distribution_events" USING btree ("project_id","created_at","id");--> statement-breakpoint
CREATE INDEX "idx_ota_distribution_events_distribution" ON "ota_distribution_events" USING btree ("distribution_id","created_at","id");--> statement-breakpoint
CREATE INDEX "idx_ota_distribution_events_org" ON "ota_distribution_events" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "idx_organization_activity_events_org_experiment_created_at" ON "organization_activity_events" USING btree ("organization_id","target_id","created_at","id") WHERE "organization_activity_events"."target_kind" = 'hyperlab_experiment';