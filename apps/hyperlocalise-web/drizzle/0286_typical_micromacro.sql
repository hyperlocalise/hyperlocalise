ALTER TABLE "ota_releases" ADD COLUMN "locales" jsonb;--> statement-breakpoint
ALTER TABLE "ota_retired_locations" ADD COLUMN "served_release_id" uuid;--> statement-breakpoint
ALTER TABLE "ota_retired_locations" ADD COLUMN "served_manifest" jsonb;--> statement-breakpoint
ALTER TABLE "ota_retired_locations" ADD CONSTRAINT "ota_retired_locations_served_release_id_ota_releases_id_fk" FOREIGN KEY ("served_release_id") REFERENCES "public"."ota_releases"("id") ON DELETE set null ON UPDATE no action;