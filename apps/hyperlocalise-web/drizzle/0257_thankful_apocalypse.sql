CREATE TABLE "content_change_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"type" text NOT NULL,
	"branch_name" text,
	"repository_source_file_id" uuid,
	"source_file_version_id" uuid,
	"target_locale" text,
	"entity_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"translation_key_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"claimed_until" timestamp with time zone,
	"claim_attempts" integer DEFAULT 0 NOT NULL,
	"dispatched_at" timestamp with time zone,
	"abandoned_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "content_progress_states" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"branch_name" text NOT NULL,
	"repository_source_file_id" uuid,
	"target_locale" text NOT NULL,
	"translated_at" timestamp with time zone,
	"approved_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "webhook_endpoints" ADD COLUMN "previous_secret" jsonb;--> statement-breakpoint
ALTER TABLE "webhook_endpoints" ADD COLUMN "previous_secret_expires_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "idx_content_change_events_pending" ON "content_change_events" USING btree ("occurred_at") WHERE "content_change_events"."dispatched_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_content_change_events_org_occurred_at" ON "content_change_events" USING btree ("organization_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_content_progress_states_scope" ON "content_progress_states" USING btree ("project_id","branch_name",coalesce("repository_source_file_id", '00000000-0000-0000-0000-000000000000'::uuid),"target_locale");--> statement-breakpoint
CREATE INDEX "idx_content_progress_states_org" ON "content_progress_states" USING btree ("organization_id");