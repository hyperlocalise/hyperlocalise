package main

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

const (
	firstProjectDue  = "2027-03-01T12:59:59Z"
	secondProjectDue = "2027-03-08T12:59:59Z"
)

func seedJobDue(t *testing.T, scope *testenv.Scope, id, status string, dueAt *string) string {
	t.Helper()
	jobID := id + "_" + scope.ProjectID
	_, err := scope.Pool.Exec(t.Context(), `
		insert into jobs (id, organization_id, project_id, kind, status, input_payload, due_at)
		values ($1, $2, $3, 'review', $4, '{}', $5::timestamptz)`,
		jobID, scope.OrganizationID, scope.ProjectID, status, dueAt)
	require.NoError(t, err)
	return jobID
}

func jobDueAt(t *testing.T, scope *testenv.Scope, jobID string) *string {
	t.Helper()
	var dueAt *time.Time
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select due_at from jobs where id = $1`, jobID).Scan(&dueAt))
	if dueAt == nil {
		return nil
	}
	value := dueAt.UTC().Format(time.RFC3339)
	return &value
}

func patchProjectDue(t *testing.T, api *projectAPI, scope *testenv.Scope, dueAt any) (saved *time.Time, moved int) {
	t.Helper()
	rec := projectMutationRequest(api, scope, http.MethodPatch, scope.OrgPath("/projects/"+scope.ProjectID),
		map[string]any{"dueAt": dueAt})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Project struct {
			DueAt *time.Time `json:"dueAt"`
		} `json:"project"`
		MovedJobCount int `json:"movedJobCount"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.Project.DueAt, body.MovedJobCount
}

func TestProjectDueDateMovesTheJobsDueWithIt(t *testing.T) {
	api, scope := sharedProjectAPI(t, "admin", "", nil)
	first, second, other := firstProjectDue, secondProjectDue, "2027-02-10T12:59:59Z"

	saved, moved := patchProjectDue(t, api, scope, first)
	require.Equal(t, first, saved.UTC().Format(time.RFC3339))
	require.Zero(t, moved)

	open := seedJobDue(t, scope, "open", "queued", &first)
	early := seedJobDue(t, scope, "early", "queued", &other)
	undated := seedJobDue(t, scope, "undated", "queued", nil)
	done := seedJobDue(t, scope, "done", "succeeded", &first)

	saved, moved = patchProjectDue(t, api, scope, second)
	require.Equal(t, second, saved.UTC().Format(time.RFC3339))
	require.Equal(t, 1, moved)
	require.Equal(t, &second, jobDueAt(t, scope, open))
	require.Equal(t, &other, jobDueAt(t, scope, early))
	require.Nil(t, jobDueAt(t, scope, undated))
	require.Equal(t, &first, jobDueAt(t, scope, done))
	var events int
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select count(*) from job_change_events where job_id = $1 and type = 'job.due_date_changed'`, open).Scan(&events))
	require.Equal(t, 1, events)

	saved, moved = patchProjectDue(t, api, scope, nil)
	require.Nil(t, saved)
	require.Zero(t, moved)
	require.Equal(t, &second, jobDueAt(t, scope, open), "removing the project's date leaves its jobs alone")
}

func TestProjectDueDateRefusals(t *testing.T) {
	api, scope := sharedProjectAPI(t, "admin", "", nil)
	for _, value := range []any{"soon", "", 5} {
		rec := projectMutationRequest(api, scope, http.MethodPatch, scope.OrgPath("/projects/"+scope.ProjectID),
			map[string]any{"dueAt": value})
		require.Equal(t, http.StatusBadRequest, rec.Code, "%v", value)
	}
	translator, translatorScope := sharedProjectAPI(t, "translator", "", nil)
	rec := projectMutationRequest(translator, translatorScope, http.MethodPatch,
		translatorScope.OrgPath("/projects/"+translatorScope.ProjectID), map[string]any{"dueAt": firstProjectDue})
	require.Equal(t, http.StatusForbidden, rec.Code)
}

func TestCreateProjectWithDueDate(t *testing.T) {
	api, scope := sharedProjectAPI(t, "admin", "", nil)
	archiveCopySource(t, scope)
	rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"), map[string]any{
		"name": "Launch", "sourceLocale": "en-US", "targetLocales": []string{"fr-FR"}, "dueAt": firstProjectDue,
	})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var body struct {
		Project struct {
			ID    string    `json:"id"`
			DueAt time.Time `json:"dueAt"`
		} `json:"project"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, firstProjectDue, body.Project.DueAt.UTC().Format(time.RFC3339))

	// A copy is other work: it does not take the date.
	_, err := scope.Pool.Exec(t.Context(), `update projects set is_active = false where id = $1`, body.Project.ID)
	require.NoError(t, err)
	copied := copyProject(t, api, scope, map[string]any{"name": "Launch 2", "copyFromProjectId": body.Project.ID})
	var dueAt *time.Time
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select due_at from projects where id = $1`, copied.Project.ID).Scan(&dueAt))
	require.Nil(t, dueAt)
}
