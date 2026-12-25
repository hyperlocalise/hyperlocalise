CREATE TABLE "user_slack_connections" (
	"user_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"slack_team_id" text NOT NULL,
	"slack_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_slack_connections_user_id_organization_id_pk" PRIMARY KEY("user_id","organization_id")
);
--> statement-breakpoint
ALTER TABLE "issue_notifications" ADD COLUMN "slacked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_notification_preferences" ADD COLUMN "slack_off" text[] DEFAULT '{"claimable","queries","qa","glossaries","projects"}' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_slack_connections" ADD CONSTRAINT "user_slack_connections_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_slack_connections" ADD CONSTRAINT "user_slack_connections_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_user_slack_connections_organization" ON "user_slack_connections" USING btree ("organization_id");