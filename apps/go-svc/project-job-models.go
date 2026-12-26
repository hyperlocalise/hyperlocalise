package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
)

// The models a workspace can choose from, their prices and the rules for choosing one live in the
// web app (src/lib/projects/iris-job-model-actions.ts). go-svc checks who asks and passes it on.

// maxEstimatedAICostUSD is the most the web app's job route takes as an estimate.
const maxEstimatedAICostUSD = 1_000_000

// jobModelBody is the part of a new job's body that says which model does it.
type jobModelBody struct {
	// Model is a choice from the job-models route. Without it each language has the workspace's own.
	Model json.RawMessage `json:"model"`
	// EstimatedAICostUSD is what the dialog said the job costs, to compare with what it used.
	EstimatedAICostUSD *float64 `json:"estimatedAiCostUsd"`
}

func (b jobModelBody) hasModel() bool { return len(b.Model) > 0 && string(b.Model) != "null" }

// jobModel is the model of an AI translation as its job stores it.
type jobModel struct {
	modelMetadata map[string]string
	// modelSource says who pays: "managed", "byok", or "" for the models the workspace has set.
	modelSource   string
	estimatedCost *string
}

// pinJobModel asks the web app to check the model chosen for a job, and how the job stores it.
func (api *projectAPI) pinJobModel(ctx context.Context, actor projectActor, projectID string, body jobModelBody, locales []string) (jobModel, error) {
	pinned := jobModel{}
	if cost := body.EstimatedAICostUSD; cost != nil {
		if *cost < 0 || *cost > maxEstimatedAICostUSD {
			return pinned, invalidJobBody("Invalid cost estimate")
		}
		value := strconv.FormatFloat(*cost, 'f', 9, 64)
		pinned.estimatedCost = &value
	}
	if !body.hasModel() {
		return pinned, nil
	}
	result, _, err := callProjectWorkflow(ctx, "job_model_pin", workflowPayload(actor, projectID, map[string]any{
		"model": body.Model, "targetLocales": locales,
	}))
	if err != nil {
		return pinned, err
	}
	raw, err := json.Marshal(result)
	if err != nil {
		return pinned, fmt.Errorf("encode job model: %w", err)
	}
	var answer struct {
		Metadata map[string]string `json:"metadata"`
		Source   string            `json:"source"`
	}
	if err := json.Unmarshal(raw, &answer); err != nil {
		return pinned, fmt.Errorf("read job model: %w", err)
	}
	if len(answer.Metadata) == 0 {
		return pinned, errors.New("read job model: the web app named no model")
	}
	pinned.modelMetadata, pinned.modelSource = answer.Metadata, answer.Source
	return pinned, nil
}

// jobModelsHandler lists the models a new job can use, for people who create jobs.
func (api *projectAPI) jobModelsHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canCreateJobs() {
		return nil, 0, projectForbidden()
	}
	projectID, _, err := api.managedWorkflowProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	return callProjectWorkflow(r.Context(), "job_models_get", workflowPayload(actor, projectID, nil))
}

// jobCostEstimateHandler says what jobs would cost before they are created.
func (api *projectAPI) jobCostEstimateHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canCreateJobs() {
		return nil, 0, projectForbidden()
	}
	projectID, _, err := api.managedWorkflowProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body struct {
		Parts json.RawMessage `json:"parts"`
	}
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	return callProjectWorkflow(r.Context(), "job_cost_estimate", workflowPayload(actor, projectID, map[string]any{"parts": body.Parts}))
}
