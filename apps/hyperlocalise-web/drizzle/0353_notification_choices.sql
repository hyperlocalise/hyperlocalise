CREATE TABLE "user_project_notification_levels" (
	"user_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"level" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_project_notification_levels_user_id_project_id_pk" PRIMARY KEY("user_id","project_id"),
	CONSTRAINT "user_project_notification_levels_level" CHECK ("user_project_notification_levels"."level" in ('mentions', 'muted'))
);
--> statement-breakpoint
ALTER TABLE "user_notification_preferences" ADD COLUMN "inbox_off" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_notification_preferences" ADD COLUMN "email_off" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_project_notification_levels" ADD CONSTRAINT "user_project_notification_levels_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_project_notification_levels" ADD CONSTRAINT "user_project_notification_levels_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_user_project_notification_levels_project" ON "user_project_notification_levels" USING btree ("project_id");