package main

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
)

// parseProjectDueAt reads a project's due date as parseJobDueAt reads a job's; nil has none.
func parseProjectDueAt(value *string) (*time.Time, error) {
	if value == nil {
		return nil, nil
	}
	dueAt, ok := parseJobDueAt(*value)
	if !ok {
		return nil, invalidProjectPayload()
	}
	return &dueAt, nil
}

// moveJobsWithProjectDueDate gives the open jobs that are due with the project its new due date.
// Jobs with another date keep it, and so do all jobs when the project's date is removed. The
// caller has locked the project and has not saved its new date yet.
func moveJobsWithProjectDueDate(ctx context.Context, tx pgx.Tx, actor projectActor, projectID string, dueAt *time.Time) ([]trackedJobRow, error) {
	if dueAt == nil {
		return nil, nil
	}
	return updateJobsTracked(ctx, tx, actor.userID, `due_at = $3::timestamptz, updated_at = now()`, `
		j.project_id = $1 and j.organization_id = $2
			and j.status in ('queued', 'running', 'waiting_for_review')
			and j.due_at = (select p.due_at from projects p where p.id = $1)
			and j.due_at <> $3::timestamptz
			and not exists (select 1 from external_job_details e where e.job_id = j.id)`,
		projectID, actor.organizationID, *dueAt)
}
