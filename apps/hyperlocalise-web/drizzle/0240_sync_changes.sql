CREATE TABLE "sync_changes" (
	"seq" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "sync_changes_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"txid" "xid8" DEFAULT pg_current_xact_id() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text,
	"branch_name" text,
	"entity_kind" text NOT NULL,
	"entity_id" uuid,
	"translation_key_id" uuid,
	"target_locale" text,
	"version" bigint,
	"deleted" boolean DEFAULT false NOT NULL,
	"operation_id" text,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "sync_changes_entity_kind_check" CHECK ("sync_changes"."entity_kind" IN ('translation', 'translation_key', 'translation_comment', 'segment_lock', 'reset')),
	CONSTRAINT "sync_changes_reset_shape_check" CHECK (("sync_changes"."entity_kind" = 'reset') = ("sync_changes"."entity_id" IS NULL)),
	CONSTRAINT "sync_changes_project_check" CHECK ("sync_changes"."project_id" IS NOT NULL OR "sync_changes"."entity_kind" = 'reset')
);
--> statement-breakpoint
CREATE TABLE "sync_changes_retention" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"pruned_through_txid" "xid8",
	"pruned_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "idx_sync_changes_project_txid" ON "sync_changes" USING btree ("project_id","txid","seq");--> statement-breakpoint
CREATE INDEX "idx_sync_changes_org_reset" ON "sync_changes" USING btree ("organization_id","txid","seq") WHERE "sync_changes"."project_id" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_sync_changes_created_at" ON "sync_changes" USING brin ("created_at");