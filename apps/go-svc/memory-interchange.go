package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/memoryimport"
	"github.com/hyperlocalise/hyperlocalise/internal/projectmemory"
	"github.com/jackc/pgx/v5"
)

type memoryImportPayload struct {
	Format         string  `json:"format"`
	Content        string  `json:"content"`
	AttemptID      string  `json:"attemptId"`
	DryRun         *bool   `json:"dryRun"`
	Mode           string  `json:"mode"`
	MaxUnits       *int    `json:"maxUnits"`
	SourceFilename *string `json:"sourceFilename"`
	SourceByteSize *int    `json:"sourceByteSize"`
	// ReviewStatus is the status imported entries get: pending (default) or approved.
	ReviewStatus *string `json:"reviewStatus"`
	// ConflictMode is add (default: keep existing entries) or overwrite.
	ConflictMode *string `json:"conflictMode"`
	// LocaleMapping says where each language of the file is saved, or null to skip it.
	LocaleMapping memoryinterchange.LocaleMapping `json:"localeMapping"`
	// PreviewedAt is the completedAt of the preview the person confirms.
	PreviewedAt *time.Time `json:"previewedAt"`
}

// importOptions validates the payload's review status and conflict mode.
func (payload memoryImportPayload) importOptions() (memoryinterchange.ImportOptions, error) {
	options, err := memoryinterchange.ParseImportOptions(stringOrEmpty(payload.ReviewStatus), stringOrEmpty(payload.ConflictMode))
	if err != nil {
		return memoryinterchange.ImportOptions{}, memoryFailure(400, "invalid_memory_import_options", err.Error())
	}
	return options, nil
}

type memoryPromotePayload struct {
	ProjectID    string  `json:"projectId"`
	SourceLocale string  `json:"sourceLocale"`
	TargetLocale *string `json:"targetLocale"`
	SourcePath   *string `json:"sourcePath"`
}

type memoryImportIssue struct {
	Severity  string  `json:"severity"`
	Code      string  `json:"code"`
	Message   string  `json:"message"`
	UnitIndex *int    `json:"unitIndex,omitempty"`
	Tuid      *string `json:"tuid,omitempty"`
}

func (api *memoryAPI) exportMemoryEntries(r *http.Request, m memoryRecord) (any, int, error) {
	format := strings.ToLower(trimMemoryInput(r.URL.Query().Get("format")))
	if format == "" {
		format = "tmx"
	}
	if format != "csv" && format != "tmx" {
		return nil, 0, invalidMemory()
	}
	sourceLocale := strings.ReplaceAll(trimMemoryInput(r.URL.Query().Get("sourceLocale")), "_", "-")
	targetLocale := strings.ReplaceAll(trimMemoryInput(r.URL.Query().Get("targetLocale")), "_", "-")
	reviewStatus, err := memoryinterchange.ParseExportReviewStatus(r.URL.Query().Get("reviewStatus"))
	if err != nil {
		return nil, 0, invalidMemory()
	}
	query, args := memoryinterchange.ExportQuery(m.ID, memoryinterchange.ExportFilter{
		SourceLocale: sourceLocale, TargetLocale: targetLocale, ReviewStatus: reviewStatus, TargetLocales: m.readLocales,
	})
	rows, err := api.pool.Query(r.Context(), query, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	entries := []memoryinterchange.Candidate{}
	for rows.Next() {
		row, scanErr := memoryinterchange.ScanExportRow(rows)
		if scanErr != nil {
			return nil, 0, scanErr
		}
		if m.hideProvenance {
			row.CreatedBy, row.ChangedBy, row.Project = "", "", ""
		}
		entries = append(entries, row)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	slug := glossaryExportSlug(m.Name)
	if sourceLocale != "" && targetLocale != "" {
		slug = slug + "-" + sourceLocale + "-" + targetLocale
	}
	if format == "csv" {
		body, err := memoryinterchange.SerializeCSV(entries)
		if err != nil {
			return nil, 0, err
		}
		return interchangeDownload{contentType: "text/csv; charset=utf-8", filename: slug + ".csv", body: body}, 200, nil
	}
	body := memoryinterchange.SerializeTMX(entries)
	return interchangeDownload{contentType: "application/x-tmx+xml; charset=utf-8", filename: slug + ".tmx", body: body}, 200, nil
}

func (api *memoryAPI) importMemoryEntries(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	if denied, err := api.denyMemoryAction(r.Context(), actor, m, "import", true, true); denied {
		return nil, 0, err
	}
	var payload memoryImportPayload
	if err := readMemoryBody(r, []string{"format", "content", "attemptId", "dryRun", "mode", "maxUnits", "sourceFilename", "sourceByteSize", "reviewStatus", "conflictMode", "localeMapping", "previewedAt"}, &payload); err != nil {
		return nil, 0, err
	}
	importOptions, err := payload.importOptions()
	if err != nil {
		return nil, 0, err
	}
	if strings.TrimSpace(payload.AttemptID) != "" {
		return api.finalizeMemoryImport(r.Context(), actor, m, payload)
	}
	if payload.DryRun != nil && *payload.DryRun {
		return nil, 0, memoryFailure(400, "memory_import_dry_run_unsupported", "Translation memory import dry-run is no longer supported. Upload the file and queue a preview instead.")
	}
	format := strings.ToLower(trimMemoryInput(payload.Format))
	if format != "csv" && format != "tmx" {
		return nil, 0, invalidMemory()
	}
	candidates, issues, headerSrclang := parseMemoryImport(format, payload.Content)
	maxUnits := 10000
	if payload.MaxUnits != nil && *payload.MaxUnits > 0 {
		maxUnits = *payload.MaxUnits
	}
	if len(candidates) > maxUnits {
		candidates = candidates[:maxUnits]
		issues = append(issues, memoryImportIssue{Severity: "warning", Code: "truncated_units", Message: "Import truncated to maxUnits"})
	}
	failed := 0
	warned := 0
	for _, issue := range issues {
		if issue.Severity == "warning" {
			warned++
		} else {
			failed++
		}
	}
	ctx := r.Context()
	batchID := uuid.NewString()
	begun, beginErr := api.pool.Begin(ctx)
	if beginErr != nil {
		return nil, 0, beginErr
	}
	tx := begun
	defer func() { _ = tx.Rollback(ctx) }()
	var createdEntries []memoryEntryRecord
	sourceExistsSkipped := 0
	// A TMX unit matches the entry with its tuid, then the entry with the same source and context: its
	// x-context prop, stored in metadata.context, is part of the entry's context_key.
	applied, err := memoryimport.Import{
		MemoryID: m.ID, BatchID: batchID, UserID: actor.userID, Options: importOptions,
		Created: func(ctx context.Context, ids []string) error {
			entries, err := memoryEntriesByID(ctx, tx, ids)
			createdEntries = append(createdEntries, entries...)
			return err
		},
		// Add mode keeps the existing entry. A different translation it leaves out is reported, so
		// a re-import does not drop it silently.
		Skipped: func(candidate memoryinterchange.Candidate, existingTargetText string) {
			if existingTargetText == candidate.TargetText {
				return
			}
			sourceExistsSkipped++
			if sourceExistsSkipped <= memoryinterchange.MAX_SOURCE_EXISTS_ISSUES {
				issues = append(issues, memoryImportIssueFrom(memoryinterchange.SourceExistsIssue(candidate)))
				warned++
			}
		},
	}.Apply(ctx, tx, candidates)
	if err != nil {
		return nil, 0, err
	}
	if omitted := sourceExistsSkipped - memoryinterchange.MAX_SOURCE_EXISTS_ISSUES; omitted > 0 {
		issues = append(issues, memoryImportIssueFrom(memoryinterchange.SourceExistsSummaryIssue(omitted)))
		warned++
	}
	report := map[string]any{
		"totalRead": len(candidates), "created": applied.Created, "updated": applied.Updated, "variantCreated": 0,
		"skipped": applied.Skipped, "warned": warned, "failed": failed, "issues": issues,
		"headerSrclang": headerSrclang, "truncatedIssues": false,
	}
	attemptID, persistErr := api.persistMemoryImportAttempt(ctx, tx, actor, m, payload, format, report, issues, headerSrclang, importOptions)
	if persistErr != nil {
		return nil, 0, persistErr
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	return map[string]any{
		"memoryEntries": createdEntries, "imported": applied.Created, "skipped": applied.Skipped,
		"importBatchId": batchID, "importAttemptId": attemptID,
		"report": report,
	}, 201, nil
}

// memoryEntriesByID reads entries in the order of ids.
func memoryEntriesByID(ctx context.Context, tx pgx.Tx, ids []string) ([]memoryEntryRecord, error) {
	rows, err := tx.Query(ctx, `select `+memoryEntryColumns+` from unnest($1::uuid[]) with ordinality as i(id, position) join memory_entries e on e.id=i.id order by i.position`, ids)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (memoryEntryRecord, error) { return scanMemoryEntry(row) })
}

func memoryImportIssueFrom(issue memoryinterchange.Issue) memoryImportIssue {
	return memoryImportIssue{
		Severity: issue.Severity, Code: issue.Code, Message: issue.Message,
		UnitIndex: issue.UnitIndex, Tuid: issue.Tuid,
	}
}

func parseMemoryImport(format, content string) ([]memoryinterchange.Candidate, []memoryImportIssue, *string) {
	parsed, issues, header, err := memoryinterchange.Parse(format, content)
	if err != nil {
		return nil, []memoryImportIssue{{Severity: "error", Code: "invalid_format", Message: err.Error()}}, nil
	}
	outIssues := make([]memoryImportIssue, 0, len(issues))
	for _, issue := range issues {
		outIssues = append(outIssues, memoryImportIssueFrom(issue))
	}
	candidates := make([]memoryinterchange.Candidate, 0, len(parsed))
	for _, row := range parsed {
		if format == memoryinterchange.FormatCSV {
			// CSV rows sent in a request match entries by source and context only.
			row.ExternalKey = nil
		}
		candidates = append(candidates, row)
	}
	return candidates, outIssues, header
}

func memoryImportAttemptStatus(report map[string]any) string {
	failed, _ := report["failed"].(int)
	totalRead, _ := report["totalRead"].(int)
	return memoryinterchange.ImportStatus(totalRead, failed)
}

func (api *memoryAPI) persistMemoryImportAttempt(ctx context.Context, tx pgx.Tx, actor memoryActor, m memoryRecord, payload memoryImportPayload, format string, report map[string]any, issues []memoryImportIssue, headerSrclang *string, importOptions memoryinterchange.ImportOptions) (string, error) {
	options, _ := json.Marshal(map[string]any{"reviewStatus": importOptions.ReviewStatus, "conflictMode": importOptions.ConflictMode})
	counts, _ := json.Marshal(report)
	sum := sha256.Sum256([]byte(payload.Content))
	sha := hex.EncodeToString(sum[:])
	status := memoryImportAttemptStatus(report)
	var failureCode, failureMessage *string
	if status == memoryinterchange.ImportStatusFailed {
		code, message := memoryinterchange.ImportFailureCode, memoryinterchange.ImportFailureNoImportableEntries
		failureCode, failureMessage = &code, &message
	}
	var attemptID string
	err := tx.QueryRow(ctx, `insert into memory_import_attempts (organization_id, memory_id, created_by_user_id, status, format, options, source_filename, source_byte_size, source_sha256, counts, header_srclang, failure_code, failure_message, completed_at) values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10::jsonb,$11,$12,$13,now()) returning id`,
		actor.organizationID, m.ID, actor.userID, status, format, options, payload.SourceFilename, payload.SourceByteSize, sha, counts, headerSrclang, failureCode, failureMessage,
	).Scan(&attemptID)
	if err != nil {
		return "", err
	}
	reported := make([]memoryinterchange.Issue, 0, len(issues))
	for _, issue := range issues {
		reported = append(reported, memoryinterchange.Issue{
			Severity: issue.Severity, Code: issue.Code, Message: issue.Message,
			UnitIndex: issue.UnitIndex, Tuid: issue.Tuid,
		})
	}
	if err := memoryimport.RecordIssues(ctx, tx, attemptID, reported); err != nil {
		return "", err
	}
	return attemptID, nil
}

func (api *memoryAPI) promoteMemoryFromProject(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	if !actor.canWriteMemories() {
		return nil, 0, memoryFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeMemory(m); err != nil {
		return map[string]any{"promoted": 0, "skipped": 0, "reason": "memory_not_writable"}, 200, nil //nolint:nilerr // the answer names the reason
	}
	if m.Status == "archived" || m.Status == "draft" {
		return map[string]any{"promoted": 0, "skipped": 0, "reason": "memory_not_writable"}, 200, nil
	}
	var payload memoryPromotePayload
	if err := readMemoryBody(r, []string{"projectId", "sourceLocale", "targetLocale", "sourcePath"}, &payload); err != nil {
		return nil, 0, err
	}
	projectID := trimMemoryInput(payload.ProjectID)
	if projectID == "" {
		return nil, 0, invalidMemory()
	}
	ownedProject, err := api.ownedMemoryProject(r.Context(), actor, projectID)
	if err != nil {
		return nil, 0, err
	}
	// sourceLocale is optional: the project's source locale is the default.
	sourceLocale := strings.ReplaceAll(trimMemoryInput(payload.SourceLocale), "_", "-")
	if sourceLocale == "" {
		if err := api.pool.QueryRow(r.Context(), `select coalesce(source_locale, '') from projects where id=$1 and organization_id=$2`, ownedProject, actor.organizationID).Scan(&sourceLocale); err != nil {
			return nil, 0, err
		}
		sourceLocale = projectmemory.NormalizeLocale(sourceLocale)
	}
	if sourceLocale == "" {
		return nil, 0, invalidMemory()
	}
	var attached string
	err = api.pool.QueryRow(r.Context(), `select memory_id from project_memories where project_id=$1 and memory_id=$2 and organization_id=$3`, ownedProject, m.ID, actor.organizationID).Scan(&attached)
	if isNoRows(err) {
		return map[string]any{"promoted": 0, "skipped": 0, "reason": "memory_not_attached"}, 200, nil
	}
	if err != nil {
		return nil, 0, err
	}
	scope := projectmemory.PromoteScope{}
	if payload.TargetLocale != nil && trimMemoryInput(*payload.TargetLocale) != "" {
		scope.TargetLocales = []string{strings.ReplaceAll(trimMemoryInput(*payload.TargetLocale), "_", "-")}
	}
	if payload.SourcePath != nil && trimMemoryInput(*payload.SourcePath) != "" {
		var sourceFileID string
		fileErr := api.pool.QueryRow(r.Context(), `select id from repository_source_files where organization_id=$1 and project_id=$2 and source_path=$3`, actor.organizationID, ownedProject, trimMemoryInput(*payload.SourcePath)).Scan(&sourceFileID)
		if isNoRows(fileErr) {
			return map[string]any{"promoted": 0, "skipped": 0, "reason": "source_file_not_found"}, 200, nil
		}
		if fileErr != nil {
			return nil, 0, fileErr
		}
		scope.SourceFileID = sourceFileID
	}
	_, entries, err := projectmemory.ApprovedEntries(r.Context(), api.pool, actor.organizationID, ownedProject, scope)
	if err != nil {
		return nil, 0, err
	}
	if len(entries) == 0 {
		return map[string]any{"promoted": 0, "skipped": 0, "reason": "no_approved_translations"}, 200, nil
	}
	promoted, err := projectmemory.PromoteEntries(r.Context(), api.pool, m.ID, sourceLocale, entries)
	if err != nil {
		return nil, 0, err
	}
	api.publishActivity(r.Context(), activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      "translation_memory_promoted",
		OrganizationID: actor.organizationID,
		Payload: map[string]any{
			"projectId": ownedProject, "resourceId": m.ID, "trigger": "manual",
			"translations": len(entries), "units": promoted,
		},
		TargetID:   m.ID,
		TargetKind: "translation_memory",
	})
	return map[string]any{"promoted": promoted, "skipped": 0, "reason": nil}, 200, nil
}

func (api *memoryAPI) listMemoryImportAttemptsHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	return api.listMemoryImportAttempts(r, actor, m)
}

func (api *memoryAPI) getMemoryImportAttemptHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	attemptID := r.PathValue("attemptId")
	if !validMemoryID(attemptID) {
		return nil, 0, missingMemory()
	}
	return api.getMemoryImportAttempt(r.Context(), actor, m, attemptID)
}

func (api *memoryAPI) getMemoryImportAttemptReportHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	attemptID := r.PathValue("attemptId")
	if !validMemoryID(attemptID) {
		return nil, 0, missingMemory()
	}
	return api.getMemoryImportAttemptReport(r.Context(), actor, m, attemptID)
}

func (api *memoryAPI) listMemoryImportAttempts(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	limit, _, err := memoryPage(r, 50, 100)
	if err != nil {
		return nil, 0, err
	}
	// Imports and exports share memory_import_attempts. List both so a queued export
	// remains discoverable after the user leaves its report.
	where := `a.memory_id=$1 and a.organization_id=$2`
	args := []any{m.ID, actor.organizationID}
	cursor := trimMemoryInput(r.URL.Query().Get("cursor"))
	if cursor != "" {
		createdAt, id, decodeErr := decodeGlossaryPageCursor(cursor)
		if decodeErr != nil {
			return nil, 0, memoryFailure(400, "invalid_memory_import_attempt_cursor", "Import attempt cursor is invalid")
		}
		args = append(args, createdAt, id)
		pos := len(args)
		where += ` and (a.created_at, a.id) < ($` + strconv.Itoa(pos-1) + `::timestamptz, $` + strconv.Itoa(pos) + `::uuid)`
	}
	args = append(args, limit+1)
	rows, err := api.pool.Query(r.Context(), `select a.id, a.organization_id, a.memory_id, a.created_by_user_id, a.operation, a.status, a.mode, a.format, a.options, a.source_filename, a.source_byte_size, a.source_sha256, a.counts, a.header_srclang, a.diagnostics_truncated, a.diagnostics_availability, a.diagnostics_expires_at, a.failure_code, a.failure_message, a.processing_started_at, a.result_filename, a.result_object_key, a.created_at, a.completed_at, coalesce(nullif(trim(concat(coalesce(u.first_name,''),' ',coalesce(u.last_name,''))),''), u.email) from memory_import_attempts a left join users u on u.id=a.created_by_user_id where `+where+` order by a.created_at desc, a.id desc limit $`+strconv.Itoa(len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	attempts := []map[string]any{}
	for rows.Next() {
		attempt, scanErr := scanMemoryImportAttempt(rows, m)
		if scanErr != nil {
			return nil, 0, scanErr
		}
		// The sample changes are for the review page; a list of up to 100 runs has no use for them.
		attempt["counts"] = visibleAttemptCounts(attempt["counts"], m.readLocales, "sampleChanges")
		attempts = append(attempts, attempt)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	hasMore := len(attempts) > limit
	if hasMore {
		attempts = attempts[:limit]
	}
	var total int
	err = api.pool.QueryRow(r.Context(), `select count(*) from memory_import_attempts a where a.memory_id=$1 and a.organization_id=$2`, m.ID, actor.organizationID).Scan(&total)
	if err != nil {
		return nil, 0, err
	}
	var nextCursor any
	if hasMore && len(attempts) > 0 {
		last := attempts[len(attempts)-1]
		nextCursor = encodeGlossaryPageCursor(last["createdAt"].(string), last["id"].(string))
	}
	return map[string]any{
		"memoryImportAttempts": attempts,
		"nextCursor":           nextCursor,
		"total":                total,
		"pagination":           map[string]any{"limit": limit, "returned": len(attempts), "hasMore": hasMore},
	}, 200, nil
}

func scanMemoryImportAttempt(row pgx.Row, m memoryRecord) (map[string]any, error) {
	var (
		id, orgID, memoryID, operation, status, mode, format, diagnosticsAvailability                    string
		createdBy, sourceFilename, headerSrclang, failureCode, failureMessage, resultFilename, actorName *string
		sha                                                                                              *string
		sourceByteSize                                                                                   *int
		options, counts                                                                                  []byte
		diagnosticsTruncated                                                                             bool
		diagnosticsExpiresAt                                                                             *time.Time
		processingStartedAt                                                                              *time.Time
		resultObjectKey                                                                                  *string
		createdAt                                                                                        time.Time
		completedAt                                                                                      *time.Time
	)
	err := row.Scan(&id, &orgID, &memoryID, &createdBy, &operation, &status, &mode, &format, &options, &sourceFilename, &sourceByteSize, &sha, &counts, &headerSrclang, &diagnosticsTruncated, &diagnosticsAvailability, &diagnosticsExpiresAt, &failureCode, &failureMessage, &processingStartedAt, &resultFilename, &resultObjectKey, &createdAt, &completedAt, &actorName)
	if err != nil {
		return nil, err
	}
	if m.hideProvenance {
		createdBy, actorName = nil, nil
	}
	countsValue := any(nil)
	if len(counts) > 0 {
		countsValue = json.RawMessage(counts)
	}
	return map[string]any{
		"id": id, "organizationId": orgID, "memoryId": memoryID, "createdByUserId": createdBy,
		"actorDisplayName": actorName, "operation": operation, "status": status, "mode": mode, "importBatchId": id, "format": format,
		"options": publicAttemptOptions(options, m.hideProvenance), "sourceFilename": sourceFilename, "sourceByteSize": sourceByteSize,
		"sourceSha256": sha, "counts": countsValue, "headerSrclang": headerSrclang,
		"diagnosticsTruncated": diagnosticsTruncated, "diagnosticsAvailability": diagnosticsAvailability,
		"diagnosticsExpiresAt": formatMemoryTimePtr(diagnosticsExpiresAt), "retentionPolicy": "indefinite",
		"failureCode": failureCode, "failureMessage": failureMessage, "processingStartedAt": formatMemoryTimePtr(processingStartedAt),
		"resultFilename": resultFilename, "resultReady": resultObjectKey != nil && strings.TrimSpace(*resultObjectKey) != "",
		"createdAt": formatMemoryTime(createdAt), "completedAt": formatMemoryTimePtr(completedAt),
	}, nil
}

// publicAttemptOptions returns an attempt's options without what go-svc sets for the worker: the
// project list, which can hold IDs of projects the reader cannot open, the languages the exporter
// may read, and whether names were hidden from them. A reader who may not see who made an entry
// doesn't get the creator that a selection was filtered by either.
func publicAttemptOptions(raw []byte, hideProvenance bool) any {
	var options map[string]json.RawMessage
	if json.Unmarshal(raw, &options) != nil || options == nil {
		return jsonObjectOrEmpty(raw)
	}
	delete(options, memoryinterchange.ExportOptionVisibleProjects)
	delete(options, memoryinterchange.ExportOptionReadLocales)
	delete(options, memoryinterchange.ExportOptionHideProvenance)
	if saved, ok := options[memoryinterchange.ExportOptionFilters]; ok && hideProvenance {
		var filters map[string]json.RawMessage
		if json.Unmarshal(saved, &filters) != nil {
			delete(options, memoryinterchange.ExportOptionFilters)
			return options
		}
		delete(filters, "createdByUserId")
		options[memoryinterchange.ExportOptionFilters] = json.RawMessage(mustMemoryEventJSON(filters))
	}
	return options
}

func (api *memoryAPI) getMemoryImportAttempt(ctx context.Context, actor memoryActor, m memoryRecord, attemptID string) (any, int, error) {
	attempt, diagnostics, err := api.loadMemoryImportAttempt(ctx, actor, m, attemptID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"memoryImportAttempt": attempt, "diagnostics": diagnostics}, 200, nil
}

func (api *memoryAPI) getMemoryImportAttemptReport(ctx context.Context, actor memoryActor, m memoryRecord, attemptID string) (any, int, error) {
	attempt, diagnostics, err := api.loadMemoryImportAttempt(ctx, actor, m, attemptID)
	if err != nil {
		return nil, 0, err
	}
	body, _ := json.MarshalIndent(map[string]any{"memoryImportAttempt": attempt, "diagnostics": diagnostics}, "", "  ")
	return interchangeDownload{
		contentType: "application/json; charset=utf-8",
		filename:    "memory-import-" + attemptID + ".json",
		body:        body,
	}, 200, nil
}

func (api *memoryAPI) loadMemoryImportAttempt(ctx context.Context, actor memoryActor, m memoryRecord, attemptID string) (map[string]any, []map[string]any, error) {
	row := api.pool.QueryRow(ctx, `select a.id, a.organization_id, a.memory_id, a.created_by_user_id, a.operation, a.status, a.mode, a.format, a.options, a.source_filename, a.source_byte_size, a.source_sha256, a.counts, a.header_srclang, a.diagnostics_truncated, a.diagnostics_availability, a.diagnostics_expires_at, a.failure_code, a.failure_message, a.processing_started_at, a.result_filename, a.result_object_key, a.created_at, a.completed_at, coalesce(nullif(trim(concat(coalesce(u.first_name,''),' ',coalesce(u.last_name,''))),''), u.email) from memory_import_attempts a left join users u on u.id=a.created_by_user_id where a.id=$1 and a.memory_id=$2 and a.organization_id=$3`, attemptID, m.ID, actor.organizationID)
	attempt, err := scanMemoryImportAttempt(row, m)
	if isNoRows(err) {
		return nil, nil, missingMemory()
	}
	if err != nil {
		return nil, nil, err
	}
	attempt["counts"] = visibleAttemptCounts(attempt["counts"], m.readLocales)
	rows, err := api.pool.Query(ctx, `select id, severity, code, message, unit_index, tuid, created_at from memory_import_attempt_diagnostics where attempt_id=$1 order by created_at, id`, attemptID)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	diagnostics := []map[string]any{}
	for rows.Next() {
		var id, severity, code, message string
		var unitIndex *int
		var tuid *string
		var createdAt time.Time
		if err := rows.Scan(&id, &severity, &code, &message, &unitIndex, &tuid, &createdAt); err != nil {
			return nil, nil, err
		}
		diagnostics = append(diagnostics, map[string]any{
			"id": id, "severity": severity, "code": code, "message": message,
			"unitIndex": unitIndex, "tuid": tuid, "createdAt": formatMemoryTime(createdAt),
		})
	}
	return attempt, diagnostics, rows.Err()
}
