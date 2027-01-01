package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/hyperlocalise/hyperlocalise/internal/qapolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	"github.com/jackc/pgx/v5"
)

// The status changes a person makes to a native job: cancel, mark done, reopen, mark failed and
// retry.
// Each one locks the job, checks it may take the action and records it in one transaction, so the
// job change pump tells the same people whichever service wrote it.
//
// Only a retry needs the web app, to start the translation workflow (callJobWorkflow). The web app
// keeps its own cancel and mark done for its assistant tools and visual workflows
// (cancel-native-job.ts and mark-task-done.ts), and the public API its own in
// apps/public-api/jobs-lifecycle-store.go. Keep the rules in step.

const (
	maxLaterJobDepth = 50
	maxLaterJobs     = 500
)

// jobScope limits a job action to jobs the actor may act on. where is a condition on the jobs row
// aliased j, with args as its parameters.
type jobScope struct {
	where string
	args  []any
	// Workflow preconditions and accompanying metadata run under the lifecycle's row lock.
	prepare func(context.Context, pgx.Tx, actionJob) error
	finish  func(context.Context, pgx.Tx, actionJob) error
}

func (s jobScope) finishWrite(ctx context.Context, tx pgx.Tx, job actionJob) error {
	if s.finish != nil {
		return s.finish(ctx, tx, job)
	}
	return nil
}

// orgJobScope is a job by its id, through the actor's projects. With withOwnTask, it is also an
// open task on a file the actor owns, whatever team its project is in, which is all a vendor has.
func orgJobScope(actor projectActor, jobID string, withOwnTask bool) jobScope {
	if actor.isVendor() {
		if !withOwnTask {
			return jobScope{where: "false"}
		}
		return jobScope{
			where: ownedFileTaskSQL(1, 2, false) + " and j.id = $3",
			args:  []any{actor.organizationID, actor.userID, jobID},
		}
	}
	where := "(" + accessibleJobSQL() + ")"
	if withOwnTask {
		where = "(" + where + " or " + ownedFileTaskSQL(1, 3, false) + ")"
	}
	return jobScope{
		where: where + " and j.id = $4",
		args:  []any{actor.organizationID, actor.canReadAllTeams(), actor.userID, jobID},
	}
}

// projectJobScope is a job of one project, which the caller has checked the actor can open.
func projectJobScope(actor projectActor, projectID, jobID string) jobScope {
	return jobScope{
		where: "j.organization_id = $1 and j.project_id = $2 and j.id = $3",
		args:  []any{actor.organizationID, projectID, jobID},
	}
}

// actionJob is a locked job as its lifecycle actions see it.
type actionJob struct {
	ID            string
	Version       int
	ProjectID     *string
	Kind          string
	Status        string
	OwnerUserID   *string
	AssigneeType  *string
	CreatedBy     *string
	External      bool
	TaskStep      *string
	OpenFileTask  bool
	DetailsType   *string
	TargetLocales []string
	// Partial is a file job that finished without some of its languages, and that no follow-up job
	// goes on with.
	Partial bool
	// ModelSource is the model source the job pinned in its input metadata, or "" for the
	// workspace preference (joblifecycle.ModelSourceFromMetadata).
	ModelSource string
}

func (j actionJob) ownedBy(userID string) bool {
	return j.OwnerUserID != nil && *j.OwnerUserID == userID
}

func (j actionJob) assignedToAgent() bool {
	return j.AssigneeType != nil && *j.AssigneeType == "agent"
}

// isMarkable reports whether the job is an open translate, post-edit or proofread task for a
// person (isMarkableTask in mark-task-done.ts).
func (j actionJob) isMarkable() bool {
	return j.Status == "waiting_for_review" && j.TaskStep != nil && !j.assignedToAgent() && !j.External
}

func (j actionJob) projectID() string {
	if j.ProjectID == nil {
		return ""
	}
	return *j.ProjectID
}

func jobActionUnavailable() error {
	return projectFailure(http.StatusConflict, "job_action_unavailable", "Job action is not available")
}

func projectGrantForbidden() error {
	return projectFailure(http.StatusForbidden, "project_grant_forbidden", "Your access to this project does not allow this")
}

// canManageAnyJob reports whether the actor's role may manage every job in the workspace, as
// canManageAnyJob in the web app's job-management-access.ts.
func (a projectActor) canManageAnyJob() bool {
	return !a.isVendor() && authz.HasCapability(a.role, "integrations:write")
}

// mayManageJob reports whether the actor may reassign, re-date, cancel, retry or mark failed a job.
func (a projectActor) mayManageJob(createdByUserID *string) bool {
	return a.canManageAnyJob() || (!a.isVendor() && createdByUserID != nil && *createdByUserID == a.userID)
}

func jobPayloadLocales(raw []byte) []string {
	var values []any
	if err := json.Unmarshal(raw, &values); err != nil {
		return nil
	}
	locales := make([]string, 0, len(values))
	for _, value := range values {
		if locale, ok := value.(string); ok {
			locales = append(locales, locale)
		}
	}
	return locales
}

func lockActionJob(ctx context.Context, tx pgx.Tx, scope jobScope) (actionJob, error) {
	var job actionJob
	var locales []byte
	var modelSource, modelProvider, modelID, languageModels *string
	err := tx.QueryRow(ctx, `
        select j.id, j.version, j.project_id, j.kind::text, j.status::text, j.owner_user_id::text, j.assignee_type::text,
            j.created_by_user_id::text,
            exists (select 1 from external_job_details x where x.job_id = j.id),
            `+taskStepSQL+`, coalesce(`+fileTaskSQL(false)+`, false),
            (select d.type::text from translation_job_details d where d.job_id = j.id),
            coalesce(j.input_payload->'targetLocales', '[]'::jsonb),
            j.status = 'succeeded'
                and exists (select 1 from translation_job_details d where d.job_id = j.id and d.type = 'file')
                and coalesce(jsonb_path_exists(j.outcome_payload, '$.failedLocales[*]'), false)
                and coalesce(j.outcome_payload->>'followUpJobId', '') = '',
            j.input_payload->'metadata'->>'modelSource', j.input_payload->'metadata'->>'modelProvider',
            j.input_payload->'metadata'->>'modelId', j.input_payload->'metadata'->>'languageModels'
        from jobs j
        where `+scope.where+`
        for update of j`, scope.args...).Scan(&job.ID, &job.Version, &job.ProjectID, &job.Kind, &job.Status, &job.OwnerUserID,
		&job.AssigneeType, &job.CreatedBy, &job.External, &job.TaskStep, &job.OpenFileTask, &job.DetailsType, &locales,
		&job.Partial, &modelSource, &modelProvider, &modelID, &languageModels)
	if errors.Is(err, pgx.ErrNoRows) {
		return actionJob{}, projectJobNotFound()
	}
	if err != nil {
		return actionJob{}, fmt.Errorf("lock job: %w", err)
	}
	job.TargetLocales = jobPayloadLocales(locales)
	job.ModelSource = joblifecycle.ModelSourceFromMetadata(modelMetadata(map[string]*string{
		"modelSource": modelSource, "modelProvider": modelProvider, "modelId": modelID,
		"languageModels": languageModels,
	}))
	if scope.prepare != nil {
		if err := scope.prepare(ctx, tx, job); err != nil {
			return actionJob{}, err
		}
	}
	return job, nil
}

// modelMetadata keeps the metadata fields a job set.
func modelMetadata(fields map[string]*string) map[string]string {
	metadata := map[string]string{}
	for key, value := range fields {
		if value != nil {
			metadata[key] = *value
		}
	}
	return metadata
}

// holdJobActionToGrants refuses an action that someone who reaches the project only through access
// grants may not take. Finishing a task needs edit on each of its languages; anything else changes
// the project and needs a manager grant on every language. The owner of an open task on a file
// may always finish it.
func holdJobActionToGrants(ctx context.Context, db dictionaryDB, actor projectActor, job actionJob, finishing bool) error {
	if actor.canReadAllTeams() || (finishing && job.OpenFileTask && job.ownedBy(actor.userID)) {
		return nil
	}
	scope, err := loadProjectGrantScope(ctx, db, actor.organizationID, actor.userID, job.projectID(), actor.role)
	if err != nil {
		return fmt.Errorf("load project grants: %w", err)
	}
	if scope == nil {
		return nil
	}
	if !finishing || len(job.TargetLocales) == 0 {
		action := projectGrantManage
		if finishing {
			action = projectGrantEdit
		}
		if !scope.AllowsAllLocales(action) {
			return projectGrantForbidden()
		}
		return nil
	}
	for _, locale := range job.TargetLocales {
		if !scope.AllowsLocale(projectGrantEdit, locale) {
			return projectGrantForbidden()
		}
	}
	return nil
}

// insertJobEventWithPayload records a job event with details, such as how many strings a task
// was completed with untranslated.
func insertJobEventWithPayload(ctx context.Context, tx pgx.Tx, actor projectActor, jobID, eventType string, payload map[string]any) error {
	encoded, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("encode job event: %w", err)
	}
	if _, err := tx.Exec(ctx, `insert into job_events (job_id, organization_id, actor_user_id, type, payload)
        values ($1, $2, nullif($3, '')::uuid, $4, $5::jsonb)`, jobID, actor.organizationID, actor.userID, eventType, string(encoded)); err != nil {
		return fmt.Errorf("record job event: %w", err)
	}
	return nil
}

// insertJobEvent records what happened to a job for its history (recordJobEvents).
func insertJobEvent(ctx context.Context, tx pgx.Tx, actor projectActor, jobID, eventType string) error {
	if _, err := tx.Exec(ctx, `insert into job_events (job_id, organization_id, actor_user_id, type, payload)
        values ($1, $2, nullif($3, '')::uuid, $4, '{}'::jsonb)`, jobID, actor.organizationID, actor.userID, eventType); err != nil {
		return fmt.Errorf("record job event: %w", err)
	}
	return nil
}

func jobOutcome(code, message string) (string, error) {
	outcome := map[string]string{"code": code}
	if message != "" {
		outcome["message"] = message
	}
	encoded, err := json.Marshal(outcome)
	if err != nil {
		return "", fmt.Errorf("encode job outcome: %w", err)
	}
	return string(encoded), nil
}

// captureJobStatus tells Reports a job's new status. It never fails the action, which is already
// committed, and does not stop when the caller goes away.
func (api *projectAPI) captureJobStatus(ctx context.Context, actor projectActor, jobID, status string) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), jobFollowUpTimeout)
	defer cancel()
	if err := nativejob.CaptureStatus(ctx, api.pool, actor.organizationID, jobID, status); err != nil {
		slog.WarnContext(ctx, "reporting_job_status_capture_failed",
			"organization_id", actor.organizationID, "job_id", jobID, "error", err)
	}
}

// cancelJob cancels an open native job. With cascade it also cancels every unfinished job that
// comes after it, in the same transaction, and returns their ids; without it those jobs keep
// waiting, as only a job marked done opens the next.
func (api *projectAPI) cancelJob(ctx context.Context, actor projectActor, scope jobScope, cascade bool) ([]string, error) {
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	job, err := lockActionJob(ctx, tx, scope)
	if err != nil {
		return nil, err
	}
	if err := holdJobActionToGrants(ctx, tx, actor, job, false); err != nil {
		return nil, err
	}
	if !actor.mayManageJob(job.CreatedBy) {
		return nil, projectFailure(http.StatusForbidden, "forbidden", "Only managers or the job's creator can cancel it")
	}
	if job.External || !slices.Contains(nativejob.OpenStatuses, job.Status) {
		return nil, jobActionUnavailable()
	}
	values := map[string]any{"code": "cancelled_by_user", "message": "Cancelled by user"}
	if err := joblifecycle.KeepFilesOnCancel(ctx, tx, job.ID, values); err != nil {
		return nil, err
	}
	encoded, err := json.Marshal(values)
	if err != nil {
		return nil, fmt.Errorf("encode job outcome: %w", err)
	}
	cancelled := []actionJob{job}
	if err := cancelLockedJobs(ctx, tx, actor, []string{job.ID}, string(encoded)); err != nil {
		return nil, err
	}
	laterIDs := []string{}
	if cascade {
		later, err := lockLaterJobs(ctx, tx, actor, job.ID)
		if err != nil {
			return nil, err
		}
		for _, next := range later {
			laterIDs = append(laterIDs, next.ID)
		}
		if len(later) > 0 {
			outcome, err := jobOutcome("cancelled_with_earlier_step", "Cancelled with a job it came after")
			if err != nil {
				return nil, err
			}
			if err := cancelLockedJobs(ctx, tx, actor, laterIDs, outcome); err != nil {
				return nil, err
			}
			cancelled = append(cancelled, later...)
		}
	}
	if err := scope.finishWrite(ctx, tx, job); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit job cancel: %w", err)
	}

	for _, done := range cancelled {
		api.captureJobStatus(ctx, actor, done.ID, "cancelled")
		extra := map[string]any{"status": "cancelled"}
		for key, value := range taskStepExtra(done.TaskStep) {
			extra[key] = value
		}
		api.publishJobActivity(ctx, actor, "job_cancelled", done.ID, done.Kind, done.ProjectID, extra)
	}
	return laterIDs, nil
}

func cancelLockedJobs(ctx context.Context, tx pgx.Tx, actor projectActor, jobIDs []string, outcome string) error {
	if _, err := updateJobsTracked(ctx, tx, actor.userID, `
            status = 'cancelled', workflow_run_id = null, last_error = null, outcome_payload = $3::jsonb,
            completed_at = now(), updated_at = now()`,
		`j.id = any($1::text[]) and j.organization_id = $2`, jobIDs, actor.organizationID, outcome); err != nil {
		return err
	}
	for _, id := range jobIDs {
		if err := insertJobEvent(ctx, tx, actor, id, "job_cancelled"); err != nil {
			return err
		}
	}
	return nil
}

// lockLaterJobs locks the unfinished native jobs that come after a job, following after_job_id
// forward.
func lockLaterJobs(ctx context.Context, tx pgx.Tx, actor projectActor, jobID string) ([]actionJob, error) {
	rows, err := tx.Query(ctx, `
        with recursive later(id, depth) as (
            select n.id, 1 from jobs n where n.after_job_id = $2 and n.organization_id = $1
            union
            select n.id, l.depth + 1 from jobs n join later l on n.after_job_id = l.id
            where n.organization_id = $1 and l.depth < $3
        )
        select j.id, j.project_id, j.kind::text, `+taskStepSQL+`
        from jobs j
        where j.id in (select distinct id from later limit $4) and j.organization_id = $1
            and j.status = any($5::job_status[])
            and not exists (select 1 from external_job_details x where x.job_id = j.id)
        order by j.id
        for update of j`, actor.organizationID, jobID, maxLaterJobDepth, maxLaterJobs, nativejob.OpenStatuses)
	if err != nil {
		return nil, fmt.Errorf("lock later jobs: %w", err)
	}
	jobs, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (actionJob, error) {
		var job actionJob
		err := row.Scan(&job.ID, &job.ProjectID, &job.Kind, &job.TaskStep)
		return job, err
	})
	if err != nil {
		return nil, fmt.Errorf("read later jobs: %w", err)
	}
	return jobs, nil
}

// markDoneOptions are the checks a person may pass over when they mark a task done.
type markDoneOptions struct {
	// acknowledgeOpenQueries finishes the task although queries are still open on its languages.
	acknowledgeOpenQueries bool
	// completeWithUntranslated finishes the task although some of its strings have no
	// translation in one of its languages. Only reviewers and managers may: anyone else is
	// refused with untranslated_override_forbidden, even when nothing is left.
	completeWithUntranslated bool
	// completeWithUntranslatedWhenAllowed passes over untranslated strings for a reviewer or
	// manager and refuses them for anyone else, as the public API always has for managers.
	completeWithUntranslatedWhenAllowed bool
}

// markJobDone marks an open task done, which opens a task waiting on it. Reviewers and managers
// may finish any task they can reach; anyone else only a task assigned to them. Open must-fix QA
// findings stop everyone, and open queries stop the person until they acknowledge them. Strings
// of the task with no translation in one of its languages stop the task's owner; a reviewer or
// manager may complete it anyway, and the activity log records how many were left.
func (api *projectAPI) markJobDone(ctx context.Context, actor projectActor, scope jobScope, options markDoneOptions) error {
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	job, err := lockActionJob(ctx, tx, scope)
	if err != nil {
		return err
	}
	if err := holdJobActionToGrants(ctx, tx, actor, job, true); err != nil {
		return err
	}
	mayFinishAny := !actor.isVendor() && authz.HasCapability(actor.role, "reviews:approve")
	if job.isMarkable() && job.ProjectID != nil {
		findings, err := countOpenMustFixFindings(ctx, tx, actor.organizationID, job)
		if err != nil {
			return err
		}
		if findings > 0 {
			return projectFailureDetails(http.StatusConflict, "qa_must_fix_findings",
				fmt.Sprintf("Fix the %d open must-fix QA findings before marking this job done", findings),
				map[string]any{"count": findings})
		}
		if !options.acknowledgeOpenQueries {
			open, err := countOpenQueries(ctx, tx, actor.organizationID, job)
			if err != nil {
				return err
			}
			if open > 0 {
				return projectFailureDetails(http.StatusConflict, "open_queries",
					fmt.Sprintf("%d open queries remain on this job's languages. Answer them first, or mark it done again with acknowledgeOpenQueries set to true", open),
					map[string]any{"count": open})
			}
		}
	}
	if !mayFinishAny && !job.ownedBy(actor.userID) {
		return projectFailure(http.StatusForbidden, "not_task_assignee", "Only the assignee or a reviewer can finish this job")
	}
	if !job.isMarkable() {
		return jobActionUnavailable()
	}
	if options.completeWithUntranslated && !mayFinishAny {
		return projectFailure(http.StatusForbidden, "untranslated_override_forbidden",
			"Only a reviewer or manager can complete a job with untranslated strings")
	}
	untranslated, err := countUntranslatedTaskStrings(ctx, tx, actor.organizationID, job)
	if err != nil {
		return err
	}
	overridden := options.completeWithUntranslated || (options.completeWithUntranslatedWhenAllowed && mayFinishAny)
	if untranslated > 0 && !overridden {
		return projectFailureDetails(http.StatusConflict, "untranslated_strings",
			fmt.Sprintf("%d strings of this job are not translated yet. Translate them before marking it done", untranslated),
			map[string]any{"count": untranslated})
	}
	// No message: lists show an outcome message as a failure reason.
	outcome, err := jobOutcome("marked_done_by_user", "")
	if err != nil {
		return err
	}
	if _, err := updateJobsTracked(ctx, tx, actor.userID, `
            status = 'succeeded', last_error = null, outcome_payload = $3::jsonb,
            completed_at = now(), updated_at = now()`,
		`j.id = $1 and j.organization_id = $2`, job.ID, actor.organizationID, outcome); err != nil {
		return err
	}
	eventPayload := map[string]any{}
	if untranslated > 0 {
		eventPayload["untranslatedCount"] = untranslated
	}
	if err := insertJobEventWithPayload(ctx, tx, actor, job.ID, "job_marked_done", eventPayload); err != nil {
		return err
	}
	if err := scope.finishWrite(ctx, tx, job); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit mark done: %w", err)
	}
	// Reports charges the task's fixed fee and stops matching later saves to it. The status must
	// already be succeeded when this runs.
	api.captureJobStatus(ctx, actor, job.ID, "succeeded")
	extra := map[string]any{"status": "succeeded"}
	for key, value := range taskStepExtra(job.TaskStep) {
		extra[key] = value
	}
	if untranslated > 0 {
		extra["untranslatedCount"] = untranslated
	}
	api.publishJobActivity(ctx, actor, "job_completed", job.ID, job.Kind, job.ProjectID, extra)
	// The last task of a chain promotes its approved translations into auto Master TMs.
	api.startMasterPromotion(ctx, actor, job)
	return nil
}

// isReopenable reports whether the job is a translate, post-edit or proofread task for a person
// that was marked done: the reverse of isMarkable.
func (j actionJob) isReopenable() bool {
	return j.Status == "succeeded" && j.TaskStep != nil && !j.assignedToAgent() && !j.External
}

// reopenJob puts a task that was marked done back to open, so its owner can work on it and mark
// it done again. Only a manager or the job's creator may. A step that came after it and already
// opened waits again, and opens at the next Mark done; one that already finished, or was
// cancelled, stops the reopen, as its work rests on the task as it was. So does another unfinished
// task given the same strings since, for the same step and language (strings_in_active_task).
// Reports keep the task's fixed fee, which is recognized once, and count its strings as open
// again; Master TMs keep what an earlier Mark done promoted.
func (api *projectAPI) reopenJob(ctx context.Context, actor projectActor, scope jobScope) ([]string, error) {
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	waitingIDs, err := reopenJobTx(ctx, tx, actor, scope)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit job reopen: %w", err)
	}
	return waitingIDs, nil
}

func reopenJobTx(ctx context.Context, tx pgx.Tx, actor projectActor, scope jobScope) ([]string, error) {
	job, err := lockActionJob(ctx, tx, scope)
	if err != nil {
		return nil, err
	}
	if err := holdJobActionToGrants(ctx, tx, actor, job, false); err != nil {
		return nil, err
	}
	if !actor.mayManageJob(job.CreatedBy) {
		return nil, projectFailure(http.StatusForbidden, "forbidden", "Only managers or the job's creator can reopen it")
	}
	if !job.isReopenable() {
		return nil, jobActionUnavailable()
	}
	next, err := lockNextSteps(ctx, tx, actor, job.ID)
	if err != nil {
		return nil, err
	}
	waiting := []actionJob{}
	for _, step := range next {
		switch step.Status {
		case "queued":
		case "waiting_for_review":
			waiting = append(waiting, step)
		default:
			return nil, projectFailure(http.StatusConflict, "later_step_finished",
				"A step after this job is already finished or cancelled, so the job can't be reopened")
		}
	}
	if _, err := updateJobsTracked(ctx, tx, actor.userID, `
            status = 'waiting_for_review', last_error = null, outcome_payload = null,
            completed_at = null, updated_at = now()`,
		`j.id = $1 and j.organization_id = $2`, job.ID, actor.organizationID); err != nil {
		return nil, err
	}
	if job.ProjectID != nil {
		if err := nativejob.RefuseTaskSharingStrings(ctx, tx, actor.organizationID, *job.ProjectID, job.ID); err != nil {
			return nil, mapJobCreateError(err)
		}
	}
	if err := insertJobEvent(ctx, tx, actor, job.ID, "job_reopened"); err != nil {
		return nil, err
	}
	waitingIDs := make([]string, 0, len(waiting))
	for _, step := range waiting {
		waitingIDs = append(waitingIDs, step.ID)
	}
	if len(waitingIDs) > 0 {
		if _, err := updateJobsTracked(ctx, tx, actor.userID, `status = 'queued', updated_at = now()`,
			`j.id = any($1::text[]) and j.organization_id = $2`, waitingIDs, actor.organizationID); err != nil {
			return nil, err
		}
	}
	// The daily summary counted the task's unfinished strings as dropped when it ended.
	if err := nativejob.MarkTaskStrings(ctx, tx, actor.organizationID, job.ID); err != nil {
		return nil, fmt.Errorf("mark reopened task strings: %w", err)
	}
	return waitingIDs, nil
}

// lockNextSteps locks the native proofread steps that come straight after a job, whatever their
// status. Only a proofread step waits for the job before it (waiting-task.ts).
func lockNextSteps(ctx context.Context, tx pgx.Tx, actor projectActor, jobID string) ([]actionJob, error) {
	rows, err := tx.Query(ctx, `
        select j.id, j.status::text
        from jobs j
        where j.after_job_id = $2 and j.organization_id = $1 and j.kind = 'proofread'
            and not exists (select 1 from external_job_details x where x.job_id = j.id)
        order by j.id
        for update of j`, actor.organizationID, jobID)
	if err != nil {
		return nil, fmt.Errorf("lock next steps: %w", err)
	}
	jobs, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (actionJob, error) {
		var job actionJob
		err := row.Scan(&job.ID, &job.Status)
		return job, err
	})
	if err != nil {
		return nil, fmt.Errorf("read next steps: %w", err)
	}
	return jobs, nil
}

// countUntranslatedTaskStrings counts the visible strings of a task with no translation, or only
// blank text, in at least one of its languages: every string of its file for a task on a file,
// its chosen strings for a task on strings.
func countUntranslatedTaskStrings(ctx context.Context, db dictionaryDB, organizationID string, job actionJob) (int, error) {
	if len(job.TargetLocales) == 0 || job.ProjectID == nil {
		return 0, nil
	}
	var count int
	if err := db.QueryRow(ctx, `
        select count(*) from project_translation_keys k
        where k.organization_id = $2 and k.project_id = $3 and not k.is_hidden
            and (
                exists (select 1 from translation_job_keys jk where jk.job_id = $1 and jk.translation_key_id = k.id)
                or k.repository_source_file_id = (
                    select sf.id from jobs j
                    `+taskFileJoinSQL+`
                    where j.id = $1 and j.organization_id = $2
                        and coalesce(j.input_payload->>'sourceFileId', '') <> ''
                    limit 1)
            )
            and exists (
                select 1 from unnest($4::text[]) as wanted(locale)
                where not exists (
                    select 1 from project_translations t
                    where t.translation_key_id = k.id and t.target_locale = wanted.locale
                        and btrim(t.text) <> ''
                )
            )`, job.ID, organizationID, *job.ProjectID, job.TargetLocales).Scan(&count); err != nil {
		return 0, fmt.Errorf("count untranslated task strings: %w", err)
	}
	return count, nil
}

// countOpenMustFixFindings counts the open findings from must-fix QA checks on the task's file and
// languages (qa-completion-gate.ts). A finding counts only while its source and translation still
// read as the scan saw them: once someone edits the translation the finding waits for the next
// scan, so fixing it unblocks the task. Each string, language and check counts once, however many
// scans left it open. A task with no project file has none.
func countOpenMustFixFindings(ctx context.Context, db dictionaryDB, organizationID string, job actionJob) (int, error) {
	var raw []byte
	if err := db.QueryRow(ctx, `select qa_check_policy from projects where id = $1 and organization_id = $2`,
		job.projectID(), organizationID).Scan(&raw); err != nil {
		return 0, fmt.Errorf("read QA check policy: %w", err)
	}
	policy := map[string]qapolicy.CheckSetting{}
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &policy); err != nil {
			return 0, fmt.Errorf("decode QA check policy: %w", err)
		}
	}
	// The default rule for a check the policy leaves out, and the default dismissible for a
	// rule that leaves it out: the character limit is must fix unless the project says otherwise.
	if _, ok := policy["length"]; !ok {
		policy["length"] = qapolicy.DefaultCheckPolicy()["length"]
	}
	var checks, locales []string
	for check, setting := range policy {
		setting = qapolicy.WithDefaultDismissible(check, setting)
		for _, locale := range job.TargetLocales {
			if setting.MustFix(locale) {
				checks = append(checks, check)
				locales = append(locales, locale)
			}
		}
	}
	if len(checks) == 0 {
		return 0, nil
	}
	var count int
	if err := db.QueryRow(ctx, `
        select count(*) from (
            select distinct f.translation_key_id, f.target_locale, f.check_type
            from jobs j
            `+taskFileJoinSQL+`
            join project_translation_keys k on k.repository_source_file_id = sf.id
            join translation_qa_findings f on f.translation_key_id = k.id
                and f.organization_id = j.organization_id and f.project_id = j.project_id and f.status = 'open'
            join unnest($3::text[], $4::text[]) as blocking(check_type, locale)
                on blocking.check_type = f.check_type and blocking.locale = f.target_locale
            join project_translations t on t.translation_key_id = f.translation_key_id
                and t.target_locale = f.target_locale
            where j.id = $1 and j.organization_id = $2
                and k.source_text = f.source_text and t.text = f.target_text
        ) findings`, job.ID, organizationID, checks, locales).Scan(&count); err != nil {
		return 0, fmt.Errorf("count must-fix findings: %w", err)
	}
	return count, nil
}

// countOpenQueries counts the project's open queries on the task's languages, with the ones about a
// string in every language.
func countOpenQueries(ctx context.Context, db dictionaryDB, organizationID string, job actionJob) (int, error) {
	if len(job.TargetLocales) == 0 {
		return 0, nil
	}
	var count int
	if err := db.QueryRow(ctx, `select count(*) from issue_sheet_issues i
        where organization_id = $1 and project_id = $2 and status in ('open', 'in_progress')
            and `+queries.InLanguageSQL("any($3::text[])"),
		organizationID, job.projectID(), job.TargetLocales).Scan(&count); err != nil {
		return 0, fmt.Errorf("count open queries: %w", err)
	}
	return count, nil
}

// markJobFailed gives up on an open job an agent holds and detaches its workflow run, so a stale
// run cannot write to it.
func (api *projectAPI) markJobFailed(ctx context.Context, actor projectActor, scope jobScope) error {
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	job, err := lockActionJob(ctx, tx, scope)
	if err != nil {
		return err
	}
	if err := holdJobActionToGrants(ctx, tx, actor, job, false); err != nil {
		return err
	}
	if !actor.mayManageJob(job.CreatedBy) {
		return projectFailure(http.StatusForbidden, "forbidden", "Only managers or the job's creator can mark it failed")
	}
	if job.External || !job.assignedToAgent() || !slices.Contains(nativejob.OpenStatuses, job.Status) {
		return jobActionUnavailable()
	}
	const message = "Marked failed by user"
	outcome, err := jobOutcome("manual_failure", message)
	if err != nil {
		return err
	}
	if _, err := updateJobsTracked(ctx, tx, actor.userID, `
            status = 'failed', workflow_run_id = null, last_error = $3, outcome_payload = $4::jsonb,
            completed_at = now(), updated_at = now()`,
		`j.id = $1 and j.organization_id = $2`, job.ID, actor.organizationID, message, outcome); err != nil {
		return err
	}
	if job.Kind == "translation" {
		if _, err := tx.Exec(ctx, `update translation_job_details set outcome_kind = 'error' where job_id = $1`, job.ID); err != nil {
			return fmt.Errorf("mark translation outcome: %w", err)
		}
	}
	if err := insertJobEvent(ctx, tx, actor, job.ID, "job_marked_failed"); err != nil {
		return err
	}
	if err := scope.finishWrite(ctx, tx, job); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit mark failed: %w", err)
	}
	api.publishJobActivity(ctx, actor, "job_failed", job.ID, job.Kind, job.ProjectID,
		map[string]any{"status": "failed", "errorCode": "manual_failure"})
	return nil
}

// markHumanTaskFailed records a workflow failure for a person-owned task. Agent failure has
// different ownership rules, so it must not be routed through markJobFailed.
func (api *projectAPI) markHumanTaskFailed(ctx context.Context, actor projectActor, scope jobScope) error {
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	job, err := lockActionJob(ctx, tx, scope)
	if err != nil {
		return err
	}
	if err := holdJobActionToGrants(ctx, tx, actor, job, false); err != nil {
		return err
	}
	if !job.isMarkable() || job.External {
		return jobActionUnavailable()
	}
	outcome, err := jobOutcome("workflow_failure", "Marked failed by workflow")
	if err != nil {
		return err
	}
	if _, err := updateJobsTracked(ctx, tx, actor.userID, `
            status = 'failed', workflow_run_id = null, last_error = $3, outcome_payload = $4::jsonb,
            completed_at = now(), updated_at = now()`,
		`j.id = $1 and j.organization_id = $2`, job.ID, actor.organizationID, "Marked failed by workflow", outcome); err != nil {
		return err
	}
	if err := insertJobEvent(ctx, tx, actor, job.ID, "job_marked_failed"); err != nil {
		return err
	}
	if err := scope.finishWrite(ctx, tx, job); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit human task failure: %w", err)
	}
	api.captureJobStatus(ctx, actor, job.ID, "failed")
	extra := map[string]any{"status": "failed", "errorCode": "workflow_failure"}
	for key, value := range taskStepExtra(job.TaskStep) {
		extra[key] = value
	}
	api.publishJobActivity(ctx, actor, "job_failed", job.ID, job.Kind, job.ProjectID, extra)
	return nil
}

// retryScopeRemaining retries only the languages of a job that did not finish. It also takes a file
// job that succeeded without some of its languages. A retry without a scope runs the whole job
// again, as installed copies of Iris expect, and only takes a job that failed or never started.
const retryScopeRemaining = "remaining"

// parseRetryScope reads a retry's optional scope and reports whether it asks for the remaining
// languages only.
func parseRetryScope(scope string) (bool, error) {
	switch scope {
	case "":
		return false, nil
	case retryScopeRemaining:
		return true, nil
	default:
		return false, projectFailure(http.StatusBadRequest, "invalid_retry_scope", "Unknown retry scope")
	}
}

// retryJob queues a translation job again and starts its workflow, for all its languages or, with
// remaining, only those that did not finish. It returns the languages it retries. A queued job can
// be retried too, which is how someone restarts one whose workflow never began.
func (api *projectAPI) retryJob(ctx context.Context, actor projectActor, scope jobScope, remaining bool) ([]string, error) {
	job, locales, err := api.requeueJob(ctx, actor, scope, remaining, false)
	if err != nil {
		return nil, err
	}
	if err := api.ensureJobAIAllowed(ctx, actor.organizationID, job.projectID(), job.ModelSource, locales); err != nil {
		return nil, err
	}
	// The plan check above calls the billing provider, so it runs between two short
	// transactions instead of holding the job's lock.
	job, locales, err = api.requeueJob(ctx, actor, scope, remaining, true)
	if err != nil {
		return nil, err
	}
	api.publishJobActivity(ctx, actor, "job_retried", job.ID, job.Kind, job.ProjectID, map[string]any{"status": "queued"})
	// The workflow runs the job's own languages unless it is told to run fewer.
	var only []string
	if len(locales) < len(job.TargetLocales) {
		only = locales
	}
	if err := api.startTranslationJob(ctx, actor, job.ID, job.projectID(), "queue_unavailable", false, only); err != nil {
		return nil, err
	}
	return locales, nil
}

// remainingJobLocales returns the job's languages that have not finished: those whose latest
// outcome, in any of its runs, is not locale_completed.
func remainingJobLocales(ctx context.Context, tx pgx.Tx, job actionJob) ([]string, error) {
	rows, err := tx.Query(ctx, `
        select locale from (
            select distinct on (locale) locale, type
            from job_events
            where job_id = $1 and locale is not null and type in ('locale_completed', 'locale_failed')
            order by locale, created_at desc, id desc
        ) latest
        where type = 'locale_completed'`, job.ID)
	if err != nil {
		return nil, fmt.Errorf("list finished job languages: %w", err)
	}
	finished, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("read finished job languages: %w", err)
	}
	remaining := []string{}
	for _, locale := range job.TargetLocales {
		if !slices.Contains(finished, locale) {
			remaining = append(remaining, locale)
		}
	}
	if len(remaining) == 0 && len(job.TargetLocales) > 0 {
		return nil, projectFailure(http.StatusConflict, "job_languages_finished",
			"Every language of this job already finished. Retry the whole job to run them again")
	}
	return remaining, nil
}

// requeueJob checks a job can be retried and, with commit, queues it again. It returns the
// languages the retry covers.
func (api *projectAPI) requeueJob(ctx context.Context, actor projectActor, scope jobScope, remaining, commit bool) (actionJob, []string, error) {
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return actionJob{}, nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	job, err := lockActionJob(ctx, tx, scope)
	if err != nil {
		return actionJob{}, nil, err
	}
	if err := holdJobActionToGrants(ctx, tx, actor, job, false); err != nil {
		return actionJob{}, nil, err
	}
	if !actor.mayManageJob(job.CreatedBy) {
		return actionJob{}, nil, projectFailure(http.StatusForbidden, "forbidden", "Only managers or the job's creator can retry it")
	}
	retryable := job.Status == "queued" || job.Status == "failed" || (remaining && job.Partial)
	if job.External || job.Kind != "translation" || !retryable ||
		job.ProjectID == nil || job.DetailsType == nil {
		return actionJob{}, nil, jobActionUnavailable()
	}
	keepsResult := job.Partial
	if job.Status == "queued" {
		// Restarting a retry of the unfinished languages repeats that retry: the finished ones are
		// neither translated and charged again, nor lost if it fails.
		before, err := joblifecycle.ResultBeforeRetry(ctx, tx, job.ID)
		if err != nil {
			return actionJob{}, nil, err
		}
		if before != nil {
			keepsResult, remaining = true, true
		}
	}
	locales := job.TargetLocales
	event := map[string]any{}
	if remaining {
		if locales, err = remainingJobLocales(ctx, tx, job); err != nil {
			return actionJob{}, nil, err
		}
		event["targetLocales"] = locales
	}
	if keepsResult {
		// If the retry fails, the job goes back to the languages it had.
		event[joblifecycle.PreviousStatusKey] = "succeeded"
	}
	if !commit {
		return job, locales, nil
	}
	if _, err := updateJobsTracked(ctx, tx, actor.userID, `
            status = 'queued', workflow_run_id = null, last_error = null, outcome_payload = null,
            completed_at = null, updated_at = now(),
            failure_dismissed_at = null, failure_dismissed_by_user_id = null`,
		`j.id = $1 and j.organization_id = $2`, job.ID, actor.organizationID); err != nil {
		return actionJob{}, nil, err
	}
	if _, err := tx.Exec(ctx, `update translation_job_details set outcome_kind = null where job_id = $1`, job.ID); err != nil {
		return actionJob{}, nil, fmt.Errorf("clear translation outcome: %w", err)
	}
	if err := insertJobEventWithPayload(ctx, tx, actor, job.ID, "job_retried", event); err != nil {
		return actionJob{}, nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return actionJob{}, nil, fmt.Errorf("commit job retry: %w", err)
	}
	return job, locales, nil
}

// startTranslationJob asks the web app to start the workflow of a queued translation job that is
// already committed. When the web app says it did not start, the job is marked failed with
// errorCode. When the answer was lost the workflow may be running, so the job is left queued: it
// can be retried, and the workflow runs a job only once however often it is started. targetLocales
// limits the run to those languages; empty runs all of the job's.
func (api *projectAPI) startTranslationJob(ctx context.Context, actor projectActor, jobID, projectID, errorCode string, created bool, targetLocales []string) error {
	payload := map[string]any{"jobId": jobID, "projectId": projectID, "created": created}
	if len(targetLocales) > 0 {
		payload["targetLocales"] = targetLocales
	}
	_, _, err := callJobWorkflow(ctx, actor, "translation_job_start", payload)
	if err == nil {
		return nil
	}
	slog.WarnContext(ctx, "translation_job_start_failed",
		"organization_id", actor.organizationID, "job_id", jobID, "error", err)
	if !workflowNotStarted(err) {
		return nil
	}
	if err := api.failQueuedJob(ctx, actor, jobID, errorCode); err != nil {
		return err
	}
	return projectFailure(http.StatusServiceUnavailable, "job_queue_unavailable", "Job queue is unavailable")
}

// workflowQueueUnavailable is the web app's answer when it ran a start action and the workflow
// service refused the run.
const workflowQueueUnavailable = "workflow_queue_unavailable"

// workflowNotStarted reports whether err says a workflow definitely did not start.
func workflowNotStarted(err error) bool {
	var failure *projectError
	return workflowRejected(err) || (errors.As(err, &failure) && failure.code == workflowQueueUnavailable)
}

// failQueuedJob marks a job whose workflow did not start as failed. A job that moved on since is
// left alone. One that had succeeded before someone retried its unfinished languages is succeeded
// again, with the files it had.
func (api *projectAPI) failQueuedJob(ctx context.Context, actor projectActor, jobID, errorCode string) error {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), jobFollowUpTimeout)
	defer cancel()
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	const (
		message     = "translation job queue unavailable"
		stillQueued = `j.id = $1 and j.organization_id = $2 and j.status = 'queued' and j.workflow_run_id is null`
	)
	before, err := joblifecycle.ResultBeforeRetry(ctx, tx, jobID)
	if err != nil {
		return err
	}
	if before != nil {
		return restorePartialJob(ctx, tx, actor, jobID, stillQueued, before.Outcome(errorCode, message))
	}
	failed, err := updateJobsTracked(ctx, tx, "", `
            status = 'failed', last_error = '`+message+`', completed_at = now(), updated_at = now()`,
		stillQueued, jobID, actor.organizationID)
	if err != nil {
		return err
	}
	if len(failed) == 0 {
		return nil
	}
	if _, err := tx.Exec(ctx, `update translation_job_details set outcome_kind = 'error' where job_id = $1`, jobID); err != nil {
		return fmt.Errorf("mark translation outcome: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit failed job: %w", err)
	}
	api.publishJobActivity(ctx, actor, "job_failed", jobID, failed[0].Kind, failed[0].ProjectID,
		map[string]any{"status": "failed", "errorCode": errorCode})
	return nil
}

// restorePartialJob makes a job in the given state succeeded again with outcome, and commits.
func restorePartialJob(ctx context.Context, tx pgx.Tx, actor projectActor, jobID, where string, outcome map[string]any) error {
	encoded, err := json.Marshal(outcome)
	if err != nil {
		return fmt.Errorf("encode job outcome: %w", err)
	}
	restored, err := updateJobsTracked(ctx, tx, "", `
            status = 'succeeded', last_error = null, outcome_payload = $3::jsonb, completed_at = now(), updated_at = now()`,
		where, jobID, actor.organizationID, string(encoded))
	if err != nil {
		return err
	}
	if len(restored) == 0 {
		return nil
	}
	if _, err := tx.Exec(ctx, `update translation_job_details set outcome_kind = 'file_result' where job_id = $1`, jobID); err != nil {
		return fmt.Errorf("restore translation outcome: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit restored job: %w", err)
	}
	return nil
}

// nativeJobActionHandler runs one action on a job of a project, for Iris.
func (api *projectAPI) nativeJobActionHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canWriteJobs() {
		return nil, 0, projectForbidden()
	}
	projectID, err := api.accessibleWorkflowProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	jobID, ok := jobIDParam(r.PathValue("jobId"))
	if !ok {
		return nil, 0, projectJobNotFound()
	}
	var body struct {
		Action                 string          `json:"action"`
		AssigneeUserID         json.RawMessage `json:"assigneeUserId"`
		DueAt                  json.RawMessage `json:"dueAt"`
		AcknowledgeOpenQueries bool            `json:"acknowledgeOpenQueries"`
		// CompleteWithUntranslated is a reviewer's or manager's Mark done of a task with
		// untranslated strings.
		CompleteWithUntranslated bool `json:"completeWithUntranslated"`
		Cascade                  bool `json:"cascade"`
		// Title and Description are an edit's. A null description takes it away.
		Title       json.RawMessage `json:"title"`
		Description json.RawMessage `json:"description"`
		// Scope is a retry's: "remaining" retries only the languages that did not finish.
		Scope string `json:"scope"`
	}
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	scope := projectJobScope(actor, projectID, jobID)
	result := map[string]any{"id": jobID, "action": body.Action}
	switch body.Action {
	case "cancel":
		later, err := api.cancelJob(ctx, actor, scope, body.Cascade)
		if err != nil {
			return nil, 0, err
		}
		result["cancelledLaterJobIds"] = later
	case "mark_done":
		err = api.markJobDone(ctx, actor, scope, markDoneOptions{
			acknowledgeOpenQueries:   body.AcknowledgeOpenQueries,
			completeWithUntranslated: body.CompleteWithUntranslated,
		})
	case "reopen":
		var waiting []string
		if waiting, err = api.reopenJob(ctx, actor, scope); err == nil {
			result["requeuedLaterJobIds"] = waiting
		}
	case "mark_failed":
		err = api.markJobFailed(ctx, actor, scope)
	case "retry":
		var remaining bool
		if remaining, err = parseRetryScope(body.Scope); err == nil {
			var locales []string
			if locales, err = api.retryJob(ctx, actor, scope, remaining); err == nil {
				result["retriedLocales"] = locales
			}
		}
	case "assign", "due":
		err = api.changeProjectJob(ctx, actor, scope, body.Action, body.AssigneeUserID, body.DueAt)
	case "edit":
		err = api.editProjectJob(ctx, actor, scope, body.Title, body.Description)
	case "claim", "release":
		if err = api.requireManagedProjectJob(ctx, actor, scope, false); err == nil {
			if body.Action == "claim" {
				_, _, err = api.orgJobClaimHandler(r, actor)
			} else {
				_, _, err = api.orgJobReleaseHandler(r, actor)
			}
		}
	default:
		return nil, 0, projectFailure(http.StatusBadRequest, "invalid_request_body", "Unknown job action")
	}
	if err != nil {
		return nil, 0, err
	}
	return result, http.StatusOK, nil
}

// requireManagedProjectJob checks a job is in the scope and the actor's grants let them change
// it and, with management, that they are a manager or the job's creator.
func (api *projectAPI) requireManagedProjectJob(ctx context.Context, actor projectActor, scope jobScope, management bool) error {
	var projectID, createdBy *string
	err := api.pool.QueryRow(ctx, `select j.project_id, j.created_by_user_id::text from jobs j where `+scope.where,
		scope.args...).Scan(&projectID, &createdBy)
	if errors.Is(err, pgx.ErrNoRows) {
		return projectJobNotFound()
	}
	if err != nil {
		return fmt.Errorf("read job: %w", err)
	}
	if err := holdJobActionToGrants(ctx, api.pool, actor, actionJob{ProjectID: projectID}, false); err != nil {
		return err
	}
	if management && !actor.mayManageJob(createdBy) {
		return projectFailure(http.StatusForbidden, "forbidden", "Only managers or the job's creator can change it")
	}
	return nil
}

// changeProjectJob gives a job to someone, takes it off its owner, or changes its due date.
func (api *projectAPI) changeProjectJob(ctx context.Context, actor projectActor, scope jobScope, action string, assignee, due json.RawMessage) error {
	invalid := func(message string) error {
		return projectFailure(http.StatusBadRequest, "invalid_request_body", message)
	}
	if err := api.requireManagedProjectJob(ctx, actor, scope, true); err != nil {
		return err
	}
	changes := bulkJobChanges{}
	if len(assignee) > 0 {
		var userID *string
		if err := json.Unmarshal(assignee, &userID); err != nil {
			return invalid("Invalid assignee")
		}
		changes.ownerSet = true
		if userID != nil {
			workosID, err := api.workosUserID(ctx, actor.organizationID, *userID)
			if err != nil {
				return err
			}
			changes.ownerWorkosUserID = &workosID
		}
	}
	if action == "due" {
		var value *string
		if len(due) == 0 || json.Unmarshal(due, &value) != nil {
			return invalid("Invalid due date")
		}
		changes.dueAtSet = true
		if value != nil {
			parsed, ok := parseJobDueAt(*value)
			if !ok {
				return invalid("Invalid due date")
			}
			changes.dueAt = &parsed
		}
	}
	if len(changes.changedFields()) == 0 {
		return invalid("Nothing to change")
	}
	jobID, _ := scope.args[len(scope.args)-1].(string)
	return api.saveJobChanges(ctx, actor, jobID, changes)
}

// editProjectJob changes what a job is called and what it says.
func (api *projectAPI) editProjectJob(ctx context.Context, actor projectActor, scope jobScope, title, description json.RawMessage) error {
	invalid := func(message string) error {
		return projectFailure(http.StatusBadRequest, "invalid_request_body", message)
	}
	if err := api.requireManagedProjectJob(ctx, actor, scope, true); err != nil {
		return err
	}
	changes := bulkJobChanges{}
	if len(title) > 0 {
		var value string
		if json.Unmarshal(title, &value) != nil {
			return invalid("Invalid title")
		}
		value = strings.TrimSpace(value)
		if value == "" || utf16Length(value) > jobTitleMax {
			return invalid("Title must be between 1 and 256 characters")
		}
		changes.title = &value
	}
	if len(description) > 0 {
		var value string
		if json.Unmarshal(description, &value) != nil {
			return invalid("Invalid description")
		}
		value = strings.TrimSpace(value)
		if utf16Length(value) > jobDescriptionMax {
			return invalid("Description must be 20,000 characters or fewer")
		}
		changes.description = &value
	}
	if len(changes.changedFields()) == 0 {
		return invalid("Nothing to change")
	}
	jobID, _ := scope.args[len(scope.args)-1].(string)
	return api.saveJobChanges(ctx, actor, jobID, changes)
}

// saveJobChanges updates one job and lists the change in the activity log.
func (api *projectAPI) saveJobChanges(ctx context.Context, actor projectActor, jobID string, changes bulkJobChanges) error {
	updated, err := api.updateNativeJob(ctx, actor, jobID, changes)
	var failure jobUpdateFailure
	if errors.As(err, &failure) {
		if failure.code == "job_not_found" {
			return projectJobNotFound()
		}
		return projectFailure(http.StatusBadRequest, failure.code, "Could not update the job")
	}
	if err != nil {
		return err
	}
	api.publishJobActivity(ctx, actor, "job_updated", updated.ID, updated.Kind, updated.ProjectID,
		map[string]any{"changedFields": changes.changedFields()})
	return nil
}

// workosUserID is a workspace member's WorkOS id, from their local user id.
func (api *projectAPI) workosUserID(ctx context.Context, organizationID, userID string) (string, error) {
	var workosID string
	err := api.pool.QueryRow(ctx, `select u.workos_user_id from users u
        join organization_memberships m on m.user_id = u.id and m.organization_id = $1
        where u.id::text = $2`, organizationID, strings.TrimSpace(userID)).Scan(&workosID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", projectFailure(http.StatusBadRequest, "owner_not_found", "Assigned owner must be an organization member")
	}
	if err != nil {
		return "", fmt.Errorf("read job owner: %w", err)
	}
	return workosID, nil
}

// parseJobDueAt reads a due date: a date with a time, or a plain date, which is midnight UTC.
func parseJobDueAt(value string) (time.Time, bool) {
	value = strings.TrimSpace(value)
	for _, layout := range []string{time.RFC3339Nano, time.DateOnly} {
		if parsed, err := time.Parse(layout, value); err == nil {
			return parsed, true
		}
	}
	return time.Time{}, false
}
