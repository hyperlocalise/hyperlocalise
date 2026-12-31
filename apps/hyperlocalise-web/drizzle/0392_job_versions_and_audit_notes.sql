CREATE TABLE "job_audit_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"job_id" text NOT NULL,
	"version" integer NOT NULL,
	"actor_user_id" uuid,
	"note" text NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "job_change_events" ADD COLUMN "audit_note" text;--> statement-breakpoint
ALTER TABLE "job_audit_notes" ADD CONSTRAINT "job_audit_notes_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_job_audit_notes_org_job" ON "job_audit_notes" USING btree ("organization_id","job_id","occurred_at");