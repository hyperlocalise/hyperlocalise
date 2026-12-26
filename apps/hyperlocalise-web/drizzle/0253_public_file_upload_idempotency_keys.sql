CREATE TABLE "public_file_upload_idempotency_keys" (
	"organization_id" uuid NOT NULL,
	"key" text NOT NULL,
	"request_hash" text NOT NULL,
	"repository_source_file_version_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "public_file_upload_idempotency_keys_organization_id_key_pk" PRIMARY KEY("organization_id","key")
);
--> statement-breakpoint
ALTER TABLE "public_file_upload_idempotency_keys" ADD CONSTRAINT "public_file_upload_idempotency_keys_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_file_upload_idempotency_keys" ADD CONSTRAINT "public_file_upload_idempotency_keys_repository_source_file_version_id_repository_source_file_versions_id_fk" FOREIGN KEY ("repository_source_file_version_id") REFERENCES "public"."repository_source_file_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_public_file_upload_idempotency_keys_version" ON "public_file_upload_idempotency_keys" USING btree ("repository_source_file_version_id");