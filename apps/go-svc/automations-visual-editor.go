package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
)

// What the workflow editor needs besides the workflow: saved credentials, language groups, past
// syncs to test with, the count of work a step covers, and stopping or retrying a run. The web app
// keeps the queries (src/lib/automations/iris-workflow-actions.ts): it holds the key that encrypts
// credentials and the code that works out a step's work. Only people who manage automations get here,
// and those can open every project of the workspace.

func (api *automationAPI) registerWorkflowEditor(route func(string, func(*http.Request, automationActor) (any, int, error))) {
	visual := orgRoutePrefix + "/visual-workflows"
	groups := orgRoutePrefix + "/language-groups"
	batches := orgRoutePrefix + "/visual-workflow-batches"
	route("GET "+visual+"/credentials", workflowEditorAction("visual_workflow_credentials", nil))
	route("POST "+visual+"/credentials", workflowEditorAction("visual_workflow_credential_create", nil))
	route("GET "+visual+"/{visualWorkflowId}/test-setup", bindActor(api, (*automationAPI).visualWorkflowTestSetup))
	route("POST "+visual+"/{visualWorkflowId}/runs/{runId}/cancel", bindActor(api, (*automationAPI).cancelVisualWorkflowRun))
	route("POST "+visual+"/{visualWorkflowId}/runs/{runId}/retry", bindActor(api, (*automationAPI).retryVisualWorkflowRun))
	route("GET "+batches, workflowEditorAction("visual_workflow_batches", workflowBatchPayload))
	route("GET "+batches+"/{batchId}/trigger-data", workflowEditorAction("visual_workflow_batch_trigger_data", workflowBatchPayload))
	route("POST "+orgRoutePrefix+"/visual-workflow-scope/preview", workflowEditorAction("visual_workflow_scope_preview", nil))
	route("GET "+groups, workflowEditorAction("language_groups", nil))
	route("POST "+groups, workflowEditorAction("language_group_create", nil))
	route("PATCH "+groups+"/{groupId}", workflowEditorAction("language_group_update", languageGroupPayload))
	route("DELETE "+groups+"/{groupId}", deleteLanguageGroup)
}

// workflowEditorAction sends a request to the web app: what payload reads from the address, and the
// body of a request that has one.
func workflowEditorAction(action string, payload func(*http.Request) map[string]any) func(*http.Request, automationActor) (any, int, error) {
	return func(r *http.Request, actor automationActor) (any, int, error) {
		values := map[string]any{}
		if payload != nil {
			values = payload(r)
		}
		if r.Method == http.MethodPost || r.Method == http.MethodPatch {
			body, err := readAutomationJSONMap(r)
			if err != nil {
				return nil, 0, err
			}
			values["body"] = body
		}
		return callAutomationWorkflow(r.Context(), action, automationWorkflowPayload(actor, values))
	}
}

// visualWorkflowTestSetup answers with the test data and test run choices saved with the draft. They
// have a route of their own because they can hold real values copied from a run, and only the editor
// needs them.
func (api *automationAPI) visualWorkflowTestSetup(r *http.Request, actor automationActor) (any, int, error) {
	id, err := automationIDParam(r, "visualWorkflowId", "visual_workflow_not_found")
	if err != nil {
		return nil, 0, err
	}
	if _, err := api.loadVisualWorkflow(r.Context(), actor.organizationID, id); err != nil {
		return nil, 0, err
	}
	return callAutomationWorkflow(r.Context(), "visual_workflow_test_setup",
		automationWorkflowPayload(actor, map[string]any{"visualWorkflowId": id}))
}

// encryptVisualWorkflowTestSetup has the web app check a test setup and encrypt it, without the steps
// that the definition no longer has. go-svc then stores it with the draft, under one revision check.
func encryptVisualWorkflowTestSetup(ctx context.Context, actor automationActor, write visualWorkflowWrite) ([]byte, error) {
	var definition struct {
		Nodes []struct {
			ID string `json:"id"`
		} `json:"nodes"`
	}
	if err := json.Unmarshal(write.definition, &definition); err != nil {
		return nil, err
	}
	nodeIDs := make([]string, 0, len(definition.Nodes))
	for _, node := range definition.Nodes {
		nodeIDs = append(nodeIDs, node.ID)
	}
	result, _, err := callAutomationWorkflow(ctx, "visual_workflow_test_setup_encrypt",
		automationWorkflowPayload(actor, map[string]any{"testSetup": write.testSetup, "nodeIds": nodeIDs}))
	if err != nil {
		return nil, err
	}
	answer, _ := result.(map[string]any)
	encrypted, ok := answer["encryptedTestSetup"].(map[string]any)
	if !ok || len(encrypted) == 0 {
		return nil, errors.New("the web app answered without an encrypted test setup")
	}
	return json.Marshal(encrypted)
}

func workflowBatchPayload(r *http.Request) map[string]any {
	query := r.URL.Query()
	values := map[string]any{"projectId": strings.TrimSpace(query.Get("projectId"))}
	if batchID := r.PathValue("batchId"); batchID != "" {
		values["batchId"] = batchID
	}
	if workflowID := query.Get("workflowId"); workflowID != "" {
		values["workflowId"] = workflowID
	}
	return values
}

func languageGroupPayload(r *http.Request) map[string]any {
	return map[string]any{"groupId": r.PathValue("groupId")}
}

func deleteLanguageGroup(r *http.Request, actor automationActor) (any, int, error) {
	if _, _, err := callAutomationWorkflow(r.Context(), "language_group_delete",
		automationWorkflowPayload(actor, languageGroupPayload(r))); err != nil {
		return nil, 0, err
	}
	return nil, http.StatusNoContent, nil
}

func (api *automationAPI) cancelVisualWorkflowRun(r *http.Request, actor automationActor) (any, int, error) {
	return api.changeVisualWorkflowRun(r, actor, "visual_workflow_run_cancel")
}

func (api *automationAPI) retryVisualWorkflowRun(r *http.Request, actor automationActor) (any, int, error) {
	return api.changeVisualWorkflowRun(r, actor, "visual_workflow_run_retry")
}

// changeVisualWorkflowRun lets the web app stop or restart a run, then answers with the run as the
// other run routes show it.
func (api *automationAPI) changeVisualWorkflowRun(r *http.Request, actor automationActor, action string) (any, int, error) {
	ctx := r.Context()
	workflowID, err := automationIDParam(r, "visualWorkflowId", "visual_workflow_not_found")
	if err != nil {
		return nil, 0, err
	}
	runID, err := automationIDParam(r, "runId", "visual_workflow_run_not_found")
	if err != nil {
		return nil, 0, err
	}
	body, err := readAutomationJSONMap(r)
	if err != nil {
		return nil, 0, err
	}
	if _, err := api.loadVisualWorkflowRun(ctx, actor.organizationID, workflowID, runID); err != nil {
		return nil, 0, err
	}
	if _, _, err := callAutomationWorkflow(ctx, action, automationWorkflowPayload(actor, map[string]any{
		"visualWorkflowId": workflowID, "runId": runID, "body": body,
	})); err != nil {
		return nil, 0, err
	}
	run, err := api.loadVisualWorkflowRun(ctx, actor.organizationID, workflowID, runID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"run": run}, http.StatusAccepted, nil
}
