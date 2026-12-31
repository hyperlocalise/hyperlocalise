package main

import (
	"context"
	"errors"
	"net/http"
)

// commentImageSurface marks a stored file as a picture in the comments of a string or file.
const commentImageSurface = "string_comment"

// commentImagePlace is the file and language whose comments a picture was added to. Whoever may read
// those comments may open the picture, wherever its address was pasted. The web app keeps the same
// rule in src/lib/projects/content-editor/comment-image-access.ts.
type commentImagePlace struct {
	sourcePath, targetLocale string
}

// commentImagePlaceSQL reads a commentImagePlace from stored_files, empty for any other file.
const commentImagePlaceSQL = `
            case when metadata->>'uploadSurface' = '` + commentImageSurface + `' then coalesce(metadata->>'sourcePath', '') else '' end,
            case when metadata->>'uploadSurface' = '` + commentImageSurface + `' then coalesce(metadata->>'targetLocale', '') else '' end`

// uploadCommentImage stores a picture for a comment that is being written:
// POST .../cat/comments/images?sourcePath=&targetLocale= with the picture in the form field file.
func (api *editorCatAPI) uploadCommentImage(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	place := commentImagePlace{
		sourcePath:   trimEditorCat(r.URL.Query().Get("sourcePath")),
		targetLocale: trimEditorCat(r.URL.Query().Get("targetLocale")),
	}
	if place.sourcePath == "" || place.targetLocale == "" {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT query")
	}
	// The right to comment, as in ApplyComment.
	if !actor.CanEditLocale(place.targetLocale) {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if api.objects.ObjectStorage() == nil {
		return nil, 0, editorCatFailure(503, "editor_unavailable", "Editor service unavailable")
	}
	var known bool
	if err := api.Pool.QueryRow(r.Context(), `
        select exists (
            select 1 from repository_source_files where organization_id=$1 and project_id=$2 and source_path=$3
        )`, actor.OrganizationID, project.ID, place.sourcePath).Scan(&known); err != nil {
		return nil, 0, err
	}
	if !known {
		return nil, 0, editorCatFailure(400, "source_file_not_found", "Source file not found for the given path")
	}
	form, err := api.readEditorCatMultipartForm(r)
	if err != nil {
		return nil, 0, err
	}
	fileHeaders := form.File["file"]
	if len(fileHeaders) == 0 {
		return nil, 0, editorCatFailure(400, "file_required", "An image file is required.")
	}
	content, filename, contentType, err := readOrgEditorImageUpload(fileHeaders[0])
	if err != nil {
		return nil, 0, err
	}
	storedID, _, err := api.insertOrgEditorStoredFile(r.Context(), actor, &project.ID, filename, content, contentType, map[string]any{
		"uploadSurface": commentImageSurface,
		"sourcePath":    place.sourcePath,
		"targetLocale":  place.targetLocale,
	})
	if err != nil {
		return nil, 0, err
	}
	return orgEditorFileResponse(actor, storedID, filename, contentType, len(content)), http.StatusCreated, nil
}

// mayReadCommentImage follows the comments the picture belongs to: people who read the language in
// the project, and the owner of an open task on the file in that language, a vendor included.
func (api *editorCatAPI) mayReadCommentImage(ctx context.Context, actor editorCatActor, projectID string, place commentImagePlace) (bool, error) {
	if !actor.IsVendor() && actor.CanRead() {
		project, err := api.OwnedProject(ctx, actor, projectID)
		var failure *editorCatError
		switch {
		case err == nil:
			if project.ViaTeam || actor.HasOrgWideProjectAccess() {
				return true, nil
			}
			scope, err := loadProjectGrantScope(ctx, api.Pool, actor.OrganizationID, actor.UserID, project.ID, actor.Role)
			if err != nil {
				return false, err
			}
			if scope == nil || scope.AllowsLocale(projectGrantRead, place.targetLocale) {
				return true, nil
			}
		case errors.As(err, &failure) && failure.Status == http.StatusNotFound:
		default:
			return false, err
		}
	}
	_, scope, err := api.TaskScopedProject(ctx, actor, projectID)
	if err != nil || scope == nil {
		return false, err
	}
	return scope.AllowsOnAnyBranch(place.sourcePath, place.targetLocale), nil
}
