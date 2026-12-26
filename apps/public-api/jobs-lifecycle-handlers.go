package main

import (
	"context"
	"errors"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
)

var jobLifecycleErrorResponses = []storeErrorResponse{
	{errJobActionUnavailable, http.StatusConflict, "job_action_unavailable", "Job action is not available"},
	{errJobManagementForbidden, http.StatusForbidden, "job_management_forbidden", jobManagementForbiddenMessage},
	{errNotTaskAssignee, http.StatusForbidden, "not_task_assignee", "Only the task's owner, a reviewer, or a manager can complete this task"},
	{errTaskAlreadyClaimed, http.StatusConflict, "task_already_claimed", "Someone else claimed this task"},
	{errNotInTaskAudience, http.StatusForbidden, "not_in_task_audience", "You are not one of the people this task was given to"},
}

// jobComplete marks an open task for people done, as Mark done in the app.
func (s apiServer) jobComplete(w http.ResponseWriter, r *http.Request) {
	s.jobLifecycle(w, r, "complete job", resourceStore.completeJob)
}

// jobCancel cancels a queued, running, or waiting-for-review job, as Cancel in the app. With
// cascade=true it also cancels every unfinished job that comes after it; without, the tasks that
// come after it keep waiting, as only a job marked done opens the next.
func (s apiServer) jobCancel(w http.ResponseWriter, r *http.Request) {
	if r.URL.Query().Get("cascade") == "true" {
		s.jobLifecycle(w, r, "cancel job", resourceStore.cancelJobWithLater)
		return
	}
	s.jobLifecycle(w, r, "cancel job", resourceStore.cancelJob)
}

// jobClaim gives an unclaimed task to the key's owner, as Claim in the app.
func (s apiServer) jobClaim(w http.ResponseWriter, r *http.Request) {
	s.jobLifecycle(w, r, "claim job", resourceStore.claimJob)
}

// jobRelease gives a task the key's owner holds back to its assignees, as Give back in the app.
func (s apiServer) jobRelease(w http.ResponseWriter, r *http.Request) {
	s.jobLifecycle(w, r, "release job", resourceStore.releaseJob)
}

// jobLifecycle takes the action as a method expression, so it is only called once the store is
// known to be set.
func (s apiServer) jobLifecycle(w http.ResponseWriter, r *http.Request, operation string,
	action func(resourceStore, context.Context, principal, string) (job, error),
) {
	if !allowMethods(w, r, http.MethodPost) {
		return
	}
	jobID, ok := pathID(w, r, "jobId")
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "jobs:write")
	if !ok {
		return
	}
	item, err := action(s.store, r.Context(), p, jobID)
	var findings mustFixFindingsError
	if errors.As(err, &findings) {
		servicelog.NoteCode(w, "qa_must_fix_findings")
		writeJSON(w, http.StatusConflict, struct {
			Error   string         `json:"error"`
			Message string         `json:"message"`
			Details map[string]int `json:"details"`
		}{
			"qa_must_fix_findings", "Fix the open must-fix QA findings before completing this task",
			map[string]int{"count": findings.Count},
		})
		return
	}
	if err != nil {
		for _, response := range jobLifecycleErrorResponses {
			if errors.Is(err, response.err) {
				writeError(w, response.status, response.code, response.message)
				return
			}
		}
		writeJobStoreError(w, err, operation)
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Job job `json:"job"`
	}{item})
}
