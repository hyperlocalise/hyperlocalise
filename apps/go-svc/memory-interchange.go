package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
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

type memoryImportCandidate struct {
	SourceLocale string
	TargetLocale string
	SourceText   string
	TargetText   string
	MatchScore   int
	ExternalKey  *string
	UnitIndex    int
	Tuid         *string
	Parsed       memoryinterchange.Candidate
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
		SourceLocale: sourceLocale, TargetLocale: targetLocale, ReviewStatus: reviewStatus,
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
		var buf bytes.Buffer
		buf.WriteString("\ufeffsource_locale,target_locale,source_text,target_text,match_score\r\n")
		w := csv.NewWriter(&buf)
		w.UseCRLF = true
		for _, row := range entries {
			_ = w.Write([]string{
				escapeGlossaryCSVFormula(row.SourceLocale),
				escapeGlossaryCSVFormula(row.TargetLocale),
				escapeGlossaryCSVFormula(row.SourceText),
				escapeGlossaryCSVFormula(row.TargetText),
				strconv.Itoa(row.MatchScore),
			})
		}
		w.Flush()
		return interchangeDownload{contentType: "text/csv; charset=utf-8", filename: slug + ".csv", body: buf.Bytes()}, 200, w.Error()
	}
	body := memoryinterchange.SerializeTMX(entries)
	return interchangeDownload{contentType: "application/x-tmx+xml; charset=utf-8", filename: slug + ".tmx", body: body}, 200, nil
}

func (api *memoryAPI) importMemoryEntries(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	if denied, err := api.denyMemoryAction(r.Context(), actor, m, "import", true, true); denied {
		return nil, 0, err
	}
	var payload memoryImportPayload
	if err := readMemoryBody(r, []string{"format", "content", "attemptId", "dryRun", "mode", "maxUnits", "sourceFilename", "sourceByteSize", "reviewStatus", "conflictMode"}, &payload); err != nil {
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
	created := 0
	updated := 0
	skipped := 0
	sourceExistsSkipped := 0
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
	db := dictionaryDB(tx)
	var createdEntries []memoryEntryRecord
	for _, candidate := range candidates {
		normalized := normalizeMemorySourceText(candidate.SourceText)
		reviewStatus := importOptions.StatusFor(candidate.Parsed)
		metadata := memoryinterchange.ImportMetadataJSON(candidate.Parsed)
		var existingID, existingTargetText string
		// An imported unit matches the entry with the same context: its x-context prop, stored in
		// metadata.context, is part of the entry's context_key.
		err := db.QueryRow(ctx, `select id, target_text from memory_entries where memory_id=$1 and source_locale=$2 and target_locale=$3 and normalized_source_text=$4 and context_key=$5`, m.ID, candidate.SourceLocale, candidate.TargetLocale, normalized, memoryinterchange.CandidateContextKey(candidate.Parsed)).Scan(&existingID, &existingTargetText)
		action := "create"
		if err == nil {
			action = "update"
		} else if !errorsIsNoRows(err) {
			return nil, 0, err
		}
		if action == "update" && !importOptions.Overwrite() {
			// Add mode keeps the existing entry. A different translation it leaves out is
			// reported, so a re-import does not drop it silently.
			skipped++
			if existingTargetText != candidate.TargetText {
				sourceExistsSkipped++
				if sourceExistsSkipped <= memoryinterchange.MAX_SOURCE_EXISTS_ISSUES {
					issues = append(issues, memoryImportIssueFrom(memoryinterchange.SourceExistsIssue(candidate.Parsed)))
					warned++
				}
			}
			continue
		}
		if action == "create" {
			entry, insertErr := scanMemoryEntry(db.QueryRow(ctx, `insert into memory_entries as e (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, match_score, provenance, created_by_user_id, import_batch_id, external_key, review_status, reviewed_by_user_id, reviewed_at, metadata) values ($1,$2,$3,$4,$5,$6,$7,'import',$8,$9,$10,$11,case when $11='approved' then $8::uuid end,case when $11='approved' then now() end,$12::jsonb) returning `+memoryEntryColumns,
				m.ID, candidate.SourceLocale, candidate.TargetLocale, candidate.SourceText, normalized, candidate.TargetText, candidate.MatchScore, actor.userID, batchID, candidate.ExternalKey, reviewStatus, metadata))
			if insertErr != nil {
				return nil, 0, insertErr
			}
			createdEntries = append(createdEntries, entry)
			created++
		} else {
			// New text has not been reviewed: reset the status instead of keeping it.
			_, updateErr := db.Exec(ctx, `update memory_entries set target_text=$5, match_score=$6, provenance='import', modified_by_user_id=$7, import_batch_id=$8, external_key=coalesce($9,external_key), review_status=$10, reviewed_by_user_id=case when $10='approved' then $7::uuid end, reviewed_at=case when $10='approved' then now() end, metadata=coalesce(metadata,'{}'::jsonb) || $11::jsonb, version=version+1, updated_at=now() where id=$1 and memory_id=$2 and source_locale=$3 and target_locale=$4`,
				existingID, m.ID, candidate.SourceLocale, candidate.TargetLocale, candidate.TargetText, candidate.MatchScore, actor.userID, batchID, candidate.ExternalKey, reviewStatus, metadata)
			if updateErr != nil {
				return nil, 0, updateErr
			}
			updated++
		}
	}
	if omitted := sourceExistsSkipped - memoryinterchange.MAX_SOURCE_EXISTS_ISSUES; omitted > 0 {
		issues = append(issues, memoryImportIssueFrom(memoryinterchange.SourceExistsSummaryIssue(omitted)))
		warned++
	}
	report := map[string]any{
		"totalRead": len(candidates), "created": created, "updated": updated, "variantCreated": 0,
		"skipped": skipped, "warned": warned, "failed": failed, "issues": issues,
		"headerSrclang": headerSrclang, "truncatedIssues": false,
	}
	attemptID, persistErr := api.persistMemoryImportAttempt(ctx, db, actor, m, payload, format, report, issues, headerSrclang, importOptions)
	if persistErr != nil {
		return nil, 0, persistErr
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	return map[string]any{
		"memoryEntries": createdEntries, "imported": created, "skipped": skipped,
		"importBatchId": batchID, "importAttemptId": attemptID,
		"report": report,
	}, 201, nil
}

func memoryImportIssueFrom(issue memoryinterchange.Issue) memoryImportIssue {
	return memoryImportIssue{
		Severity: issue.Severity, Code: issue.Code, Message: issue.Message,
		UnitIndex: issue.UnitIndex, Tuid: issue.Tuid,
	}
}

func parseMemoryImport(format, content string) ([]memoryImportCandidate, []memoryImportIssue, *string) {
	parsed, issues, header, err := memoryinterchange.Parse(format, content)
	if err != nil {
		return nil, []memoryImportIssue{{Severity: "error", Code: "invalid_format", Message: err.Error()}}, nil
	}
	outIssues := make([]memoryImportIssue, 0, len(issues))
	for _, issue := range issues {
		outIssues = append(outIssues, memoryImportIssueFrom(issue))
	}
	candidates := make([]memoryImportCandidate, 0, len(parsed))
	for _, row := range parsed {
		candidates = append(candidates, memoryImportCandidate{
			SourceLocale: row.SourceLocale, TargetLocale: row.TargetLocale,
			SourceText: row.SourceText, TargetText: row.TargetText, MatchScore: row.MatchScore,
			ExternalKey: row.ExternalKey, UnitIndex: row.UnitIndex, Tuid: row.Tuid, Parsed: row,
		})
	}
	return candidates, outIssues, header
}

func memoryImportAttemptStatus(report map[string]any) string {
	if failed, _ := report["failed"].(int); failed > 0 {
		return "partially_successful"
	}
	return "completed"
}

func (api *memoryAPI) persistMemoryImportAttempt(ctx context.Context, db dictionaryDB, actor memoryActor, m memoryRecord, payload memoryImportPayload, format string, report map[string]any, issues []memoryImportIssue, headerSrclang *string, importOptions memoryinterchange.ImportOptions) (string, error) {
	options, _ := json.Marshal(map[string]any{"reviewStatus": importOptions.ReviewStatus, "conflictMode": importOptions.ConflictMode})
	counts, _ := json.Marshal(report)
	sum := sha256.Sum256([]byte(payload.Content))
	sha := hex.EncodeToString(sum[:])
	status := memoryImportAttemptStatus(report)
	var attemptID string
	err := db.QueryRow(ctx, `insert into memory_import_attempts (organization_id, memory_id, created_by_user_id, status, format, options, source_filename, source_byte_size, source_sha256, counts, header_srclang, completed_at) values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10::jsonb,$11,now()) returning id`,
		actor.organizationID, m.ID, actor.userID, status, format, options, payload.SourceFilename, payload.SourceByteSize, sha, counts, headerSrclang,
	).Scan(&attemptID)
	if err != nil {
		return "", err
	}
	for _, issue := range issues {
		if _, err := db.Exec(ctx, `insert into memory_import_attempt_diagnostics (attempt_id, severity, code, message, unit_index, tuid) values ($1,$2,$3,$4,$5,$6)`,
			attemptID, issue.Severity, issue.Code, issue.Message, issue.UnitIndex, issue.Tuid); err != nil {
			return "", err
		}
	}
	return attemptID, nil
}

func (api *memoryAPI) promoteMemoryFromProject(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	if !actor.canWriteMemories() {
		return nil, 0, memoryFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeMemory(m); err != nil {
		return map[string]any{"promoted": 0, "skipped": 0, "reason": "memory_not_writable"}, 200, nil
	}
	if m.Status == "archived" || m.Status == "draft" {
		return map[string]any{"promoted": 0, "skipped": 0, "reason": "memory_not_writable"}, 200, nil
	}
	var payload memoryPromotePayload
	if err := readMemoryBody(r, []string{"projectId", "sourceLocale", "targetLocale", "sourcePath"}, &payload); err != nil {
		return nil, 0, err
	}
	projectID := trimMemoryInput(payload.ProjectID)
	sourceLocale := strings.ReplaceAll(trimMemoryInput(payload.SourceLocale), "_", "-")
	if projectID == "" || sourceLocale == "" {
		return nil, 0, invalidMemory()
	}
	ownedProject, err := api.ownedMemoryProject(r.Context(), actor, projectID)
	if err != nil {
		return nil, 0, err
	}
	var attached string
	err = api.pool.QueryRow(r.Context(), `select memory_id from project_memories where project_id=$1 and memory_id=$2 and organization_id=$3`, ownedProject, m.ID, actor.organizationID).Scan(&attached)
	if errorsIsNoRows(err) {
		return map[string]any{"promoted": 0, "skipped": 0, "reason": "memory_not_attached"}, 200, nil
	}
	if err != nil {
		return nil, 0, err
	}
	where := `t.organization_id=$1 and t.project_id=$2 and t.status='approved' and k.organization_id=$1 and k.project_id=$2`
	args := []any{actor.organizationID, ownedProject}
	if payload.TargetLocale != nil && trimMemoryInput(*payload.TargetLocale) != "" {
		args = append(args, strings.ReplaceAll(trimMemoryInput(*payload.TargetLocale), "_", "-"))
		where += ` and t.target_locale=$` + strconv.Itoa(len(args))
	}
	if payload.SourcePath != nil && trimMemoryInput(*payload.SourcePath) != "" {
		var sourceFileID string
		fileErr := api.pool.QueryRow(r.Context(), `select id from repository_source_files where organization_id=$1 and project_id=$2 and source_path=$3`, actor.organizationID, ownedProject, trimMemoryInput(*payload.SourcePath)).Scan(&sourceFileID)
		if errorsIsNoRows(fileErr) {
			return map[string]any{"promoted": 0, "skipped": 0, "reason": "source_file_not_found"}, 200, nil
		}
		if fileErr != nil {
			return nil, 0, fileErr
		}
		args = append(args, sourceFileID)
		where += ` and k.repository_source_file_id=$` + strconv.Itoa(len(args))
	}
	rows, err := api.pool.Query(r.Context(), `select k.key, coalesce(k.context, ''), k.source_text, t.target_locale, t.text, k.id, t.id, f.source_path from project_translations t join project_translation_keys k on t.translation_key_id=k.id left join repository_source_files f on k.repository_source_file_id=f.id where `+where, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	type promoteRow struct {
		key, context, sourceText, targetLocale, targetText, keyID, translationID string
		sourcePath                                                               *string
	}
	eligible := []promoteRow{}
	for rows.Next() {
		var row promoteRow
		if err := rows.Scan(&row.key, &row.context, &row.sourceText, &row.targetLocale, &row.targetText, &row.keyID, &row.translationID, &row.sourcePath); err != nil {
			return nil, 0, err
		}
		if strings.TrimSpace(row.targetText) == "" {
			continue
		}
		eligible = append(eligible, row)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	if len(eligible) == 0 {
		return map[string]any{"promoted": 0, "skipped": 0, "reason": "no_approved_translations"}, 200, nil
	}
	promoted := 0
	for _, row := range eligible {
		externalKey := row.keyID + ":" + row.targetLocale
		metadata := map[string]any{
			"projectId": ownedProject, "sourcePath": row.sourcePath, "segmentKey": row.key,
			"translationId": row.translationID,
		}
		// The key and context note make the unit's context, for in-context (101%) matches.
		if row.context != "" {
			metadata["context"] = row.context
		}
		meta, _ := json.Marshal(metadata)
		written, execErr := upsertApprovedMemoryEntry(r.Context(), api.pool, approvedMemoryEntry{
			memoryID: m.ID, sourceLocale: sourceLocale, targetLocale: row.targetLocale,
			sourceText: row.sourceText, targetText: row.targetText, externalKey: externalKey, metadata: meta,
		})
		if execErr != nil {
			return nil, 0, execErr
		}
		if written {
			promoted++
		}
	}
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
		attempt, scanErr := scanMemoryImportAttempt(rows)
		if scanErr != nil {
			return nil, 0, scanErr
		}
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

func scanMemoryImportAttempt(row pgx.Row) (map[string]any, error) {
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
	countsValue := any(nil)
	if len(counts) > 0 {
		countsValue = json.RawMessage(counts)
	}
	return map[string]any{
		"id": id, "organizationId": orgID, "memoryId": memoryID, "createdByUserId": createdBy,
		"actorDisplayName": actorName, "operation": operation, "status": status, "mode": mode, "importBatchId": id, "format": format,
		"options": jsonObjectOrEmpty(options), "sourceFilename": sourceFilename, "sourceByteSize": sourceByteSize,
		"sourceSha256": sha, "counts": countsValue, "headerSrclang": headerSrclang,
		"diagnosticsTruncated": diagnosticsTruncated, "diagnosticsAvailability": diagnosticsAvailability,
		"diagnosticsExpiresAt": formatMemoryTimePtr(diagnosticsExpiresAt), "retentionPolicy": "indefinite",
		"failureCode": failureCode, "failureMessage": failureMessage, "processingStartedAt": formatMemoryTimePtr(processingStartedAt),
		"resultFilename": resultFilename, "resultReady": resultObjectKey != nil && strings.TrimSpace(*resultObjectKey) != "",
		"createdAt": formatMemoryTime(createdAt), "completedAt": formatMemoryTimePtr(completedAt),
	}, nil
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
	attempt, err := scanMemoryImportAttempt(row)
	if errorsIsNoRows(err) {
		return nil, nil, missingMemory()
	}
	if err != nil {
		return nil, nil, err
	}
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

type memoryEntryExecer interface {
	Exec(ctx context.Context, sql string, arguments ...any) (pgconn.CommandTag, error)
}

// approvedMemoryEntry is one approved source/target pair bound for a native memory.
type approvedMemoryEntry struct {
	memoryID, sourceLocale, targetLocale string
	sourceText, targetText, externalKey  string
	metadata                             []byte
}

// upsertApprovedMemoryEntry writes an approved pair into a memory, replacing the unit with the
// same normalized source and context (context_key, from the metadata's segmentKey and context);
// the unit takes the new source text too, so its source and target agree. Project promotion and
// image approval share it.
func upsertApprovedMemoryEntry(ctx context.Context, db memoryEntryExecer, entry approvedMemoryEntry) (bool, error) {
	metadata := entry.metadata
	if len(metadata) == 0 {
		metadata = []byte("{}")
	}
	tag, err := db.Exec(ctx, `insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, provenance, review_status, external_key, metadata) values ($1,$2,$3,$4,$5,$6,'approved_job','approved',$7,$8::jsonb) on conflict (memory_id, source_locale, target_locale, normalized_source_text, context_key) do update set source_text=excluded.source_text, target_text=excluded.target_text, provenance=excluded.provenance, review_status=excluded.review_status, external_key=excluded.external_key, metadata=excluded.metadata, version=memory_entries.version+1, updated_at=now()`,
		entry.memoryID, entry.sourceLocale, entry.targetLocale, entry.sourceText, normalizeMemorySourceText(entry.sourceText), entry.targetText, entry.externalKey, metadata)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() > 0, nil
}
