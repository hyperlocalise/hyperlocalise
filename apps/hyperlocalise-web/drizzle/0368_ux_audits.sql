CREATE TABLE "ux_audit_captures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"audit_market_id" uuid NOT NULL,
	"stored_file_id" text NOT NULL,
	"url" text NOT NULL,
	"page" text NOT NULL,
	"device" text NOT NULL,
	"response" text,
	"load_ms" integer,
	"position" integer NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"evidence" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ux_audit_findings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"audit_market_id" uuid NOT NULL,
	"capture_id" uuid NOT NULL,
	"category" text NOT NULL,
	"title" text NOT NULL,
	"headline" text NOT NULL,
	"reason" text NOT NULL,
	"advice" text,
	"devices" text[] NOT NULL,
	"element" text,
	"found" text,
	"expected" text,
	"capture_note" text,
	"impact" integer NOT NULL,
	"confidence" integer NOT NULL,
	"ease" integer NOT NULL,
	"region" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ux_audit_markets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"audit_id" uuid NOT NULL,
	"country" text NOT NULL,
	"locale" text NOT NULL,
	"position" integer NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"reason" text,
	"current_page" text,
	"current_device" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ux_audits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"requested_by_user_id" uuid,
	"site_url" text NOT NULL,
	"site_key" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"workflow_run_id" text,
	"error_code" text,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ux_audit_captures" ADD CONSTRAINT "ux_audit_captures_audit_market_id_ux_audit_markets_id_fk" FOREIGN KEY ("audit_market_id") REFERENCES "public"."ux_audit_markets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ux_audit_captures" ADD CONSTRAINT "ux_audit_captures_stored_file_id_stored_files_id_fk" FOREIGN KEY ("stored_file_id") REFERENCES "public"."stored_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ux_audit_findings" ADD CONSTRAINT "ux_audit_findings_audit_market_id_ux_audit_markets_id_fk" FOREIGN KEY ("audit_market_id") REFERENCES "public"."ux_audit_markets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ux_audit_findings" ADD CONSTRAINT "ux_audit_findings_capture_id_ux_audit_captures_id_fk" FOREIGN KEY ("capture_id") REFERENCES "public"."ux_audit_captures"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ux_audit_markets" ADD CONSTRAINT "ux_audit_markets_audit_id_ux_audits_id_fk" FOREIGN KEY ("audit_id") REFERENCES "public"."ux_audits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ux_audits" ADD CONSTRAINT "ux_audits_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ux_audits" ADD CONSTRAINT "ux_audits_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_ux_audit_captures_market_position" ON "ux_audit_captures" USING btree ("audit_market_id","position");--> statement-breakpoint
CREATE INDEX "idx_ux_audit_captures_stored_file" ON "ux_audit_captures" USING btree ("stored_file_id");--> statement-breakpoint
CREATE INDEX "idx_ux_audit_findings_market" ON "ux_audit_findings" USING btree ("audit_market_id");--> statement-breakpoint
CREATE INDEX "idx_ux_audit_findings_capture" ON "ux_audit_findings" USING btree ("capture_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_ux_audit_markets_audit_country" ON "ux_audit_markets" USING btree ("audit_id","country");--> statement-breakpoint
CREATE INDEX "idx_ux_audits_org_created" ON "ux_audits" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_ux_audits_in_flight" ON "ux_audits" USING btree ("organization_id") WHERE "ux_audits"."status" in ('queued', 'checking');