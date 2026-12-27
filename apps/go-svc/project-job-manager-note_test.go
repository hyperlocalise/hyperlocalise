package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func (f taskFixture) managerNote(method, jobID string, body any) *httptest.ResponseRecorder {
	return projectMutationRequest(f.jobs, f.scope, method, f.scope.OrgPath("/jobs/"+jobID+"/manager-note"), body)
}

func requireManagerNote(t *testing.T, rec *httptest.ResponseRecorder) jobManagerNote {
	t.Helper()
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Note jobManagerNote `json:"note"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.Note
}

func TestJobManagerNote(t *testing.T) {
	const secret = "Budget is 4,000. Real deadline: Friday."

	t.Run("managers write, change and remove it", func(t *testing.T) {
		for _, role := range []string{"admin", "localization_manager"} {
			f := newTaskFixture(t, role)
			job := f.mustTask(t, taskSeed{})
			require.Equal(t, jobManagerNote{}, requireManagerNote(t, f.managerNote(http.MethodGet, job, nil)))

			saved := requireManagerNote(t, f.managerNote(http.MethodPut, job, map[string]any{"text": "  " + secret + "\n", "baseVersion": 0}))
			require.Equal(t, secret, saved.Text)
			require.Equal(t, 1, saved.Version)
			require.NotNil(t, saved.UpdatedAt)
			require.Equal(t, f.scope.UserID, saved.UpdatedBy.UserID)
			require.NotEmpty(t, saved.UpdatedBy.Name)
			require.Equal(t, secret, requireManagerNote(t, f.managerNote(http.MethodGet, job, nil)).Text)

			removed := requireManagerNote(t, f.managerNote(http.MethodPut, job, map[string]any{"text": " ", "baseVersion": 1}))
			require.Empty(t, removed.Text)
			require.Equal(t, 2, removed.Version)
			require.Equal(t, "Again", requireManagerNote(t, f.managerNote(http.MethodPut, job, map[string]any{"text": "Again", "baseVersion": 2})).Text)
		}
	})

	t.Run("never replaces what another manager wrote meanwhile", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		job := f.mustTask(t, taskSeed{})
		requireManagerNote(t, f.managerNote(http.MethodPut, job, map[string]any{"text": "First", "baseVersion": 0}))
		requireManagerNote(t, f.managerNote(http.MethodPut, job, map[string]any{"text": "Second", "baseVersion": 1}))
		for _, version := range []int{0, 1, 9} {
			requireJobError(t, f.managerNote(http.MethodPut, job, map[string]any{"text": "Late", "baseVersion": version}),
				http.StatusConflict, "manager_note_changed")
		}
		require.Equal(t, "Second", requireManagerNote(t, f.managerNote(http.MethodGet, job, nil)).Text)
	})

	t.Run("nobody else reads it, writes it or learns of it", func(t *testing.T) {
		for _, role := range []string{"translator", "reviewer", "developer", "member", vendorRole} {
			f := newTaskFixture(t, role)
			mustSetProjectTeam(t, f.scope, f.scope.ProjectID, f.scope.MustTeam(t, "linguists", "Linguists", "member"))
			// Their own task, which they also created.
			job := f.mustTask(t, taskSeed{owner: &f.scope.UserID})
			_, err := f.scope.Pool.Exec(t.Context(), `update jobs set created_by_user_id = $2 where id = $1`, job, f.scope.UserID)
			require.NoError(t, err)
			without := f.managerNote(http.MethodGet, job, nil)
			_, err = f.scope.Pool.Exec(t.Context(), `
                insert into job_manager_notes (job_id, organization_id, body) values ($1, $2, $3)`, job, f.scope.OrganizationID, secret)
			require.NoError(t, err)

			with := f.managerNote(http.MethodGet, job, nil)
			require.Equal(t, http.StatusForbidden, with.Code, "%s: %s", role, with.Body.String())
			require.Equal(t, without.Body.String(), with.Body.String(), role)
			require.Equal(t, http.StatusForbidden, f.managerNote(http.MethodPut, job, map[string]any{"text": "x", "baseVersion": 1}).Code, role)

			for _, path := range []string{"/jobs/" + job, "/jobs/" + job + "/events", "/jobs"} {
				body := projectMutationRequest(f.jobs, f.scope, http.MethodGet, f.scope.OrgPath(path), nil).Body.String()
				require.NotContains(t, body, secret, "%s %s", role, path)
			}
		}
	})

	t.Run("not for an API key or agent of a manager", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		job := f.mustTask(t, taskSeed{})
		actor := orgActor(f.scope, "admin")
		actor.credentialID, actor.credentialKind = uuid.NewString(), "api_key"
		request := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
		request.SetPathValue("jobId", job)
		_, _, err := f.jobs.jobManagerNoteHandler(request, actor)
		requireForbidden(t, err)
		_, _, err = f.jobs.jobManagerNoteSaveHandler(request, actor)
		requireForbidden(t, err)
	})

	t.Run("leaves no trace on the job", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		job := f.mustTask(t, taskSeed{})
		before := jobEventsOf(t, f.scope, job)
		requireManagerNote(t, f.managerNote(http.MethodPut, job, map[string]any{"text": secret, "baseVersion": 0}))
		require.Equal(t, before, jobEventsOf(t, f.scope, job))
		answer := projectMutationRequest(f.jobs, f.scope, http.MethodGet, f.scope.OrgPath("/jobs/"+job), nil)
		require.Equal(t, http.StatusOK, answer.Code)
		require.NotContains(t, answer.Body.String(), secret)
	})

	t.Run("refuses wrong input and other workspaces' jobs", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		job := f.mustTask(t, taskSeed{})
		for _, body := range []map[string]any{
			{},
			{"text": "x"},
			{"baseVersion": 0},
			{"text": "x", "baseVersion": -1},
			{"text": strings.Repeat("é", jobDescriptionMax+1), "baseVersion": 0},
		} {
			requireJobError(t, f.managerNote(http.MethodPut, job, body), http.StatusBadRequest, "invalid_request_body")
		}
		longest := strings.Repeat("é", jobDescriptionMax)
		require.Equal(t, longest, requireManagerNote(t, f.managerNote(http.MethodPut, job, map[string]any{"text": longest + "\x00", "baseVersion": 0})).Text)

		requireJobError(t, f.managerNote(http.MethodGet, "job_"+uuid.NewString(), nil), http.StatusNotFound, "job_not_found")
		other := newTaskFixture(t, "admin")
		foreign := other.mustTask(t, taskSeed{})
		requireJobError(t, f.managerNote(http.MethodGet, foreign, nil), http.StatusNotFound, "job_not_found")
		requireJobError(t, f.managerNote(http.MethodPut, foreign, map[string]any{"text": "x", "baseVersion": 0}), http.StatusNotFound, "job_not_found")
	})
}
