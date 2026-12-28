package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

type urgentJob struct {
	Urgent          bool      `json:"urgent"`
	UrgentFileCount int       `json:"urgentFileCount"`
	Files           []jobFile `json:"files"`
}

// urgentPaths are the paths of the job's files marked as urgent.
func (j urgentJob) urgentPaths() []string {
	paths := []string{}
	for _, file := range j.Files {
		if file.Urgent {
			paths = append(paths, file.Path)
		}
	}
	return paths
}

func (f taskFixture) markUrgent(jobID string, body any) *httptest.ResponseRecorder {
	return projectMutationRequest(f.jobs, f.scope, http.MethodPut, f.scope.OrgPath("/jobs/"+jobID+"/urgent"), body)
}

func requireUrgentJob(t *testing.T, rec *httptest.ResponseRecorder) urgentJob {
	t.Helper()
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Job urgentJob `json:"job"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.Job
}

// mustStringsJob seeds an open task on the strings of both files of the fixture.
func (f taskFixture) mustStringsJob(t *testing.T) string {
	t.Helper()
	job := mustProjectJob(t, f.scope, projectJobSeed{kind: "proofread", status: "waiting_for_review", jobType: "keys"})
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into translation_job_keys (job_id, translation_key_id) select $1::text, unnest($2::uuid[])`,
		job, []string{f.keyID, f.otherKey})
	require.NoError(t, err)
	return job
}

func TestOrgJobUrgent(t *testing.T) {
	const changed = "job.urgency_changed"

	t.Run("marks a job, once, and takes it back", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		job := f.mustTask(t, taskSeed{})
		marked := requireUrgentJob(t, f.markUrgent(job, map[string]any{"urgent": true}))
		require.True(t, marked.Urgent)
		require.Empty(t, marked.Files, "a task on a whole file lists no files")
		require.True(t, requireUrgentJob(t, f.markUrgent(job, map[string]any{"urgent": true})).Urgent)
		require.Equal(t, 1, jobChangeCount(t, f.scope, job, changed))
		require.False(t, requireUrgentJob(t, f.markUrgent(job, map[string]any{"urgent": false})).Urgent)
		require.Equal(t, 2, jobChangeCount(t, f.scope, job, changed))
	})

	t.Run("marks one file of a job and lists it first", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		job := f.mustStringsJob(t)
		before := requireUrgentJob(t, projectMutationRequest(f.jobs, f.scope, http.MethodGet, f.scope.OrgPath("/jobs/"+job), nil))
		require.Equal(t, []string{f.path, f.otherPath}, []string{before.Files[0].Path, before.Files[1].Path})
		require.Equal(t, 1, before.Files[0].StringCount)

		other := before.Files[1].ID
		marked := requireUrgentJob(t, f.markUrgent(job, map[string]any{"urgent": true, "sourceFileId": other}))
		require.False(t, marked.Urgent)
		require.Equal(t, 1, marked.UrgentFileCount)
		require.Equal(t, []string{f.otherPath}, marked.urgentPaths())
		require.Equal(t, f.otherPath, marked.Files[0].Path)
		marked = requireUrgentJob(t, f.markUrgent(job, map[string]any{"urgent": true, "sourceFileId": other}))
		require.Equal(t, 1, marked.UrgentFileCount)
		require.Equal(t, 1, jobChangeCount(t, f.scope, job, changed))

		// A file whose strings are gone from the job no longer makes it urgent.
		_, err := f.scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden = true where id = $1`, f.otherKey)
		require.NoError(t, err)
		cleared := requireUrgentJob(t, projectMutationRequest(f.jobs, f.scope, http.MethodGet, f.scope.OrgPath("/jobs/"+job), nil))
		require.Zero(t, cleared.UrgentFileCount)

		_, err = f.scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden = false where id = $1`, f.otherKey)
		require.NoError(t, err)
		cleared = requireUrgentJob(t, f.markUrgent(job, map[string]any{"urgent": false, "sourceFileId": other}))
		require.Zero(t, cleared.UrgentFileCount)
	})

	t.Run("refuses what cannot be marked", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		job := f.mustStringsJob(t)
		for _, body := range []map[string]any{{}, {"urgent": nil}, {"urgent": true, "sourceFileId": "nope"}} {
			requireJobError(t, f.markUrgent(job, body), http.StatusBadRequest, "invalid_request_body")
		}
		requireJobError(t, f.markUrgent(job, map[string]any{"urgent": true, "sourceFileId": uuid.NewString()}),
			http.StatusBadRequest, "file_not_in_job")
		requireJobError(t, f.markUrgent("job_"+uuid.NewString(), map[string]any{"urgent": true}), http.StatusNotFound, "job_not_found")
		done := f.mustTask(t, taskSeed{status: "succeeded"})
		requireJobError(t, f.markUrgent(done, map[string]any{"urgent": true}), http.StatusBadRequest, "job_finished")
	})

	t.Run("is for managers and the job's creator", func(t *testing.T) {
		for _, role := range []string{"translator", vendorRole} {
			f := newTaskFixture(t, role)
			if role == "translator" {
				mustSetProjectTeam(t, f.scope, f.scope.ProjectID, f.scope.MustTeam(t, "linguists", "Linguists", "member"))
			}
			job := f.mustTask(t, taskSeed{owner: &f.scope.UserID})
			rec := f.markUrgent(job, map[string]any{"urgent": true})
			require.Equal(t, http.StatusForbidden, rec.Code, "%s: %s", role, rec.Body.String())
			require.Zero(t, jobChangeCount(t, f.scope, job, changed))
		}
	})

	t.Run("marks many jobs from the list", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		first, second := f.mustTask(t, taskSeed{}), f.mustTask(t, taskSeed{storedFileID: f.otherStoredFile})
		bulk := func(urgent any) *httptest.ResponseRecorder {
			return projectMutationRequest(f.jobs, f.scope, http.MethodPost, f.scope.OrgPath("/jobs/bulk"), map[string]any{
				"action": "update", "jobIds": []string{first, second}, "changes": map[string]any{"urgent": urgent},
			})
		}
		require.Equal(t, http.StatusBadRequest, bulk(nil).Code)
		require.Equal(t, http.StatusOK, bulk(true).Code)
		var urgent int
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
			`select count(*) from jobs where id = any($1) and is_urgent`, []string{first, second}).Scan(&urgent))
		require.Equal(t, 2, urgent)
	})
}
