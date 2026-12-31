package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"path"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/textextract"
	"github.com/jackc/pgx/v5"
)

// The files an automation looks things up in. The browser sends a file with POST /uploads and its
// uploadId here; its text is read once, when it is added, and the automation searches that text. The
// limits match the web app's workspace-automation-knowledge-constants.ts.

const (
	automationKnowledgeMaxFiles = 20
	automationKnowledgeMaxRunes = 100_000
)

var automationKnowledgeExtensions = []string{".pdf", ".txt", ".md", ".markdown", ".csv", ".json", ".docx"}

type automationKnowledgeFile struct {
	ID              string  `json:"id"`
	OrganizationID  string  `json:"organizationId"`
	AutomationID    string  `json:"automationId"`
	StoredFileID    string  `json:"storedFileId"`
	Filename        string  `json:"filename"`
	ContentType     string  `json:"contentType"`
	ByteSize        int64   `json:"byteSize"`
	CreatedByUserID *string `json:"createdByUserId"`
	CreatedAt       string  `json:"createdAt"`
	UpdatedAt       string  `json:"updatedAt"`
	// ExtractedCharacterCount is 0 when the file has no text to search, such as a scan.
	ExtractedCharacterCount int `json:"extractedCharacterCount"`
}

const automationKnowledgeFileColumns = `id::text, organization_id::text, automation_id::text, stored_file_id,
    filename, content_type, byte_size, created_by_user_id::text, created_at, updated_at, char_length(extracted_text)`

func newAutomationKnowledgeExtractor() *textextract.Extractor {
	return textextract.New(textextract.Options{
		MaxBytes: uploadPurposeRules[uploadPurposeAutomationFile].maxBytes,
		MaxRunes: automationKnowledgeMaxRunes,
	})
}

func (api *automationAPI) registerKnowledgeFiles(route func(string, func(*http.Request, automationActor) (any, int, error))) {
	files := orgRoutePrefix + "/automations/{automationId}/knowledge-files"
	route("GET "+files, bindActor(api, (*automationAPI).listKnowledgeFiles))
	route("POST "+files, bindActor(api, (*automationAPI).addKnowledgeFile))
	route("DELETE "+files+"/{knowledgeFileId}", bindActor(api, (*automationAPI).deleteKnowledgeFile))
}

func scanAutomationKnowledgeFile(row pgx.CollectableRow) (automationKnowledgeFile, error) {
	var file automationKnowledgeFile
	var createdAt, updatedAt time.Time
	err := row.Scan(&file.ID, &file.OrganizationID, &file.AutomationID, &file.StoredFileID, &file.Filename,
		&file.ContentType, &file.ByteSize, &file.CreatedByUserID, &createdAt, &updatedAt, &file.ExtractedCharacterCount)
	file.CreatedAt, file.UpdatedAt = formatAutomationTime(createdAt), formatAutomationTime(updatedAt)
	return file, err
}

func (api *automationAPI) knowledgeFilesAutomation(r *http.Request, actor automationActor) (string, error) {
	automationID, err := automationIDParam(r, "automationId", "workspace_automation_not_found")
	if err != nil {
		return "", err
	}
	_, err = api.loadWorkspaceAutomation(r.Context(), actor.organizationID, automationID)
	return automationID, err
}

func (api *automationAPI) listKnowledgeFiles(r *http.Request, actor automationActor) (any, int, error) {
	automationID, err := api.knowledgeFilesAutomation(r, actor)
	if err != nil {
		return nil, 0, err
	}
	rows, err := api.pool.Query(r.Context(), `
        select `+automationKnowledgeFileColumns+`
        from workspace_automation_knowledge_files
        where organization_id = $1 and automation_id = $2
        order by created_at desc, id`, actor.organizationID, automationID)
	if err != nil {
		return nil, 0, fmt.Errorf("list automation knowledge files: %w", err)
	}
	files, err := pgx.CollectRows(rows, scanAutomationKnowledgeFile)
	if err != nil {
		return nil, 0, fmt.Errorf("read automation knowledge files: %w", err)
	}
	return map[string]any{"knowledgeFiles": files}, http.StatusOK, nil
}

func (api *automationAPI) addKnowledgeFile(r *http.Request, actor automationActor) (any, int, error) {
	ctx := r.Context()
	automationID, err := api.knowledgeFilesAutomation(r, actor)
	if err != nil {
		return nil, 0, err
	}
	body, err := readAutomationJSONMap(r)
	if err != nil {
		return nil, 0, err
	}
	if api.storedFiles == nil || api.knowledgeText == nil {
		return nil, 0, automationFailure(http.StatusServiceUnavailable, "object_storage_unavailable", "Object storage is unavailable")
	}
	upload, err := api.storedFiles.claimUpload(ctx, bodyString(body, "uploadId"), uploadExpectation{
		OrganizationID: actor.organizationID, UserID: actor.userID, Purpose: uploadPurposeAutomationFile,
	})
	if err != nil {
		return nil, 0, automationUploadFailure(err)
	}
	if !slices.Contains(automationKnowledgeExtensions, strings.ToLower(path.Ext(upload.Filename()))) {
		return nil, 0, unsupportedKnowledgeFile()
	}
	record, err := api.storedFiles.storeClaimedUpload(ctx, upload, storedFileCreateInput{
		Role: "reference", SourceKind: "automation_knowledge",
		Metadata: map[string]any{"automationId": automationID, "knowledgeSurface": "workspace_automation"},
	})
	if err != nil {
		return nil, 0, automationUploadFailure(err)
	}
	file, err := api.saveKnowledgeFile(ctx, actor, automationID, record)
	if err != nil {
		api.removeKnowledgeStoredFile(ctx, record)
		return nil, 0, err
	}
	return map[string]any{"knowledgeFile": file}, http.StatusCreated, nil
}

func (api *automationAPI) saveKnowledgeFile(ctx context.Context, actor automationActor, automationID string, record storedFileRecord) (automationKnowledgeFile, error) {
	text, err := api.readKnowledgeText(ctx, record)
	if err != nil {
		return automationKnowledgeFile{}, err
	}
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return automationKnowledgeFile{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// Files added at the same time wait here, so that together they stay within the limit.
	if _, err := tx.Exec(ctx, `select 1 from workspace_automations where organization_id = $1 and id = $2 for update`,
		actor.organizationID, automationID); err != nil {
		return automationKnowledgeFile{}, fmt.Errorf("lock automation: %w", err)
	}
	var count int
	if err := tx.QueryRow(ctx, `select count(*) from workspace_automation_knowledge_files
        where organization_id = $1 and automation_id = $2`, actor.organizationID, automationID).Scan(&count); err != nil {
		return automationKnowledgeFile{}, fmt.Errorf("count automation knowledge files: %w", err)
	}
	if count >= automationKnowledgeMaxFiles {
		return automationKnowledgeFile{}, automationFailure(http.StatusConflict, "knowledge_file_limit_reached",
			"This automation already has the maximum number of knowledge files.")
	}
	rows, err := tx.Query(ctx, `
        insert into workspace_automation_knowledge_files
            (organization_id, automation_id, stored_file_id, filename, content_type, byte_size, extracted_text, created_by_user_id)
        values ($1, $2, $3, $4, $5, $6, $7, $8)
        returning `+automationKnowledgeFileColumns,
		actor.organizationID, automationID, record.ID, record.Filename, record.ContentType, record.ByteSize, text, actor.userID)
	if err != nil {
		return automationKnowledgeFile{}, fmt.Errorf("add automation knowledge file: %w", err)
	}
	file, err := pgx.CollectExactlyOneRow(rows, scanAutomationKnowledgeFile)
	if err != nil {
		return automationKnowledgeFile{}, fmt.Errorf("add automation knowledge file: %w", err)
	}
	return file, tx.Commit(ctx)
}

// readKnowledgeText reads a file's text. A file without any, such as a scan, is kept with none: the
// list says so.
func (api *automationAPI) readKnowledgeText(ctx context.Context, record storedFileRecord) (string, error) {
	content, _, err := api.storedFiles.Open(ctx, record)
	if err != nil {
		return "", fmt.Errorf("open automation knowledge file: %w", err)
	}
	defer func() { _ = content.Close() }()
	result, err := api.knowledgeText.Extract(ctx, textextract.Input{
		Filename: record.Filename, ContentType: record.ContentType, Body: io.Reader(content), NoVision: true,
	})
	switch {
	case errors.Is(err, textextract.ErrNoText):
		return "", nil
	case errors.Is(err, textextract.ErrUnsupportedFormat), errors.Is(err, textextract.ErrEncrypted), errors.Is(err, textextract.ErrMalformed):
		return "", unsupportedKnowledgeFile()
	case errors.Is(err, textextract.ErrTooLarge):
		return "", automationFailure(http.StatusRequestEntityTooLarge, "knowledge_file_too_large", "Knowledge files must be 25 MB or smaller.")
	case err != nil:
		return "", fmt.Errorf("read automation knowledge file: %w", err)
	}
	return result.Text, nil
}

func (api *automationAPI) deleteKnowledgeFile(r *http.Request, actor automationActor) (any, int, error) {
	ctx := r.Context()
	automationID, err := api.knowledgeFilesAutomation(r, actor)
	if err != nil {
		return nil, 0, err
	}
	fileID, err := automationIDParam(r, "knowledgeFileId", "workspace_automation_knowledge_file_not_found")
	if err != nil {
		return nil, 0, err
	}
	if api.storedFiles == nil {
		return nil, 0, automationFailure(http.StatusServiceUnavailable, "object_storage_unavailable", "Object storage is unavailable")
	}
	var storedFileID string
	err = api.pool.QueryRow(ctx, `delete from workspace_automation_knowledge_files
        where id = $1 and organization_id = $2 and automation_id = $3 returning stored_file_id`,
		fileID, actor.organizationID, automationID).Scan(&storedFileID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, automationFailure(http.StatusNotFound, "workspace_automation_knowledge_file_not_found", "Knowledge file not found")
	}
	if err != nil {
		return nil, 0, fmt.Errorf("delete automation knowledge file: %w", err)
	}
	record, err := api.storedFiles.Load(ctx, actor.organizationID, storedFileID)
	if err != nil {
		// The automation no longer uses the file, which is what was asked.
		slog.WarnContext(ctx, "automation_knowledge_stored_file_load_failed", "stored_file_id", storedFileID, "error", err)
		return nil, http.StatusNoContent, nil
	}
	api.removeKnowledgeStoredFile(ctx, record)
	return nil, http.StatusNoContent, nil
}

func (api *automationAPI) removeKnowledgeStoredFile(ctx context.Context, record storedFileRecord) {
	cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), storedFileCleanupTimeout)
	defer cancel()
	if err := api.storedFiles.Remove(cleanup, record); err != nil {
		slog.WarnContext(ctx, "automation_knowledge_stored_file_cleanup_failed", "stored_file_id", record.ID, "error", err)
	}
}

func unsupportedKnowledgeFile() error {
	return automationFailure(http.StatusBadRequest, "unsupported_knowledge_file", "Upload a PDF, Word, markdown, CSV, JSON, or text file.")
}

// automationUploadFailure says why an upload can't be used, in this API's own error.
func automationUploadFailure(err error) error {
	var failure *projectError
	if mapped := uploadClaimFailure(err); errors.As(mapped, &failure) {
		return automationFailure(failure.status, failure.code, failure.message)
	}
	return err
}
