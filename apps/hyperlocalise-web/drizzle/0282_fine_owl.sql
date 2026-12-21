CREATE TABLE "ota_retired_locations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"distribution_id" uuid NOT NULL,
	"destination_id" uuid,
	"hosted" boolean NOT NULL,
	"destination_name" text,
	"bucket" text,
	"public_base_url" text NOT NULL,
	"public_hash" text NOT NULL,
	"reason" text NOT NULL,
	"retired_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cleaned_at" timestamp with time zone,
	CONSTRAINT "ota_retired_locations_reason_check" CHECK ("ota_retired_locations"."reason" in ('moved', 'rotated', 'revoked'))
);
--> statement-breakpoint
ALTER TABLE "ota_retired_locations" ADD CONSTRAINT "ota_retired_locations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ota_retired_locations" ADD CONSTRAINT "ota_retired_locations_distribution_id_ota_distributions_id_fk" FOREIGN KEY ("distribution_id") REFERENCES "public"."ota_distributions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ota_retired_locations" ADD CONSTRAINT "ota_retired_locations_destination_id_organization_cdn_destinations_id_fk" FOREIGN KEY ("destination_id") REFERENCES "public"."organization_cdn_destinations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_ota_retired_locations_distribution" ON "ota_retired_locations" USING btree ("distribution_id","retired_at");--> statement-breakpoint
CREATE INDEX "idx_ota_retired_locations_org" ON "ota_retired_locations" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "idx_ota_retired_locations_destination" ON "ota_retired_locations" USING btree ("destination_id");