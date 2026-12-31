package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/interchangeruns"
	"github.com/hyperlocalise/hyperlocalise/internal/memoryentries"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const MAX_MEMORY_INTERCHANGE_BYTES int64 = 100 * 1024 * 1024

// memoryImportReportSampleLimit bounds representative translations stored on the
// completed import report.
const memoryImportReportSampleLimit = 5

type permanentMemoryInterchangeError struct {
	// code names the failure in the logs, where the cause's text may not go.
	code  string
	cause error
}

func (e permanentMemoryInterchangeError) Error() string { return e.cause.Error() }

func (e permanentMemoryInterchangeError) Unwrap() error { return e.cause }

func permanentMemoryInterchangeFailure(code string, err error) error {
	return permanentMemoryInterchangeError{code: code, cause: err}
}

func isPermanentMemoryInterchangeFailure(err error) bool {
	var permanent permanentMemoryInterchangeError
	return errors.As(err, &permanent)
}

func memoryImportReportSamples(candidates []memoryinterchange.Candidate, limit int) []map[string]any {
	samples := make([]map[string]any, 0, limit)
	for _, candidate := range candidates {
		if len(samples) >= limit {
			break
		}
		samples = append(samples, map[string]any{
			"sourceLocale": candidate.SourceLocale,
			"targetLocale": candidate.TargetLocale,
			"sourceText":   candidate.SourceText,
			"targetText":   candidate.TargetText,
		})
	}
	return samples
}

// runOutcome is how a run that did not return an error ended.
type runOutcome int

const (
	runDone runOutcome = iota
	// runNotClaimed: the run had already ended.
	runNotClaimed
	// runHeld: another delivery is still running it, or ended without saying so.
	runHeld
)

func processMemoryInterchangeRun(ctx context.Context, pool *pgxpool.Pool, objects *objectstore.Registry, message memoryInterchangeMessage) (runOutcome, error) {
	var operation, mode, format, location, sourceKey string
	var organizationID, memoryID, userID string
	var options []byte
	err := pool.QueryRow(ctx, `update memory_import_attempts set `+interchangeruns.SetClaimed+` where id=$1 and operation=$2 and (status='queued' or (status='running' and (processing_started_at is null or processing_started_at < now() - interval '15 minutes'))) returning operation, mode, format, coalesce(source_object_location,''), coalesce(source_object_key,''), options, organization_id::text, memory_id::text, coalesce(created_by_user_id::text,'')`, message.AttemptID, message.Operation).Scan(&operation, &mode, &format, &location, &sourceKey, &options, &organizationID, &memoryID, &userID)
	if errors.Is(err, pgx.ErrNoRows) {
		return unclaimedOutcome(ctx, pool, message.AttemptID)
	}
	if err != nil {
		return runDone, err
	}
	servicelog.Identify(ctx, "organization_id", organizationID, "memory_id", memoryID, "user_id", userID)
	servicelog.NoteContext(ctx, "mode", mode, "format", format)
	var runErr error
	if operation == "export" {
		runErr = runMemoryExport(ctx, pool, objects, message.AttemptID, format, options)
	} else {
		runErr = runMemoryImport(ctx, pool, objects, message.AttemptID, mode, format, location, sourceKey, options)
	}
	if runErr == nil {
		return runDone, nil
	}
	if ctx.Err() != nil {
		// The database driver may only say that its connection is closed.
		return runDone, fmt.Errorf("memory interchange run interrupted: %w (%v)", ctx.Err(), runErr) //nolint:errorlint // only the interruption decides what happens next
	}
	failureCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	status := "queued"
	failureCode := "memory_interchange_retryable"
	if isPermanentMemoryInterchangeFailure(runErr) {
		status = "failed"
		failureCode = memoryinterchange.ImportFailureCode
	}
	_, err = pool.Exec(failureCtx, `update memory_import_attempts set status=$2, processing_started_at=null, failure_code=$3, failure_message=$4, completed_at=case when $2='failed' then now() else null end, `+interchangeruns.SetRetry+` where id=$1 and status='running'`, message.AttemptID, status, failureCode, safeFailureMessage(runErr))
	if err != nil {
		slog.WarnContext(ctx, "memory_interchange_run_status_not_saved", append([]any{"run_status", status}, servicelog.ErrorAttrs(err)...)...)
	}
	return runDone, runErr
}

// interruptedMessage is the failure of a run that never got to finish, in place of the text of a
// context error.
const interruptedMessage = "The file took too long to process. Try again, or split it into smaller files."

// giveUpMemoryInterchangeRun marks a run as failed after its last delivery. Without this it would
// stay queued or running for ever. A run that ended after all, because only the reply to its commit
// was lost, is left alone.
func giveUpMemoryInterchangeRun(ctx context.Context, pool *pgxpool.Pool, runID string, runErr error) {
	message := safeFailureMessage(runErr)
	if errors.Is(runErr, context.DeadlineExceeded) || errors.Is(runErr, context.Canceled) {
		message = interruptedMessage
	}
	saveCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	if _, err := pool.Exec(saveCtx, `update memory_import_attempts set status='failed', processing_started_at=null, failure_code=$2, failure_message=$3, completed_at=now() where id=$1 and status in ('queued','running')`, runID, memoryinterchange.ImportFailureCode, message); err != nil {
		slog.WarnContext(ctx, "memory_interchange_run_status_not_saved", append([]any{"run_status", "failed"}, servicelog.ErrorAttrs(err)...)...)
	}
}

// unclaimedOutcome tells a run that has ended from one that is still marked as running.
func unclaimedOutcome(ctx context.Context, pool *pgxpool.Pool, runID string) (runOutcome, error) {
	var held bool
	if err := pool.QueryRow(ctx, `select exists(select 1 from memory_import_attempts where id=$1 and status in ('queued','running'))`, runID).Scan(&held); err != nil {
		return runDone, err
	}
	if held {
		return runHeld, nil
	}
	return runNotClaimed, nil
}

// memoryImportRunOptions is the options JSON go-svc stores on an import attempt.
type memoryImportRunOptions struct {
	MaxUnits *int `json:"maxUnits"`
	// ReviewStatus is the status imported entries get: pending (default) or approved.
	ReviewStatus string `json:"reviewStatus"`
	// ConflictMode is add (default: keep existing entries) or overwrite.
	ConflictMode string `json:"conflictMode"`
	// RegionalLocales gives the bare languages of a TMS, such as fr, the region the workspace uses.
	RegionalLocales bool `json:"regionalLocales"`
	// LocaleMapping says where each language of the file is saved, or that it is skipped.
	LocaleMapping memoryinterchange.LocaleMapping `json:"localeMapping"`
}

func runMemoryImport(ctx context.Context, pool *pgxpool.Pool, objects *objectstore.Registry, attemptID, mode, format, location, key string, options []byte) error {
	if mode != "apply" && mode != "preview" {
		return permanentMemoryInterchangeFailure("unsupported_mode", fmt.Errorf("memory import mode %q is not supported", mode))
	}
	var userID *string
	var memoryID, memoryStatus, organizationID string
	if err := pool.QueryRow(ctx, `select a.created_by_user_id::text, a.memory_id::text, m.status, a.organization_id::text from memory_import_attempts a join memories m on m.id=a.memory_id where a.id=$1`, attemptID).Scan(&userID, &memoryID, &memoryStatus, &organizationID); err != nil {
		return err
	}
	if memoryStatus == "archived" {
		return permanentMemoryInterchangeFailure("memory_archived", fmt.Errorf("translation memory is archived"))
	}

	store, err := objects.Resolve(location)
	if err != nil {
		return err
	}
	info, err := store.Stat(ctx, key)
	if err != nil {
		return err
	}
	servicelog.NoteContext(ctx, "file_bytes", info.Size)
	if info.Size <= 0 {
		return permanentMemoryInterchangeFailure("file_empty", errors.New("memory import object is empty"))
	}
	if info.Size > MAX_MEMORY_INTERCHANGE_BYTES {
		return permanentMemoryInterchangeFailure("file_too_large", fmt.Errorf("memory import object exceeds the 100 MB limit"))
	}
	body, _, err := store.Get(ctx, key)
	if err != nil {
		return err
	}
	defer func() { _ = body.Close() }()
	data, err := io.ReadAll(io.LimitReader(body, MAX_MEMORY_INTERCHANGE_BYTES+1))
	if err != nil {
		return err
	}
	if int64(len(data)) > MAX_MEMORY_INTERCHANGE_BYTES {
		return permanentMemoryInterchangeFailure("file_too_large", fmt.Errorf("memory import object exceeds the 100 MB limit"))
	}
	maxUnits := 1_000_000
	var parsedOptions memoryImportRunOptions
	if len(options) > 0 {
		// Importing with the defaults instead could save languages the person chose to skip.
		if err := json.Unmarshal(options, &parsedOptions); err != nil {
			return permanentMemoryInterchangeFailure("invalid_options", fmt.Errorf("read import options: %w", err))
		}
	}
	if parsedOptions.MaxUnits != nil && *parsedOptions.MaxUnits > 0 {
		maxUnits = *parsedOptions.MaxUnits
	}
	importOptions, err := memoryinterchange.ParseImportOptions(parsedOptions.ReviewStatus, parsedOptions.ConflictMode)
	if err != nil {
		return permanentMemoryInterchangeFailure("invalid_options", err)
	}
	candidates, issues, header, err := memoryinterchange.Parse(format, string(data))
	if err != nil {
		return permanentMemoryInterchangeFailure("unreadable_file", err)
	}
	if parsedOptions.RegionalLocales {
		if err := useRegionalLocales(ctx, pool, memoryID, candidates); err != nil {
			return err
		}
	}
	readUnits := len(candidates)
	fileLocales := memoryinterchange.FileLocales(candidates)
	if mode == "preview" {
		if err := suggestLocales(ctx, pool, memoryID, fileLocales); err != nil {
			return err
		}
	}
	parserIssues := issues
	candidates, leftOut := parsedOptions.LocaleMapping.Apply(candidates)
	if len(candidates) > maxUnits {
		for _, candidate := range candidates[maxUnits:] {
			leftOut = append(leftOut, memoryinterchange.PlannedImport{
				Candidate: candidate, Action: memoryinterchange.ImportActionSkip, SkipReason: memoryinterchange.SkipReasonOverLimit,
			})
		}
		candidates = candidates[:maxUnits]
		issues = append(issues, memoryinterchange.Issue{Severity: "warning", Code: "truncated_units", Message: "Import truncated to maxUnits"})
	}
	failed := 0
	for _, issue := range issues {
		if issue.Severity != "warning" {
			failed++
		}
	}
	servicelog.NoteContext(ctx, "entries", len(candidates), "failed_entries", failed)
	if readUnits == 0 && failed > 0 {
		if err := persistMemoryDiagnostics(ctx, pool, attemptID, issues); err != nil {
			return err
		}
		return permanentMemoryInterchangeFailure("no_importable_units", errors.New(memoryinterchange.ImportFailureNoImportableEntries))
	}
	hash := sha256.Sum256(data)
	hashHex := hex.EncodeToString(hash[:])
	headerValue := any(nil)
	if header != nil {
		headerValue = *header
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	existingByExternalKey, existingBySourceKey, err := loadExistingEntriesForImport(ctx, tx, memoryID, candidates)
	if err != nil {
		return err
	}
	planned := memoryinterchange.PlanImportActionsWithMode(candidates, existingByExternalKey, existingBySourceKey, importOptions.ConflictMode)
	created, updated, variantCreated, skipped := memoryinterchange.CountPlannedImportActions(planned)
	// Report translations add mode left out, so a re-import does not drop them silently.
	issues = append(issues, memoryinterchange.SourceExistsIssues(planned)...)
	warned := 0
	for _, issue := range issues {
		if issue.Severity == "warning" {
			warned++
		}
	}
	if err := persistMemoryDiagnostics(ctx, tx, attemptID, issues); err != nil {
		return err
	}

	changes := planned
	if len(leftOut) > 0 {
		changes = slices.Concat(leftOut, planned)
	}
	summary := memoryinterchange.SummarizeImport(changes, parserIssues, importOptions)
	counts := map[string]any{
		"totalRead": len(candidates), "created": created, "updated": updated,
		"variantCreated": variantCreated, "skipped": skipped, "warned": warned, "failed": failed,
		"samples": memoryImportReportSamples(candidates, memoryImportReportSampleLimit),
		"locales": fileLocales, "summary": summary,
		"sampleChanges": memoryinterchange.SampleChanges(changes, importOptions),
		"reportReady":   storeImportReport(ctx, store, memoryinterchange.ImportReportKey(memoryID, attemptID), changes, parserIssues, importOptions, false),
	}

	if mode == "preview" {
		countsJSON, marshalErr := json.Marshal(counts)
		if marshalErr != nil {
			return marshalErr
		}
		if _, err = tx.Exec(ctx, `update memory_import_attempts set status=$2, processing_started_at=null, source_sha256=$3, counts=$4::jsonb, header_srclang=$5, completed_at=now() where id=$1 and status='running'`, attemptID, "preview_completed", hashHex, countsJSON, headerValue); err != nil {
			return err
		}
		servicelog.NoteContext(ctx, "created", created, "updated", updated, "variants_created", variantCreated, "skipped", skipped, "run_status", "preview_completed")
		return tx.Commit(ctx)
	}

	created, updated, variantCreated, skipped, err = applyPlannedMemoryImport(ctx, tx, memoryID, attemptID, userID, planned, importOptions)
	if err != nil {
		return err
	}
	// Entries that changed after the plan was made were left alone.
	if missed := summary.New - created - variantCreated; missed > 0 {
		summary.New -= missed
		summary.Skip(skipReasonChangedMeanwhile, "", missed)
	}
	if missed := counts["updated"].(int) - updated; missed > 0 {
		fromUpdated := min(missed, summary.Updated)
		summary.Updated -= fromUpdated
		summary.Unchanged -= missed - fromUpdated
		summary.Skip(skipReasonChangedMeanwhile, "", missed)
	}
	counts["summary"] = summary
	if summary.Skipped > 0 {
		counts["skippedReportReady"] = storeImportReport(ctx, store, memoryinterchange.ImportSkippedReportKey(memoryID, attemptID), changes, parserIssues, importOptions, true)
	}
	if counts["saved"], err = savedByReviewStatus(ctx, tx, memoryID, attemptID); err != nil {
		return err
	}
	counts["created"] = created
	counts["updated"] = updated
	counts["variantCreated"] = variantCreated
	counts["skipped"] = skipped
	countsJSON, err := json.Marshal(counts)
	if err != nil {
		return err
	}
	actorUserID := ""
	if userID != nil {
		actorUserID = *userID
	}
	if err := insertTranslationMemoryImportedActivity(ctx, tx, organizationID, actorUserID, memoryID, attemptID, created+variantCreated); err != nil {
		return err
	}
	status := "completed"
	if failed > 0 {
		status = "partially_successful"
	}
	if _, err = tx.Exec(ctx, `update memory_import_attempts set status=$2, processing_started_at=null, source_sha256=$3, counts=$4::jsonb, header_srclang=$5, completed_at=now() where id=$1 and status='running'`, attemptID, status, hashHex, countsJSON, headerValue); err != nil {
		return err
	}
	servicelog.NoteContext(ctx, "created", created, "updated", updated, "variants_created", variantCreated, "skipped", skipped, "run_status", status)
	return tx.Commit(ctx)
}

// exportReadLocales reads the languages an export is limited to, or nil for every language. A
// value it cannot read is an error, so the file never holds more than the person may see.
func exportReadLocales(options map[string]any) ([]string, error) {
	raw, limited := options[memoryinterchange.ExportOptionReadLocales]
	if !limited {
		return nil, nil
	}
	values, ok := raw.([]any)
	if !ok {
		return nil, errors.New("export languages are not a list")
	}
	locales := make([]string, 0, len(values))
	for _, value := range values {
		locale, ok := value.(string)
		if !ok {
			return nil, errors.New("export language is not text")
		}
		locales = append(locales, locale)
	}
	return locales, nil
}

// exportSelection reads which entries an export of a selection holds: the chosen IDs, or the filters
// that every entry must match. Both are nil for the whole memory. A value it cannot read is an
// error, so a broken selection never becomes an export of everything.
func exportSelection(options []byte) ([]string, *memoryentries.Filters, error) {
	var selection struct {
		EntryIDs *[]string          `json:"entryIds"`
		Filters  *map[string]string `json:"filters"`
		// Named by memoryinterchange.ExportOptionHideProvenance.
		HideProvenance bool `json:"hideProvenance"`
	}
	if err := json.Unmarshal(options, &selection); err != nil {
		return nil, nil, err
	}
	var ids []string
	if selection.EntryIDs != nil {
		if ids = *selection.EntryIDs; len(ids) == 0 {
			return nil, nil, errors.New("export selection is empty")
		}
	}
	if selection.Filters == nil {
		return ids, nil, nil
	}
	query := url.Values{}
	for key, value := range *selection.Filters {
		query.Set(key, value)
	}
	filters, err := memoryentries.ParseFilters(query)
	filters.HideProvenance = selection.HideProvenance
	return ids, &filters, err
}

func runMemoryExport(ctx context.Context, pool *pgxpool.Pool, objects *objectstore.Registry, attemptID, format string, options []byte) error {
	var memoryID, memoryName string
	if err := pool.QueryRow(ctx, `select a.memory_id, m.name from memory_import_attempts a join memories m on m.id=a.memory_id where a.id=$1`, attemptID).Scan(&memoryID, &memoryName); err != nil {
		return err
	}
	location := objects.DefaultLocationID()
	var filters map[string]any
	if err := json.Unmarshal(options, &filters); err != nil {
		return err
	}
	filter := memoryinterchange.ExportFilter{}
	if source, ok := canonicalizeMemoryLocaleFilter(filters["sourceLocale"]); ok {
		filter.SourceLocale = source
	}
	if target, ok := canonicalizeMemoryLocaleFilter(filters["targetLocale"]); ok {
		filter.TargetLocale = target
	}
	rawStatus, _ := filters["reviewStatus"].(string)
	reviewStatus, err := memoryinterchange.ParseExportReviewStatus(rawStatus)
	if err != nil {
		return permanentMemoryInterchangeFailure("invalid_options", err)
	}
	filter.ReviewStatus = reviewStatus
	rawMetadata, _ := filters["metadata"].(string)
	metadata, err := memoryinterchange.ParseExportMetadata(rawMetadata)
	if err != nil {
		return permanentMemoryInterchangeFailure("invalid_options", err)
	}
	if metadata != nil && metadata.Project {
		filter.AllProjectNames, filter.ProjectIDs = exportProjectNames(filters[memoryinterchange.ExportOptionVisibleProjects])
	}
	if filter.TargetLocales, err = exportReadLocales(filters); err != nil {
		return permanentMemoryInterchangeFailure("invalid_options", err)
	}
	if filter.EntryIDs, filter.Matching, err = exportSelection(options); err != nil {
		return permanentMemoryInterchangeFailure("invalid_options", err)
	}
	format = strings.ToLower(strings.TrimSpace(format))
	if format == "" {
		format = memoryinterchange.FormatTMX
	}
	file, err := writeExport(ctx, pool, memoryID, format, filter, metadata)
	if exportErr, ok := errors.AsType[*memoryinterchange.ExportError](err); ok {
		return permanentMemoryInterchangeFailure(exportErr.Code, exportErr)
	}
	if err != nil {
		return err
	}
	defer file.remove()
	key := fmt.Sprintf("memory-interchange/%s/%s/export/%s.%s", location, memoryID, attemptID, file.extension)
	if _, _, err := objects.Put(ctx, objectstore.PutInput{Key: key, Body: file.body, Size: file.size, ContentType: file.contentType}); err != nil {
		return err
	}
	filename := fmt.Sprintf("%s.%s", exportSlug(memoryName), file.extension)
	servicelog.NoteContext(ctx, "entries", file.entries, "file_bytes", file.size)
	counts, _ := json.Marshal(map[string]int{"entries": file.entries})
	_, err = pool.Exec(ctx, `update memory_import_attempts set status='completed', processing_started_at=null, result_object_location=$2, result_object_key=$3, result_filename=$4, result_content_type=$5, counts=$6::jsonb, completed_at=now() where id=$1`, attemptID, location, key, filename, file.contentType, counts)
	return err
}

// exportProjectNames reads which projects an export may name: every project, or the ones the
// API listed for the person exporting. Without the option it names none.
func exportProjectNames(value any) (all bool, projectIDs []string) {
	if value == memoryinterchange.ExportVisibleProjectsAll {
		return true, nil
	}
	items, _ := value.([]any)
	for _, item := range items {
		if id, ok := item.(string); ok {
			projectIDs = append(projectIDs, id)
		}
	}
	return false, projectIDs
}

// diagnosticsDB is the pool, or the import's transaction.
type diagnosticsDB interface {
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
}

func persistMemoryDiagnostics(ctx context.Context, db diagnosticsDB, attemptID string, issues []memoryinterchange.Issue) error {
	if _, err := db.Exec(ctx, `delete from memory_import_attempt_diagnostics where attempt_id=$1`, attemptID); err != nil {
		return err
	}
	for start := 0; start < len(issues); start += memoryImportApplyBatchSize {
		var severities, codes, messages []string
		var unitIndexes []*int
		var tuids []*string
		for _, issue := range issues[start:min(start+memoryImportApplyBatchSize, len(issues))] {
			severities = append(severities, issue.Severity)
			codes = append(codes, issue.Code)
			messages = append(messages, issue.Message)
			unitIndexes = append(unitIndexes, issue.UnitIndex)
			tuids = append(tuids, issue.Tuid)
		}
		// Reports list diagnostics by created_at, so each one is a microsecond after the last.
		if _, err := db.Exec(ctx, `insert into memory_import_attempt_diagnostics (attempt_id, severity, code, message, unit_index, tuid, created_at)
			select $1::uuid, d.severity, d.code, d.message, d.unit_index, d.tuid, now() + ($2::bigint + d.position) * interval '1 microsecond'
			from unnest($3::text[], $4::text[], $5::text[], $6::int[], $7::text[]) with ordinality as d(severity, code, message, unit_index, tuid, position)`,
			attemptID, start, severities, codes, messages, unitIndexes, tuids); err != nil {
			return err
		}
	}
	return nil
}

func canonicalizeMemoryLocaleFilter(value any) (string, bool) {
	raw, ok := value.(string)
	if !ok {
		return "", false
	}
	canonical := strings.ReplaceAll(strings.TrimSpace(raw), "_", "-")
	if canonical == "" {
		return "", false
	}
	return canonical, true
}

func exportSlug(name string) string {
	value := strings.TrimSpace(name)
	var builder strings.Builder
	for _, char := range value {
		if (char >= 'a' && char <= 'z') || (char >= 'A' && char <= 'Z') || (char >= '0' && char <= '9') || char == '-' || char == '_' {
			builder.WriteRune(char)
		} else {
			builder.WriteByte('-')
		}
	}
	result := strings.Trim(builder.String(), "-")
	if result == "" {
		return "translation-memory"
	}
	return result
}

func safeFailureMessage(err error) string {
	message := strings.TrimSpace(err.Error())
	if len(message) > 500 {
		message = message[:500]
	}
	return message
}
