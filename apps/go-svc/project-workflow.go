package main

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/webworkflow"
)

const (
	projectWorkflowPath    = "/api/internal/iris/project-action"
	jobWorkflowPath        = webworkflow.JobActionPath
	projectWorkflowTimeout = webworkflow.Timeout
)

// callProjectWorkflow asks the web app to run a file action with the signed-in member. The web
// app keeps the workflow and storage code.
func callProjectWorkflow(ctx context.Context, action string, payload map[string]any) (any, int, error) {
	return callWebWorkflow(ctx, projectWorkflowPath, action, payload)
}

// callJobWorkflow asks the web app to run the part of a job action that needs its queues or
// workflow code (src/lib/projects/jobs/go-svc-job-actions.ts). go-svc has already checked the member may act on the
// job; the web app keeps the job to the organization.
func callJobWorkflow(ctx context.Context, actor projectActor, action string, extra map[string]any) (any, int, error) {
	payload := map[string]any{}
	for key, value := range extra {
		payload[key] = value
	}
	payload["organizationId"] = actor.organizationID
	payload["userId"] = actor.userID
	return callWebWorkflow(ctx, jobWorkflowPath, action, payload)
}

func callWebWorkflow(ctx context.Context, path, action string, payload map[string]any) (any, int, error) {
	result, status, err := webworkflow.Call(ctx, path, action, payload)
	var failure *webworkflow.Error
	if errors.As(err, &failure) {
		return nil, 0, &projectError{
			status: failure.Status, code: failure.Code, message: failure.Message, details: failure.Details,
			workflowRejected: failure.Rejected,
		}
	}
	return result, status, err
}

// workflowRejected reports whether err says the web app definitely did not run a workflow
// action. Timeouts, lost connections, 5xx answers and unreadable responses are not
// rejections: the web app may have committed the action.
func workflowRejected(err error) bool {
	var failure *projectError
	return errors.As(err, &failure) && failure.workflowRejected
}

func workflowPayload(actor projectActor, projectID string, extra map[string]any) map[string]any {
	payload := map[string]any{}
	for key, value := range extra {
		payload[key] = value
	}
	// Actor and path identity win over the request body so a client cannot
	// impersonate another member or switch organizations.
	payload["organizationId"] = actor.organizationID
	payload["userId"] = actor.userID
	payload["projectId"] = projectID
	return payload
}

func (api *projectAPI) accessibleWorkflowProject(r *http.Request, actor projectActor) (string, error) {
	projectID := strings.TrimSpace(r.PathValue("projectId"))
	// Grant-only people pass here; each action then holds them to their grants.
	if err := api.requireReadableNativeProject(r.Context(), actor, projectID); err != nil {
		return "", err
	}
	return projectID, nil
}

func (api *projectAPI) downloadFileHandler(r *http.Request, actor projectActor) (any, int, error) {
	projectID, err := api.accessibleWorkflowProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	query := r.URL.Query()
	return callProjectWorkflow(r.Context(), "download_file", workflowPayload(actor, projectID, map[string]any{
		"sourcePath": query.Get("sourcePath"),
		"locale":     query.Get("locale"),
	}))
}
