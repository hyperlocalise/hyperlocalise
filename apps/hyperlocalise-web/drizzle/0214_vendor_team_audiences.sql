-- Custom SQL migration file, put your code below! --
-- A task given to a vendor team becomes a task for that team, first to claim it
-- (docs/adr/2026-12-05-task-audiences-design.md). Open and waiting tasks keep their owner, if
-- they were handed to one; jobs.owner_team_id is no longer read and is dropped in a later release.
INSERT INTO "job_audience_entries" ("organization_id", "job_id", "position", "kind", "team_id")
SELECT j."organization_id", j."id", 0, 'team', j."owner_team_id"
FROM "jobs" j
WHERE j."owner_team_id" IS NOT NULL
  AND j."assignment_mode" = 'direct'
  AND (j."status" = 'waiting_for_review' OR (j."status" = 'queued' AND j."after_job_id" IS NOT NULL))
  AND NOT EXISTS (SELECT 1 FROM "job_audience_entries" e WHERE e."job_id" = j."id");--> statement-breakpoint
UPDATE "jobs" j SET "assignment_mode" = 'claim'
WHERE j."owner_team_id" IS NOT NULL
  AND j."assignment_mode" = 'direct'
  AND EXISTS (SELECT 1 FROM "job_audience_entries" e WHERE e."job_id" = j."id" AND e."team_id" = j."owner_team_id");
