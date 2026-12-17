package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"log/slog"
	"mime"
	"net/http"
	"path"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// Project file uploads and imports keep their bytes in go-svc. A browser sends an uploadId
// from POST /uploads; an API or Iris caller may still send contentBase64. Either way go-svc
// stores the file, and no one else handles the bytes of the request. Source uploads and
// translation imports are in project-file-actions.go.

const storedFileCleanupTimeout = 30 * time.Second

// defaultTranslationImportStatus matches the web app's default for an import sent without a
// status (translation-file-import-state-schema.ts).
const defaultTranslationImportStatus = "needs_review"

// projectFileStoreSpec says how one action stores the file it receives.
type projectFileStoreSpec struct {
	purpose    string
	role       string
	sourceKind string
	// metadata builds the stored file's metadata from the request body.
	metadata func(body map[string]any) map[string]any
}

var (
	projectSourceUploadSpec = projectFileStoreSpec{
		purpose: uploadPurposeProjectSource, role: "source", sourceKind: "repository_file",
		metadata: func(body map[string]any) map[string]any {
			return map[string]any{
				"sourcePath":    bodyString(body, "sourcePath"),
				"sourceHash":    bodyOptionalString(body, "sourceHash"),
				"commitSha":     bodyOptionalString(body, "commitSha"),
				"workflowRunId": bodyOptionalString(body, "workflowRunId"),
				"uploadSurface": bodyStringOr(body, "uploadSurface", "iris"),
			}
		},
	}
	translationImportUploadSpec = projectFileStoreSpec{
		purpose: uploadPurposeTranslationImport, role: "reference", sourceKind: "tms_file",
		metadata: func(body map[string]any) map[string]any {
			metadata := map[string]any{
				"sourcePath":        bodyString(body, "sourcePath"),
				"targetLocale":      bodyString(body, "locale"),
				"translationImport": map[string]any{"status": "queued"},
				"uploadSurface":     bodyStringOr(body, "uploadSurface", "iris"),
				"importStatus":      bodyStringOr(body, "status", defaultTranslationImportStatus),
				// What the import may replace; the web app reads it back when it starts the import.
				"importProtections": map[string]any{
					"allowEqualToSource": body["allowEqualToSource"] == true,
					"overwriteApproved":  body["overwriteApproved"] == true,
				},
			}
			if branch := bodyString(body, "branch"); branch != "" {
				metadata["branch"] = branch
			}
			return metadata
		},
	}
	bilingualImportUploadSpec = projectFileStoreSpec{
		purpose: uploadPurposeBilingualImport, role: "reference", sourceKind: "tms_file",
		metadata: func(body map[string]any) map[string]any {
			return map[string]any{
				"sourcePath":    bodyString(body, "sourcePath"),
				"targetLocale":  bodyString(body, "locale"),
				"uploadSurface": "content_editor_bilingual_import",
			}
		},
	}
)

// bilingualImportHandler imports a Content Editor export. The web app reads and saves it while this
// request waits, so no workflow starts. The file is only read once and goes when the import is
// finished or refused; after an unknown outcome the import may still be reading it.
func (api *projectAPI) bilingualImportHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !canWriteBackTranslation(actor) {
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
	if body["overwriteApproved"] == true {
		// Reading grants costs a query, so it happens only when the request asks to replace approved text.
		grants, err := api.projectGrants(r.Context(), actor, projectID)
		if err != nil {
			return nil, 0, err
		}
		if err := checkOverwriteApproved(body, actor, grants, bodyString(body, "locale")); err != nil {
			return nil, 0, err
		}
	}
	if err := api.assertProjectBranchWritable(r, actor, projectID, bodyString(body, "branch")); err != nil {
		return nil, 0, err
	}
	record, err := api.storeProjectFileFromBody(r.Context(), actor, projectID, body, bilingualImportUploadSpec)
	if err != nil {
		return nil, 0, err
	}
	result, status, err := callProjectWorkflow(r.Context(), "import_bilingual", workflowPayload(actor, projectID, body))
	if record != nil && (err == nil || workflowRejected(err)) {
		api.removeStoredFile(*record)
	}
	return result, status, err
}

// storeProjectFileFromBody stores the file a request names by uploadId or carries as
// contentBase64, and swaps it for a storedFileId in the body. It stores nothing when the
// request has neither; the web app then reports the missing file.
func (api *projectAPI) storeProjectFileFromBody(ctx context.Context, actor projectActor, projectID string, body map[string]any, spec projectFileStoreSpec) (*storedFileRecord, error) {
	uploadID := bodyString(body, "uploadId")
	provider := bodyString(body, "storageProvider")
	content, hasContent := body["contentBase64"].(string)
	delete(body, "uploadId")
	delete(body, "contentBase64")
	delete(body, "storedFileId")
	delete(body, "storageProvider")
	if uploadID == "" && (!hasContent || content == "") {
		return nil, nil
	}
	if api.storedFiles == nil {
		return nil, projectFailure(http.StatusServiceUnavailable, "object_storage_unavailable", "Object storage is unavailable")
	}
	sourcePath := bodyString(body, "sourcePath")
	input := storedFileCreateInput{
		ProjectID:       &projectID,
		CreatedByUserID: &actor.userID,
		Role:            spec.role,
		SourceKind:      spec.sourceKind,
		Filename:        uploadFilename(bodyString(body, "filename")),
		Metadata:        spec.metadata(body),
	}

	var record storedFileRecord
	var err error
	if uploadID != "" {
		upload, claimErr := api.storedFiles.claimUpload(ctx, uploadID, uploadExpectation{
			OrganizationID: actor.organizationID, UserID: actor.userID, Purpose: spec.purpose, ProjectID: projectID,
		})
		if claimErr != nil {
			return nil, uploadClaimFailure(claimErr)
		}
		input.ContentType = projectFileContentType(upload.ContentType(), upload.Filename(), sourcePath)
		record, err = api.storedFiles.storeClaimedUpload(ctx, upload, input)
		if err != nil {
			return nil, uploadClaimFailure(err)
		}
	} else {
		decoded, decodeErr := base64.StdEncoding.DecodeString(content)
		if decodeErr != nil {
			return nil, projectFailure(http.StatusBadRequest, "invalid_request_body", "contentBase64 is not valid base64")
		}
		if int64(len(decoded)) > projectFileUploadMaxBytes {
			return nil, projectFailure(http.StatusBadRequest, "file_upload_too_large", "File upload is too large")
		}
		if input.Filename == "" {
			input.Filename = uploadFilename(sourcePath)
		}
		if input.Filename == "" {
			return nil, projectFailure(http.StatusBadRequest, "invalid_request_body", "File and source path are required")
		}
		// An upload chose its provider when it started; content in the request chooses here.
		input.LocationID, err = api.storedFiles.writeLocation(provider)
		if err != nil {
			return nil, err
		}
		input.OrganizationID = actor.organizationID
		input.ContentType = projectFileContentType("", input.Filename, sourcePath)
		input.Body = bytes.NewReader(decoded)
		input.Size = int64(len(decoded))
		record, err = api.storedFiles.Create(ctx, input)
		if err != nil {
			return nil, uploadClaimFailure(err)
		}
	}
	body["storedFileId"] = record.ID
	body["filename"] = record.Filename
	return &record, nil
}

// removeStoredFile drops a file this request stored for an action that did not keep it.
func (api *projectAPI) removeStoredFile(record storedFileRecord) {
	ctx, cancel := context.WithTimeout(context.Background(), storedFileCleanupTimeout)
	defer cancel()
	if err := api.storedFiles.Remove(ctx, record); err != nil {
		slog.Warn("stored file cleanup failed", "stored_file_id", record.ID, "error", err)
	}
}

// translationImportHandler reads the state of a translation import. The import is the
// stored file it read, which the import workflow updates as it runs.
func (api *projectAPI) translationImportHandler(r *http.Request, actor projectActor) (any, int, error) {
	projectID := strings.TrimSpace(r.PathValue("projectId"))
	if err := api.requireReadableNativeProject(r.Context(), actor, projectID); err != nil {
		return nil, 0, err
	}
	var filename string
	var rawMetadata []byte
	err := api.pool.QueryRow(r.Context(), `
        select filename, coalesce(metadata, '{}'::jsonb)
        from stored_files
        where id = $1 and organization_id = $2 and project_id = $3`,
		strings.TrimSpace(r.PathValue("importId")), actor.organizationID, projectID,
	).Scan(&filename, &rawMetadata)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, translationImportNotFound()
	}
	if err != nil {
		return nil, 0, err
	}
	var metadata struct {
		SourcePath        string          `json:"sourcePath"`
		TargetLocale      string          `json:"targetLocale"`
		ImportStatus      string          `json:"importStatus"`
		TranslationImport json.RawMessage `json:"translationImport"`
	}
	if json.Unmarshal(rawMetadata, &metadata) != nil || metadata.SourcePath == "" || metadata.TargetLocale == "" {
		return nil, 0, translationImportNotFound()
	}
	// Imports stored before the status was recorded approved every row.
	importStatus := metadata.ImportStatus
	if importStatus == "" {
		importStatus = "approved"
	}
	// Imports queued before states were recorded read as still queued.
	var state any = map[string]any{"status": "queued"}
	if len(metadata.TranslationImport) > 0 && string(metadata.TranslationImport) != "null" {
		state = metadata.TranslationImport
	}
	return map[string]any{"import": map[string]any{
		"id":           strings.TrimSpace(r.PathValue("importId")),
		"filename":     filename,
		"sourcePath":   metadata.SourcePath,
		"locale":       metadata.TargetLocale,
		"importStatus": importStatus,
		"state":        state,
	}}, http.StatusOK, nil
}

func translationImportNotFound() error {
	return projectFailure(http.StatusNotFound, "translation_import_not_found", "Import not found.")
}

// projectFileContentType keeps a declared type, else guesses from the file name, then the
// source path.
func projectFileContentType(declared, filename, sourcePath string) string {
	declared = strings.TrimSpace(declared)
	if declared != "" && !strings.EqualFold(declared, "application/octet-stream") {
		return declared
	}
	for _, name := range []string{filename, sourcePath} {
		if guessed := mime.TypeByExtension(strings.ToLower(path.Ext(name))); guessed != "" {
			return guessed
		}
	}
	return "application/octet-stream"
}

func bodyString(body map[string]any, key string) string {
	value, _ := body[key].(string)
	return strings.TrimSpace(value)
}

func bodyStringOr(body map[string]any, key, fallback string) string {
	if value := bodyString(body, key); value != "" {
		return value
	}
	return fallback
}

func bodyOptionalString(body map[string]any, key string) any {
	if value := bodyString(body, key); value != "" {
		return value
	}
	return nil
}
