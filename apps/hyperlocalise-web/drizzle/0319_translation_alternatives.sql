CREATE TABLE "project_translation_alternatives" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"translation_key_id" uuid NOT NULL,
	"target_locale" text NOT NULL,
	"text" text NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "project_translation_alternatives" ADD CONSTRAINT "project_translation_alternatives_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_translation_alternatives" ADD CONSTRAINT "project_translation_alternatives_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_translation_alternatives" ADD CONSTRAINT "project_translation_alternatives_translation_key_id_project_translation_keys_id_fk" FOREIGN KEY ("translation_key_id") REFERENCES "public"."project_translation_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_translation_alternatives" ADD CONSTRAINT "project_translation_alternatives_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "project_translation_alternatives_key_locale_text_key" ON "project_translation_alternatives" USING btree ("translation_key_id","target_locale",md5("text"));--> statement-breakpoint
CREATE INDEX "idx_project_translation_alternatives_project" ON "project_translation_alternatives" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "idx_project_translation_alternatives_org" ON "project_translation_alternatives" USING btree ("organization_id");