package main

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func afterTestTask(status string) afterJobTask {
	project := "project_1"
	step := "proofread"
	return afterJobTask{actionJob: actionJob{
		ID: "job_task", ProjectID: &project, Kind: "proofread", Status: status, TaskStep: &step,
	}}
}

func requireAfterFailure(t *testing.T, err error, status int, code string) {
	t.Helper()
	var failure *projectError
	require.True(t, errors.As(err, &failure), "want a projectError, got %v", err)
	require.Equal(t, status, failure.status)
	require.Equal(t, code, failure.code)
}

func TestAfterJobBodyAfterJobID(t *testing.T) {
	id, err := afterJobBody{}.afterJobID()
	require.NoError(t, err)
	require.Empty(t, id, "a missing afterJobId clears it")

	blank := "  "
	id, err = afterJobBody{AfterJobID: &blank}.afterJobID()
	require.NoError(t, err)
	require.Empty(t, id, "a blank afterJobId clears it")

	padded := " job_earlier "
	id, err = afterJobBody{AfterJobID: &padded}.afterJobID()
	require.NoError(t, err)
	require.Equal(t, "job_earlier", id)

	long := strings.Repeat("x", jobParamMaxLength+1)
	_, err = afterJobBody{AfterJobID: &long}.afterJobID()
	requireAfterFailure(t, err, http.StatusBadRequest, "invalid_after_job")
}

func TestCheckAfterJobTask(t *testing.T) {
	require.NoError(t, checkAfterJobTask(afterTestTask("waiting_for_review")))
	require.NoError(t, checkAfterJobTask(afterTestTask("queued")), "a waiting task may be moved to another")

	for _, status := range []string{"succeeded", "cancelled", "failed", "running"} {
		requireAfterFailure(t, checkAfterJobTask(afterTestTask(status)), http.StatusConflict, "job_action_unavailable")
	}

	translate := afterTestTask("waiting_for_review")
	translate.Kind = "translation"
	requireAfterFailure(t, checkAfterJobTask(translate), http.StatusConflict, "after_job_unsupported")

	agent := afterTestTask("waiting_for_review")
	assignee := "agent"
	agent.AssigneeType = &assignee
	requireAfterFailure(t, checkAfterJobTask(agent), http.StatusConflict, "after_job_unsupported")

	external := afterTestTask("waiting_for_review")
	external.External = true
	requireAfterFailure(t, checkAfterJobTask(external), http.StatusConflict, "after_job_unsupported")

	noProject := afterTestTask("waiting_for_review")
	noProject.ProjectID = nil
	requireAfterFailure(t, checkAfterJobTask(noProject), http.StatusConflict, "after_job_unsupported")
}

func TestCheckAfterJobEarlier(t *testing.T) {
	task := afterTestTask("waiting_for_review")
	project, other := "project_1", "project_2"
	earlier := func(status string) afterJobEarlier {
		return afterJobEarlier{ID: "job_earlier", ProjectID: &project, Status: status}
	}

	for _, status := range []string{"queued", "running", "waiting_for_review", "succeeded"} {
		require.NoError(t, checkAfterJobEarlier(task, earlier(status)), status)
	}

	self := earlier("running")
	self.ID = task.ID
	requireAfterFailure(t, checkAfterJobEarlier(task, self), http.StatusBadRequest, "invalid_after_job")

	elsewhere := earlier("running")
	elsewhere.ProjectID = &other
	requireAfterFailure(t, checkAfterJobEarlier(task, elsewhere), http.StatusBadRequest, "invalid_after_job")

	noProject := earlier("running")
	noProject.ProjectID = nil
	requireAfterFailure(t, checkAfterJobEarlier(task, noProject), http.StatusBadRequest, "invalid_after_job")

	for _, status := range []string{"failed", "cancelled"} {
		requireAfterFailure(t, checkAfterJobEarlier(task, earlier(status)), http.StatusConflict, "after_job_not_open")
	}

	synced := earlier("running")
	synced.External = true
	requireAfterFailure(t, checkAfterJobEarlier(task, synced), http.StatusConflict, "after_job_not_open")

	// The earlier job comes after the task already, two steps back: a loop.
	loop := earlier("queued")
	loop.Ancestors = []string{"job_middle", task.ID}
	requireAfterFailure(t, checkAfterJobEarlier(task, loop), http.StatusConflict, "after_job_cycle")

	unrelated := earlier("queued")
	unrelated.Ancestors = []string{"job_translate"}
	require.NoError(t, checkAfterJobEarlier(task, unrelated))
}

func TestStatusAfterJob(t *testing.T) {
	status := func(value string) *string { return &value }
	require.Equal(t, "waiting_for_review", statusAfterJob(nil), "a task that comes after nothing is open")
	require.Equal(t, "waiting_for_review", statusAfterJob(status("succeeded")), "a task after a done job is open")
	for _, earlier := range []string{"queued", "running", "waiting_for_review"} {
		require.Equal(t, "queued", statusAfterJob(status(earlier)), "a task after an unfinished job waits")
	}
}

func TestOrgJobAfter(t *testing.T) {
	put := func(f taskFixture, jobID string, body any) *httptest.ResponseRecorder {
		return projectMutationRequest(f.jobs, f.scope, http.MethodPut, f.scope.OrgPath("/jobs/"+jobID+"/after"), body)
	}
	candidates := func(t *testing.T, f taskFixture, jobID, query string) []string {
		t.Helper()
		rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs/"+jobID+"/after-candidates"+query))
		return decodeProjectJobIDs(t, rec)
	}

	t.Run("makes a task wait for another, and opens it again", func(t *testing.T) {
		captureJobActions(t, nil)
		f := newTaskFixture(t, "admin")
		first, second := f.mustTask(t, taskSeed{}), f.mustTask(t, taskSeed{})

		rec := put(f, second, map[string]any{"afterJobId": first})
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"job":{"id":"`+second+`","afterJobId":"`+first+`","status":"queued"}}`, rec.Body.String())
		require.Equal(t, "queued", f.jobStatus(t, second))
		require.Equal(t, 1, jobChangeCount(t, f.scope, second, "job.status_changed"))

		// The same choice again changes nothing.
		require.Equal(t, http.StatusOK, put(f, second, map[string]any{"afterJobId": first}).Code)
		require.Equal(t, 1, jobChangeCount(t, f.scope, second, "job.status_changed"))

		rec = put(f, second, map[string]any{"afterJobId": nil})
		require.JSONEq(t, `{"job":{"id":"`+second+`","afterJobId":null,"status":"waiting_for_review"}}`, rec.Body.String())
		require.Equal(t, "waiting_for_review", f.jobStatus(t, second))
	})

	t.Run("is open at once after a finished task", func(t *testing.T) {
		captureJobActions(t, nil)
		f := newTaskFixture(t, "admin")
		done, task := f.mustTask(t, taskSeed{status: "succeeded"}), f.mustTask(t, taskSeed{})
		rec := put(f, task, map[string]any{"afterJobId": done})
		require.JSONEq(t, `{"job":{"id":"`+task+`","afterJobId":"`+done+`","status":"waiting_for_review"}}`, rec.Body.String())
	})

	t.Run("refuses a loop, a dead end and a task it cannot find", func(t *testing.T) {
		captureJobActions(t, nil)
		f := newTaskFixture(t, "admin")
		first := f.mustTask(t, taskSeed{})
		second := f.mustTask(t, taskSeed{status: "queued", after: &first})
		third := f.mustTask(t, taskSeed{status: "queued", after: &second})
		cancelled := f.mustTask(t, taskSeed{status: "cancelled"})
		requireJobError(t, put(f, first, map[string]any{"afterJobId": first}), http.StatusBadRequest, "invalid_after_job")
		requireJobError(t, put(f, first, map[string]any{"afterJobId": third}), http.StatusConflict, "after_job_cycle")
		requireJobError(t, put(f, first, map[string]any{"afterJobId": cancelled}), http.StatusConflict, "after_job_not_open")
		requireJobError(t, put(f, first, map[string]any{"afterJobId": "job_missing"}), http.StatusBadRequest, "after_job_not_found")
		requireJobError(t, put(f, cancelled, map[string]any{"afterJobId": first}), http.StatusConflict, "job_action_unavailable")
		requireJobError(t, put(f, "job_missing", map[string]any{"afterJobId": first}), http.StatusNotFound, "job_not_found")
		require.Equal(t, "waiting_for_review", f.jobStatus(t, first))

		other := newTaskFixture(t, "admin")
		foreign := other.mustTask(t, taskSeed{})
		requireJobError(t, put(f, first, map[string]any{"afterJobId": foreign}), http.StatusBadRequest, "after_job_not_found")
	})

	t.Run("is for managers and the task's creator", func(t *testing.T) {
		captureJobActions(t, nil)
		f := newTaskFixture(t, "translator")
		f.scope.MustTeam(t, "default", "Default", "member")
		first, second := f.mustTask(t, taskSeed{}), f.mustTask(t, taskSeed{})
		requireJobError(t, put(f, second, map[string]any{"afterJobId": first}), http.StatusForbidden, "forbidden")

		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set created_by_user_id = $2 where id = $1`, second, f.scope.UserID)
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, put(f, second, map[string]any{"afterJobId": first}).Code)
	})

	t.Run("lists only tasks it may come after", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		task := f.mustTask(t, taskSeed{})
		later := f.mustTask(t, taskSeed{status: "queued", after: &task})
		f.mustTask(t, taskSeed{status: "queued", after: &later})
		f.mustTask(t, taskSeed{status: "succeeded"})
		synced := f.mustTask(t, taskSeed{})
		mustExternalJobDetails(t, f.scope, synced, "synced", `[]`)
		titled, plain := f.mustTask(t, taskSeed{}), f.mustTask(t, taskSeed{})
		_, err := f.scope.Pool.Exec(t.Context(), `
            update jobs set input_payload = jsonb_set(input_payload, '{metadata,title}', '"Spring 100% sale"') where id = $1`, titled)
		require.NoError(t, err)

		require.ElementsMatch(t, []string{titled, plain}, candidates(t, f, task, ""))
		require.Equal(t, []string{titled}, candidates(t, f, task, "?q=100%25%20SALE"))
		require.Equal(t, []string{plain}, candidates(t, f, task, "?q="+plain))
		require.Len(t, candidates(t, f, task, "?limit=1"), 1)
		for _, query := range []string{"?limit=0", "?limit=x", "?q=" + strings.Repeat("a", 201)} {
			rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs/"+task+"/after-candidates"+query))
			requireJobError(t, rec, http.StatusBadRequest, "invalid_after_job")
		}
	})
}
