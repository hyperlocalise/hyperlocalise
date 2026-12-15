package main

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

func startScan(t *testing.T, scope *testenv.Scope) (string, error) {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/", nil)
	req.SetPathValue("projectId", scope.ProjectID)
	body, status, err := (&qaReportAPI{pool: scope.Pool}).startProjectQaScanHandler(req, qaReportActor{
		role: "admin", userID: scope.UserID, organizationID: scope.OrganizationID,
	})
	if err != nil {
		return "", err
	}
	require.Equal(t, http.StatusCreated, status)
	run := body.(map[string]any)["run"].(map[string]string)
	require.Equal(t, "queued", run["status"])
	return run["id"], nil
}

func qaRun(t *testing.T, scope *testenv.Scope, runID string) (status string, errorCode *string) {
	t.Helper()
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select status, error_code from translation_qa_runs where id = $1`, runID).Scan(&status, &errorCode))
	return status, errorCode
}

func requireQaFailure(t *testing.T, err error, status int, code string) {
	t.Helper()
	var failure *qaReportError
	require.ErrorAs(t, err, &failure)
	require.Equal(t, status, failure.status)
	require.Equal(t, code, failure.code)
}

func TestStartProjectQaScan(t *testing.T) {
	t.Run("claims one scan and asks the web app to run it", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
		calls := captureJobActions(t, nil)
		runID, err := startScan(t, scope)
		require.NoError(t, err)
		status, _ := qaRun(t, scope, runID)
		require.Equal(t, "running", status)
		require.Len(t, calls.all(), 1)
		require.Equal(t, "qa_scan_start", calls.all()[0]["action"])
		payload := jobActionPayload(t, calls.all()[0])
		require.Equal(t, runID, payload["runId"])
		var lease string
		require.NoError(t, scope.Pool.QueryRow(t.Context(),
			`select lease_id::text from translation_qa_runs where id = $1`, runID).Scan(&lease))
		require.Equal(t, lease, payload["leaseId"])

		_, err = startScan(t, scope)
		requireQaFailure(t, err, http.StatusConflict, "scan_in_progress")
		require.Len(t, calls.all(), 1)
	})

	t.Run("takes the place of a dead scan", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
		calls := captureJobActions(t, nil)
		dead := uuid.NewString()
		_, err := scope.Pool.Exec(t.Context(), `
            insert into translation_qa_runs (id, organization_id, project_id, trigger, status, summary, updated_at)
            values ($1, $2, $3, 'manual', 'running', '{}'::jsonb, now() - interval '1 hour')`,
			dead, scope.OrganizationID, scope.ProjectID)
		require.NoError(t, err)
		_, err = startScan(t, scope)
		require.NoError(t, err)
		status, code := qaRun(t, scope, dead)
		require.Equal(t, "failed", status)
		require.Equal(t, "qa_scan_stale", *code)
		require.Equal(t, []any{dead}, jobActionPayload(t, calls.all()[0])["staleRunIds"])
	})

	t.Run("frees the project when the workflow did not start", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
		answerJobActions(t, http.StatusServiceUnavailable, workflowQueueUnavailable)
		_, err := startScan(t, scope)
		requireQaFailure(t, err, http.StatusServiceUnavailable, "qa_scan_enqueue_failed")
		captureJobActions(t, nil)
		_, err = startScan(t, scope)
		require.NoError(t, err)
	})

	t.Run("keeps the scan when the answer was lost", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
		answerJobActions(t, http.StatusInternalServerError, "internal_error")
		runID, err := startScan(t, scope)
		require.NoError(t, err)
		status, _ := qaRun(t, scope, runID)
		require.Equal(t, "running", status)
	})
}
