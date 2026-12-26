package main

import (
	"net/http"
	"strings"
)

// The code repositories a project's strings are used in live in the web app, with the rules for
// what a repository's name may be (src/lib/projects/iris-repository-actions.ts). These routes check
// who asks and pass it on.

// projectRepositoriesHandler is for everyone who can open the project.
func (api *projectAPI) projectRepositoriesHandler(r *http.Request, actor projectActor) (any, int, error) {
	projectID := strings.TrimSpace(r.PathValue("projectId"))
	if err := api.requireReadableNativeProject(r.Context(), actor, projectID); err != nil {
		return nil, 0, err
	}
	return callProjectWorkflow(r.Context(), "repositories_get", workflowPayload(actor, projectID, nil))
}

func (api *projectAPI) updateProjectRepositoriesHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	projectID := strings.TrimSpace(r.PathValue("projectId"))
	if err := api.requireAccessibleNativeProject(r.Context(), actor, projectID); err != nil {
		return nil, 0, err
	}
	if _, err := api.requireProjectManagement(r.Context(), actor, projectID); err != nil {
		return nil, 0, err
	}
	var body struct {
		Repositories []map[string]any `json:"repositories"`
	}
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	// Leaving them out must not unlink every repository.
	if body.Repositories == nil {
		return nil, 0, invalidProjectPayload()
	}
	payload := workflowPayload(actor, projectID, map[string]any{"repositories": body.Repositories})
	return callProjectWorkflow(r.Context(), "repositories_save", payload)
}
