CREATE TABLE "issue_tracker_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"tracker" text NOT NULL,
	"finding_id" uuid NOT NULL,
	"translation_key_id" uuid,
	"target_locale" text NOT NULL,
	"check_type" text NOT NULL,
	"identifier" text,
	"url" text,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "issue_tracker_links" ADD CONSTRAINT "issue_tracker_links_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_tracker_links" ADD CONSTRAINT "issue_tracker_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_tracker_links" ADD CONSTRAINT "issue_tracker_links_finding_id_translation_qa_findings_id_fk" FOREIGN KEY ("finding_id") REFERENCES "public"."translation_qa_findings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_tracker_links" ADD CONSTRAINT "issue_tracker_links_translation_key_id_project_translation_keys_id_fk" FOREIGN KEY ("translation_key_id") REFERENCES "public"."project_translation_keys"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_tracker_links" ADD CONSTRAINT "issue_tracker_links_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "issue_tracker_links_finding" ON "issue_tracker_links" USING btree ("finding_id","tracker");--> statement-breakpoint
CREATE INDEX "idx_issue_tracker_links_segment" ON "issue_tracker_links" USING btree ("project_id","translation_key_id","target_locale","check_type");--> statement-breakpoint
CREATE INDEX "idx_issue_tracker_links_key" ON "issue_tracker_links" USING btree ("translation_key_id");