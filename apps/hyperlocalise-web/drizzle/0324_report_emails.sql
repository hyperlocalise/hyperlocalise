CREATE TABLE "reporting_emails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"report" text NOT NULL,
	"view" text DEFAULT '' NOT NULL,
	"frequency" text NOT NULL,
	"weekday" integer,
	"time_zone" text NOT NULL,
	"next_run_at" timestamp with time zone NOT NULL,
	"try_after" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_sent_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reporting_emails" ADD CONSTRAINT "reporting_emails_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reporting_emails" ADD CONSTRAINT "reporting_emails_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reporting_emails_view" ON "reporting_emails" USING btree ("organization_id","user_id","report","view");--> statement-breakpoint
CREATE INDEX "reporting_emails_due" ON "reporting_emails" USING btree ("try_after");