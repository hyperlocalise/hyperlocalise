package main

import (
	"errors"
	"net/http"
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
