package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/projectmemory"
	"github.com/stretchr/testify/require"
)

func workflowTransitionFixture(t *testing.T) (taskFixture, workflowJobTransition) {
	t.Helper()
	f := newTaskFixture(t, "admin")
	jobID := f.mustTask(t, taskSeed{})
	workflowID, runID := uuid.NewString(), uuid.NewString()
	_, err := f.scope.Pool.Exec(t.Context(), `insert into visual_workflows (id, organization_id, project_id, name)
		values ($1, $2, $3, 'Test')`, workflowID, f.scope.OrganizationID, f.scope.ProjectID)
	require.NoError(t, err)
	_, err = f.scope.Pool.Exec(t.Context(), `insert into visual_workflow_runs
		(id, visual_workflow_id, organization_id, trigger_source, status, lease_expires_at)
		values ($1, $2, $3, 'manual', 'running', now() + interval '5 minutes')`, runID, workflowID, f.scope.OrganizationID)
	require.NoError(t, err)
	_, err = f.scope.Pool.Exec(t.Context(), `insert into visual_workflow_node_runs (run_id, organization_id, node_id, node_type, status)
		values ($1, $2, 'update', 'action.update_job', 'running')`, runID, f.scope.OrganizationID)
	require.NoError(t, err)
	version := 1
	// Finish asynchronous promotion before the fixture deletes its rows.
	t.Cleanup(func() { backgroundWork.Wait(context.Background()) })
	return f, workflowJobTransition{
		OrganizationID: f.scope.OrganizationID, RunID: runID, NodeID: "update",
		JobID: jobID, ExpectedVersion: &version, ExpectedStatus: "waiting_for_review", Transition: "succeeded", AuditNote: "Reviewed safely",
	}
}

func TestWorkflowJobTransitionRequiresServiceToken(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie")
	mux := http.NewServeMux()
	(&projectAPI{}).registerWorkflowJobTransition(mux)
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/internal/workflows/job-transition", nil))
	require.Equal(t, http.StatusUnauthorized, w.Code)
}

func TestWorkflowJobTransitionGatesAndAtomicWrites(t *testing.T) {
	f, input := workflowTransitionFixture(t)
	title := "Completed review"
	input.Title = &title
	input.Outputs = json.RawMessage(`{"approved":true}`)
	_, err := f.jobs.transitionWorkflowJob(t.Context(), input)
	requireWorkflowFailure(t, err, http.StatusConflict, "untranslated_strings")
	require.Equal(t, "waiting_for_review", jobStatusOf(t, f.scope, input.JobID))
	var version, notes int
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select version from jobs where id = $1`, input.JobID).Scan(&version))
	require.Equal(t, 1, version)
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select count(*) from job_audit_notes where job_id = $1`, input.JobID).Scan(&notes))
	require.Zero(t, notes)

	mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "Bonjour", "draft")
	queryID, _ := mustIssueSheetIssue(t, f.scope, 1, "Query")
	_, err = f.scope.Pool.Exec(t.Context(), `update issue_sheet_issues set status = 'open', target_locale = 'fr' where id = $1`, queryID)
	require.NoError(t, err)
	_, err = f.jobs.transitionWorkflowJob(t.Context(), input)
	requireWorkflowFailure(t, err, http.StatusConflict, "open_queries")
	_, err = f.scope.Pool.Exec(t.Context(), `update issue_sheet_issues set status = 'resolved' where id = $1`, queryID)
	require.NoError(t, err)

	// A bad accompanying assignment rolls the lifecycle write and its job event back too.
	badOwner := "missing-workos-user"
	input.OwnerWorkosUserID = &badOwner
	_, err = f.jobs.transitionWorkflowJob(t.Context(), input)
	requireWorkflowFailure(t, err, http.StatusBadRequest, "owner_not_found")
	require.Equal(t, "waiting_for_review", jobStatusOf(t, f.scope, input.JobID))
	require.Empty(t, jobEventsOf(t, f.scope, input.JobID))
	input.OwnerWorkosUserID = nil
	result, err := f.jobs.transitionWorkflowJob(t.Context(), input)
	require.NoError(t, err)
	require.Equal(t, "succeeded", result.Status)
	require.ElementsMatch(t, []string{"status", "title", "outputs"}, result.ChangedFields)
	require.Greater(t, result.Version, 1)
	require.Contains(t, jobEventsOf(t, f.scope, input.JobID), "job_marked_done")
	var note string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select note from job_audit_notes where job_id = $1 and version = $2`, input.JobID, result.Version).Scan(&note))
	require.Equal(t, input.AuditNote, note)
	_, err = f.jobs.transitionWorkflowJob(t.Context(), input)
	requireWorkflowFailure(t, err, http.StatusConflict, "version_conflict")
}

func TestWorkflowJobTransitionScopeAndVersion(t *testing.T) {
	for _, kind := range []string{"run", "node", "cancelled", "lease", "project", "version", "status"} {
		t.Run(kind, func(t *testing.T) {
			f, input := workflowTransitionFixture(t)
			code, status := "permission_denied", http.StatusForbidden
			switch kind {
			case "run":
				input.RunID = uuid.NewString()
			case "node":
				input.NodeID = "other"
			case "cancelled":
				_, err := f.scope.Pool.Exec(t.Context(), `update visual_workflow_runs set cancel_requested_at = now() where id = $1`, input.RunID)
				require.NoError(t, err)
			case "lease":
				_, err := f.scope.Pool.Exec(t.Context(), `update visual_workflow_runs set lease_expires_at = now() - interval '1 minute' where id = $1`, input.RunID)
				require.NoError(t, err)
			case "project":
				other := "project_" + uuid.NewString()
				_, err := f.scope.Pool.Exec(t.Context(), `insert into projects (id, organization_id, name) values ($1, $2, 'Other')`, other, input.OrganizationID)
				require.NoError(t, err)
				_, err = f.scope.Pool.Exec(t.Context(), `update visual_workflows set project_id = $1 where id = (select visual_workflow_id from visual_workflow_runs where id = $2)`, other, input.RunID)
				require.NoError(t, err)
			case "version":
				*input.ExpectedVersion = 5
				code, status = "version_conflict", http.StatusConflict
			case "status":
				input.ExpectedStatus = "running"
				code, status = "status_conflict", http.StatusConflict
			}
			_, err := f.jobs.transitionWorkflowJob(t.Context(), input)
			requireWorkflowFailure(t, err, status, code)
			require.Equal(t, "waiting_for_review", jobStatusOf(t, f.scope, input.JobID))
		})
	}
}

func TestWorkflowJobTransitionMustFixGate(t *testing.T) {
	f, input := workflowTransitionFixture(t)
	mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "Bonjour", "draft")
	_, err := f.scope.Pool.Exec(t.Context(), `update projects set qa_check_policy =
		'{"placeholder_mismatch":{"enabled":true,"severity":"error","dismissible":false}}'::jsonb where id = $1`, f.scope.ProjectID)
	require.NoError(t, err)
	runID := uuid.NewString()
	_, err = f.scope.Pool.Exec(t.Context(), `insert into translation_qa_runs (id, organization_id, project_id, trigger, status, summary)
		values ($1, $2, $3, 'manual', 'succeeded', '{}')`, runID, input.OrganizationID, f.scope.ProjectID)
	require.NoError(t, err)
	_, err = f.scope.Pool.Exec(t.Context(), `insert into translation_qa_findings
		(run_id, organization_id, project_id, translation_key_id, key, target_locale, check_type, severity, category, message, related_tokens, source_text, target_text, status)
		values ($1, $2, $3, $4, 'greeting', 'fr', 'placeholder_mismatch', 'error', 'accuracy', 'Missing', '[]', 'Hello', 'Bonjour', 'open')`, runID, input.OrganizationID, f.scope.ProjectID, f.keyID)
	require.NoError(t, err)
	_, err = f.jobs.transitionWorkflowJob(t.Context(), input)
	requireWorkflowFailure(t, err, http.StatusConflict, "qa_must_fix_findings")
	require.Equal(t, "waiting_for_review", jobStatusOf(t, f.scope, input.JobID))
}

func TestWorkflowJobTransitionRunsReportingAndMasterPromotion(t *testing.T) {
	f, input := workflowTransitionFixture(t)
	mustProjectSourceLocale(t, f.scope, "en")
	memoryID := f.scope.MustMemory(t, "", "Master auto")
	mustAttachMemoryAs(t, f.scope, memoryID, false, projectmemory.MasterPromotionAuto)
	mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "Bonjour", "approved")
	result, err := f.jobs.transitionWorkflowJob(t.Context(), input)
	require.NoError(t, err)
	require.Equal(t, "succeeded", result.Status)
	var captured bool
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select exists (select 1 from reporting_workspaces where organization_id = $1)`, input.OrganizationID).Scan(&captured))
	require.True(t, captured)
	require.True(t, backgroundWork.Wait(t.Context()))
	require.Equal(t, 1, memoryEntryCount(t, f.scope, memoryID))
}

// The AI holds the job: a workflow stops it as a person would, with the job's history and no run left.
func TestWorkflowJobTransitionStopsAgentJob(t *testing.T) {
	for _, transition := range []string{"cancelled", "failed"} {
		t.Run(transition, func(t *testing.T) {
			f, input := workflowTransitionFixture(t)
			_, err := f.scope.Pool.Exec(t.Context(), `update jobs set status = 'running', assignee_type = 'agent', owner_user_id = null,
				workflow_run_id = 'run_1', input_payload = '{}'::jsonb where id = $1`, input.JobID)
			require.NoError(t, err)
			input.ExpectedStatus, input.Transition = "running", transition
			input.Outputs = json.RawMessage(`null`)
			result, err := f.jobs.transitionWorkflowJob(t.Context(), input)
			require.NoError(t, err)
			require.Equal(t, transition, result.Status)
			var detached, cleared bool
			require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select workflow_run_id is null, outcome_payload is null from jobs where id = $1`,
				input.JobID).Scan(&detached, &cleared))
			require.True(t, detached)
			require.True(t, cleared, "null outputs clear the outcome")
			event := map[string]string{"cancelled": "job_cancelled", "failed": "job_marked_failed"}[transition]
			require.Contains(t, jobEventsOf(t, f.scope, input.JobID), event)
		})
	}
}

// A sample check finishes on its own page, which scores it: a workflow must not mark it done.
func TestWorkflowJobTransitionRefusesReviewJob(t *testing.T) {
	f, input := workflowTransitionFixture(t)
	_, err := f.scope.Pool.Exec(t.Context(), `update jobs set kind = 'review', input_payload = '{}'::jsonb where id = $1`, input.JobID)
	require.NoError(t, err)
	_, err = f.jobs.transitionWorkflowJob(t.Context(), input)
	requireWorkflowFailure(t, err, http.StatusConflict, "job_action_unavailable")
	require.Equal(t, "waiting_for_review", jobStatusOf(t, f.scope, input.JobID))
}

func TestWorkflowJobTransitionFailsHumanTask(t *testing.T) {
	f, input := workflowTransitionFixture(t)
	input.Transition = "failed"
	version := 1
	input.ExpectedVersion = &version
	input.ExpectedStatus = "waiting_for_review"
	result, err := f.jobs.transitionWorkflowJob(t.Context(), input)
	require.NoError(t, err)
	require.Equal(t, "failed", result.Status)
	require.Contains(t, jobEventsOf(t, f.scope, input.JobID), "job_marked_failed")
}
