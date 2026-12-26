package main

import (
	"fmt"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
)

// setFileHiddenHandler serves PUT …/files/hidden: a manager hides a native file from the content
// editor's files panel for everyone on the project, or brings it back. The file's strings keep
// their own hidden state; a file whose strings are all hidden stays hidden after this clears.
func (api *projectAPI) setFileHiddenHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canHideFiles() {
		return nil, 0, projectForbidden()
	}
	projectID, _, err := api.managedWorkflowProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body struct {
		SourcePath string `json:"sourcePath"`
		Branch     string `json:"branch"`
		IsHidden   *bool  `json:"isHidden"`
	}
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	sourcePath := normalizeWorkflowSourcePath(body.SourcePath)
	if sourcePath == "" || len(sourcePath) > projectFileHiddenMaxPathLength || body.IsHidden == nil ||
		len(body.Branch) > projectFileHiddenMaxBranchLength {
		return nil, 0, invalidProjectPayload()
	}
	ctx := r.Context()
	branch := nativeproject.ResolveBranchName(body.Branch)
	tag, err := api.pool.Exec(ctx, `
        update repository_source_files set is_hidden = $5, updated_at = now()
        where organization_id = $1 and project_id = $2 and source_path = $3 and branch_name = $4`,
		actor.organizationID, projectID, sourcePath, branch, *body.IsHidden)
	if err != nil {
		return nil, 0, fmt.Errorf("set file hidden: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return nil, 0, projectFailure(http.StatusNotFound, "file_not_found", "File not found")
	}
	return map[string]any{
		"file": map[string]any{"sourcePath": sourcePath, "branch": branch, "isFileHidden": *body.IsHidden},
	}, http.StatusOK, nil
}

const (
	projectFileHiddenMaxPathLength   = 1024
	projectFileHiddenMaxBranchLength = 256
)

// canHideFiles: hiding a file changes the files panel for the whole project, so it is for
// managers and above.
func (a projectActor) canHideFiles() bool {
	return !a.isVendor() && (a.role == "admin" || a.role == "localization_manager")
}
