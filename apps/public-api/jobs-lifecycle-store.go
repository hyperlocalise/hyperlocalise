package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"

	"github.com/hyperlocalise/hyperlocalise/internal/activitylog"
	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/jackc/pgx/v5"
)

var (
	errJobActionUnavailable = errors.New("job action is not available")
	errNotTaskAssignee      = errors.New("job is assigned to someone else")
	// errJobManagementForbidden: only an admin, a localization manager, or the job's creator may
	// reassign, re-date, retitle or cancel a job, as job-management-access.ts in the web app.
	errJobManagementForbidden = errors.New("job is managed by its creator or a manager")
)

// canManageAnyJob reports whether the actor's role may manage every job in the workspace, as
// canManageAnyJob in the web app's job-management-access.ts.
func canManageAnyJob(actor principal) bool {
	return authz.HasCapability(actor.Role, "integrations:write")
}

// mayManageJob reports whether the actor may reassign, re-date, retitle or cancel a job created
// by createdByUserID.
func mayManageJob(actor principal, createdByUserID *string) bool {
	return canManageAnyJob(actor) || (createdByUserID != nil && *createdByUserID == actor.UserID)
}

// cancellableJobStatuses is the web app's CANCELLABLE_JOB_STATUSES.
var cancellableJobStatuses = []string{"queued", "running", "waiting_for_review"}

// openTaskStatuses is the web app's OPEN_TASK_STATUSES: a task in another status no longer holds
// its unfinished strings in Reports.
var openTaskStatuses = cancellableJobStatuses

// jobTransition is one lifecycle action: the status it moves a job to and what it records.
type jobTransition struct {
	ToStatus string
	// Outcome is the job's outcome payload after the action.
	Outcome map[string]string
	// ClearWorkflowRun detaches the job's workflow run, so a stale run cannot write to it.
	ClearWorkflowRun bool
	// JobEvent is the job_events type the action records.
	JobEvent string
	// Activity is the activity-log event type, when the action records one.
	Activity string
	// RequiresJobManagement limits the action to an admin, a localization manager, or the job's
	// creator (mayManageJob).
	RequiresJobManagement bool
	// allowed reports whether a locked job can take the action.
	allowed func(lockedJob) bool
	// Cascade, with a cancel, also cancels every unfinished job that comes after this one, in the
	// same transaction, so none of them opens (the web app's cancelNativeJob with cascade).
	Cascade bool
}

// lockedJob is the state of a job a lifecycle action checks under its row lock.
type lockedJob struct {
	ProjectID    *string
	Kind         string
	Status       string
	OwnerUserID  *string
	AssigneeType *string
	External     bool
	CreatedBy    *string
	// WorkflowTaskStep is the step saved in the job's input metadata, or "".
	WorkflowTaskStep string
}

// taskStep follows the web app's personTaskStep: the step of a task for people (translate,
// edit for post-edit, or proofread), or "" for any other job. Post-edit and proofread tasks are
// both stored as proofread jobs, so job activity names the step to tell them apart.
func (j lockedJob) taskStep() string {
	if j.AssigneeType != nil && *j.AssigneeType == "agent" {
		return ""
	}
	switch {
	case j.Kind == "proofread" && j.WorkflowTaskStep == "edit":
		return "edit"
	case j.Kind == "proofread":
		return "proofread"
	case j.Kind == "translation" && j.WorkflowTaskStep == "translate":
		return "translate"
	}
	return ""
}

// completeJobTransition follows the web app's markTaskDone: only an open translate, post-edit or
// proofread task for people can be completed. Post-edit and proofread tasks are stored as
// proofread jobs; a translate task is a translation job with its step in the metadata, and no AI
// translation job ever waits for review.
var completeJobTransition = jobTransition{
	ToStatus: "succeeded",
	// No message: lists show an outcome message as a failure reason.
	Outcome:  map[string]string{"code": "marked_done_by_user"},
	JobEvent: "job_marked_done",
	Activity: "job_completed",
	allowed: func(j lockedJob) bool {
		return j.Status == "waiting_for_review" && j.taskStep() != ""
	},
}

// cancelJobTransition follows the web app's cancelNativeJob: queued, running, and
// waiting-for-review jobs can be cancelled.
var cancelJobTransition = jobTransition{
	ToStatus:         "cancelled",
	Outcome:          map[string]string{"code": "cancelled_by_user", "message": "Cancelled by user"},
	ClearWorkflowRun: true,
	JobEvent:         "job_cancelled",
	Activity:         "job_cancelled",

	RequiresJobManagement: true,
	allowed: func(j lockedJob) bool {
		return member(j.Status, cancellableJobStatuses...)
	},
}

// cancelJobWithLaterTransition is a cancel that also cancels the jobs after the job.
var cancelJobWithLaterTransition = func() jobTransition {
	t := cancelJobTransition
	t.Cascade = true
	return t
}()

// maxCascadeDepth and maxCascadeJobs bound a cascade, as MAX_CASCADE_DEPTH and MAX_CASCADE_JOBS in
// the web app's cancel-native-job.ts.
const (
	maxCascadeDepth = 50
	maxCascadeJobs  = 500
)

// completeJob marks an open task for people done. Reviewers and managers complete any task;
// anyone else only a task they own, as Mark done in the app.
func (s *postgresStore) completeJob(ctx context.Context, actor principal, jobID string) (job, error) {
	mayFinishAnyTask := actor.Role == "admin" || actor.Role == "localization_manager" || actor.Role == "reviewer"
	return s.transitionJob(ctx, actor, jobID, completeJobTransition, mayFinishAnyTask)
}

// cancelJob cancels a job that is still open, as Cancel in the app. A task that comes after it
// keeps waiting: only a job marked done opens the next.
func (s *postgresStore) cancelJob(ctx context.Context, actor principal, jobID string) (job, error) {
	return s.transitionJob(ctx, actor, jobID, cancelJobTransition, true)
}

// cancelJobWithLater cancels a job that is still open and every unfinished job that comes after
// it, as Cancel this and later steps in the app.
func (s *postgresStore) cancelJobWithLater(ctx context.Context, actor principal, jobID string) (job, error) {
	return s.transitionJob(ctx, actor, jobID, cancelJobWithLaterTransition, true)
}

func (s *postgresStore) transitionJob(ctx context.Context, actor principal, jobID string, t jobTransition, mayActOnAnyJob bool) (job, error) {
	var updated job
	var later []string
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		var locked lockedJob
		err := tx.QueryRow(ctx, `SELECT j.project_id, j.kind::text, j.status::text, j.owner_user_id::text,
				j.assignee_type::text, x.job_id IS NOT NULL,
				COALESCE(j.input_payload->'metadata'->>'workflowTaskStep', ''), j.created_by_user_id::text
			FROM jobs j
			LEFT JOIN external_job_details x ON x.job_id = j.id
			WHERE `+jobAccessPredicate(actor)+` AND j.id = $3
			FOR UPDATE OF j`, actor.OrganizationID, actor.UserID, jobID).Scan(&locked.ProjectID, &locked.Kind,
			&locked.Status, &locked.OwnerUserID, &locked.AssigneeType, &locked.External, &locked.WorkflowTaskStep, &locked.CreatedBy)
		if errors.Is(err, pgx.ErrNoRows) {
			return errJobNotFound
		}
		if err != nil {
			return fmt.Errorf("lock job: %w", err)
		}
		// As the web app does, someone who may not manage or act on the job hears so before
		// hearing that it cannot take the action.
		if t.RequiresJobManagement && !mayManageJob(actor, locked.CreatedBy) {
			return errJobManagementForbidden
		}
		if !mayActOnAnyJob && (locked.OwnerUserID == nil || *locked.OwnerUserID != actor.UserID) {
			return errNotTaskAssignee
		}
		if locked.External || !t.allowed(locked) {
			return errJobActionUnavailable
		}

		outcome, err := json.Marshal(t.Outcome)
		if err != nil {
			return fmt.Errorf("marshal job outcome: %w", err)
		}
		workflowRun := ""
		if t.ClearWorkflowRun {
			workflowRun = ", workflow_run_id = NULL"
		}
		if _, err := tx.Exec(ctx, `UPDATE jobs
			SET status = $3::job_status, last_error = NULL, outcome_payload = $4::jsonb,
				completed_at = now(), updated_at = now()`+workflowRun+`
			WHERE organization_id = $1 AND id = $2`,
			actor.OrganizationID, jobID, t.ToStatus, outcome); err != nil {
			return fmt.Errorf("update job status: %w", err)
		}
		// The job change outbox, as the web app's updateJobs records it, so outbound webhooks and
		// Job changed workflows hear about the new status.
		if err := insertJobChangeEvent(ctx, tx, "job.status_changed", actor.OrganizationID, jobID, locked.ProjectID,
			locked.Kind, locked.Status, t.ToStatus, locked.AssigneeType, actor.UserID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO job_events (job_id, organization_id, actor_user_id, type, payload)
			VALUES ($1, $2, $3, $4, '{}'::jsonb)`, jobID, actor.OrganizationID, actor.UserID, t.JobEvent); err != nil {
			return fmt.Errorf("record job event: %w", err)
		}
		if t.Activity != "" {
			payload := map[string]any{"jobId": jobID, "kind": locked.Kind, "status": t.ToStatus}
			if locked.ProjectID != nil {
				payload["projectId"] = *locked.ProjectID
			}
			if step := locked.taskStep(); step != "" {
				payload["taskStep"] = step
			}
			if err := insertActivity(ctx, tx, actor, activityEvent{
				EventType: t.Activity, TargetID: jobID, TargetKind: "job", Payload: payload,
			}); err != nil {
				return err
			}
		}
		if t.Cascade {
			if later, err = cancelLaterJobs(ctx, tx, actor, jobID); err != nil {
				return err
			}
		}
		updated, err = loadJob(ctx, tx, actor, jobID)
		return err
	})
	if err != nil {
		return job{}, err
	}
	// Reports never fail the action, as the web app's captureJobStatus never throws.
	for _, id := range append([]string{jobID}, later...) {
		if err := captureJobStatus(ctx, s.pool, actor.OrganizationID, id, t.ToStatus); err != nil {
			slog.Warn("reporting job status capture failed", "jobId", id, "error", err)
		}
	}
	return updated, nil
}

// cancelLaterJobs cancels the unfinished native jobs that come after a job, following
// after_job_id forward, and records each one as a cancel does. It returns their ids.
func cancelLaterJobs(ctx context.Context, tx pgx.Tx, actor principal, jobID string) ([]string, error) {
	outcome, err := json.Marshal(map[string]string{
		"code": "cancelled_with_earlier_step", "message": "Cancelled with a task it came after",
	})
	if err != nil {
		return nil, fmt.Errorf("marshal job outcome: %w", err)
	}
	rows, err := tx.Query(ctx, `WITH RECURSIVE later(id, depth) AS (
			SELECT j.id, 1 FROM jobs j WHERE j.after_job_id = $2 AND j.organization_id = $1
			UNION
			SELECT j.id, l.depth + 1 FROM jobs j JOIN later l ON j.after_job_id = l.id
			WHERE l.depth < $4),
		picked AS (
			SELECT j.id, j.status::text AS previous FROM jobs j
			WHERE j.id IN (SELECT DISTINCT id FROM later LIMIT $5) AND j.organization_id = $1
				AND j.status = ANY($6::job_status[])
				AND NOT EXISTS (SELECT 1 FROM external_job_details x WHERE x.job_id = j.id)
			FOR UPDATE OF j)
		UPDATE jobs j SET status = 'cancelled', last_error = NULL, outcome_payload = $3::jsonb,
			completed_at = now(), updated_at = now(), workflow_run_id = NULL
		FROM picked p WHERE j.id = p.id
		RETURNING j.id, j.project_id, j.kind::text, p.previous, j.assignee_type::text,
			COALESCE(j.input_payload->'metadata'->>'workflowTaskStep', '')`,
		actor.OrganizationID, jobID, outcome, maxCascadeDepth, maxCascadeJobs, cancellableJobStatuses)
	if err != nil {
		return nil, fmt.Errorf("cancel later jobs: %w", err)
	}
	type cancelled struct {
		id, kind, previous, step string
		projectID, assigneeType  *string
	}
	var jobs []cancelled
	for rows.Next() {
		var c cancelled
		if err := rows.Scan(&c.id, &c.projectID, &c.kind, &c.previous, &c.assigneeType, &c.step); err != nil {
			rows.Close()
			return nil, fmt.Errorf("read cancelled later job: %w", err)
		}
		jobs = append(jobs, c)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read cancelled later jobs: %w", err)
	}
	ids := make([]string, 0, len(jobs))
	for _, c := range jobs {
		if err := insertJobChangeEvent(ctx, tx, "job.status_changed", actor.OrganizationID, c.id, c.projectID,
			c.kind, c.previous, "cancelled", c.assigneeType, actor.UserID); err != nil {
			return nil, err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO job_events (job_id, organization_id, actor_user_id, type, payload)
			VALUES ($1, $2, $3, 'job_cancelled', '{}'::jsonb)`, c.id, actor.OrganizationID, actor.UserID); err != nil {
			return nil, fmt.Errorf("record job event: %w", err)
		}
		payload := map[string]any{"jobId": c.id, "kind": c.kind, "status": "cancelled"}
		if c.projectID != nil {
			payload["projectId"] = *c.projectID
		}
		if step := (lockedJob{Kind: c.kind, WorkflowTaskStep: c.step}).taskStep(); step != "" {
			payload["taskStep"] = step
		}
		if err := insertActivity(ctx, tx, actor, activityEvent{
			EventType: "job_cancelled", TargetID: c.id, TargetKind: "job", Payload: payload,
		}); err != nil {
			return nil, err
		}
		ids = append(ids, c.id)
	}
	return ids, nil
}

// captureJobStatus ports the web app's captureJobStatus: Reports starts for the workspace, a
// succeeded task charges its fixed fee, and a task that is no longer open has its strings'
// days worked out again, so Progress leaves out what it holds no more.
func captureJobStatus(ctx context.Context, db activitylog.Executor, organizationID, jobID, status string) error {
	if _, err := db.Exec(ctx, `INSERT INTO reporting_workspaces (organization_id, started_at)
		SELECT $1::uuid, coalesce(least(
			(SELECT min(created_at) FROM reporting_analyses WHERE organization_id = $1::uuid),
			(SELECT min(created_at) FROM reporting_activity WHERE organization_id = $1::uuid),
			(SELECT min(created_at) FROM reporting_costs WHERE organization_id = $1::uuid)
		), now())
		ON CONFLICT (organization_id) DO NOTHING`, organizationID); err != nil {
		return fmt.Errorf("start reporting: %w", err)
	}
	if status == "succeeded" {
		// Fixed task fees are recognized once, at job success.
		if _, err := db.Exec(ctx, `INSERT INTO reporting_costs
				(organization_id, project_id, job_id, operation_key, kind, step, amount_usd, basis, created_at)
			SELECT r.organization_id, j.project_id, j.id, 'task-override:' || r.id, 'human', r.step, r.override_usd,
				'manual', coalesce(j.completed_at, now())
			FROM reporting_task_rates r JOIN jobs j ON j.id = r.job_id
			WHERE j.id = $1 AND j.status = 'succeeded' AND r.override_usd IS NOT NULL
			ON CONFLICT (organization_id, operation_key) DO NOTHING`, jobID); err != nil {
			return fmt.Errorf("capture task overrides: %w", err)
		}
	}
	if member(status, openTaskStatuses...) {
		return nil
	}
	// The task's strings, and the same strings in other tasks: a project counts a string on its
	// earliest current analysis, which may be another task's. Rows are marked in a stable order,
	// so two writes marking the same days lock the queue rows in the same order.
	if _, err := db.Exec(ctx, `INSERT INTO reporting_summary_queue (organization_id, project_id, day)
		SELECT DISTINCT $1::uuid, s.project_id, (s.created_at AT TIME ZONE 'UTC')::date
		FROM reporting_analyses a
		JOIN reporting_analyses s ON s.organization_id = a.organization_id
			AND s.segment_id = a.segment_id AND s.target_locale = a.target_locale
			AND s.step = a.step AND s.source_revision = a.source_revision AND s.is_current
		WHERE a.organization_id = $1::uuid AND a.job_id = $2 AND a.is_current AND s.project_id IS NOT NULL
		ORDER BY 2, 3
		ON CONFLICT (organization_id, project_id, day)
		DO UPDATE SET generation = reporting_summary_queue.generation + 1, marked_at = now()`,
		organizationID, jobID); err != nil {
		return fmt.Errorf("mark task days: %w", err)
	}
	return nil
}
