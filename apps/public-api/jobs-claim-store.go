package main

import (
	"context"
	"errors"
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/taskaudience"
	"github.com/jackc/pgx/v5"
)

// Claim and release of a task given to several people and teams, for scripts acting as the key's
// owner. The same rules as claimTask and releaseTask in the web app's task-audience.ts
// (docs/adr/2026-12-05-task-audiences-design.md).

var (
	errTaskAlreadyClaimed = errors.New("someone else claimed this task")
	errNotInTaskAudience  = errors.New("not one of the people this task was given to")
)

// claimJob gives an unclaimed task to the key's owner. One update checks the task is still
// unclaimed and the owner still eligible, so of two claims at once one wins. A waiting task can
// be claimed before it opens. Project access is not needed: the audience is the grant.
func (s *postgresStore) claimJob(ctx context.Context, actor principal, jobID string) (job, error) {
	var claimed job
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		var projectID *string
		var kind, status string
		err := tx.QueryRow(ctx, `UPDATE jobs j SET version = j.version + 1, owner_user_id = $2::uuid, assignee_type = 'user', updated_at = now()
			WHERE j.id = $3 AND `+taskaudience.AvailableTaskSQL(1, 2)+`
			RETURNING j.project_id, j.kind::text, j.status::text`,
			actor.OrganizationID, actor.UserID, jobID).Scan(&projectID, &kind, &status)
		if errors.Is(err, pgx.ErrNoRows) {
			return explainUnclaimableJob(ctx, tx, actor, jobID)
		}
		if err != nil {
			return fmt.Errorf("claim task: %w", err)
		}
		if _, err := tx.Exec(ctx, taskaudience.AcceptTaskSQL, jobID, actor.UserID); err != nil {
			return fmt.Errorf("accept claimed task: %w", err)
		}
		if err := insertTaskOwnerChange(ctx, tx, actor, jobID, projectID, kind, status, "user"); err != nil {
			return err
		}
		claimed, err = loadOwnTask(ctx, tx, actor, jobID)
		if err != nil {
			return err
		}
		return insertActivity(ctx, tx, actor, activityEvent{
			EventType: "job_claimed", TargetID: jobID, TargetKind: "job",
			Payload: taskClaimActivityPayload(jobID, kind, projectID, claimed.Step),
		})
	})
	return claimed, err
}

// releaseJob gives a task the key's owner holds back to the people it was given to. The web app's
// job change pump then tells them it is available again, or gives an `auto` task to someone else,
// leaving out everyone who has given it back.
func (s *postgresStore) releaseJob(ctx context.Context, actor principal, jobID string) (job, error) {
	var released job
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		var projectID *string
		var kind, status string
		err := tx.QueryRow(ctx, `UPDATE jobs j SET version = j.version + 1, owner_user_id = NULL, assignee_type = NULL, updated_at = now()
			WHERE j.organization_id = $1 AND j.id = $3 AND j.owner_user_id = $2::uuid
				AND j.assignment_mode IN ('claim', 'auto') AND `+taskaudience.TaskSQL()+`
			RETURNING j.project_id, j.kind::text, j.status::text`,
			actor.OrganizationID, actor.UserID, jobID).Scan(&projectID, &kind, &status)
		if errors.Is(err, pgx.ErrNoRows) {
			var owned bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM jobs
				WHERE organization_id = $1 AND id = $3 AND owner_user_id = $2::uuid)`,
				actor.OrganizationID, actor.UserID, jobID).Scan(&owned); err != nil {
				return fmt.Errorf("explain release: %w", err)
			}
			if owned {
				return errJobActionUnavailable
			}
			return errJobNotFound
		}
		if err != nil {
			return fmt.Errorf("release task: %w", err)
		}
		if _, err := tx.Exec(ctx, taskaudience.ForgetAnswerSQL, jobID, actor.UserID); err != nil {
			return fmt.Errorf("forget task answer: %w", err)
		}
		if err := insertTaskOwnerChange(ctx, tx, actor, jobID, projectID, kind, status, ""); err != nil {
			return err
		}
		released, err = loadOwnTask(ctx, tx, actor, jobID)
		if err != nil {
			return err
		}
		return insertActivity(ctx, tx, actor, activityEvent{
			EventType: "job_released", TargetID: jobID, TargetKind: "job",
			Payload: taskClaimActivityPayload(jobID, kind, projectID, released.Step),
		})
	})
	return released, err
}

// explainUnclaimableJob says why a claim found no row, as explainUnavailableTask does.
func explainUnclaimableJob(ctx context.Context, tx pgx.Tx, actor principal, jobID string) error {
	var owned, claimable bool
	err := tx.QueryRow(ctx, `SELECT j.owner_user_id IS NOT NULL, (`+taskaudience.TaskSQL()+` AND j.assignment_mode = 'claim')
		FROM jobs j WHERE j.organization_id = $1 AND j.id = $2`,
		actor.OrganizationID, jobID).Scan(&owned, &claimable)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return errJobNotFound
	case err != nil:
		return fmt.Errorf("explain claim: %w", err)
	case !claimable:
		return errJobActionUnavailable
	case owned:
		return errTaskAlreadyClaimed
	default:
		return errNotInTaskAudience
	}
}

// insertTaskOwnerChange records the owner change in the job change outbox with who made it, as
// the web app's updateJobs does: the pump reads it to tell people and to leave out whoever gave
// the task back.
func insertTaskOwnerChange(ctx context.Context, tx pgx.Tx, actor principal, jobID string, projectID *string, kind, status, assigneeType string) error {
	var assignee *string
	if assigneeType != "" {
		assignee = &assigneeType
	}
	if _, err := tx.Exec(ctx, `INSERT INTO job_change_events
			(organization_id, job_id, project_id, kind, type, from_status, to_status, assignee_type, actor_user_id)
		VALUES ($1, $2, $3, $4::job_kind, 'job.assignee_changed', $5::job_status, $5::job_status, $6::job_assignee_type, $7::uuid)`,
		actor.OrganizationID, jobID, projectID, kind, status, assignee, actor.UserID); err != nil {
		return fmt.Errorf("record job change event: %w", err)
	}
	return nil
}

// loadOwnTask reads a task the key's owner just claimed or gave back. Claiming is what gives them
// the task, so the project access check of loadJob does not apply.
func loadOwnTask(ctx context.Context, tx pgx.Tx, actor principal, jobID string) (job, error) {
	item, err := scanJob(tx.QueryRow(ctx, `SELECT `+jobColumns+jobFrom+`
		WHERE j.organization_id = $1 AND j.id = $2`, actor.OrganizationID, jobID))
	if err != nil {
		return job{}, fmt.Errorf("load task: %w", err)
	}
	return item, nil
}

// taskClaimActivityPayload is the job_claimed and job_released payload, as the web app's
// enqueueTaskClaimActivity writes it. The step is stored as the web app names it (edit for
// post-edit).
func taskClaimActivityPayload(jobID, kind string, projectID, step *string) map[string]any {
	payload := map[string]any{"jobId": jobID, "kind": kind}
	if projectID != nil {
		payload["projectId"] = *projectID
	}
	if step != nil {
		stored := *step
		if stored == "post_edit" {
			stored = "edit"
		}
		payload["taskStep"] = stored
	}
	return payload
}
