package main

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/google/uuid"
)

// Applying a job template makes its chain of tasks in a project, with the AI translation job per
// file a template can start with. go-svc checks who may apply it and to which project; the web app
// makes the jobs (src/lib/projects/job-templates/apply-job-template.ts) through the job action
// bridge, because the AI jobs start on its workflow queue.
const (
	jobTemplateApplyAction       = "job_template_apply"
	jobTemplateIdempotencyHeader = "Idempotency-Key"
	jobTemplateIdempotencyMaxLen = 255
	jobTemplateReplayedHeader    = "Idempotent-Replayed"
)

// projectResponseHeaders is a handler's response with headers to send before it.
type projectResponseHeaders struct {
	headers map[string]string
	body    any
}

// registerJobTemplateApply gives the route the workflow timeout: an apply makes every task of
// every chain at once.
func (api *projectAPI) registerJobTemplateApply(mux *http.ServeMux, verifier SessionVerifier) {
	registerAuthenticated(mux, verifier, "POST "+orgRoutePrefix+"/job-templates/{templateId}/apply",
		api.handleWith(bindActor(api, (*projectAPI).applyJobTemplateHandler), false, projectBodyLimit, projectWorkflowTimeout))
}

type jobTemplateApplyResult struct {
	Application json.RawMessage `json:"application"`
	Replayed    bool            `json:"replayed"`
}

func (api *projectAPI) applyJobTemplateHandler(r *http.Request, actor projectActor) (any, int, error) {
	templateID, err := uuid.Parse(strings.TrimSpace(r.PathValue("templateId")))
	if err != nil {
		return nil, 0, projectFailure(http.StatusBadRequest, "invalid_job_template_id", "Invalid job template ID")
	}
	if !actor.canCreateJobs() {
		return nil, 0, projectForbidden()
	}
	dryRun := r.URL.Query().Get("dryRun") == "true"
	idempotencyKey, err := jobTemplateIdempotencyKey(r)
	if err != nil {
		return nil, 0, err
	}
	// The web app checks the whole body against the template; here only the project it names.
	var body map[string]any
	if err := decodeProjectBody(r, &body); err != nil || body == nil {
		return nil, 0, projectFailure(http.StatusBadRequest, jobTemplateInvalidPayload, "Job template payload is invalid.")
	}
	projectID, _ := body["projectId"].(string)
	projectID = strings.TrimSpace(projectID)
	if projectID == "" {
		return nil, 0, projectFailure(http.StatusBadRequest, jobTemplateInvalidPayload, "Job template payload is invalid.")
	}
	if err := api.requireAccessibleNativeProject(r.Context(), actor, projectID); err != nil {
		return nil, 0, err
	}
	body["projectId"] = projectID

	payload := map[string]any{"templateId": templateID.String(), "body": body, "dryRun": dryRun}
	if idempotencyKey != "" {
		payload["idempotencyKey"] = idempotencyKey
	}
	raw, _, err := callJobWorkflow(r.Context(), actor, jobTemplateApplyAction, payload)
	if err != nil {
		return nil, 0, err
	}
	encoded, err := json.Marshal(raw)
	if err != nil {
		return nil, 0, err
	}
	var result jobTemplateApplyResult
	if err := json.Unmarshal(encoded, &result); err != nil || len(result.Application) == 0 {
		return nil, 0, projectFailure(http.StatusBadGateway, "project_workflow_failed", "The web app returned an unexpected job template result.")
	}
	response := map[string]any{"application": result.Application}
	if result.Replayed {
		return projectResponseHeaders{headers: map[string]string{jobTemplateReplayedHeader: "true"}, body: response}, http.StatusOK, nil
	}
	if dryRun {
		return response, http.StatusOK, nil
	}
	return response, http.StatusCreated, nil
}

// jobTemplateIdempotencyKey reads the optional Idempotency-Key header: the same key and request
// return the first apply's chains instead of making new ones.
func jobTemplateIdempotencyKey(r *http.Request) (string, error) {
	values, present := r.Header[http.CanonicalHeaderKey(jobTemplateIdempotencyHeader)]
	if !present {
		return "", nil
	}
	key := strings.TrimSpace(strings.Join(values, ", "))
	if key == "" || utf16Length(key) > jobTemplateIdempotencyMaxLen {
		return "", projectFailure(http.StatusBadRequest, "invalid_idempotency_key", "Invalid idempotency key")
	}
	return key, nil
}
