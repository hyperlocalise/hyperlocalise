package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/jackc/pgx/v5"
)

// translationAsSourceSurface marks versions built from another project's translations
// (TRANSLATION_AS_SOURCE_UPLOAD_SURFACE in translation-as-source-support.ts).
const translationAsSourceSurface = "translation_as_source"

// builtTranslationSource is a file the web app built from approved translations. Its bytes are
// already a stored file of the destination project, since they can be larger than the web app may
// answer with; nothing points at that file until go-svc records it as a version.
type builtTranslationSource struct {
	StoredFileID           string          `json:"storedFileId"`
	RepositorySourceFileID string          `json:"repositorySourceFileId"`
	DestinationPath        string          `json:"destinationPath"`
	ImportSettings         json.RawMessage `json:"importSettings"`
}

// useTranslationAsSourceHandler sends a file's approved translations to another project as its
// source file. The web app checks the translations and builds the file; go-svc checks access and
// the destination, and saves the version.
func (api *projectAPI) useTranslationAsSourceHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	projectID, _, err := api.managedWorkflowProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body struct {
		SourcePath           string `json:"sourcePath"`
		Locale               string `json:"locale"`
		DestinationProjectID string `json:"destinationProjectId"`
		ReplaceVersionID     string `json:"replaceVersionId"`
	}
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	destinationID := strings.TrimSpace(body.DestinationProjectID)
	if destinationID == projectID {
		return nil, 0, projectFailure(http.StatusBadRequest, "same_project", "Could not send the translation as source")
	}
	if err := api.requireAccessibleNativeProject(ctx, actor, destinationID); err != nil {
		return nil, 0, err
	}
	if err := refuseArchivedProject(ctx, api.pool, destinationID); err != nil {
		return nil, 0, err
	}
	// A send always writes the destination's default branch.
	if _, err := api.writableProjectBranch(ctx, actor, destinationID, ""); err != nil {
		return nil, 0, err
	}
	if api.storedFiles == nil {
		return nil, 0, projectFailure(http.StatusServiceUnavailable, "object_storage_unavailable", "Object storage is unavailable")
	}

	answer, _, err := callProjectWorkflow(ctx, "translation_as_source_build", workflowPayload(actor, projectID, map[string]any{
		"sourcePath": body.SourcePath, "locale": body.Locale,
		"destinationProjectId": destinationID, "replaceVersionId": nonBlank(body.ReplaceVersionID),
	}))
	if err != nil {
		return nil, 0, err
	}
	var built builtTranslationSource
	encoded, err := json.Marshal(answer)
	if err != nil {
		return nil, 0, err
	}
	if err := json.Unmarshal(encoded, &built); err != nil || built.StoredFileID == "" || built.DestinationPath == "" {
		return nil, 0, errors.New("translation as source: unexpected build answer")
	}
	file, err := api.storedFiles.Load(ctx, actor.organizationID, built.StoredFileID)
	if err != nil {
		return nil, 0, fmt.Errorf("load built source file: %w", err)
	}
	if file.ProjectID == nil || *file.ProjectID != destinationID {
		return nil, 0, errors.New("translation as source: built file is not the destination's")
	}
	if len(built.ImportSettings) == 0 || string(built.ImportSettings) == "null" {
		built.ImportSettings = nil
	}

	version, maybeCommitted, err := api.recordSourceVersion(ctx, actor, sourceVersionInput{
		NewSourceVersion: nativejob.NewSourceVersion{
			ProjectID: destinationID, SourcePath: built.DestinationPath, UploadSurface: translationAsSourceSurface,
		},
		file: file, importSettings: built.ImportSettings,
		// A file may have arrived there while this one was being built.
		check: func(ctx context.Context, tx pgx.Tx) error {
			return refuseReplacingDestination(ctx, tx, actor.organizationID, destinationID, built, body.ReplaceVersionID)
		},
	})
	if err != nil {
		if !maybeCommitted {
			api.removeStoredFile(file)
		}
		return nil, 0, err
	}
	api.announceSourceVersion(ctx, actor, destinationID, built.DestinationPath, file, version.ID)
	return map[string]any{"sent": true, "sourcePath": body.SourcePath}, http.StatusOK, nil
}

// refuseReplacingDestination refuses to write over a file at the destination path that this file
// did not send, unless the person chose to replace that very version
// (translationAsSourceDestinationRefusal in translation-as-source-destination.ts). It locks the
// destination file, so no other version arrives before this one is saved.
func refuseReplacingDestination(ctx context.Context, tx pgx.Tx, organizationID, destinationID string, built builtTranslationSource, replaceVersionID string) error {
	if _, err := tx.Exec(ctx, `
        select 1 from repository_source_files
        where organization_id = $1 and project_id = $2 and source_path = $3 and branch_name = 'main'
        for update`, organizationID, destinationID, nativejob.NormalizeSourcePath(built.DestinationPath)); err != nil {
		return fmt.Errorf("lock destination file: %w", err)
	}
	var versionID string
	var sentFromHere bool
	err := tx.QueryRow(ctx, `
        select newest.id::text, coalesce(origin.repository_source_file_id::text = $4, false)
        from repository_source_file_versions newest
        join repository_source_files f on f.id = newest.repository_source_file_id and f.branch_name = 'main'
        join stored_files stored on stored.id = newest.stored_file_id
        left join repository_source_file_versions origin
            on newest.upload_surface = $5
            and origin.id::text = stored.metadata -> 'translationSource' ->> 'sourceFileVersionId'
        where newest.organization_id = $1 and newest.project_id = $2 and newest.source_path = $3
        order by newest.created_at desc, newest.id desc
        limit 1`, organizationID, destinationID, nativejob.NormalizeSourcePath(built.DestinationPath),
		built.RepositorySourceFileID, translationAsSourceSurface).Scan(&versionID, &sentFromHere)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("check destination file: %w", err)
	}
	if sentFromHere || versionID == replaceVersionID {
		return nil
	}
	return projectFailure(http.StatusBadRequest, "destination_file_replaced", "Could not send the translation as source")
}
