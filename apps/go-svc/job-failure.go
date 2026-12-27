package main

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/jackc/pgx/v5"
)

// A failed job asks for attention until its failure is settled: someone dismissed it, or later
// work did what it was meant to do. The job keeps its failed status and its error either way.

// jobSyncWorkedSinceSQL is true for a failed sync when the same sync has worked since.
const jobSyncWorkedSinceSQL = `(j.kind = 'sync' and exists (
        select 1 from sync_job_details failed_sync
        join sync_job_details later_sync on later_sync.connector_kind = failed_sync.connector_kind
            and later_sync.direction = failed_sync.direction
        join jobs later on later.id = later_sync.job_id
        where failed_sync.job_id = j.id
          and later.organization_id = j.organization_id
          and later.project_id is not distinct from j.project_id
          and later.kind = 'sync' and later.status = 'succeeded'
          and later.created_at > j.created_at))`

// jobFileTranslatedSinceSQL is true for a failed file translation when later jobs on the same file
// finished every language it had left. A later job that failed counts for the languages it did
// finish, as its follow-up only runs the others. At least one language must come from a later job,
// so a new failure always shows.
const jobFileTranslatedSinceSQL = `(j.kind = 'translation' and coalesce((
        select bool_and(wanted.finished_here or wanted.finished_later) and bool_or(wanted.finished_later)
        from (
            select coalesce((
                    select own.type = 'locale_completed' from job_events own
                    where own.job_id = j.id and own.locale = target.locale
                      and own.type in ('locale_completed', 'locale_failed')
                    order by own.created_at desc, own.id desc limit 1), false) as finished_here,
                exists (
                    select 1 from translation_job_details failed_details
                    join repository_source_file_versions failed_version
                        on failed_version.id = failed_details.source_file_version_id
                    join repository_source_file_versions later_version
                        on later_version.repository_source_file_id = failed_version.repository_source_file_id
                    join translation_job_details later_details
                        on later_details.source_file_version_id = later_version.id
                    join jobs later on later.id = later_details.job_id
                    where failed_details.job_id = j.id
                      and later.organization_id = j.organization_id
                      and later.created_at > j.created_at
                      and ((later.status = 'succeeded'
                              and later.input_payload->'targetLocales' ? target.locale
                              and coalesce(later.completed_at, later.updated_at) > coalesce(j.completed_at, j.updated_at))
                          or (select done.type = 'locale_completed'
                                  and done.created_at > coalesce(j.completed_at, j.updated_at)
                              from job_events done
                              where done.job_id = later.id and done.locale = target.locale
                                and done.type in ('locale_completed', 'locale_failed')
                              order by done.created_at desc, done.id desc limit 1))
                ) as finished_later
            from jsonb_array_elements_text(case when jsonb_typeof(j.input_payload->'targetLocales') = 'array'
                then j.input_payload->'targetLocales' else '[]'::jsonb end) as target(locale)
        ) wanted), false))`

// jobFailureSettledSQL is true for a failed job (aliased j) that needs nobody any more.
const jobFailureSettledSQL = `(j.status = 'failed' and (j.failure_dismissed_at is not null
        or ` + jobSyncWorkedSinceSQL + ` or ` + jobFileTranslatedSinceSQL + `))`

// jobFailureUnsettledSQL is true for a failed job that still asks for attention.
const jobFailureUnsettledSQL = `(j.status = 'failed' and not ` + jobFailureSettledSQL + `)`

// mayDismissJobFailure mirrors projectActor.mayManageJob for the overview, which vendors never read.
func (a overviewActor) mayDismissJobFailure(createdByUserID *string) bool {
	return authz.HasCapability(a.role, "jobs:write") &&
		(authz.HasCapability(a.role, "integrations:write") || (createdByUserID != nil && *createdByUserID == a.userID))
}

// jobFailuresDismissedHandler dismisses the failures of several native jobs for the whole
// workspace, or brings them back. Each job a person may not change fails without stopping the rest.
func (api *projectAPI) jobFailuresDismissedHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canWriteJobs() {
		return nil, 0, projectForbidden()
	}
	var body struct {
		JobIDs    []string `json:"jobIds"`
		Dismissed *bool    `json:"dismissed"`
	}
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	jobIDs := []string{}
	valid := body.Dismissed != nil && len(body.JobIDs) > 0 && len(body.JobIDs) <= maxBulkJobIDs
	for _, raw := range body.JobIDs {
		id := strings.TrimSpace(raw)
		valid = valid && id != "" && utf16Length(id) <= bulkJobIDMaxLength
		if !slices.Contains(jobIDs, id) {
			jobIDs = append(jobIDs, id)
		}
	}
	if !valid {
		return nil, 0, projectFailure(http.StatusBadRequest, "invalid_request_body", "jobIds and dismissed are required")
	}
	results, err := api.setJobFailuresDismissed(r.Context(), actor, jobIDs, *body.Dismissed)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"jobs": results}, http.StatusOK, nil
}

func (api *projectAPI) setJobFailuresDismissed(ctx context.Context, actor projectActor, jobIDs []string, dismissed bool) ([]bulkJobResult, error) {
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, `
        select j.id, j.status::text, j.created_by_user_id::text,
            exists (select 1 from external_job_details e where e.job_id = j.id) as external
        from jobs j
        where j.id = any($4::text[]) and `+accessibleJobSQL()+`
        order by j.id
        for update of j`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, jobIDs)
	if err != nil {
		return nil, fmt.Errorf("lock failed jobs: %w", err)
	}
	type failedJob struct {
		ID, Status string
		CreatedBy  *string
		External   bool
	}
	jobs, err := pgx.CollectRows(rows, pgx.RowToStructByPos[failedJob])
	if err != nil {
		return nil, fmt.Errorf("read failed jobs: %w", err)
	}

	refusals := map[string]string{}
	changing := []string{}
	for _, job := range jobs {
		switch {
		case !actor.mayManageJob(job.CreatedBy):
			refusals[job.ID] = "forbidden"
		case job.External || job.Status != "failed":
			refusals[job.ID] = "job_action_unavailable"
		default:
			changing = append(changing, job.ID)
		}
	}
	// updated_at stays: the job itself did not change, and lists order by it.
	set := `failure_dismissed_at = null, failure_dismissed_by_user_id = null`
	args := []any{changing, actor.organizationID}
	if dismissed {
		// Whoever dismissed it first keeps their name on it.
		set = `failure_dismissed_by_user_id = case when j.failure_dismissed_at is null then $3::uuid else j.failure_dismissed_by_user_id end,
            failure_dismissed_at = coalesce(j.failure_dismissed_at, now())`
		args = append(args, actor.userID)
	}
	changed := map[string]bool{}
	var updated []trackedJobRow
	if len(changing) > 0 {
		updated, err = updateJobsTracked(ctx, tx, actor.userID, set,
			`j.id = any($1::text[]) and j.organization_id = $2 and j.status = 'failed'`, args...)
		if err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit job failure change: %w", err)
	}
	for _, job := range updated {
		changed[job.ID] = true
		api.publishJobActivity(ctx, actor, "job_updated", job.ID, job.Kind, job.ProjectID,
			map[string]any{"changedFields": []string{"failureDismissed"}})
	}

	results := make([]bulkJobResult, 0, len(jobIDs))
	for _, id := range jobIDs {
		switch {
		case changed[id]:
			results = append(results, bulkJobResult{ID: id, Outcome: "updated"})
		case refusals[id] != "":
			results = append(results, bulkJobResult{ID: id, Outcome: "failed", Error: refusals[id]})
		default:
			results = append(results, bulkJobResult{ID: id, Outcome: "failed", Error: "job_not_found"})
		}
	}
	return results, nil
}
