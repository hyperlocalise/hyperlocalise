package main

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
)

func (api *projectAPI) listBranchesHandler(r *http.Request, actor projectActor) (any, int, error) {
	projectID, err := api.readableBranchProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	grants, err := api.projectGrants(r.Context(), actor, projectID)
	if err != nil {
		return nil, 0, err
	}
	if err := nativeproject.EnsureDefaultBranch(r.Context(), api.pool, actor.organizationID, projectID, actor.userID); err != nil {
		return nil, 0, err
	}
	branches, err := nativeproject.ListBranches(r.Context(), api.pool, projectID)
	if err != nil {
		return nil, 0, err
	}
	canManage := actor.canMutateProjects() && (grants == nil || grants.AllowsAllLocales(projectGrantManage))
	return map[string]any{"branches": branches, "canManage": canManage}, http.StatusOK, nil
}

func (api *projectAPI) createBranchHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	projectID, err := api.managedBranchProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body struct {
		Name           string  `json:"name"`
		Title          *string `json:"title"`
		BaseBranchName *string `json:"baseBranchName"`
		Clone          *bool   `json:"clone"`
	}
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	if err := nativeproject.EnsureDefaultBranch(r.Context(), api.pool, actor.organizationID, projectID, actor.userID); err != nil {
		return nil, 0, err
	}
	branch, err := nativeproject.CreateBranch(r.Context(), api.pool, nativeproject.CreateBranchInput{
		OrganizationID:  actor.organizationID,
		ProjectID:       projectID,
		Name:            body.Name,
		Title:           body.Title,
		BaseBranchName:  body.BaseBranchName,
		CreatedByUserID: actor.userID,
		Clone:           body.Clone,
	})
	if err != nil {
		return nil, 0, branchFailure(err)
	}
	api.publishBranchActivity(r.Context(), actor, "project_branch_created", projectID, body.Name, nil)
	return map[string]any{"branch": branch}, http.StatusCreated, nil
}

func (api *projectAPI) updateBranchHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	projectID, name, err := api.managedBranchParams(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var raw map[string]json.RawMessage
	if err := decodeProjectBody(r, &raw); err != nil {
		return nil, 0, err
	}
	input := nativeproject.UpdateBranchInput{ProjectID: projectID, Name: name}
	if title, ok := raw["title"]; ok {
		input.TitleSet = true
		if string(title) != "null" {
			var value string
			if err := json.Unmarshal(title, &value); err != nil {
				return nil, 0, projectFailure(http.StatusBadRequest, "invalid_project_branch_payload", "Invalid branch update")
			}
			input.Title = &value
		}
	}
	if protected, ok := raw["isProtected"]; ok {
		var value bool
		if err := json.Unmarshal(protected, &value); err != nil {
			return nil, 0, projectFailure(http.StatusBadRequest, "invalid_project_branch_payload", "Invalid branch update")
		}
		input.IsProtected = &value
	}
	if !input.TitleSet && input.IsProtected == nil {
		return nil, 0, projectFailure(http.StatusBadRequest, "invalid_project_branch_payload", "Invalid branch update")
	}
	branch, err := nativeproject.UpdateBranch(r.Context(), api.pool, input)
	if err != nil {
		return nil, 0, branchFailure(err)
	}
	changedFields := []string{}
	if input.TitleSet {
		changedFields = append(changedFields, "title")
	}
	if input.IsProtected != nil {
		changedFields = append(changedFields, "isProtected")
	}
	api.publishBranchActivity(r.Context(), actor, "project_branch_updated", projectID, name, map[string]any{"changedFields": changedFields})
	return map[string]any{"branch": branch}, http.StatusOK, nil
}

func (api *projectAPI) deleteBranchHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	projectID, name, err := api.managedBranchParams(r, actor)
	if err != nil {
		return nil, 0, err
	}
	removed, err := nativeproject.DeleteBranch(r.Context(), api.pool, projectID, name, actor.userID)
	if err != nil {
		return nil, 0, branchFailure(err)
	}
	api.deleteScreenshotObjects(r.Context(), removed)
	api.publishBranchActivity(r.Context(), actor, "project_branch_deleted", projectID, name, nil)
	return nil, http.StatusNoContent, nil
}

// previewMergeHandler shows strings of every language, so a grant opens it only to someone who
// may also run the merge.
func (api *projectAPI) previewMergeHandler(r *http.Request, actor projectActor) (any, int, error) {
	projectID, err := normalizedNativeProjectID(r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	accessSQL := formatQaProjectTeamAccessSQL(3, 4, 2)
	if actor.canMutateProjects() {
		accessSQL = formatProjectManageAccessSQL(3, 4, 2)
	}
	if err := api.requireNativeProjectWith(r.Context(), actor, projectID, accessSQL); err != nil {
		return nil, 0, err
	}
	name, err := branchNameParam(r)
	if err != nil {
		return nil, 0, err
	}
	var target *string
	if raw := strings.TrimSpace(r.URL.Query().Get("targetName")); raw != "" {
		if !nativeproject.ValidBranchName(raw) {
			return nil, 0, projectFailure(http.StatusBadRequest, "invalid_branch_name", "Enter a valid branch name.")
		}
		normalized := nativeproject.NormalizeBranchName(raw)
		target = &normalized
	}
	changes, err := nativeproject.PreviewMerge(r.Context(), api.pool, projectID, name, target)
	if err != nil {
		return nil, 0, branchFailure(err)
	}
	return map[string]any{"changes": changes}, http.StatusOK, nil
}

func (api *projectAPI) mergeBranchHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	projectID, name, err := api.managedBranchParams(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body struct {
		TargetName  *string `json:"targetName"`
		Strategy    string  `json:"strategy"`
		DeleteAfter *bool   `json:"deleteAfter"`
		// PropagateRemovals hides on the target the keys the branch removed.
		PropagateRemovals bool `json:"propagateRemovals"`
	}
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	if !nativeproject.ValidStrategy(body.Strategy) {
		return nil, 0, projectFailure(http.StatusBadRequest, "invalid_project_branch_payload", "Invalid merge")
	}
	branch, removed, err := nativeproject.MergeBranch(r.Context(), api.pool, nativeproject.MergeBranchInput{
		ProjectID:   projectID,
		SourceName:  name,
		TargetName:  body.TargetName,
		Strategy:    body.Strategy,
		DeleteAfter: body.DeleteAfter,

		PropagateRemovals: body.PropagateRemovals,
		ActorUserID:       actor.userID,
	})
	if err != nil {
		return nil, 0, branchFailure(err)
	}
	api.deleteScreenshotObjects(r.Context(), removed)
	var mergeExtra map[string]any
	if body.TargetName != nil && strings.TrimSpace(*body.TargetName) != "" {
		mergeExtra = map[string]any{"targetBranchName": nativeproject.NormalizeBranchName(*body.TargetName)}
	}
	api.publishBranchActivity(r.Context(), actor, "project_branch_merged", projectID, name, mergeExtra)
	return map[string]any{"branch": branch}, http.StatusOK, nil
}

func (api *projectAPI) syncBranchHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	projectID, name, err := api.managedBranchParams(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body struct {
		Strategy string `json:"strategy"`
	}
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	if !nativeproject.ValidStrategy(body.Strategy) {
		return nil, 0, projectFailure(http.StatusBadRequest, "invalid_project_branch_payload", "Invalid sync")
	}
	branch, err := nativeproject.SyncBranch(r.Context(), api.pool, projectID, name, body.Strategy)
	if err != nil {
		return nil, 0, branchFailure(err)
	}
	api.publishBranchActivity(r.Context(), actor, "project_branch_synced", projectID, name, nil)
	return map[string]any{"branch": branch}, http.StatusOK, nil
}

// deleteScreenshotObjects removes images no screenshot points at any more. A failure leaves an
// orphaned object behind, which is logged and does not fail the branch change.
func (api *projectAPI) deleteScreenshotObjects(ctx context.Context, objects []nativeproject.ScreenshotObject) {
	if api.objects == nil {
		return
	}
	for _, object := range objects {
		store, err := api.objects.Resolve(object.Location)
		if err == nil {
			err = store.Delete(ctx, object.Key)
		}
		if err != nil {
			slog.WarnContext(ctx, "visual_context_object_delete_failed", "object_location", object.Location, "error", err)
		}
	}
}

func (api *projectAPI) readableBranchProject(r *http.Request, actor projectActor) (string, error) {
	projectID, err := normalizedNativeProjectID(r.PathValue("projectId"))
	if err != nil {
		return "", err
	}
	if err := api.requireReadableNativeProject(r.Context(), actor, projectID); err != nil {
		return "", err
	}
	return projectID, nil
}

// managedBranchProject is the project of a branch change. A branch holds every language, so a
// grant must let the person manage them all.
func (api *projectAPI) managedBranchProject(r *http.Request, actor projectActor) (string, error) {
	projectID, err := api.readableBranchProject(r, actor)
	if err != nil {
		return "", err
	}
	if _, err := api.requireProjectManagement(r.Context(), actor, projectID); err != nil {
		return "", err
	}
	return projectID, nil
}

// managedBranchParams is the project and the branch name of a branch change.
func (api *projectAPI) managedBranchParams(r *http.Request, actor projectActor) (string, string, error) {
	projectID, err := api.managedBranchProject(r, actor)
	if err != nil {
		return "", "", err
	}
	name, err := branchNameParam(r)
	return projectID, name, err
}

func branchNameParam(r *http.Request) (string, error) {
	name := nativeproject.NormalizeBranchName(r.PathValue("branchName"))
	if !nativeproject.ValidBranchName(name) {
		return "", projectFailure(http.StatusBadRequest, "invalid_branch_name", "Enter a valid branch name.")
	}
	return name, nil
}

func branchFailure(err error) error {
	code, ok := nativeproject.AsError(err)
	if !ok {
		return err
	}
	switch code {
	case "invalid_branch_name":
		return projectFailure(http.StatusBadRequest, code, "Enter a valid branch name.")
	case "invalid_branch_title":
		return projectFailure(http.StatusBadRequest, code, "Title must be 256 characters or fewer.")
	case "branch_not_found":
		return projectFailure(http.StatusNotFound, code, "Branch not found.")
	case "branch_name_taken":
		return projectFailure(http.StatusConflict, code, "A branch with this name already exists.")
	case "default_branch_required":
		return projectFailure(http.StatusBadRequest, code, "The default branch is required.")
	case "protected_branch":
		return projectFailure(http.StatusConflict, code, "This branch is protected.")
	case nativeproject.ArchivedCode:
		return projectFailure(http.StatusConflict, code, nativeproject.ArchivedMessage)
	case "cannot_delete_default":
		return projectFailure(http.StatusConflict, code, "The default branch cannot be deleted.")
	case "cannot_delete_with_children":
		return projectFailure(http.StatusConflict, code, "Delete or merge child branches first.")
	case "cannot_merge_into_self":
		return projectFailure(http.StatusBadRequest, code, "Choose a different branch to merge into.")
	case "cannot_merge_merged_branch":
		return projectFailure(http.StatusConflict, code, "This branch is already merged.")
	case "branch_busy":
		return projectFailure(http.StatusConflict, code, "People are saving strings on these branches. Nothing was changed. Try again in a moment.")
	case "has_child_branches":
		return projectFailure(http.StatusConflict, code, "Merge or delete child branches first.")
	default:
		return projectFailure(http.StatusBadRequest, code, "Invalid branch")
	}
}

func (api *projectAPI) assertProjectBranchWritable(r *http.Request, actor projectActor, projectID, branch string) error {
	if err := nativeproject.EnsureDefaultBranch(r.Context(), api.pool, actor.organizationID, projectID, actor.userID); err != nil {
		return err
	}
	if _, err := nativeproject.AssertWritable(r.Context(), api.pool, projectID, branch); err != nil {
		return branchFailure(err)
	}
	return nil
}

// refuseArchivedProject refuses an upload to, or a new job in, an archived project.
func refuseArchivedProject(ctx context.Context, db nativeproject.DB, projectID string) error {
	return branchFailure(nativeproject.AssertNotArchived(ctx, db, projectID))
}

func (api *projectAPI) rejectProtectedFileSettings(r *http.Request, actor projectActor, projectID, sourcePath string) error {
	if sourcePath == "" {
		return nil
	}
	if err := nativeproject.EnsureDefaultBranch(r.Context(), api.pool, actor.organizationID, projectID, actor.userID); err != nil {
		return err
	}
	// The same path can exist on more than one branch. Callers such as Iris often name no
	// branch, so a protected branch at that path blocks the write.
	var protected bool
	err := api.pool.QueryRow(r.Context(), `
		select exists (
			select 1
			from repository_source_files f
			join project_branches b
				on b.project_id = f.project_id and b.name = f.branch_name
				and b.status = 'active' and b.is_protected
			where f.organization_id = $1 and f.project_id = $2 and f.source_path = $3
		)`, actor.organizationID, projectID, sourcePath).Scan(&protected)
	if err != nil {
		return err
	}
	if !protected {
		return nil
	}
	return branchFailure(&nativeproject.Error{Code: "protected_branch"})
}

func normalizeWorkflowSourcePath(value string) string {
	value = strings.ReplaceAll(strings.TrimSpace(value), "\\", "/")
	for strings.HasPrefix(value, "./") {
		value = strings.TrimPrefix(value, "./")
	}
	for strings.Contains(value, "//") {
		value = strings.ReplaceAll(value, "//", "/")
	}
	return value
}

// publishBranchActivity records a branch change on the project's activity. The branch name is the
// workspace's own label for it, as file names are on file events.
func (api *projectAPI) publishBranchActivity(ctx context.Context, actor projectActor, eventType, projectID, branchName string, extra map[string]any) {
	payload := map[string]any{
		"branchName": nativeproject.NormalizeBranchName(branchName),
		"projectId":  projectID,
	}
	for key, value := range extra {
		payload[key] = value
	}
	api.publishActivity(ctx, activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      eventType,
		OrganizationID: actor.organizationID,
		Payload:        payload,
		TargetID:       projectID,
		TargetKind:     "project",
	})
}
