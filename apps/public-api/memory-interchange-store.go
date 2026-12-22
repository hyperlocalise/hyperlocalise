package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/memoryimport"
	"github.com/jackc/pgx/v5"
)

// maxMemoryImportUnits matches go-svc's inline import cap.
const maxMemoryImportUnits = 10_000

var (
	errMemoryNotNative = errors.New("translation memory is managed by an external TMS")
	errMemoryArchived  = errors.New("translation memory is archived")
)

type memoryExportQuery struct {
	Format       string
	SourceLocale string
	TargetLocale string
	// ReviewStatus is the status exported entries have, or "" for every status.
	ReviewStatus string
}

// interchangeFile is a serialized download.
type interchangeFile struct {
	ContentType string
	Filename    string
	Body        []byte
}

type memoryImportInput struct {
	Format         string
	Content        string
	SourceFilename *string
	Options        memoryinterchange.ImportOptions
}

type memoryImportIssue struct {
	Severity  string  `json:"severity"`
	Code      string  `json:"code"`
	Message   string  `json:"message"`
	UnitIndex *int    `json:"unitIndex,omitempty"`
	Tuid      *string `json:"tuid,omitempty"`
}

// memoryImportResult matches the counts go-svc's inline TMX import returns.
type memoryImportResult struct {
	ImportAttemptID string              `json:"importAttemptId"`
	ImportBatchID   string              `json:"importBatchId"`
	TotalRead       int                 `json:"totalRead"`
	Created         int                 `json:"created"`
	Updated         int                 `json:"updated"`
	Skipped         int                 `json:"skipped"`
	Warned          int                 `json:"warned"`
	Failed          int                 `json:"failed"`
	HeaderSrclang   *string             `json:"headerSrclang"`
	Issues          []memoryImportIssue `json:"issues"`
}

// memoryExportSlug follows go-svc's glossaryExportSlug, which names memory exports too.
func memoryExportSlug(name string) string {
	var b strings.Builder
	for _, r := range strings.TrimSpace(name) {
		switch {
		case r >= 'a' && r <= 'z', r >= 'A' && r <= 'Z', r >= '0' && r <= '9', r == '.', r == '-':
			b.WriteRune(r)
		default:
			b.WriteByte('-')
		}
	}
	out := strings.Trim(b.String(), "-")
	if out == "" {
		return "glossary"
	}
	return out
}

// exportMemoryEntries ports go-svc's exportMemoryEntries: TMX 1.4 keyed by external key, or
// the Hyperlocalise CSV row layout.
func (s *postgresStore) exportMemoryEntries(ctx context.Context, actor principal, memoryID string, query memoryExportQuery) (interchangeFile, error) {
	memory, err := s.getMemory(ctx, actor, memoryID)
	if err != nil {
		return interchangeFile{}, err
	}
	sqlQuery, args := memoryinterchange.ExportQuery(memory.ID, memoryinterchange.ExportFilter{
		SourceLocale: query.SourceLocale, TargetLocale: query.TargetLocale, ReviewStatus: query.ReviewStatus,
	})
	rows, err := s.pool.Query(ctx, sqlQuery, args...)
	if err != nil {
		return interchangeFile{}, fmt.Errorf("list memory entries: %w", err)
	}
	entries, err := collectRows(rows, func(row rowScanner) (memoryinterchange.Candidate, error) {
		return memoryinterchange.ScanExportRow(row)
	})
	if err != nil {
		return interchangeFile{}, err
	}
	// go-svc records exports too. The export is served even if recording it fails.
	if err := insertActivity(ctx, s.pool, actor, activityEvent{
		EventType: "translation_memory_exported", TargetID: memory.ID, TargetKind: "translation_memory",
		Payload: map[string]any{"resourceId": memory.ID},
	}); err != nil {
		slog.ErrorContext(ctx, "activity_log_record_failed", "event_type", "translation_memory_exported", "error", err)
	}
	slug := memoryExportSlug(memory.Name)
	if query.SourceLocale != "" && query.TargetLocale != "" {
		slug += "-" + query.SourceLocale + "-" + query.TargetLocale
	}
	if query.Format == "csv" {
		body, err := memoryinterchange.SerializeCSV(entries)
		if err != nil {
			return interchangeFile{}, fmt.Errorf("write memory csv: %w", err)
		}
		return interchangeFile{ContentType: "text/csv; charset=utf-8", Filename: slug + ".csv", Body: body}, nil
	}
	return interchangeFile{
		ContentType: "application/x-tmx+xml; charset=utf-8",
		Filename:    slug + ".tmx",
		Body:        memoryinterchange.SerializeTMX(entries),
	}, nil
}

// importMemoryEntries ports go-svc's inline importMemoryEntries: each unit updates the entry
// with the same external key (TMX tuid), or creates one. A unit whose source an entry already
// holds is skipped in add mode (the default) and updates that entry in overwrite mode. Entries
// get the import's review status. The run is recorded as a memory import attempt.
func (s *postgresStore) importMemoryEntries(ctx context.Context, actor principal, memoryID string, input memoryImportInput) (memoryImportResult, error) {
	memory, err := s.getMemory(ctx, actor, memoryID)
	if err != nil {
		return memoryImportResult{}, err
	}
	if memory.Source != "native" {
		return memoryImportResult{}, errMemoryNotNative
	}
	if memory.Status == "archived" {
		return memoryImportResult{}, errMemoryArchived
	}
	result := memoryImportResult{ImportBatchID: uuid.NewString(), Issues: []memoryImportIssue{}}
	candidates, parseIssues, header, err := memoryinterchange.Parse(input.Format, input.Content)
	if err != nil {
		parseIssues = []memoryinterchange.Issue{{Severity: "error", Code: "invalid_format", Message: err.Error()}}
	}
	result.HeaderSrclang = header
	for _, issue := range parseIssues {
		result.Issues = append(result.Issues, memoryImportIssue{
			Severity: issue.Severity, Code: issue.Code, Message: issue.Message, UnitIndex: issue.UnitIndex, Tuid: issue.Tuid,
		})
	}
	if len(candidates) > maxMemoryImportUnits {
		candidates = candidates[:maxMemoryImportUnits]
		result.Issues = append(result.Issues, memoryImportIssue{Severity: "warning", Code: "truncated_units", Message: "Import truncated to maxUnits"})
	}
	for _, issue := range result.Issues {
		if issue.Severity == "warning" {
			result.Warned++
		} else {
			result.Failed++
		}
	}
	result.TotalRead = len(candidates)

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return memoryImportResult{}, fmt.Errorf("begin transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	counts, err := memoryimport.Import{
		MemoryID: memory.ID, BatchID: result.ImportBatchID, UserID: actor.UserID, Options: input.Options,
		// A stable external key wins over source-text matching, so a corrected source updates the
		// same unit instead of colliding on the unique (memory_id, external_key) index.
		MatchExternalKeys: true,
	}.Apply(ctx, tx, candidates)
	if err != nil {
		return memoryImportResult{}, fmt.Errorf("save memory entries: %w", err)
	}
	result.Created, result.Updated, result.Skipped = counts.Created, counts.Updated, counts.Skipped
	result.ImportAttemptID, err = recordMemoryImportAttempt(ctx, tx, actor, memory.ID, input, result)
	if err != nil {
		return memoryImportResult{}, err
	}
	// The memory interchange lambda records the same event for imports with changes.
	if itemCount := result.Created + result.Updated; itemCount > 0 {
		payload := map[string]any{"batchId": result.ImportAttemptID, "itemCount": itemCount, "resourceId": memory.ID}
		if input.SourceFilename != nil {
			payload["fileName"] = *input.SourceFilename
		}
		if err := insertActivity(ctx, tx, actor, activityEvent{
			EventType: "translation_memory_imported", TargetID: memory.ID, TargetKind: "translation_memory", Payload: payload,
		}); err != nil {
			return memoryImportResult{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return memoryImportResult{}, fmt.Errorf("commit memory import: %w", err)
	}
	return result, nil
}

// recordMemoryImportAttempt mirrors go-svc's persistMemoryImportAttempt, so the run shows in the
// memory's import history.
func recordMemoryImportAttempt(ctx context.Context, tx pgx.Tx, actor principal, memoryID string, input memoryImportInput, result memoryImportResult) (string, error) {
	report := map[string]any{
		"totalRead": result.TotalRead, "created": result.Created, "updated": result.Updated, "variantCreated": 0,
		"skipped": result.Skipped, "warned": result.Warned, "failed": result.Failed, "issues": result.Issues,
		"headerSrclang": result.HeaderSrclang, "truncatedIssues": false,
	}
	counts, err := json.Marshal(report)
	if err != nil {
		return "", fmt.Errorf("encode import report: %w", err)
	}
	options, err := json.Marshal(map[string]string{"reviewStatus": input.Options.ReviewStatus, "conflictMode": input.Options.ConflictMode})
	if err != nil {
		return "", fmt.Errorf("encode import options: %w", err)
	}
	status := memoryinterchange.ImportStatus(result.TotalRead, result.Failed)
	var failureCode, failureMessage *string
	if status == memoryinterchange.ImportStatusFailed {
		code, message := memoryinterchange.ImportFailureCode, memoryinterchange.ImportFailureNoImportableEntries
		failureCode, failureMessage = &code, &message
	}
	sum := sha256.Sum256([]byte(input.Content))
	size := len(input.Content)
	var attemptID string
	if err := tx.QueryRow(ctx, `INSERT INTO memory_import_attempts (
			organization_id, memory_id, created_by_user_id, status, format, options, source_filename,
			source_byte_size, source_sha256, counts, header_srclang, failure_code, failure_message, completed_at
		) VALUES ($1, $2, $3, $4, $5, $11::jsonb, $6, $7, $8, $9::jsonb, $10, $12, $13, now())
		RETURNING id`,
		actor.OrganizationID, memoryID, actor.UserID, status, input.Format, input.SourceFilename, size,
		hex.EncodeToString(sum[:]), string(counts), result.HeaderSrclang, string(options),
		failureCode, failureMessage,
	).Scan(&attemptID); err != nil {
		return "", fmt.Errorf("record import attempt: %w", err)
	}
	issues := make([]memoryinterchange.Issue, 0, len(result.Issues))
	for _, issue := range result.Issues {
		issues = append(issues, memoryinterchange.Issue(issue))
	}
	if err := memoryimport.RecordIssues(ctx, tx, attemptID, issues); err != nil {
		return "", fmt.Errorf("record import diagnostics: %w", err)
	}
	return attemptID, nil
}
