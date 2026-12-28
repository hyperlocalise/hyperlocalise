package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"maps"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/jackc/pgx/v5"
)

const (
	MEMORY_INTERCHANGE_UPLOAD_TTL   = 15 * time.Minute
	MEMORY_INTERCHANGE_DOWNLOAD_TTL = 10 * time.Minute
	MEMORY_INTERCHANGE_MAX_BYTES    = 100 * 1024 * 1024
)

type memoryImportUploadRequest struct {
	Format         string  `json:"format"`
	SourceFilename *string `json:"sourceFilename"`
	ContentType    *string `json:"contentType"`
	ByteSize       *int64  `json:"byteSize"`
	// NewMemory says that the memory was made for this import, so cancelling the import may delete
	// it while it is still empty.
	NewMemory bool `json:"newMemory"`
}

type memoryInterchangeDownloadResponse struct {
	URL       string    `json:"url"`
	Method    string    `json:"method"`
	ExpiresAt time.Time `json:"expiresAt"`
	Filename  *string   `json:"filename,omitempty"`
}

func memoryImportSizeFailure() error {
	return memoryFailure(413, "memory_import_upload_too_large", "The memory import upload is empty or exceeds the 100 MB limit")
}

func (api *memoryAPI) createMemoryImportUploadHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	return api.createMemoryImportUpload(r, actor, m, true)
}

// createPublicMemoryImportUploadHandler accepts a request without byteSize, since public API
// clients written before the field existed do not send it. Their upload URL has no size limit;
// the import still checks the stored size.
func (api *memoryAPI) createPublicMemoryImportUploadHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	return api.createMemoryImportUpload(r, actor, m, false)
}

func (api *memoryAPI) createMemoryImportUpload(r *http.Request, actor memoryActor, m memoryRecord, requireByteSize bool) (any, int, error) {
	if denied, err := api.denyMemoryAction(r.Context(), actor, m, "import", true, true); denied {
		return nil, 0, err
	}
	if api.objects == nil {
		return nil, 0, memoryFailure(503, "object_storage_unavailable", "Memory object storage is unavailable")
	}
	var payload memoryImportUploadRequest
	if err := readMemoryBody(r, []string{"format", "sourceFilename", "contentType", "byteSize", "newMemory"}, &payload); err != nil {
		return nil, 0, err
	}
	format := strings.ToLower(trimMemoryInput(payload.Format))
	if !memoryinterchange.IsFormat(format) {
		return nil, 0, invalidMemory()
	}
	var byteSize int64
	switch {
	case payload.ByteSize != nil:
		byteSize = *payload.ByteSize
		if byteSize <= 0 || byteSize > MEMORY_INTERCHANGE_MAX_BYTES {
			return nil, 0, memoryImportSizeFailure()
		}
	case requireByteSize:
		return nil, 0, memoryFailure(400, "memory_import_byte_size_required", "byteSize is required")
	default:
		slog.WarnContext(r.Context(), "memory_import_upload_without_byte_size", "organization_id", actor.organizationID, "memory_id", m.ID)
	}
	attemptID := uuid.NewString()
	location := api.objects.DefaultLocationID()
	key := fmt.Sprintf("memory-interchange/%s/%s/import/%s.%s", actor.organizationID, m.ID, attemptID, format)
	signer, err := api.objects.Presigner(location)
	if err != nil {
		return nil, 0, memoryFailure(503, "object_storage_signing_unavailable", "Memory object storage signing is unavailable")
	}
	contentType := "application/octet-stream"
	if payload.ContentType != nil && strings.TrimSpace(*payload.ContentType) != "" {
		contentType = strings.TrimSpace(*payload.ContentType)
	}
	options := []byte(`{}`)
	if payload.NewMemory {
		options = []byte(`{"` + importOptionNewMemory + `":true}`)
	}
	_, err = api.pool.Exec(r.Context(), `insert into memory_import_attempts (id, organization_id, memory_id, created_by_user_id, operation, status, mode, format, source_filename, source_object_location, source_object_key, options) values ($1,$2,$3,$4,'import','upload_pending','apply',$5,$6,$7,$8,$9::jsonb)`, attemptID, actor.organizationID, m.ID, actor.userID, format, payload.SourceFilename, location, key, options)
	if err != nil {
		return nil, 0, err
	}
	signed, err := signer.PresignUpload(r.Context(), objectstore.Upload{Key: key, ContentType: contentType, ContentLength: byteSize, IfAbsent: true}, MEMORY_INTERCHANGE_UPLOAD_TTL)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{
		"attemptId": attemptID,
		"operation": "import",
		"status":    "upload_pending",
		"upload":    map[string]any{"url": signed.URL, "method": signed.Method, "headers": signed.Headers, "expiresAt": signed.ExpiresAt},
	}, http.StatusCreated, nil
}

func (api *memoryAPI) finalizeMemoryImport(ctx context.Context, actor memoryActor, m memoryRecord, payload memoryImportPayload) (any, int, error) {
	if !actor.canWriteMemories() {
		return nil, 0, memoryFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeMemory(m); err != nil {
		return nil, 0, err
	}
	if m.Status == "archived" {
		return nil, 0, memoryFailure(403, "memory_action_archived", "This translation memory is archived")
	}
	if payload.DryRun != nil && *payload.DryRun {
		return nil, 0, memoryFailure(400, "memory_import_dry_run_unsupported", "Translation memory import dry-run is no longer supported. Upload the file and queue a preview instead.")
	}
	mode := strings.TrimSpace(payload.Mode)
	if mode == "" {
		mode = "apply"
	}
	importOptions, err := payload.importOptions()
	if err != nil {
		return nil, 0, err
	}
	if mode != "apply" && mode != "preview" && mode != "cancel" {
		return nil, 0, invalidMemory()
	}
	localeMapping, err := payload.localeMapping()
	if err != nil {
		return nil, 0, err
	}
	if mode == "cancel" {
		return api.cancelMemoryImport(ctx, actor, m, payload.AttemptID)
	}
	var format, location, key, status, currentMode string
	err = api.pool.QueryRow(ctx, `select format, source_object_location, source_object_key, status, mode from memory_import_attempts where id=$1 and organization_id=$2 and memory_id=$3 and created_by_user_id=$4 and operation='import'`, payload.AttemptID, actor.organizationID, m.ID, actor.userID).Scan(&format, &location, &key, &status, &currentMode)
	if err != nil {
		return nil, 0, err
	}
	if api.interchange == nil {
		return nil, 0, memoryFailure(503, "memory_interchange_unavailable", "Memory interchange processing is unavailable")
	}
	if api.objects == nil {
		return nil, 0, memoryFailure(503, "object_storage_unavailable", "Memory object storage is unavailable")
	}
	var sourceByteSize *int32
	queueFromUpload := status == "upload_pending" && (mode == "preview" || mode == "apply")
	// A preview can run again with other options before anything is imported.
	queueFromPreview := status == "preview_completed"
	if mode == "preview" && !queueFromUpload && !queueFromPreview {
		return nil, 0, memoryFailure(409, "memory_import_not_queueable", "The memory import is not ready to preview")
	}
	if mode == "apply" && !queueFromUpload && !queueFromPreview {
		return nil, 0, memoryFailure(409, "memory_import_not_queueable", "The memory import is not ready to apply")
	}
	if queueFromPreview && mode == "apply" && localeMapping != nil {
		return nil, 0, memoryFailure(400, "memory_import_preview_required", "Preview the import again to change its languages")
	}
	if queueFromUpload {
		store, resolveErr := api.objects.Resolve(location)
		if resolveErr != nil {
			return nil, 0, resolveErr
		}
		info, statErr := store.Stat(ctx, key)
		if statErr != nil {
			return nil, 0, memoryFailure(409, "memory_import_upload_missing", "The memory import upload has not completed")
		}
		if info.Size <= 0 || info.Size > MEMORY_INTERCHANGE_MAX_BYTES {
			return nil, 0, memoryImportSizeFailure()
		}
		// Persist the trusted object-store size, not the size the client declared, so
		// the report shows the file size.
		size := int32(info.Size)
		sourceByteSize = &size
	}
	queuedOptions := map[string]any{"mode": mode}
	if payload.MaxUnits != nil {
		queuedOptions["maxUnits"] = payload.MaxUnits
	}
	if localeMapping != nil {
		queuedOptions["localeMapping"] = localeMapping
	}
	if queueFromUpload || payload.ReviewStatus != nil {
		queuedOptions["reviewStatus"] = importOptions.ReviewStatus
	}
	if queueFromUpload || payload.ConflictMode != nil {
		queuedOptions["conflictMode"] = importOptions.ConflictMode
	}
	options, _ := json.Marshal(queuedOptions)
	var rowsAffected int64
	if queueFromPreview {
		// Applying a preview keeps the options the preview ran with, unless this request sets them.
		// previewedAt refuses to apply a preview that ran again after the person looked at it.
		tag, execErr := api.pool.Exec(ctx, `update memory_import_attempts set mode=$2, options=coalesce(options,'{}'::jsonb) || $3::jsonb, status='queued', counts=case when $2='preview' then null else counts end, completed_at=null, failure_code=null, failure_message=null where id=$1 and status='preview_completed' and ($4::timestamptz is null or completed_at=$4)`, payload.AttemptID, mode, options, payload.PreviewedAt)
		if execErr != nil {
			return nil, 0, execErr
		}
		rowsAffected = tag.RowsAffected()
	} else {
		tag, execErr := api.pool.Exec(ctx, `update memory_import_attempts set mode=$2, options=coalesce(options,'{}'::jsonb) || $3::jsonb, status='queued', source_byte_size=coalesce($4, source_byte_size) where id=$1 and status='upload_pending'`, payload.AttemptID, mode, options, sourceByteSize)
		if execErr != nil {
			return nil, 0, execErr
		}
		rowsAffected = tag.RowsAffected()
	}
	if rowsAffected == 0 && queueFromPreview && payload.PreviewedAt != nil {
		return nil, 0, memoryFailure(409, "memory_import_preview_changed", "The preview changed after you opened it. Review it again.")
	}
	if rowsAffected == 0 {
		return nil, 0, memoryFailure(409, "memory_import_not_queueable", "The memory import is already queued or complete")
	}
	if err := api.interchange.Publish(ctx, memoryInterchangeMessage{SchemaVersion: 1, AttemptID: payload.AttemptID, Operation: "import"}); err != nil {
		_, _ = api.pool.Exec(context.Background(), `update memory_import_attempts set status='failed', failure_code='memory_interchange_enqueue_failed', completed_at=now() where id=$1`, payload.AttemptID)
		return nil, 0, err
	}
	return map[string]any{"attemptId": payload.AttemptID, "operation": "import", "mode": mode, "status": "queued", "format": format, "previousMode": currentMode}, http.StatusAccepted, nil
}

func (api *memoryAPI) createMemoryExportHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	return api.createMemoryExport(r, actor, m, nil)
}

// createMemorySelectionExportHandler exports chosen entries, or every entry the list shows for the
// filters, whatever their review status. The body names them the way a bulk delete does.
func (api *memoryAPI) createMemorySelectionExportHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	var payload memoryEntryBulkDeletePayload
	if err := readMemoryBody(r, []string{"entryIds", "filters"}, &payload); err != nil {
		return nil, 0, err
	}
	if payload.Filters == nil {
		ids, err := uniqueMemoryEntryIDs(payload.EntryIDs)
		if err != nil {
			return nil, 0, err
		}
		return api.createMemoryExport(r, actor, m, map[string]any{memoryinterchange.ExportOptionEntryIDs: ids})
	}
	if payload.EntryIDs != nil {
		return nil, 0, invalidMemory()
	}
	parsed, err := memoryEntryBulkFilters(payload.Filters)
	if err != nil {
		return nil, 0, err
	}
	if err := refuseHiddenCreatorFilter(m, parsed); err != nil {
		return nil, 0, err
	}
	filters := make(map[string]string, len(payload.Filters))
	for key, value := range payload.Filters {
		filters[key] = trimMemoryInput(value)
	}
	return api.createMemoryExport(r, actor, m, map[string]any{memoryinterchange.ExportOptionFilters: filters})
}

// createMemoryExport queues an export of the whole memory, or of a selection when there is one.
func (api *memoryAPI) createMemoryExport(r *http.Request, actor memoryActor, m memoryRecord, selection map[string]any) (any, int, error) {
	if api.interchange == nil {
		return nil, 0, memoryFailure(503, "memory_interchange_unavailable", "Memory interchange processing is unavailable")
	}
	options := map[string]any{}
	format := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("format")))
	if format == "" {
		format = "tmx"
	}
	if !memoryinterchange.IsFormat(format) {
		return nil, 0, invalidMemory()
	}
	rawMetadata := r.URL.Query().Get("metadata")
	if m.hideProvenance {
		rawMetadata = hiddenMemoryExportMetadata(format, rawMetadata)
	}
	metadata, err := memoryinterchange.ParseExportMetadata(rawMetadata)
	if err != nil {
		return nil, 0, invalidMemory()
	}
	// The worker refuses a selection with several language pairs as XLIFF.
	if format == memoryinterchange.FormatXLIFF && selection == nil &&
		(strings.TrimSpace(r.URL.Query().Get("sourceLocale")) == "" || strings.TrimSpace(r.URL.Query().Get("targetLocale")) == "") {
		return nil, 0, memoryFailure(400, "memory_export_locale_pair_required", memoryinterchange.ErrXLIFFLocalePairRequired.Message)
	}
	// Exports hold approved entries unless reviewStatus asks for another status or "all".
	if _, err := memoryinterchange.ParseExportReviewStatus(r.URL.Query().Get("reviewStatus")); err != nil {
		return nil, 0, invalidMemory()
	}
	for key, values := range r.URL.Query() {
		if len(values) == 1 {
			options[key] = values[0]
		} else {
			options[key] = values
		}
	}
	if m.hideProvenance {
		options["metadata"] = rawMetadata
	}
	delete(options, memoryinterchange.ExportOptionEntryIDs)
	delete(options, memoryinterchange.ExportOptionFilters)
	schemaVersion := 1
	if selection != nil {
		schemaVersion = memoryinterchange.ExportSelectionSchemaVersion
		// The body alone says what to export.
		delete(options, "sourceLocale")
		delete(options, "targetLocale")
		options["reviewStatus"] = memoryinterchange.EXPORT_REVIEW_STATUS_ALL
		maps.Copy(options, selection)
	}
	// Set by the server only: a value from the query would name projects the person cannot open.
	delete(options, memoryinterchange.ExportOptionVisibleProjects)
	if metadata != nil && metadata.Project {
		visible, err := api.exportVisibleProjects(r.Context(), actor)
		if err != nil {
			return nil, 0, err
		}
		options[memoryinterchange.ExportOptionVisibleProjects] = visible
	}
	delete(options, memoryinterchange.ExportOptionReadLocales)
	if m.readLocales != nil {
		options[memoryinterchange.ExportOptionReadLocales] = m.readLocales
	}
	delete(options, memoryinterchange.ExportOptionHideProvenance)
	if m.hideProvenance {
		options[memoryinterchange.ExportOptionHideProvenance] = true
	}
	optionsJSON, err := json.Marshal(options)
	if err != nil {
		return nil, 0, err
	}
	attemptID := uuid.NewString()
	if _, err := api.pool.Exec(r.Context(), `insert into memory_import_attempts (id, organization_id, memory_id, created_by_user_id, operation, status, mode, format, options) values ($1,$2,$3,$4,'export','queued','export',$5,$6::jsonb)`, attemptID, actor.organizationID, m.ID, actor.userID, format, optionsJSON); err != nil {
		return nil, 0, err
	}
	if err := api.interchange.Publish(r.Context(), memoryInterchangeMessage{SchemaVersion: schemaVersion, AttemptID: attemptID, Operation: "export"}); err != nil {
		_, _ = api.pool.Exec(context.Background(), `update memory_import_attempts set status='failed', failure_code='memory_interchange_enqueue_failed', completed_at=now() where id=$1`, attemptID)
		return nil, 0, err
	}
	api.publishActivity(r.Context(), activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      "translation_memory_exported",
		OrganizationID: actor.organizationID,
		Payload:        map[string]any{"resourceId": m.ID},
		TargetID:       m.ID,
		TargetKind:     "translation_memory",
	})
	return map[string]any{"attemptId": attemptID, "operation": "export", "status": "queued"}, http.StatusAccepted, nil
}

// exportVisibleProjects returns the projects an export may name for this person: every project,
// or the IDs of the ones they can open.
func (api *memoryAPI) exportVisibleProjects(ctx context.Context, actor memoryActor) (any, error) {
	if actor.orgWideAccess() {
		return memoryinterchange.ExportVisibleProjectsAll, nil
	}
	rows, err := api.pool.Query(ctx, `select p.id from projects p where p.organization_id=$1 and (exists(select 1 from team_memberships m join teams t on t.id=m.team_id where m.user_id=$2 and t.organization_id=$1 and (t.id=p.team_id or (p.team_id is null and t.slug='default'))) or `+projectGrantAccessSQLParams("p.id", 2, 1)+`) order by p.id`, actor.organizationID, actor.userID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

// memoryExportWithin reports whether an export made for exportedLocales, the attempt's
// ExportOptionReadLocales, holds only languages in readLocales.
func memoryExportWithin(exportedLocales []byte, readLocales []string) bool {
	if readLocales == nil {
		return true
	}
	var exported []string
	if json.Unmarshal(exportedLocales, &exported) != nil || exported == nil {
		return false
	}
	return !slices.ContainsFunc(exported, func(locale string) bool { return !slices.Contains(readLocales, locale) })
}

func (api *memoryAPI) getMemoryInterchangeDownloadHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	if api.objects == nil {
		return nil, 0, memoryFailure(503, "object_storage_unavailable", "Memory object storage is unavailable")
	}
	var operation, status string
	var location, key *string
	var filename, createdBy *string
	var hasProjectNames bool
	var format, exportMetadata string
	var exportedLocales []byte
	err := api.pool.QueryRow(r.Context(), `select operation, status, result_object_location, result_object_key, result_filename, created_by_user_id::text, coalesce(options ? $4, false), options->$5, format, coalesce(options->>'metadata', '') from memory_import_attempts where id=$1 and memory_id=$2 and organization_id=$3`, r.PathValue("attemptId"), m.ID, actor.organizationID, memoryinterchange.ExportOptionVisibleProjects, memoryinterchange.ExportOptionReadLocales).Scan(&operation, &status, &location, &key, &filename, &createdBy, &hasProjectNames, &exportedLocales, &format, &exportMetadata)
	if err != nil {
		return nil, 0, err
	}
	if operation == "import" {
		return api.downloadMemoryImportReport(r.Context(), actor, m, r.PathValue("attemptId"), r.URL.Query().Get("report") == "skipped")
	}
	if operation != "export" {
		return nil, 0, memoryFailure(400, "memory_download_unsupported", "This run has no export result")
	}
	if !memoryExportWithin(exportedLocales, m.readLocales) {
		return nil, 0, memoryFailure(403, "memory_export_language_forbidden", "This export can hold languages that are not shared with you. Export the memory again to get your own file.")
	}
	if m.hideProvenance && memoryExportNamesProvenance(format, exportMetadata) {
		return nil, 0, memoryFailure(403, "memory_export_download_forbidden", "This export names people or projects that this memory doesn't show you. Export the memory again to get your own file.")
	}
	// The file names projects its creator can open. Someone else may not be able to open them all.
	if hasProjectNames && !actor.orgWideAccess() && (createdBy == nil || *createdBy != actor.userID) {
		return nil, 0, memoryFailure(403, "memory_export_download_forbidden", "This export includes project names, so only the person who created it can download it. Export the memory again to get your own file.")
	}
	if status != "completed" || location == nil || key == nil || *location == "" || *key == "" {
		return nil, 0, memoryFailure(409, "memory_interchange_not_ready", "The memory interchange result is not ready")
	}
	signer, err := api.objects.Presigner(*location)
	if err != nil {
		return nil, 0, err
	}
	signed, err := signer.PresignDownload(r.Context(), *key, MEMORY_INTERCHANGE_DOWNLOAD_TTL)
	if err != nil {
		return nil, 0, err
	}
	return memoryInterchangeDownloadResponse{URL: signed.URL, Method: signed.Method, ExpiresAt: signed.ExpiresAt, Filename: filename}, http.StatusOK, nil
}
