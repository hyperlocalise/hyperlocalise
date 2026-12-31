CREATE TABLE "operations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text,
	"type" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"params" jsonb NOT NULL,
	"result" jsonb,
	"error_code" text,
	"error_message" text,
	"error_retryable" boolean,
	"created_by_user_id" uuid,
	"idempotency_key" text,
	"request_hash" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"send_after" timestamp with time zone NOT NULL,
	"lease_expires_at" timestamp with time zone,
	"cancel_requested_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	CONSTRAINT "operations_status_check" CHECK ("operations"."status" in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
	CONSTRAINT "operations_completed_check" CHECK (("operations"."completed_at" is not null) = ("operations"."status" in ('succeeded', 'failed', 'cancelled')))
);
--> statement-breakpoint
ALTER TABLE "operations" ADD CONSTRAINT "operations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operations" ADD CONSTRAINT "operations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "operations" ADD CONSTRAINT "operations_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "operations_idempotency_key" ON "operations" USING btree ("organization_id","created_by_user_id","idempotency_key") WHERE "operations"."idempotency_key" is not null;--> statement-breakpoint
CREATE INDEX "idx_operations_queued" ON "operations" USING btree ("send_after") WHERE "operations"."status" = 'queued';--> statement-breakpoint
CREATE INDEX "idx_operations_running" ON "operations" USING btree ("lease_expires_at") WHERE "operations"."status" = 'running';--> statement-breakpoint
CREATE INDEX "idx_operations_completed" ON "operations" USING btree ("completed_at") WHERE "operations"."completed_at" is not null;--> statement-breakpoint
CREATE INDEX "idx_operations_project" ON "operations" USING btree ("project_id");