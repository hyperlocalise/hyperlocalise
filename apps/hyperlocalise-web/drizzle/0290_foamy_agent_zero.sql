CREATE TABLE "project_branch_sync_records" (
	"branch_id" uuid PRIMARY KEY NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_branch_synced_keys" (
	"branch_id" uuid NOT NULL,
	"parent_key_id" uuid NOT NULL,
	"settings" jsonb,
	CONSTRAINT "project_branch_synced_keys_branch_id_parent_key_id_pk" PRIMARY KEY("branch_id","parent_key_id")
);
--> statement-breakpoint
ALTER TABLE "project_branch_sync_records" ADD CONSTRAINT "project_branch_sync_records_branch_id_project_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."project_branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_branch_synced_keys" ADD CONSTRAINT "project_branch_synced_keys_branch_id_project_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."project_branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_branch_synced_keys" ADD CONSTRAINT "project_branch_synced_keys_parent_key_id_project_translation_keys_id_fk" FOREIGN KEY ("parent_key_id") REFERENCES "public"."project_translation_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_project_branch_synced_keys_parent_key" ON "project_branch_synced_keys" USING btree ("parent_key_id");