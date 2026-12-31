package main

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/stretchr/testify/require"
)

type fakeJobLifecycleStore struct {
	lifecycleErr    error
	lifecycleAction string
	lifecycleJobID  string
}

func (s *fakeJobLifecycleStore) completeJob(_ context.Context, _ principal, jobID string) (job, error) {
	s.lifecycleAction, s.lifecycleJobID = "complete", jobID
	return job{ID: jobID, Kind: "proofread", Status: "succeeded"}, s.lifecycleErr
}

func (s *fakeJobLifecycleStore) cancelJob(_ context.Context, _ principal, jobID string) (job, error) {
	s.lifecycleAction, s.lifecycleJobID = "cancel", jobID
	return job{ID: jobID, Kind: "translation", Status: "cancelled"}, s.lifecycleErr
}

func (s *fakeJobLifecycleStore) cancelJobWithLater(_ context.Context, _ principal, jobID string) (job, error) {
	s.lifecycleAction, s.lifecycleJobID = "cancel_with_later", jobID
	return job{ID: jobID, Kind: "translation", Status: "cancelled"}, s.lifecycleErr
}

func (s *fakeJobLifecycleStore) claimJob(_ context.Context, _ principal, jobID string) (job, error) {
	s.lifecycleAction, s.lifecycleJobID = "claim", jobID
	return job{ID: jobID, Kind: "proofread", Status: "waiting_for_review", Claimed: true}, s.lifecycleErr
}

func (s *fakeJobLifecycleStore) releaseJob(_ context.Context, _ principal, jobID string) (job, error) {
	s.lifecycleAction, s.lifecycleJobID = "release", jobID
	return job{ID: jobID, Kind: "proofread", Status: "waiting_for_review"}, s.lifecycleErr
}

func TestJobLifecycleRoutes(t *testing.T) {
	for _, action := range []string{"complete", "cancel", "claim", "release"} {
		t.Run(action+" returns the job", func(t *testing.T) {
			store := &fakeResourceStore{}
			w := sendResource(t, resourcePrincipal(jobWriteScopes...), store, http.MethodPost, "/v1/jobs/job_1/"+action, "")
			require.Equal(t, http.StatusOK, w.Code, w.Body.String())
			require.Equal(t, action, store.lifecycleAction)
			require.Equal(t, "job_1", store.lifecycleJobID)
			require.Contains(t, w.Body.String(), `"job":{"id":"job_1"`)
		})
	}

	t.Run("requires jobs:write", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(jobReadScopes...), store, http.MethodPost, "/v1/jobs/job_1/cancel", "")
		require.Equal(t, http.StatusForbidden, w.Code)
		require.Empty(t, store.lifecycleAction)
	})

	t.Run("rejects other methods", func(t *testing.T) {
		w := sendResource(t, resourcePrincipal(jobWriteScopes...), &fakeResourceStore{}, http.MethodGet, "/v1/jobs/job_1/complete", "")
		require.Equal(t, http.StatusMethodNotAllowed, w.Code)
		require.Equal(t, "POST", w.Header().Get("Allow"))
	})

	t.Run("no store", func(t *testing.T) {
		w := sendResource(t, resourcePrincipal(jobWriteScopes...), nil, http.MethodPost, "/v1/jobs/job_1/complete", "")
		require.Equal(t, http.StatusServiceUnavailable, w.Code)
	})

	for _, tc := range []struct {
		err    error
		status int
		code   string
	}{
		{errJobNotFound, http.StatusNotFound, "job_not_found"},
		{errJobActionUnavailable, http.StatusConflict, "job_action_unavailable"},
		{errNotTaskAssignee, http.StatusForbidden, "not_task_assignee"},
		{errJobManagementForbidden, http.StatusForbidden, "job_management_forbidden"},
		{errTaskAlreadyClaimed, http.StatusConflict, "task_already_claimed"},
		{errNotInTaskAudience, http.StatusForbidden, "not_in_task_audience"},
	} {
		t.Run("maps "+tc.code, func(t *testing.T) {
			store := &fakeResourceStore{}
			store.lifecycleErr = tc.err
			w := sendResource(t, resourcePrincipal(jobWriteScopes...), store, http.MethodPost, "/v1/jobs/job_1/complete", "")
			require.Equal(t, tc.status, w.Code)
			require.Contains(t, w.Body.String(), `"error":"`+tc.code+`"`)
		})
	}

	t.Run("open must-fix findings stop completion", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.lifecycleErr = mustFixFindingsError{Count: 3}
		w := sendResource(t, resourcePrincipal(jobWriteScopes...), store, http.MethodPost, "/v1/jobs/job_1/complete", "")
		require.Equal(t, http.StatusConflict, w.Code)
		require.JSONEq(t, `{"error":"qa_must_fix_findings",
			"message":"Fix the open must-fix QA findings before completing this job","details":{"count":3}}`, w.Body.String())
	})
}

func TestJobLifecycleDatabase(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	insertJob := func(t *testing.T, kind, status, metadata string, owner *string) string {
		id := "job_" + uuid.NewString()
		f.exec(t, `INSERT INTO jobs (id, organization_id, project_id, kind, status, input_payload, owner_user_id, assignee_type)
			VALUES ($1, $2, $3, $4::job_kind, $5::job_status, $6::jsonb, $7, CASE WHEN $7::uuid IS NULL THEN NULL ELSE 'user'::job_assignee_type END)`,
			id, f.actor.OrganizationID, f.project, kind, status, `{"metadata":`+metadata+`}`, owner)
		return id
	}
	statusOf := func(t *testing.T, jobID string) (status string, outcome map[string]any, completed bool) {
		var raw []byte
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT status::text, outcome_payload, completed_at IS NOT NULL FROM jobs WHERE id = $1`, jobID).
			Scan(&status, &raw, &completed))
		require.NoError(t, json.Unmarshal(raw, &outcome))
		return status, outcome, completed
	}
	changeEvents := func(t *testing.T, jobID string) [][2]string {
		rows, err := f.pool.Query(ctx, `SELECT from_status::text, to_status::text FROM job_change_events
			WHERE job_id = $1 AND type = 'job.status_changed' ORDER BY occurred_at`, jobID)
		require.NoError(t, err)
		defer rows.Close()
		var out [][2]string
		for rows.Next() {
			var pair [2]string
			require.NoError(t, rows.Scan(&pair[0], &pair[1]))
			out = append(out, pair)
		}
		return out
	}
	jobEvents := func(t *testing.T, jobID string) []string {
		rows, err := f.pool.Query(ctx, `SELECT type FROM job_events WHERE job_id = $1 ORDER BY created_at`, jobID)
		require.NoError(t, err)
		defer rows.Close()
		var out []string
		for rows.Next() {
			var eventType string
			require.NoError(t, rows.Scan(&eventType))
			out = append(out, eventType)
		}
		return out
	}

	t.Run("complete finishes an open proofread task", func(t *testing.T) {
		jobID := insertJob(t, "proofread", "waiting_for_review", `{"title":"Review FR"}`, &f.actor.UserID)
		done, err := f.store.completeJob(ctx, f.actor, jobID)
		require.NoError(t, err)
		require.Equal(t, "succeeded", done.Status)
		require.NotNil(t, done.CompletedAt)
		status, outcome, completed := statusOf(t, jobID)
		require.Equal(t, "succeeded", status)
		require.Equal(t, map[string]any{"code": "marked_done_by_user"}, outcome)
		require.True(t, completed)
		require.Equal(t, [][2]string{{"waiting_for_review", "succeeded"}}, changeEvents(t, jobID))
		require.Equal(t, []string{"job_marked_done"}, jobEvents(t, jobID))
		completedEvents := f.activities(t, "job_completed")
		require.Len(t, completedEvents, 1)
		require.Equal(t, jobID, completedEvents[0].TargetID)
		require.Equal(t, "proofread", completedEvents[0].Payload["kind"])
		require.Equal(t, "succeeded", completedEvents[0].Payload["status"])

		var started bool
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM reporting_workspaces WHERE organization_id = $1)`,
			f.actor.OrganizationID).Scan(&started))
		require.True(t, started)

		_, err = f.store.completeJob(ctx, f.actor, jobID)
		require.ErrorIs(t, err, errJobActionUnavailable)
	})

	t.Run("complete finishes an open post-edit task", func(t *testing.T) {
		jobID := insertJob(t, "proofread", "waiting_for_review", `{"workflowTaskStep":"edit"}`, &f.actor.UserID)
		done, err := f.store.completeJob(ctx, f.actor, jobID)
		require.NoError(t, err)
		require.Equal(t, "succeeded", done.Status)
		require.Equal(t, [][2]string{{"waiting_for_review", "succeeded"}}, changeEvents(t, jobID))
	})

	t.Run("complete finishes an open translate task and names its step", func(t *testing.T) {
		jobID := insertJob(t, "translation", "waiting_for_review", `{"workflowTaskStep":"translate"}`, &f.actor.UserID)
		done, err := f.store.completeJob(ctx, f.actor, jobID)
		require.NoError(t, err)
		require.Equal(t, "succeeded", done.Status)
		var payload map[string]any
		for _, event := range f.activities(t, "job_completed") {
			if event.TargetID == jobID {
				payload = event.Payload
			}
		}
		require.Equal(t, "translate", payload["taskStep"])
		require.Equal(t, "translation", payload["kind"])
	})

	t.Run("complete refuses other tasks", func(t *testing.T) {
		for _, jobID := range []string{
			insertJob(t, "translation", "waiting_for_review", `{}`, nil),
			insertJob(t, "translation", "running", `{"workflowTaskStep":"translate"}`, nil),
			insertJob(t, "proofread", "queued", `{}`, nil),
		} {
			_, err := f.store.completeJob(ctx, f.actor, jobID)
			require.ErrorIs(t, err, errJobActionUnavailable)
		}
		_, err := f.store.completeJob(ctx, f.actor, "job_missing")
		require.ErrorIs(t, err, errJobNotFound)
	})

	t.Run("only reviewers and managers complete someone else's task", func(t *testing.T) {
		jobID := insertJob(t, "proofread", "waiting_for_review", `{}`, nil)
		// Org-wide access follows the live role, so non-operators reach the job through a team.
		f.joinDefaultTeam(t, f.actor.UserID)
		translator := f.actor
		translator.Role = "translator"
		_, err := f.store.completeJob(ctx, translator, jobID)
		require.ErrorIs(t, err, errNotTaskAssignee)

		reviewer := f.actor
		reviewer.Role = "reviewer"
		_, err = f.store.completeJob(ctx, reviewer, jobID)
		require.NoError(t, err)
	})

	t.Run("cancel stops an open job", func(t *testing.T) {
		jobID := insertJob(t, "translation", "running", `{}`, nil)
		f.exec(t, `UPDATE jobs SET workflow_run_id = 'wrun_1' WHERE id = $1`, jobID)
		cancelled, err := f.store.cancelJob(ctx, f.actor, jobID)
		require.NoError(t, err)
		require.Equal(t, "cancelled", cancelled.Status)
		status, outcome, completed := statusOf(t, jobID)
		require.Equal(t, "cancelled", status)
		require.Equal(t, map[string]any{"code": "cancelled_by_user", "message": "Cancelled by user"}, outcome)
		require.True(t, completed)
		var workflowRun *string
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT workflow_run_id FROM jobs WHERE id = $1`, jobID).Scan(&workflowRun))
		require.Nil(t, workflowRun)
		require.Equal(t, [][2]string{{"running", "cancelled"}}, changeEvents(t, jobID))
		require.Equal(t, []string{"job_cancelled"}, jobEvents(t, jobID))

		events := f.activities(t, "job_cancelled")
		require.Len(t, events, 1)
		require.Equal(t, jobID, events[0].TargetID)
		require.Equal(t, map[string]any{"jobId": jobID, "kind": "translation", "projectId": f.project, "status": "cancelled"}, events[0].Payload)

		_, err = f.store.cancelJob(ctx, f.actor, jobID)
		require.ErrorIs(t, err, errJobActionUnavailable)
	})

	t.Run("cancel of a retry keeps the files the job had", func(t *testing.T) {
		jobID := insertJob(t, "translation", "running", `{}`, nil)
		fileID := "file_" + jobID
		f.exec(t, `UPDATE jobs SET input_payload = '{"targetLocales":["fr-FR","de-DE"]}' WHERE id = $1`, jobID)
		f.exec(t, `INSERT INTO translation_job_details (job_id, type) VALUES ($1, 'file')`, jobID)
		f.exec(t, `INSERT INTO stored_files (id, organization_id, project_id, role, source_kind, storage_provider,
				storage_key, storage_url, filename, content_type, byte_size, sha256)
			SELECT $2, organization_id, project_id, 'output', 'job_output', 'vercel_blob', $2, $2, 'fr.json', 'application/json', 2, 'x'
			FROM jobs WHERE id = $1`, jobID, fileID)
		f.exec(t, `INSERT INTO job_events (job_id, organization_id, type, locale, payload)
			SELECT j.id, j.organization_id, e.type, e.locale, e.payload FROM jobs j, (VALUES
				('locale_completed', 'fr-FR', jsonb_build_object('fileId', $2::text)),
				('job_retried', NULL, '{"targetLocales":["de-DE"],"previousStatus":"succeeded"}'::jsonb)) AS e(type, locale, payload)
			WHERE j.id = $1`, jobID, fileID)
		_, err := f.store.cancelJob(ctx, f.actor, jobID)
		require.NoError(t, err)
		status, outcome, _ := statusOf(t, jobID)
		require.Equal(t, "cancelled", status)
		require.Equal(t, map[string]any{
			"code": "cancelled_by_user", "message": "Cancelled by user",
			"outputFiles": []any{map[string]any{"fileId": fileID, "locale": "fr-FR", "filename": "fr.json"}},
		}, outcome)
	})

	t.Run("cancel with later steps cancels the unfinished jobs after it", func(t *testing.T) {
		machine := insertJob(t, "translation", "running", `{}`, nil)
		edit := insertJob(t, "proofread", "queued", `{"workflowTaskStep":"edit"}`, nil)
		proofread := insertJob(t, "proofread", "queued", `{"workflowTaskStep":"proofread"}`, nil)
		finished := insertJob(t, "proofread", "succeeded", `{}`, nil)
		f.exec(t, `UPDATE jobs SET after_job_id = $2 WHERE id = $1`, edit, machine)
		f.exec(t, `UPDATE jobs SET after_job_id = $2 WHERE id = $1`, proofread, edit)
		f.exec(t, `UPDATE jobs SET after_job_id = $2 WHERE id = $1`, finished, machine)

		cancelled, err := f.store.cancelJobWithLater(ctx, f.actor, machine)
		require.NoError(t, err)
		require.Equal(t, "cancelled", cancelled.Status)
		for _, id := range []string{edit, proofread} {
			status, outcome, completed := statusOf(t, id)
			require.Equal(t, "cancelled", status, id)
			require.Equal(t, "cancelled_with_earlier_step", outcome["code"], id)
			require.True(t, completed, id)
			require.Equal(t, [][2]string{{"queued", "cancelled"}}, changeEvents(t, id))
			require.Equal(t, []string{"job_cancelled"}, jobEvents(t, id))
		}
		var status string
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT status::text FROM jobs WHERE id = $1`, finished).Scan(&status))
		require.Equal(t, "succeeded", status)
	})

	t.Run("plain cancel leaves the jobs after it waiting, and a new task after it waits too", func(t *testing.T) {
		machine := insertJob(t, "translation", "running", `{}`, nil)
		edit := insertJob(t, "proofread", "queued", `{"workflowTaskStep":"edit"}`, nil)
		f.exec(t, `UPDATE jobs SET after_job_id = $2 WHERE id = $1`, edit, machine)
		_, err := f.store.cancelJob(ctx, f.actor, machine)
		require.NoError(t, err)
		var status string
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT status::text FROM jobs WHERE id = $1`, edit).Scan(&status))
		require.Equal(t, "queued", status)
	})

	t.Run("cancel refuses provider jobs", func(t *testing.T) {
		jobID := insertJob(t, "translation", "queued", `{}`, nil)
		f.exec(t, `INSERT INTO external_job_details (job_id, organization_id, provider_kind, external_job_id, external_status)
			VALUES ($1, $2, 'phrase', 'ext-1', 'new')`, jobID, f.actor.OrganizationID)
		_, err := f.store.cancelJob(ctx, f.actor, jobID)
		require.ErrorIs(t, err, errJobActionUnavailable)
	})

	t.Run("reporting capture runs for each status", func(t *testing.T) {
		// The action only logs a failed capture, so its SQL is checked here.
		jobID := insertJob(t, "proofread", "succeeded", `{}`, nil)
		for _, status := range []string{"succeeded", "cancelled", "waiting_for_review"} {
			require.NoError(t, nativejob.CaptureStatus(ctx, f.pool, f.actor.OrganizationID, jobID, status), status)
		}
	})

	t.Run("only managers and the creator reassign, re-date or cancel a job", func(t *testing.T) {
		// Non-operators reach the job through the default team, joined in an earlier subtest.
		dueAt := time.Date(2027, 1, 15, 0, 0, 0, 0, time.UTC)
		redate := jobPatch{DueAt: optionalTime{Set: true, Value: &dueAt}}
		for _, role := range []string{"translator", "reviewer", "developer"} {
			actor := f.actor
			actor.Role = role
			jobID := insertJob(t, "translation", "queued", `{}`, nil)
			_, err := f.store.updateJob(ctx, actor, jobID, redate)
			require.ErrorIs(t, err, errJobManagementForbidden, role)
			_, err = f.store.bulkUpdateJobs(ctx, actor, []string{jobID}, redate)
			require.ErrorIs(t, err, errJobManagementForbidden, role)
			_, err = f.store.cancelJob(ctx, actor, jobID)
			require.ErrorIs(t, err, errJobManagementForbidden, role)
			_, err = f.store.cancelJobWithLater(ctx, actor, jobID)
			require.ErrorIs(t, err, errJobManagementForbidden, role)
			var status string
			require.NoError(t, f.pool.QueryRow(ctx, `SELECT status::text FROM jobs WHERE id = $1`, jobID).Scan(&status))
			require.Equal(t, "queued", status, role)

			// The job's creator manages it whatever their role.
			f.exec(t, `UPDATE jobs SET created_by_user_id = $2 WHERE id = $1`, jobID, actor.UserID)
			_, err = f.store.updateJob(ctx, actor, jobID, redate)
			require.NoError(t, err, role)
			_, err = f.store.cancelJob(ctx, actor, jobID)
			require.NoError(t, err, role)
		}

		manager := f.actor
		manager.Role = "localization_manager"
		jobID := insertJob(t, "translation", "queued", `{}`, nil)
		_, err := f.store.updateJob(ctx, manager, jobID, redate)
		require.NoError(t, err)
		_, err = f.store.cancelJob(ctx, manager, jobID)
		require.NoError(t, err)
	})

	t.Run("members without project access see no job", func(t *testing.T) {
		jobID := insertJob(t, "translation", "queued", `{}`, nil)
		outsider := principal{UserID: uuid.NewString(), OrganizationID: f.actor.OrganizationID, Role: "admin"}
		_, err := f.store.cancelJob(ctx, outsider, jobID)
		require.ErrorIs(t, err, errJobNotFound)
	})
}
