CREATE TABLE "project_visual_context_video_scans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"revision_id" uuid NOT NULL,
	"status" text DEFAULT 'upload_pending' NOT NULL,
	"frames" jsonb NOT NULL,
	"object_location" text NOT NULL,
	"object_key" text NOT NULL,
	"checked_strings_count" integer,
	"error_code" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_by_user_id" uuid,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_visual_context_video_scans_status_check" CHECK ("project_visual_context_video_scans"."status" in ('upload_pending', 'queued', 'in_progress', 'completed', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "project_visual_context_video_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"revision_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"translation_key_id" uuid NOT NULL,
	"start_ms" integer NOT NULL,
	"end_ms" integer NOT NULL,
	"confidence" double precision NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_visual_context_video_suggestions_status_check" CHECK ("project_visual_context_video_suggestions"."status" in ('pending', 'dismissed')),
	CONSTRAINT "project_visual_context_video_suggestions_range_check" CHECK ("project_visual_context_video_suggestions"."start_ms" >= 0 and "project_visual_context_video_suggestions"."end_ms" > "project_visual_context_video_suggestions"."start_ms"),
	CONSTRAINT "project_visual_context_video_suggestions_confidence_check" CHECK ("project_visual_context_video_suggestions"."confidence" >= 0 and "project_visual_context_video_suggestions"."confidence" <= 1)
);
--> statement-breakpoint
ALTER TABLE "project_visual_context_video_scans" ADD CONSTRAINT "project_visual_context_video_scans_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_video_scans" ADD CONSTRAINT "project_visual_context_video_scans_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_video_scans" ADD CONSTRAINT "project_visual_context_video_scans_revision_id_project_visual_context_asset_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."project_visual_context_asset_revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_video_scans" ADD CONSTRAINT "project_visual_context_video_scans_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_video_suggestions" ADD CONSTRAINT "project_visual_context_video_suggestions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_video_suggestions" ADD CONSTRAINT "project_visual_context_video_suggestions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_video_suggestions" ADD CONSTRAINT "project_visual_context_video_suggestions_revision_id_project_visual_context_asset_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."project_visual_context_asset_revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_video_suggestions" ADD CONSTRAINT "project_visual_context_video_suggestions_translation_key_id_project_translation_keys_id_fk" FOREIGN KEY ("translation_key_id") REFERENCES "public"."project_translation_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "project_visual_context_video_scans_revision" ON "project_visual_context_video_scans" USING btree ("revision_id");--> statement-breakpoint
CREATE INDEX "idx_project_visual_context_video_scans_org_project" ON "project_visual_context_video_scans" USING btree ("organization_id","project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "project_visual_context_video_suggestions_group_key" ON "project_visual_context_video_suggestions" USING btree ("revision_id","group_id","translation_key_id");--> statement-breakpoint
CREATE INDEX "idx_project_visual_context_video_suggestions_org_project" ON "project_visual_context_video_suggestions" USING btree ("organization_id","project_id");--> statement-breakpoint
CREATE INDEX "idx_project_visual_context_video_suggestions_key" ON "project_visual_context_video_suggestions" USING btree ("translation_key_id");