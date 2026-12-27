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

// retranslatedJobsSQL selects the failed file translations whose languages later jobs on the same
// file have all finished. A later job that failed counts for the languages it did finish, as its
// follow-up only runs the others, and one that succeeded does not count for those it lists as
// failed. At least one language must come from a later job, so a new failure always shows. scope says
// which failed jobs (aliased f) to look at.
//
// Each job on a file is read once, however many failed jobs the file has: a file with a thousand
// failed jobs and a thousand later ones must not cost a million steps. For each failed job and
// language, reached is the latest time that a job created after it finished that language.
func retranslatedJobsSQL(scope string) string {
	return `(
        with failed as materialized (
            select f.id, f.organization_id, f.created_at, coalesce(f.completed_at, f.updated_at) as ended_at,
                f.input_payload->'targetLocales' as target_locales, version.repository_source_file_id as file_id
            from jobs f
            join translation_job_details details on details.job_id = f.id
            join repository_source_file_versions version on version.id = details.source_file_version_id
            where f.status = 'failed' and f.kind = 'translation' and f.failure_dismissed_at is null
              and ` + scope + `
        ), later as materialized (
            select job.id, file.file_id, job.status, job.created_at, coalesce(job.completed_at, job.updated_at) as ended_at,
                job.input_payload->'targetLocales' as target_locales, job.outcome_payload->'failedLocales' as failed_locales
            from (
                select file_id, organization_id, min(created_at) as since from failed group by file_id, organization_id
            ) file
            join repository_source_file_versions version on version.repository_source_file_id = file.file_id
            join translation_job_details details on details.source_file_version_id = version.id
            join jobs job on job.id = details.job_id
            where job.organization_id = file.organization_id and job.created_at > file.since
        ), timeline as (
            select later.file_id, asked.locale, later.created_at, later.ended_at as finished_at,
                null::text as failed_id, null::timestamptz as failed_at
            from later
            cross join lateral jsonb_array_elements_text(
                case when jsonb_typeof(later.target_locales) = 'array' then later.target_locales else '[]'::jsonb end) as asked(locale)
            where later.status = 'succeeded' and not coalesce(later.failed_locales ? asked.locale, false)
            union all
            select later.file_id, latest.locale, later.created_at, latest.created_at, null, null
            from later
            cross join lateral (
                select distinct on (e.locale) e.locale, e.type, e.created_at from job_events e
                where e.job_id = later.id and e.type in ('locale_completed', 'locale_failed')
                order by e.locale, e.created_at desc, e.id desc
            ) latest
            where later.status <> 'succeeded' and latest.type = 'locale_completed'
            union all
            select failed.file_id, target.locale, failed.created_at, null, failed.id, failed.ended_at
            from failed
            cross join lateral jsonb_array_elements_text(
                case when jsonb_typeof(failed.target_locales) = 'array' then failed.target_locales else '[]'::jsonb end) as target(locale)
        ), reached as (
            select failed_id, locale, failed_at, max(finished_at) over (
                    partition by file_id, locale order by created_at desc
                    groups between unbounded preceding and 1 preceding
                ) as reached
            from timeline
        ), languages as (
            select failed_id, locale, coalesce(reached > failed_at, false) as finished_later
            from reached
            where failed_id is not null
        ), candidates as (
            select failed_id, array_agg(locale) filter (where not finished_later) as missing
            from languages
            group by failed_id
            having bool_or(finished_later)
        )
        select candidates.failed_id from candidates
        where candidates.missing is null or candidates.missing <@ array(
            select own.locale from (
                select distinct on (e.locale) e.locale, e.type from job_events e
                where e.job_id = candidates.failed_id and e.type in ('locale_completed', 'locale_failed')
                order by e.locale, e.created_at desc, e.id desc
            ) own where own.type = 'locale_completed')
    )`
}

// jobFailureSettledSQL is true for a failed job (aliased j) that needs nobody any more. scope limits
// which failed jobs (aliased f) it reads files for. It must hold for every failed job the query can
// return, and must not refer to j, so that the files are read once for the whole query.
func jobFailureSettledSQL(scope string) string {
	return `(j.status = 'failed' and (j.failure_dismissed_at is not null
        or ` + jobSyncWorkedSinceSQL + ` or j.id in ` + retranslatedJobsSQL(scope) + `))`
}

// jobFailureUnsettledSQL is true for a failed job that still asks for attention, with scope as in
// jobFailureSettledSQL.
func jobFailureUnsettledSQL(scope string) string {
	return `(j.status = 'failed' and not ` + jobFailureSettledSQL(scope) + `)`
}

// attachJobFailuresSettled marks the failed jobs that need nobody any more.
func (api *projectAPI) attachJobFailuresSettled(ctx context.Context, jobs []jobWithProjectRecord) error {
	failed := []string{}
	for _, job := range jobs {
		if job.Status == "failed" {
			failed = append(failed, job.ID)
		}
	}
	if len(failed) == 0 {
		return nil
	}
	rows, err := api.pool.Query(ctx, `
        select j.id from jobs j
        where j.id = any($1::text[]) and `+jobFailureSettledSQL("f.id = any($1::text[])"), failed)
	if err != nil {
		return fmt.Errorf("load settled job failures: %w", err)
	}
	settled, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return fmt.Errorf("read settled job failures: %w", err)
	}
	for i := range jobs {
		jobs[i].FailureSettled = slices.Contains(settled, jobs[i].ID)
	}
	return nil
}

// mayDismissJobFailure mirrors projectActor.mayManageJob for the overview, which vendors never read.
func (a overviewActor) mayDismissJobFailure(createdByUserID *string) bool {
	return authz.HasCapability(a.role, "jobs:write") &&
		(authz.HasCapability(a.role, "integrations:write") || (createdByUserID != nil && *createdByUserID == a.userID))
}

// projectManageAccess answers whether a person may change projects as a whole, as
// holdJobActionToGrants does, and reads each project once.
type projectManageAccess struct {
	db                           dictionaryDB
	organizationID, userID, role string
	orgWide                      bool
	known                        map[string]bool
}

func (a *projectManageAccess) allows(ctx context.Context, projectID *string) (bool, error) {
	if a.orgWide {
		return true, nil
	}
	if projectID == nil {
		return false, nil
	}
	if allowed, ok := a.known[*projectID]; ok {
		return allowed, nil
	}
	scope, err := loadProjectGrantScope(ctx, a.db, a.organizationID, a.userID, *projectID, a.role)
	if err != nil {
		return false, fmt.Errorf("load project grants: %w", err)
	}
	allowed := scope == nil || scope.AllowsAllLocales(projectGrantManage)
	if a.known == nil {
		a.known = map[string]bool{}
	}
	a.known[*projectID] = allowed
	return allowed, nil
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
        select j.id, j.status::text, j.created_by_user_id::text, j.project_id,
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
		ProjectID  *string
		External   bool
	}
	jobs, err := pgx.CollectRows(rows, pgx.RowToStructByPos[failedJob])
	if err != nil {
		return nil, fmt.Errorf("read failed jobs: %w", err)
	}

	refusals := map[string]string{}
	changing := []string{}
	access := projectManageAccess{
		db: tx, organizationID: actor.organizationID, userID: actor.userID, role: actor.role, orgWide: actor.canReadAllTeams(),
	}
	for _, job := range jobs {
		allowed := actor.mayManageJob(job.CreatedBy)
		if allowed {
			if allowed, err = access.allows(ctx, job.ProjectID); err != nil {
				return nil, err
			}
		}
		switch {
		case !allowed:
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
