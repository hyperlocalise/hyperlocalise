CREATE TABLE "project_visual_context_asset_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"capture_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"media_type" text NOT NULL,
	"content_type" text NOT NULL,
	"content_sha256" text NOT NULL,
	"byte_size" integer NOT NULL,
	"object_location" text NOT NULL,
	"object_key" text NOT NULL,
	"status" text DEFAULT 'upload_pending' NOT NULL,
	"fallback_screenshot_id" uuid,
	"duration_ms" integer,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_visual_context_asset_revisions_media_type_check" CHECK ("project_visual_context_asset_revisions"."media_type" in ('image', 'html', 'video')),
	CONSTRAINT "project_visual_context_asset_revisions_status_check" CHECK ("project_visual_context_asset_revisions"."status" in ('upload_pending', 'ready')),
	CONSTRAINT "project_visual_context_asset_revisions_revision_check" CHECK ("project_visual_context_asset_revisions"."revision" >= 1),
	CONSTRAINT "project_visual_context_asset_revisions_sha_check" CHECK ("project_visual_context_asset_revisions"."content_sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "project_visual_context_asset_revisions_size_check" CHECK ("project_visual_context_asset_revisions"."byte_size" > 0),
	CONSTRAINT "project_visual_context_asset_revisions_duration_check" CHECK (("project_visual_context_asset_revisions"."media_type" = 'video' and "project_visual_context_asset_revisions"."duration_ms" > 0) or ("project_visual_context_asset_revisions"."media_type" <> 'video' and "project_visual_context_asset_revisions"."duration_ms" is null))
);
--> statement-breakpoint
CREATE TABLE "project_visual_context_captures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"branch_id" uuid,
	"source" text NOT NULL,
	"source_instance" text NOT NULL,
	"screen_id" text NOT NULL,
	"locale" text NOT NULL,
	"viewport_width" integer NOT NULL,
	"viewport_height" integer NOT NULL,
	"variant" text DEFAULT 'default' NOT NULL,
	"title" text,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_visual_context_captures_identity" UNIQUE NULLS NOT DISTINCT("project_id","branch_id","source_instance","screen_id","locale","viewport_width","viewport_height","variant"),
	CONSTRAINT "project_visual_context_captures_source_check" CHECK ("project_visual_context_captures"."source" in ('storybook', 'upload', 'figma', 'extension', 'api')),
	CONSTRAINT "project_visual_context_captures_viewport_check" CHECK ("project_visual_context_captures"."viewport_width" between 1 and 10000 and "project_visual_context_captures"."viewport_height" between 1 and 10000)
);
--> statement-breakpoint
CREATE TABLE "project_visual_context_occurrences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"revision_id" uuid NOT NULL,
	"translation_key_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" text NOT NULL,
	"region_left" double precision,
	"region_top" double precision,
	"region_width" double precision,
	"region_height" double precision,
	"node_id" text,
	"start_ms" integer,
	"end_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_visual_context_occurrences_kind_check" CHECK ((
        "project_visual_context_occurrences"."kind" = 'image_region'
        and "project_visual_context_occurrences"."node_id" is null and "project_visual_context_occurrences"."start_ms" is null and "project_visual_context_occurrences"."end_ms" is null
        and "project_visual_context_occurrences"."region_left" >= 0 and "project_visual_context_occurrences"."region_top" >= 0
        and "project_visual_context_occurrences"."region_width" > 0 and "project_visual_context_occurrences"."region_height" > 0
        and "project_visual_context_occurrences"."region_left" + "project_visual_context_occurrences"."region_width" <= 100.000001
        and "project_visual_context_occurrences"."region_top" + "project_visual_context_occurrences"."region_height" <= 100.000001
      ) or (
        "project_visual_context_occurrences"."kind" = 'html_node'
        and "project_visual_context_occurrences"."node_id" is not null and length("project_visual_context_occurrences"."node_id") between 1 and 256
        and "project_visual_context_occurrences"."region_left" is null and "project_visual_context_occurrences"."region_top" is null
        and "project_visual_context_occurrences"."region_width" is null and "project_visual_context_occurrences"."region_height" is null
        and "project_visual_context_occurrences"."start_ms" is null and "project_visual_context_occurrences"."end_ms" is null
      ) or (
        "project_visual_context_occurrences"."kind" = 'video_range'
        and "project_visual_context_occurrences"."start_ms" >= 0 and "project_visual_context_occurrences"."end_ms" > "project_visual_context_occurrences"."start_ms"
        and "project_visual_context_occurrences"."node_id" is null
        and "project_visual_context_occurrences"."region_left" is null and "project_visual_context_occurrences"."region_top" is null
        and "project_visual_context_occurrences"."region_width" is null and "project_visual_context_occurrences"."region_height" is null
      ))
);
--> statement-breakpoint
ALTER TABLE "project_visual_context_asset_revisions" ADD CONSTRAINT "project_visual_context_asset_revisions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_asset_revisions" ADD CONSTRAINT "project_visual_context_asset_revisions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_asset_revisions" ADD CONSTRAINT "project_visual_context_asset_revisions_capture_id_project_visual_context_captures_id_fk" FOREIGN KEY ("capture_id") REFERENCES "public"."project_visual_context_captures"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_asset_revisions" ADD CONSTRAINT "project_visual_context_asset_revisions_fallback_screenshot_id_project_visual_context_screenshots_id_fk" FOREIGN KEY ("fallback_screenshot_id") REFERENCES "public"."project_visual_context_screenshots"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_asset_revisions" ADD CONSTRAINT "project_visual_context_asset_revisions_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_captures" ADD CONSTRAINT "project_visual_context_captures_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_captures" ADD CONSTRAINT "project_visual_context_captures_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_captures" ADD CONSTRAINT "project_visual_context_captures_branch_id_project_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."project_branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_captures" ADD CONSTRAINT "project_visual_context_captures_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_occurrences" ADD CONSTRAINT "project_visual_context_occurrences_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_occurrences" ADD CONSTRAINT "project_visual_context_occurrences_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_occurrences" ADD CONSTRAINT "project_visual_context_occurrences_revision_id_project_visual_context_asset_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."project_visual_context_asset_revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_visual_context_occurrences" ADD CONSTRAINT "project_visual_context_occurrences_translation_key_id_project_translation_keys_id_fk" FOREIGN KEY ("translation_key_id") REFERENCES "public"."project_translation_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "project_visual_context_asset_revisions_number" ON "project_visual_context_asset_revisions" USING btree ("capture_id","revision");--> statement-breakpoint
CREATE UNIQUE INDEX "project_visual_context_asset_revisions_content" ON "project_visual_context_asset_revisions" USING btree ("capture_id","content_sha256");--> statement-breakpoint
CREATE UNIQUE INDEX "project_visual_context_asset_revisions_object" ON "project_visual_context_asset_revisions" USING btree ("object_location","object_key");--> statement-breakpoint
CREATE INDEX "idx_project_visual_context_asset_revisions_org_project" ON "project_visual_context_asset_revisions" USING btree ("organization_id","project_id");--> statement-breakpoint
CREATE INDEX "idx_project_visual_context_asset_revisions_fallback" ON "project_visual_context_asset_revisions" USING btree ("fallback_screenshot_id");--> statement-breakpoint
CREATE INDEX "idx_project_visual_context_captures_org_project" ON "project_visual_context_captures" USING btree ("organization_id","project_id");--> statement-breakpoint
CREATE INDEX "idx_project_visual_context_captures_branch" ON "project_visual_context_captures" USING btree ("branch_id");--> statement-breakpoint
CREATE UNIQUE INDEX "project_visual_context_occurrences_position" ON "project_visual_context_occurrences" USING btree ("revision_id","position");--> statement-breakpoint
CREATE INDEX "idx_project_visual_context_occurrences_key" ON "project_visual_context_occurrences" USING btree ("organization_id","project_id","translation_key_id");--> statement-breakpoint
CREATE INDEX "idx_project_visual_context_occurrences_translation_key" ON "project_visual_context_occurrences" USING btree ("translation_key_id");