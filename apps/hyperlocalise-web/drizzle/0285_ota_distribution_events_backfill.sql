-- HL-1533: distribution changes made before ota_distribution_events existed, from what the other
-- tables still know. Who moved a distribution or rotated its hash was never saved, so those rows
-- have no actor. A revoked distribution cannot be edited afterwards, so its last editor revoked it.
INSERT INTO "ota_distribution_events" ("organization_id", "project_id", "distribution_id", "kind", "actor_user_id", "created_at")
SELECT "organization_id", "project_id", "id", 'created', "created_by_user_id", "created_at"
FROM "ota_distributions";--> statement-breakpoint
INSERT INTO "ota_distribution_events" ("organization_id", "project_id", "distribution_id", "kind", "details", "created_at")
SELECT d."organization_id", d."project_id", d."id", l."reason",
    CASE WHEN l."reason" = 'moved' THEN jsonb_build_object('fromDestination', CASE WHEN l."hosted" THEN NULL ELSE l."destination_name" END) ELSE '{}'::jsonb END,
    l."retired_at"
FROM "ota_retired_locations" l
JOIN "ota_distributions" d ON d."id" = l."distribution_id"
WHERE l."reason" IN ('moved', 'rotated');--> statement-breakpoint
INSERT INTO "ota_distribution_events" ("organization_id", "project_id", "distribution_id", "kind", "actor_user_id", "created_at")
SELECT "organization_id", "project_id", "id", 'revoked', "updated_by_user_id", "revoked_at"
FROM "ota_distributions"
WHERE "revoked_at" IS NOT NULL;
