package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/jackc/pgx/v5"
)

// A manager sets which task a task comes after (jobs.after_job_id), as a job template does when it
// chains its steps. A task that comes after an unfinished job waits (queued) and opens
// (waiting_for_review) when that job is marked done, at the next run of the web app's
// openWaitingTasks; one that comes after a finished job, or after none, is open. Keep the rules in
// step with src/lib/projects/jobs/waiting-task.ts.

const (
	afterJobCandidatesLimit   = 50
	afterJobCandidateQueryMax = 200
)

// afterJobOpeningStatus is the web app's OPENING_JOB_STATUSES: only a job marked done opens the
// tasks that come after it.
const afterJobOpeningStatus = "succeeded"

// afterJobBody sets the task a task comes after. A missing, null or blank afterJobId clears it.
type afterJobBody struct {
	AfterJobID *string `json:"afterJobId"`
}

// afterJobID is the earlier job's id the body names, or "" to clear it.
func (b afterJobBody) afterJobID() (string, error) {
	if b.AfterJobID == nil {
		return "", nil
	}
	id := strings.TrimSpace(*b.AfterJobID)
	if utf16Length(id) > jobParamMaxLength {
		return "", invalidAfterJob("afterJobId is too long")
	}
	return id, nil
}

func invalidAfterJob(message string) error {
	return projectFailure(http.StatusBadRequest, "invalid_after_job", message)
}

// afterJobTask is a task whose earlier job a manager sets, as it was locked.
type afterJobTask struct {
	actionJob
	AfterJobID     *string
	AssignmentMode string
}

// checkAfterJobTask refuses a task that cannot wait for another: only an open or waiting proofread
// or edit task for people can, as only those does openWaitingTasks open. A translate task cannot,
// because Retry starts the AI on a queued translation job.
func checkAfterJobTask(task afterJobTask) error {
	if task.External || task.Kind != "proofread" || task.assignedToAgent() || task.ProjectID == nil {
		return projectFailure(http.StatusConflict, "after_job_unsupported",
			"Only a proofread or edit task for people can come after another task")
	}
	if task.Status != "queued" && task.Status != "waiting_for_review" {
		return projectFailure(http.StatusConflict, "job_action_unavailable",
			"Only an open or waiting task can come after another task")
	}
	return nil
}

// afterJobEarlier is the job a task is to come after, as it was read.
type afterJobEarlier struct {
	ID        string
	ProjectID *string
	Status    string
	External  bool
	// Ancestors are the jobs it comes after, following after_job_id back.
	Ancestors []string
}

// checkAfterJobEarlier refuses an earlier job that is the task itself, is in another project,
// will never open the task (failed, cancelled or synced from a TMS), or comes after the task
// already, which would make a loop that never opens.
func checkAfterJobEarlier(task afterJobTask, earlier afterJobEarlier) error {
	if earlier.ID == task.ID {
		return invalidAfterJob("A task cannot come after itself")
	}
	if earlier.ProjectID == nil || task.ProjectID == nil || *earlier.ProjectID != *task.ProjectID {
		return invalidAfterJob("The earlier task must be in the same project")
	}
	if earlier.External || (earlier.Status != afterJobOpeningStatus && !slices.Contains(nativejob.OpenStatuses, earlier.Status)) {
		return projectFailure(http.StatusConflict, "after_job_not_open",
			"The earlier task is failed or cancelled, so it would never open this task")
	}
	if slices.Contains(earlier.Ancestors, task.ID) {
		return projectFailure(http.StatusConflict, "after_job_cycle",
			"The earlier task already comes after this task")
	}
	return nil
}

// statusAfterJob is the status a task takes when it comes after a job in earlierStatus, or after
// none (nil): it waits for an unfinished job and is open otherwise.
func statusAfterJob(earlierStatus *string) string {
	if earlierStatus == nil || *earlierStatus == afterJobOpeningStatus {
		return "waiting_for_review"
	}
	return "queued"
}

// lockAfterJobTask locks a task a manager may change, refusing anyone else as the other job field
// edits do: a manager, or the task's creator, with manager grants on its languages.
func lockAfterJobTask(ctx context.Context, tx pgx.Tx, actor projectActor, jobID string) (afterJobTask, error) {
	job, err := lockActionJob(ctx, tx, orgJobScope(actor, jobID, false))
	if err != nil {
		return afterJobTask{}, err
	}
	if err := holdJobActionToGrants(ctx, tx, actor, job, false); err != nil {
		return afterJobTask{}, err
	}
	if !actor.mayManageJob(job.CreatedBy) {
		return afterJobTask{}, projectFailure(http.StatusForbidden, "forbidden", "Only managers or the task's creator can change what it comes after")
	}
	task := afterJobTask{actionJob: job}
	if err := tx.QueryRow(ctx, `select after_job_id, assignment_mode::text from jobs where id = $1 and organization_id = $2`,
		job.ID, actor.organizationID).Scan(&task.AfterJobID, &task.AssignmentMode); err != nil {
		return afterJobTask{}, fmt.Errorf("read task chain: %w", err)
	}
	return task, nil
}

// readAfterJobEarlier reads the job a task is to come after, in the task's organization, and the
// jobs it comes after in turn. It locks the job so it cannot finish between the read and the write.
func readAfterJobEarlier(ctx context.Context, tx pgx.Tx, organizationID, jobID string) (afterJobEarlier, error) {
	earlier := afterJobEarlier{ID: jobID}
	err := tx.QueryRow(ctx, `
        select j.project_id, j.status::text, exists (select 1 from external_job_details x where x.job_id = j.id)
        from jobs j where j.id = $1 and j.organization_id = $2
        for share of j`, jobID, organizationID).Scan(&earlier.ProjectID, &earlier.Status, &earlier.External)
	if errors.Is(err, pgx.ErrNoRows) {
		return afterJobEarlier{}, projectFailure(http.StatusBadRequest, "after_job_not_found", "The earlier task was not found")
	}
	if err != nil {
		return afterJobEarlier{}, fmt.Errorf("read earlier job: %w", err)
	}
	rows, err := tx.Query(ctx, `
        with recursive earlier(id, depth) as (
            select j.after_job_id, 1 from jobs j
            where j.id = $1 and j.organization_id = $2 and j.after_job_id is not null
            union
            select j.after_job_id, e.depth + 1 from jobs j join earlier e on j.id = e.id
            where j.organization_id = $2 and j.after_job_id is not null and e.depth < $3
        )
        select distinct id from earlier`, jobID, organizationID, maxLaterJobDepth)
	if err != nil {
		return afterJobEarlier{}, fmt.Errorf("read earlier chain: %w", err)
	}
	earlier.Ancestors, err = pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return afterJobEarlier{}, fmt.Errorf("read earlier chain: %w", err)
	}
	return earlier, nil
}

// orgJobAfterHandler: `PUT /v1/orgs/{slug}/jobs/{jobId}/after` sets the task a task comes after,
// or clears it. The task waits while that task is unfinished and is open otherwise; the status
// change is recorded as any other, so the job change pump tells the owner when it opens.
func (api *projectAPI) orgJobAfterHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canWriteJobs() {
		return nil, 0, projectForbidden()
	}
	jobID, ok := jobIDParam(r.PathValue("jobId"))
	if !ok {
		return nil, 0, projectJobNotFound()
	}
	var body afterJobBody
	if err := decodeProjectBody(r, &body); err != nil {
		var failure *projectError
		if errors.As(err, &failure) && failure.code == "payload_too_large" {
			return nil, 0, err
		}
		return nil, 0, invalidAfterJob("Invalid after job payload")
	}
	earlierID, err := body.afterJobID()
	if err != nil {
		return nil, 0, err
	}

	ctx := r.Context()
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	task, err := lockAfterJobTask(ctx, tx, actor, jobID)
	if err != nil {
		return nil, 0, err
	}
	if err := checkAfterJobTask(task); err != nil {
		return nil, 0, err
	}
	var after, earlierStatus *string
	if earlierID != "" {
		earlier, err := readAfterJobEarlier(ctx, tx, actor.organizationID, earlierID)
		if err != nil {
			return nil, 0, err
		}
		if err := checkAfterJobEarlier(task, earlier); err != nil {
			return nil, 0, err
		}
		after, earlierStatus = &earlier.ID, &earlier.Status
	}
	status := statusAfterJob(earlierStatus)
	if sameOptionalString(task.AfterJobID, after) && task.Status == status {
		if err := tx.Commit(ctx); err != nil {
			return nil, 0, fmt.Errorf("commit after job: %w", err)
		}
		return afterJobEnvelope(task.ID, after, status), http.StatusOK, nil
	}
	// The status change, if any, is recorded as job.status_changed, which tells the owner when the
	// task opens (job_opened, or job_ready_for_review once it comes after nothing).
	if _, err := updateJobsTracked(ctx, tx, actor.userID, `
            after_job_id = $3, status = $4::job_status, updated_at = now()`,
		`j.id = $1 and j.organization_id = $2`, task.ID, actor.organizationID, after, status); err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, fmt.Errorf("commit after job: %w", err)
	}

	extra := map[string]any{"changedFields": []string{"afterJobId"}}
	for key, value := range taskStepExtra(task.TaskStep) {
		extra[key] = value
	}
	api.publishJobActivity(ctx, actor, "job_updated", task.ID, task.Kind, task.ProjectID, extra)
	if status == "waiting_for_review" && task.Status == "queued" && task.AssignmentMode == "auto" && task.OwnerUserID == nil {
		// An `auto` task is given out when it opens, as openWaitingTasks does.
		api.autoAssignTask(ctx, actor, task.ID, false)
	}
	return afterJobEnvelope(task.ID, after, status), http.StatusOK, nil
}

func afterJobEnvelope(id string, afterJobID *string, status string) map[string]any {
	return map[string]any{"job": map[string]any{"id": id, "afterJobId": afterJobID, "status": status}}
}

// afterJobCandidate is a job a task may come after.
type afterJobCandidate struct {
	ID            string   `json:"id"`
	Kind          string   `json:"kind"`
	Status        string   `json:"status"`
	Title         *string  `json:"title"`
	TaskStep      *string  `json:"taskStep"`
	TargetLocales []string `json:"targetLocales"`
}

// orgJobAfterCandidatesHandler: `GET /v1/orgs/{slug}/jobs/{jobId}/after-candidates?q=` lists the
// open jobs of the task's project it may come after: not itself, not one synced from a TMS, and
// not one that comes after it already. q filters by title or id.
func (api *projectAPI) orgJobAfterCandidatesHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canWriteJobs() {
		return nil, 0, projectForbidden()
	}
	jobID, ok := jobIDParam(r.PathValue("jobId"))
	if !ok {
		return nil, 0, projectJobNotFound()
	}
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	if utf16Length(query) > afterJobCandidateQueryMax {
		return nil, 0, invalidAfterJob("q is too long")
	}
	limit := afterJobCandidatesLimit
	if raw := r.URL.Query().Get("limit"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 1 {
			return nil, 0, invalidAfterJob("limit must be a positive number")
		}
		limit = min(parsed, afterJobCandidatesLimit)
	}

	ctx := r.Context()
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// The same checks as the write, so the picker lists nothing the write would refuse.
	task, err := lockAfterJobTask(ctx, tx, actor, jobID)
	if err != nil {
		return nil, 0, err
	}
	if err := checkAfterJobTask(task); err != nil {
		return nil, 0, err
	}
	rows, err := tx.Query(ctx, `
        with recursive later(id, depth) as (
            select n.id, 1 from jobs n where n.after_job_id = $2 and n.organization_id = $1
            union
            select n.id, l.depth + 1 from jobs n join later l on n.after_job_id = l.id
            where n.organization_id = $1 and l.depth < $4
        )
        select j.id, j.kind::text, j.status::text, j.input_payload->'metadata'->>'title', `+taskStepSQL+`,
            coalesce(j.input_payload->'targetLocales', '[]'::jsonb)
        from jobs j
        where j.organization_id = $1 and j.project_id = $3 and j.id <> $2
            and j.status = any($5::job_status[])
            and not exists (select 1 from external_job_details x where x.job_id = j.id)
            and j.id not in (select id from later)
            and ($6::text = '' or strpos(lower(coalesce(j.input_payload->'metadata'->>'title', '')), lower($6::text)) > 0
                or strpos(lower(j.id), lower($6::text)) > 0)
        order by j.updated_at desc, j.id
        limit $7`,
		actor.organizationID, task.ID, *task.ProjectID, maxLaterJobDepth, nativejob.OpenStatuses, query, limit)
	if err != nil {
		return nil, 0, fmt.Errorf("list after job candidates: %w", err)
	}
	candidates, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (afterJobCandidate, error) {
		var candidate afterJobCandidate
		var locales []byte
		err := row.Scan(&candidate.ID, &candidate.Kind, &candidate.Status, &candidate.Title, &candidate.TaskStep, &locales)
		candidate.TargetLocales = jobPayloadLocales(locales)
		if candidate.TargetLocales == nil {
			candidate.TargetLocales = []string{}
		}
		return candidate, err
	})
	if err != nil {
		return nil, 0, fmt.Errorf("read after job candidates: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, fmt.Errorf("commit after job candidates: %w", err)
	}
	return map[string]any{"jobs": candidates}, http.StatusOK, nil
}
