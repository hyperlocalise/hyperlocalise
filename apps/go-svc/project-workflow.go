package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/tmsauth"
)

const (
	projectWorkflowPath    = "/api/internal/iris/project-action"
	jobWorkflowPath        = "/api/internal/iris/job-action"
	projectWorkflowTimeout = 2 * time.Minute
)

// callProjectWorkflow asks the web app to run a file, job, QA, or query action
// with the signed-in member. The web app keeps the workflow and storage code.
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
	baseURL := strings.TrimRight(tmsauth.BaseURLFromEnv(), "/")
	if baseURL == "" || strings.TrimSpace(os.Getenv("WORKOS_COOKIE_PASSWORD")) == "" {
		return nil, 0, &projectError{
			status: http.StatusServiceUnavailable, code: "project_workflow_unconfigured",
			message: "This action needs the web app workflow service.", workflowRejected: true,
		}
	}
	body, err := json.Marshal(map[string]any{"action": action, "payload": payload})
	if err != nil {
		return nil, 0, err
	}
	ctx, cancel := context.WithTimeout(ctx, projectWorkflowTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL+path, bytes.NewReader(body))
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set(serverCallTokenHeader, serverCallToken())
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Do(req)
	if err != nil {
		return nil, 0, projectFailure(http.StatusBadGateway, "project_workflow_unavailable", "The web app workflow service did not respond.")
	}
	defer func() { _ = resp.Body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 32<<20))
	if err != nil {
		return nil, 0, err
	}
	var decoded map[string]any
	decodeErr := error(nil)
	if len(raw) > 0 {
		decodeErr = json.Unmarshal(raw, &decoded)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		// A non-2xx status is an answer even when its body is not JSON.
		code, _ := decoded["error"].(string)
		message, _ := decoded["message"].(string)
		if code == "" {
			code = "project_workflow_failed"
		}
		if message == "" {
			message = "The web app workflow service rejected the action."
		}
		details, _ := decoded["details"].(map[string]any)
		return nil, 0, &projectError{
			status: resp.StatusCode, code: code, message: message, details: details,
			workflowRejected: resp.StatusCode >= 400 && resp.StatusCode < 500,
		}
	}
	if decodeErr != nil {
		return nil, 0, fmt.Errorf("project workflow: %w", decodeErr)
	}
	if result, ok := decoded["result"]; ok {
		return result, resp.StatusCode, nil
	}
	return decoded, resp.StatusCode, nil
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
	// Grant-only people pass here; the web app's action runner holds them to their grants.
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

func (api *projectAPI) translateFileHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canCreateJobs() {
		return nil, 0, projectForbidden()
	}
	return api.forwardFileAction(r, actor, "translate_file")
}

func (api *projectAPI) fileSettingsGetHandler(r *http.Request, actor projectActor) (any, int, error) {
	projectID, err := api.accessibleWorkflowProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	query := r.URL.Query()
	return callProjectWorkflow(r.Context(), "file_settings_get", workflowPayload(actor, projectID, map[string]any{
		"sourcePath": query.Get("sourcePath"),
		"kind":       query.Get("kind"),
	}))
}

func (api *projectAPI) fileSettingsPatchHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	return api.forwardFileAction(r, actor, "file_settings_patch")
}

func (api *projectAPI) useTranslationAsSourceHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	return api.forwardFileAction(r, actor, "use_translation_as_source")
}

func (api *projectAPI) nativeJobActionHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canWriteJobs() {
		return nil, 0, projectForbidden()
	}
	projectID, err := api.accessibleWorkflowProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body map[string]any
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	body["jobId"] = r.PathValue("jobId")
	return callProjectWorkflow(r.Context(), "job_action", workflowPayload(actor, projectID, body))
}

func (api *projectAPI) forwardFileAction(r *http.Request, actor projectActor, action string) (any, int, error) {
	projectID, err := api.accessibleWorkflowProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body map[string]any
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	if action == "file_settings_patch" || action == "use_translation_as_source" || action == "translate_file" || action == "create_job" {
		if err := api.rejectProtectedBranchWrite(r, actor, projectID, action, body); err != nil {
			return nil, 0, err
		}
	}
	return callProjectWorkflow(r.Context(), action, workflowPayload(actor, projectID, body))
}

func (api *projectAPI) importQueriesHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	return api.forwardFileAction(r, actor, "import_queries")
}

func (api *qaReportAPI) startProjectQaScanHandler(r *http.Request, actor qaReportActor) (any, int, error) {
	if !actor.canPromoteFindings() {
		return nil, 0, qaReportFailure(http.StatusForbidden, "forbidden", "Forbidden")
	}
	if _, err := api.withOwnedProject(r, actor); err != nil {
		return nil, 0, err
	}
	result, status, err := callProjectWorkflow(r.Context(), "qa_start", map[string]any{
		"organizationId": actor.organizationID,
		"userId":         actor.userID,
		"projectId":      strings.TrimSpace(r.PathValue("projectId")),
	})
	if err != nil {
		var failure *projectError
		if errors.As(err, &failure) {
			return nil, 0, qaReportFailure(failure.status, failure.code, failure.message)
		}
		return nil, 0, err
	}
	return result, status, nil
}

func (api *projectAPI) nativeJobCreate(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canCreateJobs() {
		return nil, 0, projectForbidden()
	}
	return api.forwardFileAction(r, actor, "create_job")
}
