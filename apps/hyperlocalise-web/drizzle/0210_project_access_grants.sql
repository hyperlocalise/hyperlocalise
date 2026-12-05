CREATE TYPE "public"."project_grant_role" AS ENUM('viewer', 'translator', 'reviewer', 'manager');--> statement-breakpoint
CREATE TABLE "project_access_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"team_id" uuid,
	"user_id" uuid,
	"role" "project_grant_role" DEFAULT 'translator' NOT NULL,
	"locales" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_access_grants_single_principal" CHECK (num_nonnulls("project_access_grants"."team_id", "project_access_grants"."user_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "project_access_grants" ADD CONSTRAINT "project_access_grants_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_access_grants" ADD CONSTRAINT "project_access_grants_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_access_grants" ADD CONSTRAINT "project_access_grants_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_access_grants" ADD CONSTRAINT "project_access_grants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_access_grants" ADD CONSTRAINT "project_access_grants_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "project_access_grants_project_team_key" ON "project_access_grants" USING btree ("project_id","team_id");--> statement-breakpoint
CREATE UNIQUE INDEX "project_access_grants_project_user_key" ON "project_access_grants" USING btree ("project_id","user_id");--> statement-breakpoint
CREATE INDEX "idx_project_access_grants_org_team" ON "project_access_grants" USING btree ("organization_id","team_id");--> statement-breakpoint
CREATE INDEX "idx_project_access_grants_org_user" ON "project_access_grants" USING btree ("organization_id","user_id");--> statement-breakpoint
CREATE INDEX "idx_organization_activity_events_org_actor_created_at" ON "organization_activity_events" USING btree ("organization_id","actor_user_id","created_at");