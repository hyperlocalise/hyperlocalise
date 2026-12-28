package main

import (
	"bytes"
	"errors"
	"fmt"
	"net/http"
	"path"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/jackc/pgx/v5"
)

// maxSheetListFileBytes caps the workbooks whose sheets are listed. An upload in the browser is at
// most half of it; the CLI and repository syncs send larger files.
const maxSheetListFileBytes = 50 << 20

// fileSheetsHandler lists the sheets of a workbook that Import filters can skip: the visible sheets
// of its newest version, which is the one read again when the filters are saved.
func (api *projectAPI) fileSheetsHandler(r *http.Request, actor projectActor) (any, int, error) {
	projectID, err := api.accessibleWorkflowProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	grants, err := api.projectGrants(ctx, actor, projectID)
	if err != nil {
		return nil, 0, err
	}
	if grants != nil && !grants.AllowsAny(projectGrantRead) {
		return nil, 0, projectGrantForbidden()
	}
	query := r.URL.Query()
	sourcePath := nativejob.NormalizeSourcePath(query.Get("sourcePath"))
	if !strings.EqualFold(path.Ext(sourcePath), ".xlsx") {
		return nil, 0, projectFailure(http.StatusBadRequest, "unsupported_format", "Only .xlsx files have sheets to choose")
	}
	if api.storedFiles == nil {
		return nil, 0, projectFailure(http.StatusServiceUnavailable, "object_storage_unavailable", "Object storage is unavailable")
	}

	record := storedFileRecord{OrganizationID: actor.organizationID}
	err = api.pool.QueryRow(ctx, `
        select s.id, s.storage_provider, s.storage_key
        from repository_source_files f
        join repository_source_file_versions v on v.repository_source_file_id = f.id
        join stored_files s on s.id = v.stored_file_id and s.organization_id = f.organization_id
        where f.organization_id = $1 and f.project_id = $2 and f.source_path = $3 and f.branch_name = $4
        order by v.created_at desc, v.id desc
        limit 1`,
		actor.organizationID, projectID, sourcePath, nativeproject.ResolveBranchName(query.Get("branch")),
	).Scan(&record.ID, &record.StorageProvider, &record.StorageKey)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, projectFailure(http.StatusNotFound, "source_file_not_found", "Source file not found")
	}
	if err != nil {
		return nil, 0, fmt.Errorf("load workbook version: %w", err)
	}
	content, err := api.storedFiles.ReadAll(ctx, record, maxSheetListFileBytes)
	if errors.Is(err, errStoredFileStorageUnavailable) {
		return nil, 0, projectFailure(http.StatusServiceUnavailable, "object_storage_unavailable", "Object storage is unavailable")
	}
	if errors.Is(err, objectstore.ErrNotFound) {
		return nil, 0, storedFileNotFound()
	}
	if err != nil {
		return nil, 0, fmt.Errorf("read workbook: %w", err)
	}
	sheets, err := translationfileparser.XLSXSheetNames(bytes.NewReader(content), int64(len(content)))
	if err != nil {
		// The parser's message can quote the file, so it stays out of the response and the log.
		return nil, 0, projectFailure(http.StatusUnprocessableEntity, "extract_failed", "The workbook could not be read")
	}
	return map[string]any{"sheets": sheets}, http.StatusOK, nil
}
