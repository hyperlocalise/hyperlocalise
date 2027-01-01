package main

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// maxNextJobs is how many of the jobs that come after a job its page names.
const maxNextJobs = 5

// jobDoneChecks is what Mark done checks on an open task for a person, so that its page can show it
// before anyone asks. markJobDone stops on the same counts.
type jobDoneChecks struct {
	UntranslatedStrings int `json:"untranslatedStrings"`
	MustFixFindings     int `json:"mustFixFindings"`
	OpenQueries         int `json:"openQueries"`
}

// nextJob is an unfinished job that comes right after another, and who has it.
type nextJob struct {
	ID           string  `json:"id"`
	Title        *string `json:"title"`
	Kind         string  `json:"kind"`
	TaskStep     *string `json:"taskStep"`
	Status       string  `json:"status"`
	AssigneeType *string `json:"assigneeType"`
	OwnerUserID  *string `json:"ownerUserId"`
	// The person who has it, or else their vendor team. Not everyone may read it.
	OwnerName *string `json:"ownerName"`
}

// loadJobDoneChecks counts what stops Mark done, or returns nil for a job that nobody marks done
// now.
func loadJobDoneChecks(ctx context.Context, db dictionaryDB, organizationID string, record jobRecord) (*jobDoneChecks, error) {
	job := actionJob{
		ID: record.ID, ProjectID: record.ProjectID, Status: record.Status, AssigneeType: record.AssigneeType,
	}
	if job.Status != "waiting_for_review" || job.assignedToAgent() || job.ProjectID == nil {
		return nil, nil
	}
	var locales []byte
	if err := db.QueryRow(ctx, `select `+taskStepSQL+`, coalesce(j.input_payload->'targetLocales', '[]'::jsonb)
        from jobs j where j.id = $1 and j.organization_id = $2`, job.ID, organizationID).Scan(&job.TaskStep, &locales); err != nil {
		return nil, fmt.Errorf("read task to check: %w", err)
	}
	if !job.isMarkable() {
		return nil, nil
	}
	job.TargetLocales = jobPayloadLocales(locales)
	var checks jobDoneChecks
	var err error
	if checks.UntranslatedStrings, err = countUntranslatedTaskStrings(ctx, db, organizationID, job); err != nil {
		return nil, err
	}
	if checks.MustFixFindings, err = countOpenMustFixFindings(ctx, db, organizationID, job); err != nil {
		return nil, err
	}
	if checks.OpenQueries, err = countOpenQueries(ctx, db, organizationID, job); err != nil {
		return nil, err
	}
	return &checks, nil
}

// loadNextJobs reads the unfinished jobs that come right after a job, the next to open first.
func (api *projectAPI) loadNextJobs(ctx context.Context, actor projectActor, jobID string) ([]nextJob, error) {
	if actor.isVendor() {
		return nil, nil
	}
	rows, err := api.pool.Query(ctx, `
        select j.id, j.input_payload->'metadata'->>'title', j.kind::text, `+taskStepSQL+`, j.status::text,
            j.assignee_type::text, j.owner_user_id::text
        from jobs j
        where j.organization_id = $1 and j.after_job_id = $2
            and j.status in ('queued', 'running', 'waiting_for_review')
        order by j.created_at, j.id
        limit $3`, actor.organizationID, jobID, maxNextJobs)
	if err != nil {
		return nil, fmt.Errorf("read next jobs: %w", err)
	}
	jobs, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (nextJob, error) {
		var job nextJob
		err := row.Scan(&job.ID, &job.Title, &job.Kind, &job.TaskStep, &job.Status, &job.AssigneeType, &job.OwnerUserID)
		return job, err
	})
	if err != nil {
		return nil, fmt.Errorf("read next jobs: %w", err)
	}
	ids := make([]string, len(jobs))
	for i := range jobs {
		ids[i] = jobs[i].ID
	}
	names, err := api.loadJobOwnerNames(ctx, actor, ids)
	if err != nil {
		return nil, err
	}
	for i := range jobs {
		if name, ok := names[jobs[i].ID]; ok {
			jobs[i].OwnerName = &name
		}
	}
	return jobs, nil
}
