package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/glossaryimport"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/jackc/pgx/v5"
)

// glossaryImportMode resolves the mode option: unset means merge.
func glossaryImportMode(raw *string) (string, error) {
	mode := "merge"
	if raw != nil && strings.TrimSpace(*raw) != "" {
		mode = strings.TrimSpace(*raw)
	}
	switch mode {
	case "preview", "create", "update", "merge", "replace":
		return mode, nil
	default:
		return "", invalidGlossary()
	}
}

func glossaryImportColumnMapping(format string, mapping map[string]glossaryimport.Target, sourceLocale string) (map[string]glossaryimport.Target, error) {
	if format != "csv" && format != "xlsx" {
		return nil, glossaryFailure(400, "invalid_glossary_import_columns", "Only CSV and XLSX imports take a column mapping")
	}
	checked, err := glossaryimport.ValidateMapping(mapping, sourceLocale)
	var mappingErr *glossaryimport.MappingError
	if errors.As(err, &mappingErr) {
		return nil, glossaryFailure(400, mappingErr.Code, mappingErr.Message)
	}
	return checked, err
}

func missingGlossaryImport() error {
	return glossaryFailure(404, "glossary_import_not_found", "Glossary import not found")
}

type glossaryImportInspectionResponse struct {
	glossaryimport.Inspection
	SourceLocale string `json:"sourceLocale"`
	// AvailableLocales are the glossary's and the workspace's languages, for a person to map to.
	AvailableLocales []string `json:"availableLocales"`
}

// inspectGlossaryImportHandler serves POST …/import-reports/{reportId}/inspect: what an uploaded
// file holds, before its import is queued.
func (api *glossaryAPI) inspectGlossaryImportHandler(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	if err := api.requireConceptWrite(r.Context(), actor, g); err != nil {
		return nil, 0, err
	}
	reportID := r.PathValue("reportId")
	if !validGlossaryID(reportID) {
		return nil, 0, missingGlossaryImport()
	}
	var format, location, key, status string
	err := api.pool.QueryRow(r.Context(), `select format, coalesce(source_object_location,''), coalesce(source_object_key,''), status from glossary_import_runs where id=$1 and organization_id=$2 and glossary_id=$3 and created_by_user_id=$4 and operation='import'`, reportID, actor.organizationID, g.ID, actor.userID).Scan(&format, &location, &key, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, missingGlossaryImport()
	}
	if err != nil {
		return nil, 0, err
	}
	if status != "upload_pending" {
		return nil, 0, glossaryFailure(409, "glossary_import_not_queueable", "The glossary import is no longer waiting for upload")
	}
	if api.objects == nil {
		return nil, 0, glossaryFailure(503, "object_storage_unavailable", "Glossary object storage is unavailable")
	}
	store, err := api.objects.Resolve(location)
	if err != nil {
		return nil, 0, err
	}
	info, err := store.Stat(r.Context(), key)
	if errors.Is(err, objectstore.ErrNotFound) {
		return nil, 0, glossaryFailure(409, "glossary_import_upload_missing", "The glossary import upload has not completed")
	}
	if err != nil {
		return nil, 0, err
	}
	if info.Size <= 0 || info.Size > glossaryInterchangeMaxBytes {
		return nil, 0, glossaryImportSizeFailure()
	}
	available, err := api.glossaryImportLocales(r.Context(), actor, g)
	if err != nil {
		return nil, 0, err
	}
	body, _, err := store.Get(r.Context(), key)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = body.Close() }()
	inspection, err := glossaryimport.Inspect(format, io.LimitReader(body, glossaryInterchangeMaxBytes), available)
	switch {
	case errors.Is(err, glossaryimport.ErrEmpty):
		return nil, 0, glossaryFailure(422, "glossary_import_file_empty", "The file has no rows")
	case errors.Is(err, glossaryimport.ErrNotUTF8):
		return nil, 0, glossaryFailure(422, "glossary_import_file_not_utf8", "The file is not UTF-8 text. Save it as a UTF-8 CSV and try again")
	case errors.Is(err, glossaryimport.ErrUnreadable):
		return nil, 0, glossaryFailure(422, "glossary_import_file_unreadable", "The file could not be read in its format")
	case err != nil:
		return nil, 0, err
	}
	return glossaryImportInspectionResponse{Inspection: inspection, SourceLocale: g.SourceLocale, AvailableLocales: available}, http.StatusOK, nil
}

// glossaryImportLocales lists the glossary's languages, then the others the workspace's projects use.
func (api *glossaryAPI) glossaryImportLocales(ctx context.Context, actor glossaryActor, g glossaryRecord) ([]string, error) {
	locales := []string{}
	seen := map[string]bool{}
	add := func(locale string) {
		key := strings.ToLower(strings.ReplaceAll(strings.TrimSpace(locale), "_", "-"))
		if key != "" && !seen[key] {
			seen[key] = true
			locales = append(locales, locale)
		}
	}
	for _, language := range glossaryLanguages(g) {
		add(language.Locale)
	}
	rows, err := api.pool.Query(ctx, `select distinct locale from (
			select source_locale as locale from projects where organization_id=$1
			union all
			select jsonb_array_elements_text(case when jsonb_typeof(target_locales)='array' then target_locales else '[]'::jsonb end) from projects where organization_id=$1
		) used where locale is not null order by locale`, actor.organizationID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var locale string
		if err := rows.Scan(&locale); err != nil {
			return nil, err
		}
		add(locale)
	}
	return locales, rows.Err()
}

// glossaryPreviewRun is the stored preview a commit imports.
type glossaryPreviewRun struct {
	format, mode, status string
	options              []byte
	location, key        *string
	committedRunID       *string
	replaceBlocked       bool
}

func loadGlossaryPreviewRun(ctx context.Context, db dictionaryDB, actor glossaryActor, g glossaryRecord, reportID, lock string) (glossaryPreviewRun, error) {
	var run glossaryPreviewRun
	err := db.QueryRow(ctx, `select format, mode, status, options, source_object_location, source_object_key, committed_run_id::text, coalesce((preview->>'replaceBlocked')::boolean, false) from glossary_import_runs where id=$1 and organization_id=$2 and glossary_id=$3 and created_by_user_id=$4 and operation='import'`+lock, reportID, actor.organizationID, g.ID, actor.userID).
		Scan(&run.format, &run.mode, &run.status, &run.options, &run.location, &run.key, &run.committedRunID, &run.replaceBlocked)
	if errors.Is(err, pgx.ErrNoRows) {
		return run, missingGlossaryImport()
	}
	return run, err
}

// commitGlossaryImportHandler serves POST …/import-reports/{reportId}/commit: it imports the file
// a preview run read, in the mode the preview tried out. A preview is imported once: committing it
// again returns the same run, unless that run failed and so changed nothing.
func (api *glossaryAPI) commitGlossaryImportHandler(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	ctx := r.Context()
	if err := api.requireConceptWrite(ctx, actor, g); err != nil {
		return nil, 0, err
	}
	reportID := r.PathValue("reportId")
	if !validGlossaryID(reportID) {
		return nil, 0, missingGlossaryImport()
	}
	preview, err := loadGlossaryPreviewRun(ctx, api.pool, actor, g, reportID, "")
	if err != nil {
		return nil, 0, err
	}
	if preview.mode != "preview" {
		return nil, 0, glossaryFailure(409, "glossary_import_not_preview", "Only a preview can be imported")
	}
	if preview.status != "completed" {
		return nil, 0, glossaryFailure(409, "glossary_import_preview_not_ready", "The preview has not completed")
	}
	if existing, err := committedGlossaryImport(ctx, api.pool, preview.committedRunID); err != nil || existing != nil {
		return existing, http.StatusAccepted, err
	}
	var options map[string]any
	if err := json.Unmarshal(preview.options, &options); err != nil {
		return nil, 0, err
	}
	previewForMode, _ := options["previewForMode"].(string)
	mode := glossaryimport.PreviewedMode(previewForMode)
	if mode == "replace" && preview.replaceBlocked {
		return nil, 0, glossaryFailure(409, "replace_requires_valid_input", "Replace was not applied because the source contains validation errors.")
	}
	// Proposals may have been turned off since the preview.
	proposal, err := contributorProposal(actor, g)
	if err != nil {
		return nil, 0, err
	}
	delete(options, "previewForMode")
	options["mode"] = mode
	options["contributor"] = proposal != nil
	optionsJSON, err := json.Marshal(options)
	if err != nil {
		return nil, 0, err
	}
	if err := api.requireGlossaryImportSource(ctx, preview); err != nil {
		return nil, 0, err
	}
	if api.interchange == nil {
		return nil, 0, glossaryFailure(503, "glossary_interchange_unavailable", "Glossary interchange processing is unavailable")
	}

	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// The lock makes a second commit wait here and then find the first one's run.
	locked, err := loadGlossaryPreviewRun(ctx, tx, actor, g, reportID, " for update")
	if err != nil {
		return nil, 0, err
	}
	if existing, err := committedGlossaryImport(ctx, tx, locked.committedRunID); err != nil || existing != nil {
		return existing, http.StatusAccepted, err
	}
	runID := uuid.NewString()
	if _, err := tx.Exec(ctx, `insert into glossary_import_runs (id, organization_id, glossary_id, created_by_user_id, operation, format, mode, status, source_filename, source_object_location, source_object_key, options)
		select $2, organization_id, glossary_id, created_by_user_id, operation, format, $3, 'queued', source_filename, source_object_location, source_object_key, $4::jsonb from glossary_import_runs where id=$1`, reportID, runID, mode, optionsJSON); err != nil {
		return nil, 0, err
	}
	if _, err := tx.Exec(ctx, `update glossary_import_runs set committed_run_id=$2 where id=$1`, reportID, runID); err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	if err := api.interchange.Publish(ctx, glossaryInterchangeMessage{SchemaVersion: 1, RunID: runID, Operation: "import"}); err != nil {
		_, _ = api.pool.Exec(context.WithoutCancel(ctx), `update glossary_import_runs set status='failed', error_code='glossary_interchange_enqueue_failed', error_message=$2, completed_at=now() where id=$1`, runID, err.Error())
		return nil, 0, err
	}
	return map[string]any{"reportId": runID, "operation": "import", "status": "queued"}, http.StatusAccepted, nil
}

// committedGlossaryImport returns the run a preview was imported by, or nil when there is none
// or it failed. A failed run changed nothing, so the preview may be imported again.
func committedGlossaryImport(ctx context.Context, db dictionaryDB, runID *string) (any, error) {
	if runID == nil {
		return nil, nil
	}
	var status string
	err := db.QueryRow(ctx, `select status from glossary_import_runs where id=$1`, *runID).Scan(&status)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && status == "failed") {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return map[string]any{"reportId": *runID, "operation": "import", "status": status}, nil
}

func (api *glossaryAPI) requireGlossaryImportSource(ctx context.Context, preview glossaryPreviewRun) error {
	expired := glossaryFailure(410, "glossary_import_source_expired", "The uploaded file is no longer available. Upload it again")
	if preview.key == nil || preview.location == nil {
		return expired
	}
	if api.objects == nil {
		return glossaryFailure(503, "object_storage_unavailable", "Glossary object storage is unavailable")
	}
	store, err := api.objects.Resolve(*preview.location)
	if err != nil {
		return err
	}
	_, err = store.Stat(ctx, *preview.key)
	if errors.Is(err, objectstore.ErrNotFound) {
		return expired
	}
	return err
}
