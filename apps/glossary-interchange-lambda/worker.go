package main

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/activitylog"
	"github.com/hyperlocalise/hyperlocalise/internal/csvsafe"
	"github.com/hyperlocalise/hyperlocalise/internal/glossaryimport"
	"github.com/hyperlocalise/hyperlocalise/internal/glossarypicture"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/glossaryexport"
	"github.com/hyperlocalise/hyperlocalise/internal/interchangeruns"
	"github.com/hyperlocalise/hyperlocalise/internal/languagelog"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/xuri/excelize/v2"
)

type interchangeConcept struct {
	ID, PrimaryTerm, Subject, Definition, Note, URL, Figure, CreatedByUserID string
	Translatable                                                             bool
	CreatedAt, UpdatedAt                                                     time.Time
	Terms                                                                    []interchangeTerm
	// Present records which concept fields were supplied by the import
	// document so merge/update can skip omitted columns (native importer).
	Present conceptFieldPresence
	// SourceRow is the concept's first row in a CSV file or sheet, or 0 when unknown.
	SourceRow int
	// TermsOnly marks a row of the wide layout, which has one column per language: an existing
	// concept keeps every field the row leaves blank, and existing terms keep theirs.
	TermsOnly bool
	// Picture is the picture the file itself holds for the concept, until resolvePictures.
	Picture *documentPicture
}

func (p conceptFieldPresence) any() bool {
	return p.PrimaryTerm || p.Subject || p.Definition || p.Translatable || p.Note || p.URL || p.Figure
}

type conceptFieldPresence struct {
	PrimaryTerm, Subject, Definition, Translatable, Note, URL, Figure bool
}
type interchangeTerm struct {
	ID, Locale, Term, Description, Note, PartOfSpeech, Gender, TermType, URL, Lemma, Status, Provenance, ReviewStatus, CreatedByUserID string
	CaseSensitive, Forbidden                                                                                                           bool
	CreatedAt, UpdatedAt                                                                                                               time.Time
	// CaseSensitiveSet reports whether the file says how to match case. Without it a new term
	// takes the glossary's default and an existing one keeps its setting.
	CaseSensitiveSet bool
	// Unreviewed marks a term the other tool calls new: it waits for review when it is added, and
	// an existing term keeps its review status.
	Unreviewed bool
}

type interchangeImportOptions struct {
	StrictLocale  *bool             `json:"strictLocale"`
	LocaleMapping map[string]string `json:"localeMapping"`
	// Deduplicate merges a concept the file does not identify (by ID or primary term) into an
	// existing concept whose source-language term has the same text, instead of adding a copy.
	// For files from other tools, which carry none of our IDs. On unless explicitly false
	// (HL-1067): runs queued without the key, such as TMS glossary copies, merge too.
	Deduplicate *bool `json:"deduplicate"`
	// Actor names a public API token that started the import. Without it, the run's creator
	// is recorded as a user.
	Actor *interchangeImportActor `json:"actor"`
	// ColumnMapping says what each column of a wide CSV or XLSX file holds. Without it the file
	// must use the long layout, one row per term.
	ColumnMapping map[string]glossaryimport.Target `json:"columnMapping"`
	// PreviewForMode is the mode a preview run tries out. Blank means merge.
	PreviewForMode string `json:"previewForMode"`
	// Contributor marks an import by someone who may edit this glossary but does not manage it:
	// the terms it adds are proposals until a manager approves them.
	Contributor bool `json:"contributor"`
}

// deduplicateEnabled reports whether the import should merge concepts by source term.
// It defaults to true when the options leave it unset.
func (o interchangeImportOptions) deduplicateEnabled() bool {
	return o.Deduplicate == nil || *o.Deduplicate
}

type interchangeImportActor struct {
	Kind         string `json:"kind"`
	CredentialID string `json:"credentialId"`
}

type interchangeImportDiagnostic struct {
	Severity string
	Code     string
	Message  string
	Concept  string
	Term     string
	Field    string
	// SourceRow is the row in the file, or 0 when unknown.
	SourceRow int
	// TermText is shown on the review page. It is not stored with the report's entries.
	TermText string
}

type interchangeExportOptions struct {
	Scope            string    `json:"scope"`
	Locales          []string  `json:"locales"`
	Search           string    `json:"search"`
	PartOfSpeech     string    `json:"partOfSpeech"`
	TermType         string    `json:"termType"`
	Gender           string    `json:"gender"`
	LinguisticStatus string    `json:"linguisticStatus"`
	CreatedByUserID  string    `json:"createdByUserId"`
	ModifiedFrom     string    `json:"modifiedFrom"`
	ModifiedAfter    time.Time `json:"-"`
}

const maxGlossaryInterchangeBytes int64 = 25 * 1024 * 1024

var headers = []string{"conceptId", "termId", "locale", "term", "primaryTerm", "subject", "definition", "translatable", "conceptNote", "conceptUrl", "figure", "description", "termNote", "partOfSpeech", "gender", "termType", "termUrl", "lemma", "status", "caseSensitive", "forbidden", "provenance", "reviewStatus"}

const csvFormulaEscapePrefix = "__HYPERLOCALISE_CSV_FORMULA__"

func escapeCSVFormula(value string) string {
	if strings.HasPrefix(value, csvFormulaEscapePrefix) || csvsafe.HasFormulaTrigger(value) {
		return csvFormulaEscapePrefix + value
	}
	return value
}

func unescapeCSVFormula(value string) string {
	if !strings.HasPrefix(value, csvFormulaEscapePrefix) {
		return value
	}
	rest := strings.TrimPrefix(value, csvFormulaEscapePrefix)
	if strings.HasPrefix(rest, csvFormulaEscapePrefix) || csvsafe.HasFormulaTrigger(rest) {
		return rest
	}
	return value
}

type permanentGlossaryInterchangeError struct {
	// code names the failure in the logs, where the cause's text may not go.
	code  string
	cause error
}

func (e permanentGlossaryInterchangeError) Error() string { return e.cause.Error() }

func (e permanentGlossaryInterchangeError) Unwrap() error { return e.cause }

func permanentGlossaryInterchangeFailure(code string, err error) error {
	return permanentGlossaryInterchangeError{code: code, cause: err}
}

func isPermanentGlossaryInterchangeFailure(err error) bool {
	var permanent permanentGlossaryInterchangeError
	return errors.As(err, &permanent)
}

// runOutcome is how a run that did not return an error ended.
type runOutcome int

const (
	runDone runOutcome = iota
	// runNotClaimed: the run had already ended.
	runNotClaimed
	// runHeld: another delivery is still running it, or ended without saying so.
	runHeld
	// runRefused: the file has errors that stop a replace. They are recorded on the run.
	runRefused
)

const codeReplaceRequiresValidInput = "replace_requires_valid_input"

// errReplaceRefused is returned by runImport once the refusal is saved on the run.
var errReplaceRefused = errors.New("replace requires valid input")

func processRun(ctx context.Context, pool *pgxpool.Pool, objects *objectstore.Registry, message interchangeMessage) (runOutcome, error) {
	var operation, format, mode, sourceLocation, sourceKey string
	var organizationID, glossaryID, userID string
	var options []byte
	err := pool.QueryRow(ctx, `update glossary_import_runs set `+interchangeruns.SetClaimed+` where id=$1 and operation=$2 and (status='queued' or (status='running' and (processing_started_at is null or processing_started_at < now() - interval '15 minutes'))) returning operation, format, mode, coalesce(source_object_location,''), coalesce(source_object_key,''), options, organization_id::text, glossary_id::text, coalesce(created_by_user_id::text,'')`, message.RunID, message.Operation).Scan(&operation, &format, &mode, &sourceLocation, &sourceKey, &options, &organizationID, &glossaryID, &userID)
	if errors.Is(err, pgx.ErrNoRows) {
		return unclaimedOutcome(ctx, pool, message.RunID)
	}
	if err != nil {
		return runDone, err
	}
	servicelog.Identify(ctx, "organization_id", organizationID, "glossary_id", glossaryID, "user_id", userID)
	servicelog.NoteContext(ctx, "mode", mode, "format", format)
	var runErr error
	if operation == "export" {
		runErr = runExport(ctx, pool, objects, message.RunID, format, options)
	} else {
		runErr = runImport(ctx, pool, objects, message.RunID, format, mode, sourceLocation, sourceKey, options)
	}
	if runErr == nil {
		return runDone, nil
	}
	if errors.Is(runErr, errReplaceRefused) {
		return runRefused, nil
	}
	if ctx.Err() != nil {
		// The run stays claimed until the stale-claim window, so SQS must redeliver.
		return runDone, fmt.Errorf("glossary interchange run interrupted: %w (%v)", ctx.Err(), runErr) //nolint:errorlint // only the interruption decides what happens next
	}
	failureCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	status := "queued"
	errorCode := "glossary_interchange_retryable"
	if isPermanentGlossaryInterchangeFailure(runErr) {
		status = "failed"
		errorCode = "glossary_interchange_failed"
	}
	_, err = pool.Exec(failureCtx, `update glossary_import_runs set status=$2, processing_started_at=null, error_code=$3, error_message=$4, completed_at=case when $2='failed' then now() else null end, `+interchangeruns.SetRetry+` where id=$1 and status='running'`, message.RunID, status, errorCode, safeFailureMessage(runErr))
	if err != nil {
		slog.WarnContext(ctx, "glossary_interchange_run_status_not_saved", append([]any{"run_status", status}, servicelog.ErrorAttrs(err)...)...)
	}
	return runDone, runErr
}

// interruptedMessage is the failure of a run that never got to finish, in place of the text of a
// context error.
const interruptedMessage = "The file took too long to process. Try again, or split it into smaller files."

// giveUpRun marks a run as failed after its last delivery. Without this it would stay queued or
// running for ever. A run that ended after all, because only the reply to its commit was lost, is
// left alone.
func giveUpRun(ctx context.Context, pool *pgxpool.Pool, runID string, runErr error) {
	message := safeFailureMessage(runErr)
	if errors.Is(runErr, context.DeadlineExceeded) || errors.Is(runErr, context.Canceled) {
		message = interruptedMessage
	}
	saveCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	if _, err := pool.Exec(saveCtx, `update glossary_import_runs set status='failed', processing_started_at=null, error_code='glossary_interchange_failed', error_message=$2, completed_at=now() where id=$1 and status in ('queued','running')`, runID, message); err != nil {
		slog.WarnContext(ctx, "glossary_interchange_run_status_not_saved", append([]any{"run_status", "failed"}, servicelog.ErrorAttrs(err)...)...)
	}
}

// unclaimedOutcome tells a run that has ended from one that is still marked as running.
func unclaimedOutcome(ctx context.Context, pool *pgxpool.Pool, runID string) (runOutcome, error) {
	var held bool
	if err := pool.QueryRow(ctx, `select exists(select 1 from glossary_import_runs where id=$1 and status in ('queued','running'))`, runID).Scan(&held); err != nil {
		return runDone, err
	}
	if held {
		return runHeld, nil
	}
	return runNotClaimed, nil
}

func safeFailureMessage(err error) string {
	message := strings.TrimSpace(err.Error())
	if len(message) > 500 {
		message = message[:500]
	}
	return message
}

func runExport(ctx context.Context, pool *pgxpool.Pool, objects *objectstore.Registry, runID, format string, options []byte) error {
	var glossaryID, organizationID string
	var glossary exportGlossary
	if err := pool.QueryRow(ctx, `select r.glossary_id, r.organization_id, coalesce(g.name,''), coalesce(g.source_locale,'') from glossary_import_runs r join glossaries g on g.id=r.glossary_id where r.id=$1`, runID).Scan(&glossaryID, &organizationID, &glossary.Name, &glossary.SourceLocale); err != nil {
		return err
	}
	concepts, err := loadConcepts(ctx, pool, glossaryID)
	if err != nil {
		return err
	}
	var exportOptions interchangeExportOptions
	if err := json.Unmarshal(options, &exportOptions); err != nil {
		return permanentGlossaryInterchangeFailure("invalid_options", fmt.Errorf("decode export options: %w", err))
	}
	if exportOptions.ModifiedFrom != "" {
		exportOptions.ModifiedAfter, err = time.Parse(time.RFC3339, exportOptions.ModifiedFrom)
		if err != nil {
			return permanentGlossaryInterchangeFailure("invalid_options", fmt.Errorf("decode modifiedFrom: %w", err))
		}
	}
	concepts = filterExportConcepts(concepts, exportOptions)
	counts := map[string]int{"concepts": len(concepts), "terms": countTerms(concepts)}
	var body []byte
	var contentType, ext string
	if format == "tbx" {
		var leftOut int
		if body, leftOut, err = encodeTBXWithPictures(ctx, pool, objects, organizationID, glossaryID, glossary, concepts); err != nil {
			return err
		}
		contentType, ext = tbxContentType, "tbx"
		if leftOut > 0 {
			counts["picturesLeftOut"] = leftOut
			if err := persistImportDiagnostics(ctx, pool, runID, []interchangeImportDiagnostic{picturesLeftOutDiagnostic(leftOut)}); err != nil {
				return err
			}
			servicelog.NoteContext(ctx, "pictures_left_out", leftOut)
		}
	} else if body, contentType, ext, err = encodeDocument(format, glossary, concepts); err != nil {
		return err
	}
	countsJSON, err := json.Marshal(counts)
	if err != nil {
		return err
	}
	key := fmt.Sprintf("glossary-interchange/%s/%s/export/%s.%s", organizationID, glossaryID, runID, ext)
	_, _, err = objects.Put(ctx, objectstore.PutInput{Key: key, Body: bytes.NewReader(body), Size: int64(len(body)), ContentType: contentType})
	if err != nil {
		return err
	}
	servicelog.NoteContext(ctx, "concepts", len(concepts), "terms", countTerms(concepts), "file_bytes", len(body))
	filename := fmt.Sprintf("glossary-%s.%s", glossaryID, ext)
	_, err = pool.Exec(ctx, `update glossary_import_runs set status='completed', processing_started_at=null, result_object_location=$2, result_object_key=$3, result_filename=$4, result_content_type=$5, counts=$6::jsonb, completed_at=now() where id=$1`, runID, objects.DefaultLocationID(), key, filename, contentType, countsJSON)
	return err
}

func runImport(ctx context.Context, pool *pgxpool.Pool, objects *objectstore.Registry, runID, format, mode, location, key string, options []byte) error {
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
		return permanentGlossaryInterchangeFailure("file_empty", errors.New("glossary import object is empty"))
	}
	if info.Size > maxGlossaryInterchangeBytes {
		return permanentGlossaryInterchangeFailure("file_too_large", fmt.Errorf("glossary import object size %d exceeds the 25 MB limit", info.Size))
	}
	body, _, err := store.Get(ctx, key)
	if err != nil {
		return err
	}
	defer func() { _ = body.Close() }()
	data, err := io.ReadAll(body)
	if err != nil {
		return err
	}
	var importOptions interchangeImportOptions
	if err := json.Unmarshal(options, &importOptions); err != nil {
		return permanentGlossaryInterchangeFailure("invalid_options", fmt.Errorf("decode import options: %w", err))
	}
	var organizationID, glossaryID, sourceLocale string
	var localeCoverage []string
	if err := pool.QueryRow(ctx, `select organization_id::text, id::text, source_locale, locale_coverage from glossaries where id=(select glossary_id from glossary_import_runs where id=$1)`, runID).Scan(&organizationID, &glossaryID, &sourceLocale, &localeCoverage); err != nil {
		return err
	}
	var concepts []interchangeConcept
	var importDiagnostics []interchangeImportDiagnostic
	wide := len(importOptions.ColumnMapping) > 0
	if wide {
		if concepts, importDiagnostics, err = decodeWide(format, data, importOptions.ColumnMapping, sourceLocale); err != nil {
			return permanentGlossaryInterchangeFailure("unreadable_file", err)
		}
	} else {
		var diagnostics []string
		if concepts, diagnostics, err = decodeDocument(format, data); err != nil {
			return permanentGlossaryInterchangeFailure("unreadable_file", err)
		}
		if len(diagnostics) > 0 {
			return permanentGlossaryInterchangeFailure("invalid_rows", errors.New(diagnostics[0]))
		}
	}
	if importOptions.Actor != nil {
		servicelog.Identify(ctx, "credential_id", importOptions.Actor.CredentialID)
	}
	configuredLocales := append([]string{sourceLocale}, localeCoverage...)
	filteredConcepts := make([]interchangeConcept, 0, len(concepts))
	for _, concept := range concepts {
		terms := make([]interchangeTerm, 0, len(concept.Terms))
		for _, term := range concept.Terms {
			rawLocale := normalizeGlossaryLocale(term.Locale)
			var locale string
			var mapped bool
			if wide {
				// The importer chose this language for the column, so do not guess another region.
				locale = configuredSpelling(rawLocale, configuredLocales)
			} else {
				locale, mapped = mappedImportLocale(rawLocale, configuredLocales, importOptions.LocaleMapping)
			}
			canonical, valid := canonicalGlossaryImportLocale(locale)
			if !valid {
				code := "invalid_locale"
				message := "Term locale is not a valid BCP 47 language tag."
				if strings.TrimSpace(locale) == "" {
					message = "Term locale is missing."
				}
				importDiagnostics = append(importDiagnostics, interchangeImportDiagnostic{
					Severity: "error",
					Code:     code,
					Message:  message,
					Concept:  concept.ID,
					Term:     term.ID,
					Field:    "locale",

					SourceRow: concept.SourceRow,
					TermText:  term.Term,
				})
				continue
			}
			locale = canonical
			term.Locale = locale
			if mapped && localeKey(rawLocale) != localeKey(locale) {
				importDiagnostics = append(importDiagnostics, interchangeImportDiagnostic{
					Severity: "warning",
					Code:     "locale_mapped",
					Message:  fmt.Sprintf("Term locale %q was mapped to the glossary locale %q.", rawLocale, locale),
					Concept:  concept.ID,
					Term:     term.ID,
					Field:    "locale",
				})
			}
			terms = append(terms, term)
		}
		if len(terms) == 0 {
			if len(concept.Terms) > 0 {
				importDiagnostics = append(importDiagnostics, interchangeImportDiagnostic{
					Severity: "error",
					Code:     "concept_has_no_valid_terms",
					Message:  "Concept has no valid terms and was not imported.",
					Concept:  concept.ID,

					SourceRow: concept.SourceRow,
					TermText:  concept.PrimaryTerm,
				})
			}
			continue
		}
		strict := importOptions.StrictLocale == nil || *importOptions.StrictLocale
		if strict {
			if sourceCanon, ok := canonicalGlossaryImportLocale(sourceLocale); ok {
				sourceKey := localeKey(sourceCanon)
				hasSource := false
				for _, term := range terms {
					if localeKey(term.Locale) == sourceKey {
						hasSource = true
						break
					}
				}
				if !hasSource {
					importDiagnostics = append(importDiagnostics, interchangeImportDiagnostic{
						Severity: "error",
						Code:     "missing_source_locale",
						Message:  "Concept has no term in the glossary source locale.",
						Concept:  concept.ID,
						Field:    "sourceLocale",

						SourceRow: concept.SourceRow,
						TermText:  concept.PrimaryTerm,
					})
					continue
				}
			}
		}
		concept.Terms = terms
		filteredConcepts = append(filteredConcepts, concept)
	}
	concepts = filteredConcepts
	newPictures, pictureDiagnostics, err := resolvePictures(ctx, pool, organizationID, glossaryID, concepts)
	if err != nil {
		return err
	}
	importDiagnostics = append(importDiagnostics, pictureDiagnostics...)
	servicelog.NoteContext(ctx, "concepts", len(concepts), "terms", countTerms(concepts), "diagnostics", len(importDiagnostics))
	if err := persistImportDiagnostics(ctx, pool, runID, importDiagnostics); err != nil {
		return err
	}
	if mode == "replace" && interchangeImportHasErrors(importDiagnostics) {
		countsJSON, _ := json.Marshal(map[string]int{
			"concepts": len(concepts),
			"terms":    countTerms(concepts),
		})
		_, err = pool.Exec(ctx, `update glossary_import_runs set status='failed', processing_started_at=null, error_code=$4, error_message=$2, counts=$3::jsonb, completed_at=now() where id=$1`, runID, "Replace was not applied because the source contains validation errors.", countsJSON, codeReplaceRequiresValidInput)
		if err != nil {
			return err
		}
		return errReplaceRefused
	}
	createdByUserID := ""
	save := saveConceptOptions{sourceLocale: sourceLocale, deduplicate: importOptions.deduplicateEnabled(), contributor: importOptions.Contributor}
	if err := pool.QueryRow(ctx, `select coalesce(r.created_by_user_id::text,''), g.default_include_word_forms, g.default_case_sensitive from glossary_import_runs r join glossaries g on g.id=r.glossary_id where r.id=$1`, runID).Scan(&createdByUserID, &save.defaultIncludeWordForms, &save.defaultCaseSensitive); err != nil {
		return err
	}
	save.createdByUserID = createdByUserID
	if mode == "preview" {
		return previewImport(ctx, pool, runID, glossaryID, importOptions.PreviewForMode, concepts, importDiagnostics, save)
	}
	owner := glossarypicture.Owner{OrganizationID: organizationID, GlossaryID: glossaryID, UserID: createdByUserID}
	if err := storePictures(ctx, pool, objects, owner, concepts, newPictures); err != nil {
		return err
	}
	if mode == "replace" {
		currentConcepts, err := loadConcepts(ctx, pool, glossaryID)
		if err != nil {
			return err
		}
		backup, contentType, ext, err := encodeReplaceBackup(currentConcepts)
		if err != nil {
			return err
		}
		backupKey := fmt.Sprintf("glossary-interchange/%s/%s/backup/%s.%s", objects.DefaultLocationID(), glossaryID, runID, ext)
		if _, _, err := objects.Put(ctx, objectstore.PutInput{Key: backupKey, Body: bytes.NewReader(backup), Size: int64(len(backup)), ContentType: contentType}); err != nil {
			return err
		}
		if _, err := pool.Exec(ctx, `update glossary_import_runs set backup_object_location=$2, backup_object_key=$3 where id=$1`, runID, objects.DefaultLocationID(), backupKey); err != nil {
			return err
		}
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	applied, err := applyConcepts(ctx, tx, glossaryID, mode, concepts, importDiagnostics, save)
	if err != nil {
		return err
	}
	if err := refreshGlossaryLocaleCoverage(ctx, tx, glossaryID, sourceLocale, createdByUserID); err != nil {
		return err
	}
	if err := recordGlossaryImportedActivity(ctx, tx, runID, glossaryID, countTerms(concepts), importOptions.Actor); err != nil {
		return err
	}
	if err := recordGlossaryImportedHistory(ctx, tx, runID, applied.changes.counts, importOptions.Actor); err != nil {
		return err
	}
	servicelog.NoteContext(ctx,
		"concepts_created", applied.mutations.ConceptsCreated, "concepts_updated", applied.mutations.ConceptsUpdated, "concepts_merged", applied.mutations.ConceptsMerged,
		"terms_created", applied.mutations.TermsCreated, "terms_updated", applied.mutations.TermsUpdated, "terms_merged", applied.mutations.TermsMerged,
	)
	counts := map[string]int{
		"concepts": len(concepts), "terms": countTerms(concepts),
		"created": applied.mutations.TermsCreated, "updated": applied.mutations.TermsUpdated, "merged": applied.mutations.TermsMerged,
		"conceptsCreated": applied.mutations.ConceptsCreated, "conceptsUpdated": applied.mutations.ConceptsUpdated, "conceptsMerged": applied.mutations.ConceptsMerged,
		"termsCreated": applied.mutations.TermsCreated, "termsUpdated": applied.mutations.TermsUpdated, "termsMerged": applied.mutations.TermsMerged,
	}
	countsJSON, _ := json.Marshal(counts)
	// Completing the run in the import transaction keeps a retry from re-applying committed rows.
	if _, err := tx.Exec(ctx, `update glossary_import_runs set status='completed', processing_started_at=null, counts=$2::jsonb, completed_at=now() where id=$1`, runID, countsJSON); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func countTerms(concepts []interchangeConcept) int {
	total := 0
	for _, concept := range concepts {
		total += len(concept.Terms)
	}
	return total
}

func interchangeImportHasErrors(diagnostics []interchangeImportDiagnostic) bool {
	for _, diagnostic := range diagnostics {
		if diagnostic.Severity == "error" {
			return true
		}
	}
	return false
}

func persistImportDiagnostics(ctx context.Context, pool *pgxpool.Pool, runID string, diagnostics []interchangeImportDiagnostic) error {
	if _, err := pool.Exec(ctx, `delete from glossary_import_report_entries where run_id=$1`, runID); err != nil {
		return err
	}
	for start := 0; start < len(diagnostics); start += importBatchTerms {
		var severities, codes, messages, conceptIDs, termIDs, fields []string
		var sourceRows []int
		for _, diagnostic := range diagnostics[start:min(start+importBatchTerms, len(diagnostics))] {
			severities = append(severities, diagnostic.Severity)
			codes = append(codes, diagnostic.Code)
			messages = append(messages, diagnostic.Message)
			sourceRows = append(sourceRows, diagnostic.SourceRow)
			conceptIDs = append(conceptIDs, diagnostic.Concept)
			termIDs = append(termIDs, diagnostic.Term)
			fields = append(fields, diagnostic.Field)
		}
		// Reports list diagnostics by created_at, so each one is a microsecond after the last.
		if _, err := pool.Exec(ctx, `insert into glossary_import_report_entries (run_id, severity, code, message, source_row, concept_id, term_id, field, created_at)
			select $1::uuid, d.severity, d.code, d.message, nullif(d.source_row, 0), d.concept_id, d.term_id, d.field, now() + ($2::bigint + d.position) * interval '1 microsecond'
			from unnest($3::text[], $4::text[], $5::text[], $6::int[], $7::text[], $8::text[], $9::text[]) with ordinality
			  as d(severity, code, message, source_row, concept_id, term_id, field, position)`,
			runID, start, severities, codes, messages, sourceRows, conceptIDs, termIDs, fields); err != nil {
			return err
		}
	}
	return nil
}

// conceptReader is a pool or a transaction.
type conceptReader interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

func loadConcepts(ctx context.Context, pool conceptReader, glossaryID string) ([]interchangeConcept, error) {
	rows, err := pool.Query(ctx, `select c.id,c.primary_term,c.subject,c.definition,c.translatable,coalesce(c.note,''),coalesce(c.url,''),coalesce(c.figure,''),coalesce(c.created_by_user_id::text,''),c.created_at,c.updated_at from glossary_concepts c where c.glossary_id=$1 and c.archived_at is null order by c.id`, glossaryID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var concepts []interchangeConcept
	byID := map[string]int{}
	for rows.Next() {
		var c interchangeConcept
		if err := rows.Scan(&c.ID, &c.PrimaryTerm, &c.Subject, &c.Definition, &c.Translatable, &c.Note, &c.URL, &c.Figure, &c.CreatedByUserID, &c.CreatedAt, &c.UpdatedAt); err != nil {
			return nil, err
		}
		concepts = append(concepts, c)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(concepts) == 0 {
		return concepts, nil
	}
	for i := range concepts {
		byID[concepts[i].ID] = i
	}
	termRows, err := pool.Query(ctx, `select id,concept_id,coalesce(locale,''),coalesce(term,''),coalesce(description,''),coalesce(note,''),coalesce(part_of_speech,''),coalesce(gender,''),coalesce(term_type,''),coalesce(url,''),coalesce(lemma,''),coalesce(status,'draft'),coalesce(provenance,'manual'),coalesce(review_status,'proposed'),coalesce(case_sensitive,false),coalesce(forbidden,false),coalesce(created_by_user_id::text,''),created_at,updated_at from glossary_terms where glossary_id=$1 and concept_id is not null and archived_at is null order by locale,term`, glossaryID)
	if err != nil {
		return nil, err
	}
	defer termRows.Close()
	for termRows.Next() {
		var t interchangeTerm
		var conceptID string
		if err := termRows.Scan(&t.ID, &conceptID, &t.Locale, &t.Term, &t.Description, &t.Note, &t.PartOfSpeech, &t.Gender, &t.TermType, &t.URL, &t.Lemma, &t.Status, &t.Provenance, &t.ReviewStatus, &t.CaseSensitive, &t.Forbidden, &t.CreatedByUserID, &t.CreatedAt, &t.UpdatedAt); err != nil {
			return nil, err
		}
		if i, ok := byID[conceptID]; ok {
			concepts[i].Terms = append(concepts[i].Terms, t)
		}
	}
	return concepts, termRows.Err()
}

func filterExportConcepts(concepts []interchangeConcept, options interchangeExportOptions) []interchangeConcept {
	if options.Scope != "filtered" && options.ModifiedAfter.IsZero() {
		return concepts
	}
	locales := map[string]bool{}
	for _, locale := range options.Locales {
		locales[strings.ReplaceAll(locale, "_", "-")] = true
	}
	search := strings.ToLower(strings.TrimSpace(options.Search))
	contains := func(values ...string) bool {
		if search == "" {
			return true
		}
		for _, value := range values {
			if strings.Contains(strings.ToLower(value), search) {
				return true
			}
		}
		return false
	}
	filtered := make([]interchangeConcept, 0, len(concepts))
	for _, concept := range concepts {
		terms := make([]interchangeTerm, 0, len(concept.Terms))
		for _, term := range concept.Terms {
			if !options.ModifiedAfter.IsZero() && concept.UpdatedAt.Before(options.ModifiedAfter) && term.UpdatedAt.Before(options.ModifiedAfter) {
				continue
			}
			if len(locales) > 0 && !locales[strings.ReplaceAll(term.Locale, "_", "-")] {
				continue
			}
			if options.Gender != "" && term.Gender != options.Gender || options.PartOfSpeech != "" && term.PartOfSpeech != options.PartOfSpeech || options.TermType != "" && term.TermType != options.TermType || options.LinguisticStatus != "" && term.Status != options.LinguisticStatus {
				continue
			}
			if options.CreatedByUserID != "" && term.CreatedByUserID != options.CreatedByUserID && concept.CreatedByUserID != options.CreatedByUserID {
				continue
			}
			if contains(concept.PrimaryTerm, concept.Subject, concept.Definition, concept.Note, term.Term, term.Description, term.Note) {
				terms = append(terms, term)
			}
		}
		if len(terms) > 0 {
			concept.Terms = terms
			filtered = append(filtered, concept)
		}
	}
	return filtered
}

type importMutationCounts struct {
	ConceptsCreated int
	ConceptsUpdated int
	ConceptsMerged  int
	TermsCreated    int
	TermsUpdated    int
	TermsMerged     int
}

func (c *importMutationCounts) add(other importMutationCounts) {
	c.ConceptsCreated += other.ConceptsCreated
	c.ConceptsUpdated += other.ConceptsUpdated
	c.ConceptsMerged += other.ConceptsMerged
	c.TermsCreated += other.TermsCreated
	c.TermsUpdated += other.TermsUpdated
	c.TermsMerged += other.TermsMerged
}

type saveConceptOptions struct {
	sourceLocale string
	deduplicate  bool
	// contributor stores the terms the import adds as proposals by createdByUserID.
	contributor     bool
	createdByUserID string
	// Matching settings a new term takes when the file does not say.
	defaultIncludeWordForms bool
	defaultCaseSensitive    bool
}

// savedConcept is what saveConcept did with one concept of the file.
type savedConcept struct {
	importMutationCounts
	// ConceptID is the concept the file's row became or changed.
	ConceptID string
	// SkipCode says why the mode left the concept out, and is blank when it was saved.
	SkipCode string
}

const (
	skipConceptExists   = "concept_exists"
	skipConceptNotFound = "concept_not_found"
)

// saveConcept saves one concept. saveConcepts does the same for many at once, and must follow any
// change made here.
func saveConcept(ctx context.Context, tx pgx.Tx, glossaryID string, c interchangeConcept, mode string, options saveConceptOptions) (savedConcept, error) {
	var counts savedConcept
	var conceptID string
	lookupErr := pgx.ErrNoRows
	// matchedByDedupe is set only when the case-insensitive source-term lookup found the concept.
	// Only then are incoming terms matched to existing ones ignoring case (HL-1022); concepts
	// matched by ID or primary term keep the exact (concept_id, locale, term) upsert.
	matchedByDedupe := false
	stableID := strings.TrimPrefix(c.ID, "c-")
	if _, err := uuid.Parse(stableID); err == nil {
		lookupErr = tx.QueryRow(ctx, `select id from glossary_concepts where glossary_id=$1 and id=$2 and archived_at is null`, glossaryID, stableID).Scan(&conceptID)
	}
	// Only match on an explicitly supplied primary term. Decode may derive
	// PrimaryTerm from the first term when the cell is blank; using that for
	// identity would merge unrelated concepts because primary_term is not unique.
	if errors.Is(lookupErr, pgx.ErrNoRows) && shouldLookupConceptByPrimaryTerm(c) {
		lookupErr = tx.QueryRow(ctx, `select id from glossary_concepts where glossary_id=$1 and primary_term=$2 and archived_at is null order by created_at, id limit 1`, glossaryID, c.PrimaryTerm).Scan(&conceptID)
	}
	if errors.Is(lookupErr, pgx.ErrNoRows) && options.deduplicate {
		if sourceTerm := conceptSourceTerm(c, options.sourceLocale); sourceTerm != "" {
			lookupErr = tx.QueryRow(ctx, findConceptBySourceTermSQL, glossaryID, options.sourceLocale, sourceTerm).Scan(&conceptID)
			matchedByDedupe = lookupErr == nil
		}
	}
	if lookupErr != nil && !errors.Is(lookupErr, pgx.ErrNoRows) {
		return counts, lookupErr
	}
	if mode == "create" && lookupErr == nil {
		counts.SkipCode = skipConceptExists
		return counts, nil
	}
	if mode == "update" && errors.Is(lookupErr, pgx.ErrNoRows) {
		counts.SkipCode = skipConceptNotFound
		return counts, nil
	}
	if conceptID == "" {
		translatable := true
		if c.Present.Translatable {
			translatable = c.Translatable
		}
		primaryTerm := c.PrimaryTerm
		if strings.TrimSpace(primaryTerm) == "" && len(c.Terms) > 0 {
			primaryTerm = c.Terms[0].Term
		}
		reviewStatus := "approved"
		if options.contributor {
			reviewStatus = "proposed"
		}
		if err := tx.QueryRow(ctx, `insert into glossary_concepts (glossary_id,primary_term,subject,definition,translatable,note,url,figure,review_status) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`, glossaryID, primaryTerm, c.Subject, c.Definition, translatable, c.Note, c.URL, c.Figure, reviewStatus).Scan(&conceptID); err != nil {
			return counts, err
		}
		counts.ConceptsCreated = 1
	} else {
		// Match native merge: only write fields the import actually supplied.
		if !c.TermsOnly || c.Present.any() {
			query, args := conceptMergeUpdate(conceptID, c)
			if _, err := tx.Exec(ctx, query, args...); err != nil {
				return counts, err
			}
		}
		if mode == "merge" {
			counts.ConceptsMerged = 1
		} else {
			counts.ConceptsUpdated = 1
		}
	}
	counts.ConceptID = conceptID
	for _, t := range c.Terms {
		write := newTermWrite(glossaryID, conceptID, t, c.TermsOnly, options)
		updated := func() {
			if mode == "merge" {
				counts.TermsMerged++
			} else {
				counts.TermsUpdated++
			}
		}
		if stableTermID := strings.TrimPrefix(t.ID, "t-"); mode != "create" {
			if _, parseErr := uuid.Parse(stableTermID); parseErr == nil {
				var existingConceptID string
				err := tx.QueryRow(ctx, `select concept_id from glossary_terms where id=$1 and glossary_id=$2 and archived_at is null`, stableTermID, glossaryID).Scan(&existingConceptID)
				if err == nil {
					// Match legacy lookupImportGlossaryTerm: refuse moving a term
					// UUID onto a different concept (silent corruption / data loss).
					if glossaryTermBelongsToOtherConcept(existingConceptID, conceptID) {
						return counts, permanentGlossaryInterchangeFailure("term_in_another_concept", fmt.Errorf("term id %q belongs to another concept in this glossary", stableTermID))
					}
					if err = write.update(ctx, tx, stableTermID); err != nil {
						return counts, err
					}
					updated()
					continue
				}
				if !errors.Is(err, pgx.ErrNoRows) {
					return counts, err
				}
			}
		}
		if matchedByDedupe {
			// The concept was matched ignoring case, so its existing term may differ from the
			// incoming one only by case. The upsert below compares case exactly and would add a
			// duplicate; update the existing term instead, as go-svc's lookupImportGlossaryTerm does.
			var existingTermID string
			err := tx.QueryRow(ctx, findConceptTermCaseInsensitiveSQL, glossaryID, conceptID, t.Locale, t.Term).Scan(&existingTermID)
			if err == nil {
				if err = write.update(ctx, tx, existingTermID); err != nil {
					return counts, err
				}
				updated()
				continue
			}
			if !errors.Is(err, pgx.ErrNoRows) {
				return counts, err
			}
		}
		if err := write.upsert(ctx, tx); err != nil {
			return counts, err
		}
		if mode == "merge" {
			counts.TermsMerged++
		} else {
			counts.TermsCreated++
		}
	}
	return counts, nil
}

func conceptMergeUpdate(conceptID string, c interchangeConcept) (string, []any) {
	sets := make([]string, 0, 8)
	args := []any{conceptID}
	add := func(column string, value any) {
		args = append(args, value)
		sets = append(sets, fmt.Sprintf("%s=$%d", column, len(args)))
	}
	if c.Present.PrimaryTerm {
		add("primary_term", c.PrimaryTerm)
	}
	if c.Present.Subject {
		add("subject", c.Subject)
	}
	if c.Present.Definition {
		add("definition", c.Definition)
	}
	if c.Present.Translatable {
		add("translatable", c.Translatable)
	}
	if c.Present.Note {
		add("note", c.Note)
	}
	if c.Present.URL {
		add("url", c.URL)
	}
	if c.Present.Figure {
		add("figure", c.Figure)
	}
	sets = append(sets, "updated_at=now()")
	return fmt.Sprintf("update glossary_concepts set %s where id=$1", strings.Join(sets, ",")), args
}

// exportGlossary names the glossary an export belongs to. The TBX header uses it.
type exportGlossary struct {
	Name, SourceLocale string
}

func encodeDocument(format string, glossary exportGlossary, concepts []interchangeConcept) ([]byte, string, string, error) {
	switch format {
	case "csv":
		var b bytes.Buffer
		w := csv.NewWriter(&b)
		if err := w.Write(headers); err != nil {
			return nil, "", "", err
		}
		for _, c := range concepts {
			for _, t := range c.Terms {
				if err := w.Write([]string{
					escapeCSVFormula(c.ID), escapeCSVFormula(t.ID), escapeCSVFormula(t.Locale), escapeCSVFormula(t.Term),
					escapeCSVFormula(c.PrimaryTerm), escapeCSVFormula(c.Subject), escapeCSVFormula(c.Definition),
					fmt.Sprintf("%t", c.Translatable), escapeCSVFormula(c.Note), escapeCSVFormula(c.URL), escapeCSVFormula(c.Figure),
					escapeCSVFormula(t.Description), escapeCSVFormula(t.Note), escapeCSVFormula(t.PartOfSpeech), escapeCSVFormula(t.Gender),
					escapeCSVFormula(t.TermType), escapeCSVFormula(t.URL), escapeCSVFormula(t.Lemma), escapeCSVFormula(t.Status),
					fmt.Sprintf("%t", t.CaseSensitive), fmt.Sprintf("%t", t.Forbidden), escapeCSVFormula(t.Provenance), escapeCSVFormula(t.ReviewStatus),
				}); err != nil {
					return nil, "", "", err
				}
			}
		}
		w.Flush()
		return b.Bytes(), "text/csv; charset=utf-8", "csv", w.Error()
	case "xlsx":
		b := bytes.NewBuffer(nil)
		f := excelize.NewFile()
		conceptsSheet := f.GetSheetName(0)
		_ = f.SetSheetName(conceptsSheet, "Concepts")
		termsSheet := "Terms"
		_, _ = f.NewSheet(termsSheet)
		conceptHeaders := []string{"conceptId", "primaryTerm", "subject", "definition", "translatable", "note", "url", "figure"}
		termHeaders := []string{"conceptId", "termId", "locale", "term", "description", "note", "partOfSpeech", "gender", "termType", "url", "lemma", "status", "caseSensitive", "forbidden", "provenance", "reviewStatus"}
		for i, h := range conceptHeaders {
			cell, _ := excelize.CoordinatesToCellName(i+1, 1)
			_ = f.SetCellValue("Concepts", cell, h)
		}
		for i, h := range termHeaders {
			cell, _ := excelize.CoordinatesToCellName(i+1, 1)
			_ = f.SetCellValue(termsSheet, cell, h)
		}
		termRow := 2
		for conceptIndex, c := range concepts {
			conceptRow := conceptIndex + 2
			conceptValues := []any{c.ID, c.PrimaryTerm, c.Subject, c.Definition, c.Translatable, c.Note, c.URL, c.Figure}
			for i, value := range conceptValues {
				cell, _ := excelize.CoordinatesToCellName(i+1, conceptRow)
				_ = f.SetCellValue("Concepts", cell, value)
			}
			for _, t := range c.Terms {
				termValues := []any{c.ID, t.ID, t.Locale, t.Term, t.Description, t.Note, t.PartOfSpeech, t.Gender, t.TermType, t.URL, t.Lemma, t.Status, t.CaseSensitive, t.Forbidden, t.Provenance, t.ReviewStatus}
				for i, value := range termValues {
					cell, _ := excelize.CoordinatesToCellName(i+1, termRow)
					_ = f.SetCellValue(termsSheet, cell, value)
				}
				termRow++
			}
		}
		if err := f.Write(b); err != nil {
			return nil, "", "", err
		}
		return b.Bytes(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx", nil
	default:
		return encodeTBX(glossary, concepts)
	}
}

// encodeTBX writes the async export with the same TBX-Basic writer as the synchronous export
// (glossaryexport.SerializeTBX), so both downloads are the same valid TBX-Basic document.
const tbxContentType = "application/xml; charset=utf-8"

func encodeTBX(glossary exportGlossary, concepts []interchangeConcept) ([]byte, string, string, error) {
	body, err := glossaryexport.SerializeTBX(glossary.SourceLocale, glossary.Name, toGlossaryExportConcepts(concepts))
	return body, tbxContentType, "tbx", err
}

// toGlossaryExportConcepts converts loaded concepts for the shared writer. Terms keep their
// load order (locale, then term), so each concept's langSec order is stable.
func toGlossaryExportConcepts(concepts []interchangeConcept) []glossaryexport.Concept {
	out := make([]glossaryexport.Concept, 0, len(concepts))
	for _, c := range concepts {
		concept := glossaryexport.Concept{
			ID: c.ID, PrimaryTerm: c.PrimaryTerm, Subject: c.Subject, Definition: c.Definition,
			Translatable: c.Translatable, Note: c.Note, URL: optionalExportString(c.URL),
			Figure: optionalExportString(c.Figure), CreatedAt: c.CreatedAt, UpdatedAt: c.UpdatedAt,
			Terms: make([]glossaryexport.Term, 0, len(c.Terms)),
		}
		for _, t := range c.Terms {
			concept.Terms = append(concept.Terms, glossaryexport.Term{
				ID: t.ID, ConceptID: c.ID, Locale: t.Locale, Term: t.Term, Description: t.Description,
				Note: t.Note, PartOfSpeech: t.PartOfSpeech, Gender: optionalExportString(t.Gender),
				TermType: optionalExportString(t.TermType), URL: optionalExportString(t.URL),
				Lemma: optionalExportString(t.Lemma), Status: t.Status, CaseSensitive: t.CaseSensitive,
				Forbidden: t.Forbidden, Provenance: t.Provenance, ReviewStatus: t.ReviewStatus,
				CreatedAt: t.CreatedAt, UpdatedAt: t.UpdatedAt,
			})
		}
		out = append(out, concept)
	}
	return out
}

func optionalExportString(value string) *string {
	if value == "" {
		return nil
	}
	return &value
}

// encodeReplaceBackup writes the snapshot taken before a replace import deletes the glossary.
// It keeps every concept and term field (decodeTBX reads them back), which TBX-Basic cannot
// carry, so it is a Hyperlocalise backup rather than an interchange export. Locale order
// follows the loaded term order so the bytes are stable.
func encodeReplaceBackup(concepts []interchangeConcept) ([]byte, string, string, error) {
	type descrip struct {
		Type string `xml:"type,attr"`
		Text string `xml:",chardata"`
	}
	type term struct {
		ID       string    `xml:"id,attr"`
		Text     string    `xml:"term"`
		Descrips []descrip `xml:"descrip"`
	}
	type lang struct {
		Locale string `xml:"lang,attr"`
		Terms  []term `xml:"termSec"`
	}
	type entry struct {
		ID       string    `xml:"id,attr"`
		Descrips []descrip `xml:"descrip"`
		Langs    []lang    `xml:"langSec"`
	}
	root := struct {
		XMLName xml.Name `xml:"martif"`
		Entries []entry  `xml:"text>body>conceptEntry"`
	}{Entries: []entry{}}
	for _, c := range concepts {
		e := entry{ID: "c-" + c.ID, Descrips: []descrip{{Type: "primaryTerm", Text: c.PrimaryTerm}, {Type: "subject", Text: c.Subject}, {Type: "definition", Text: c.Definition}, {Type: "note", Text: c.Note}, {Type: "translatable", Text: fmt.Sprintf("%t", c.Translatable)}, {Type: "url", Text: c.URL}, {Type: "figure", Text: c.Figure}, {Type: "createdByUserId", Text: c.CreatedByUserID}}}
		by := map[string][]term{}
		locales := []string{}
		for _, t := range c.Terms {
			if _, ok := by[t.Locale]; !ok {
				locales = append(locales, t.Locale)
			}
			by[t.Locale] = append(by[t.Locale], term{ID: "t-" + t.ID, Text: t.Term, Descrips: []descrip{{Type: "description", Text: t.Description}, {Type: "note", Text: t.Note}, {Type: "partOfSpeech", Text: t.PartOfSpeech}, {Type: "gender", Text: t.Gender}, {Type: "termType", Text: t.TermType}, {Type: "url", Text: t.URL}, {Type: "lemma", Text: t.Lemma}, {Type: "status", Text: t.Status}, {Type: "caseSensitive", Text: fmt.Sprintf("%t", t.CaseSensitive)}, {Type: "forbidden", Text: fmt.Sprintf("%t", t.Forbidden)}, {Type: "provenance", Text: t.Provenance}, {Type: "reviewStatus", Text: t.ReviewStatus}, {Type: "createdByUserId", Text: t.CreatedByUserID}}})
		}
		for _, l := range locales {
			e.Langs = append(e.Langs, lang{Locale: l, Terms: by[l]})
		}
		root.Entries = append(root.Entries, e)
	}
	out, err := xml.MarshalIndent(root, "", "  ")
	return append([]byte(xml.Header), out...), "application/xml; charset=utf-8", "tbx", err
}

func decodeDocument(format string, data []byte) ([]interchangeConcept, []string, error) {
	if format == "xlsx" {
		return decodeXLSX(data)
	}
	if format == "tbx" {
		return decodeTBX(data)
	}
	return decodeCSV(data)
}

func decodeXLSX(data []byte) ([]interchangeConcept, []string, error) {
	f, err := excelize.OpenReader(bytes.NewReader(data))
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = f.Close() }()
	if !glossaryimport.HasInterchangeSheets(f) {
		return decodeLongSheet(data)
	}
	conceptRows, err := f.GetRows("Concepts")
	if err != nil {
		return nil, nil, err
	}
	termRows, err := f.GetRows("Terms")
	if err != nil {
		return nil, nil, err
	}
	concepts := make([]interchangeConcept, 0, len(conceptRows))
	byID := map[string]int{}
	var diagnostics []string
	conceptHeader := rowHeader(conceptRows)
	for rowIndex, row := range conceptRows[1:] {
		if rowIsBlank(row) {
			continue
		}
		id := rowValue(row, conceptHeader, "conceptid")
		if id == "" {
			diagnostics = append(diagnostics, fmt.Sprintf("Concepts sheet row %d is missing conceptId", rowIndex+2))
			continue
		}
		byID[id] = len(concepts)
		concept := interchangeConcept{ID: id, SourceRow: rowIndex + 2}
		if primaryTerm := rowValue(row, conceptHeader, "primaryterm"); primaryTerm != "" {
			applyPresentConceptString(&concept.PrimaryTerm, &concept.Present.PrimaryTerm, primaryTerm, conceptHeader, "primaryterm")
		}
		applyPresentConceptString(&concept.Subject, &concept.Present.Subject, rowValue(row, conceptHeader, "subject"), conceptHeader, "subject")
		applyPresentConceptString(&concept.Definition, &concept.Present.Definition, rowValue(row, conceptHeader, "definition"), conceptHeader, "definition")
		applyPresentConceptString(&concept.Note, &concept.Present.Note, rowValue(row, conceptHeader, "note"), conceptHeader, "note")
		applyPresentConceptString(&concept.URL, &concept.Present.URL, rowValue(row, conceptHeader, "url"), conceptHeader, "url")
		applyPresentConceptString(&concept.Figure, &concept.Present.Figure, rowValue(row, conceptHeader, "figure"), conceptHeader, "figure")
		applyPresentConceptBool(&concept.Translatable, &concept.Present.Translatable, rowValue(row, conceptHeader, "translatable"), conceptHeader, "translatable", true)
		concepts = append(concepts, concept)
	}
	termHeader := rowHeader(termRows)
	for rowIndex, row := range termRows[1:] {
		if rowIsBlank(row) {
			continue
		}
		conceptID := rowValue(row, termHeader, "conceptid")
		i, ok := byID[conceptID]
		if !ok {
			diagnostics = append(diagnostics, fmt.Sprintf("Terms sheet row %d references unknown conceptId %q", rowIndex+2, conceptID))
			continue
		}
		locale := strings.ReplaceAll(rowValue(row, termHeader, "locale"), "_", "-")
		term := rowValue(row, termHeader, "term")
		if locale == "" || term == "" {
			diagnostics = append(diagnostics, fmt.Sprintf("Terms sheet row %d is missing locale or term", rowIndex+2))
			continue
		}
		concepts[i].Terms = append(concepts[i].Terms, interchangeTerm{
			ID: rowValue(row, termHeader, "termid"), Locale: locale, Term: term,
			Description: rowValue(row, termHeader, "description"), Note: rowValue(row, termHeader, "note"), PartOfSpeech: rowValue(row, termHeader, "partofspeech"),
			Gender: rowValue(row, termHeader, "gender"), TermType: rowValue(row, termHeader, "termtype"), URL: rowValue(row, termHeader, "url"), Lemma: rowValue(row, termHeader, "lemma"),
			Status: rowValue(row, termHeader, "status"), Provenance: rowValue(row, termHeader, "provenance"), ReviewStatus: rowValue(row, termHeader, "reviewstatus"),
			CaseSensitive: strings.ToLower(rowValue(row, termHeader, "casesensitive")) == "true", CaseSensitiveSet: rowValue(row, termHeader, "casesensitive") != "", Forbidden: strings.ToLower(rowValue(row, termHeader, "forbidden")) == "true",
		})
	}
	// Match CSV/TBX and the native importer: derive primaryTerm from the first
	// term when the Concepts sheet left it blank. Do not mark Present so merge
	// still treats an empty primaryTerm cell as omitted, and identity lookup
	// does not treat the derived value as a supplied primary term.
	for i := range concepts {
		if concepts[i].PrimaryTerm == "" && len(concepts[i].Terms) > 0 {
			concepts[i].PrimaryTerm = concepts[i].Terms[0].Term
		}
	}
	return concepts, diagnostics, nil
}

func rowHeader(rows [][]string) map[string]int {
	header := map[string]int{}
	if len(rows) == 0 {
		return header
	}
	for i, value := range rows[0] {
		header[strings.ToLower(strings.TrimSpace(value))] = i
	}
	return header
}

func rowValue(row []string, header map[string]int, key string) string {
	if i, ok := header[key]; ok && i < len(row) {
		return strings.TrimSpace(unescapeCSVFormula(row[i]))
	}
	return ""
}

func decodeCSV(data []byte) ([]interchangeConcept, []string, error) {
	rows, err := csv.NewReader(bytes.NewReader(bytes.TrimPrefix(data, []byte{0xef, 0xbb, 0xbf}))).ReadAll()
	if err != nil {
		return nil, nil, err
	}
	return decodeLongRows(rows)
}

// decodeLongSheet reads a workbook without our two sheets whose first sheet has one row per term.
func decodeLongSheet(data []byte) ([]interchangeConcept, []string, error) {
	table, err := glossaryimport.ReadTable("xlsx", data)
	if err != nil {
		return nil, nil, err
	}
	if !glossaryimport.IsLongHeader(table[0].Cells) {
		return nil, nil, errors.New("the workbook has no Concepts and Terms sheets, and its first sheet has no locale and term columns")
	}
	// Keep the blank rows, so the numbers in messages match the sheet.
	first := table[0].Number
	rows := make([][]string, table[len(table)-1].Number-first+1)
	for _, row := range table {
		rows[row.Number-first] = row.Cells
	}
	return decodeLongRows(rows)
}

func decodeLongRows(rows [][]string) ([]interchangeConcept, []string, error) {
	if len(rows) == 0 {
		return nil, nil, nil
	}
	header := map[string]int{}
	start := 0
	for i, h := range rows[0] {
		header[strings.ToLower(strings.TrimSpace(h))] = i
	}
	if glossaryimport.IsLongHeader(rows[0]) {
		// Without a conceptId column, a term is its own concept.
		start = 1
	} else if _, ok := header["conceptid"]; !ok {
		header = map[string]int{"conceptid": 0, "locale": 1, "term": 2}
	}
	get := func(r []string, k string) string {
		if i, ok := header[k]; ok && i < len(r) {
			return strings.TrimSpace(unescapeCSVFormula(r[i]))
		}
		return ""
	}
	by := map[string]*interchangeConcept{}
	var order []string
	var diagnostics []string
	for rowIndex, r := range rows[start:] {
		if rowIsBlank(r) {
			continue
		}
		id := get(r, "conceptid")
		term := get(r, "term")
		locale := strings.ReplaceAll(get(r, "locale"), "_", "-")
		if id == "" {
			id = term
		}
		if id == "" || term == "" || locale == "" {
			diagnostics = append(diagnostics, fmt.Sprintf("Row %d is missing conceptId, locale, or term", start+rowIndex+1))
			continue
		}
		c := by[id]
		if c == nil {
			c = &interchangeConcept{ID: id, SourceRow: start + rowIndex + 1}
			by[id] = c
			order = append(order, id)
		}
		// A concept spans one row per term. Concept fields usually sit on its
		// first row, but a file may put them on a later one: fill what is still
		// empty and keep the earliest non-empty value. primaryTerm is defaulted
		// only after every row is read, so a later explicit value still wins.
		if primaryTerm := get(r, "primaryterm"); primaryTerm != "" && c.PrimaryTerm == "" {
			applyPresentConceptString(&c.PrimaryTerm, &c.Present.PrimaryTerm, primaryTerm, header, "primaryterm")
		}
		if c.Subject == "" {
			applyPresentConceptString(&c.Subject, &c.Present.Subject, get(r, "subject"), header, "subject")
		}
		if c.Definition == "" {
			applyPresentConceptString(&c.Definition, &c.Present.Definition, get(r, "definition"), header, "definition")
		}
		if c.Note == "" {
			applyPresentConceptString(&c.Note, &c.Present.Note, get(r, "conceptnote"), header, "conceptnote")
		}
		applyPresentConceptBool(&c.Translatable, &c.Present.Translatable, get(r, "translatable"), header, "translatable", true)
		if c.URL == "" {
			applyPresentConceptString(&c.URL, &c.Present.URL, get(r, "concepturl"), header, "concepturl")
		}
		if c.Figure == "" {
			applyPresentConceptString(&c.Figure, &c.Present.Figure, get(r, "figure"), header, "figure")
		}
		c.Terms = append(c.Terms, interchangeTerm{
			ID: get(r, "termid"), Locale: locale, Term: term, Description: get(r, "description"), Note: get(r, "termnote"),
			PartOfSpeech: get(r, "partofspeech"), Gender: get(r, "gender"), TermType: get(r, "termtype"), URL: get(r, "termurl"),
			Lemma: get(r, "lemma"), Status: get(r, "status"), Provenance: get(r, "provenance"), ReviewStatus: get(r, "reviewstatus"),
			CaseSensitive: strings.ToLower(get(r, "casesensitive")) == "true", CaseSensitiveSet: get(r, "casesensitive") != "", Forbidden: strings.ToLower(get(r, "forbidden")) == "true",
		})
	}
	out := make([]interchangeConcept, 0, len(order))
	for _, id := range order {
		c := by[id]
		// Same rule as XLSX/TBX and the native importer: derive primaryTerm from
		// the first term only when no row supplied one. Present stays false so
		// merge treats it as omitted and identity lookup ignores it.
		if c.PrimaryTerm == "" && len(c.Terms) > 0 {
			c.PrimaryTerm = c.Terms[0].Term
		}
		out = append(out, *c)
	}
	return out, diagnostics, nil
}

func rowIsBlank(row []string) bool {
	for _, value := range row {
		if strings.TrimSpace(value) != "" {
			return false
		}
	}
	return true
}

func glossaryTermBelongsToOtherConcept(existingConceptID, targetConceptID string) bool {
	return existingConceptID != targetConceptID
}

// findConceptBySourceTermSQL finds the oldest live concept of a glossary with a live term in the
// source language whose text matches, ignoring case. It filters on glossary_terms.glossary_id and
// lower(source_term) so Postgres can use idx_glossary_terms_glossary_source_term_ci; every term
// write keeps source_term equal to term.
const findConceptBySourceTermSQL = `select c.id from glossary_terms t
	join glossary_concepts c on c.id = t.concept_id and c.glossary_id = $1 and c.archived_at is null
	where t.glossary_id = $1 and t.archived_at is null and lower(t.source_term) = lower($3) and lower(t.locale) = lower($2)
	order by c.created_at, c.id limit 1`

// findConceptTermCaseInsensitiveSQL finds a live term of a concept in a locale whose text matches
// ignoring case. An exact match wins, so rewriting the text never collides with another case
// variant on the (concept_id, locale, term) unique key.
const findConceptTermCaseInsensitiveSQL = `select id from glossary_terms
	where glossary_id = $1 and concept_id = $2 and locale = $3 and lower(term) = lower($4) and archived_at is null
	order by (term = $4) desc, created_at, id limit 1`

// conceptSourceTerm returns the concept's first term in the glossary's source language.
func conceptSourceTerm(c interchangeConcept, sourceLocale string) string {
	canonical, ok := canonicalGlossaryImportLocale(sourceLocale)
	if !ok {
		return ""
	}
	sourceKey := localeKey(canonical)
	for _, term := range c.Terms {
		if localeKey(term.Locale) == sourceKey && strings.TrimSpace(term.Term) != "" {
			return strings.TrimSpace(term.Term)
		}
	}
	return ""
}

func shouldLookupConceptByPrimaryTerm(c interchangeConcept) bool {
	return c.Present.PrimaryTerm && strings.TrimSpace(c.PrimaryTerm) != ""
}

func headerHas(header map[string]int, keys ...string) bool {
	for _, key := range keys {
		if _, ok := header[key]; ok {
			return true
		}
	}
	return false
}

func applyPresentConceptString(dst *string, present *bool, value string, header map[string]int, keys ...string) {
	if !headerHas(header, keys...) {
		return
	}
	*dst = value
	*present = true
}

func applyPresentConceptBool(dst *bool, present *bool, value string, header map[string]int, key string, trueUnlessFalse bool) {
	if !headerHas(header, key) || value == "" {
		return
	}
	if trueUnlessFalse {
		*dst = strings.ToLower(value) != "false"
	} else {
		*dst = strings.EqualFold(value, "true")
	}
	*present = true
}

func refreshGlossaryLocaleCoverage(ctx context.Context, tx pgx.Tx, glossaryID, sourceLocale, updatedByUserID string) error {
	_, err := tx.Exec(ctx, `
		update glossaries g
		set locale_coverage = coalesce(
			(select jsonb_agg(locale order by locale)
			 from (
			   select distinct locale
			   from glossary_terms
			   where glossary_id = $1
			     and locale is not null
			     and btrim(locale) <> ''
			     and lower(locale) <> lower($2)
			 ) locales),
			'[]'::jsonb
		),
		-- go-svc keys cached glossary reads to updated_at, so this invalidates them.
		updated_at = now(),
		updated_by_user_id = nullif($3, '')::uuid
		where g.id = $1`, glossaryID, sourceLocale, updatedByUserID)
	return err
}

// recordGlossaryImportedActivity records the same glossary_imported event as go-svc's inline
// import, in the import's transaction.
func recordGlossaryImportedActivity(ctx context.Context, tx pgx.Tx, runID, glossaryID string, itemCount int, actor *interchangeImportActor) error {
	var organizationID string
	var userID *string
	if err := tx.QueryRow(ctx, `select organization_id::text, created_by_user_id::text from glossary_import_runs where id=$1`, runID).Scan(&organizationID, &userID); err != nil {
		return fmt.Errorf("load import run actor: %w", err)
	}
	payload, err := json.Marshal(map[string]any{"batchId": runID, "itemCount": itemCount, "resourceId": glossaryID})
	if err != nil {
		return err
	}
	event := activitylog.Event{
		ActorKind:      "user",
		ActorUserID:    userID,
		CreatedAt:      time.Now().UTC().Format(time.RFC3339Nano),
		EventType:      "glossary_imported",
		ID:             uuid.NewString(),
		OrganizationID: organizationID,
		Payload:        payload,
		TargetID:       glossaryID,
		TargetKind:     "glossary",
	}
	if actor != nil && actor.Kind == "api_key" && actor.CredentialID != "" {
		credentialID := actor.CredentialID
		event.ActorKind = "api_key"
		event.ActorCredentialID = &credentialID
	}
	message := activitylog.Message{Event: event, MessageType: activitylog.MessageType, SchemaVersion: activitylog.SchemaVersion}
	if err := activitylog.ValidateMessage(message); err != nil {
		return permanentGlossaryInterchangeFailure("invalid_activity", fmt.Errorf("validate glossary_imported activity: %w", err))
	}
	return activitylog.NewStore(tx).Insert(ctx, event)
}

// recordGlossaryImportedHistory adds the import's one entry to the glossary's history, in the
// import's transaction, and logs the glossary for open editors. The counts are of concepts.
func recordGlossaryImportedHistory(ctx context.Context, tx pgx.Tx, runID string, counts conceptChangeCounts, actor *interchangeImportActor) error {
	attributes, err := json.Marshal(map[string]any{
		"resourceKind": "glossary", "runId": runID,
		"created": counts.New, "updated": counts.Updated, "skipped": counts.Skipped,
	})
	if err != nil {
		return err
	}
	actorKind, credentialID := "user", ""
	if actor != nil && actor.Kind == "api_key" && actor.CredentialID != "" {
		actorKind, credentialID = "api_key", actor.CredentialID
	}
	var log languagelog.Log
	var glossaryID string
	if err := tx.QueryRow(ctx, `insert into glossary_history_events (organization_id, glossary_id, event_type, actor_kind, actor_user_id, actor_credential_id, version, attributes)
		select organization_id, glossary_id, 'imported', $2, created_by_user_id, nullif($3, ''), 1, $4::jsonb || jsonb_build_object('filename', source_filename)
		from glossary_import_runs where id=$1
		returning organization_id::text, glossary_id::text, coalesce(actor_user_id::text, '')`,
		runID, actorKind, credentialID, string(attributes)).Scan(&log.OrganizationID, &glossaryID, &log.UserID); err != nil {
		return fmt.Errorf("record glossary import history: %w", err)
	}
	return log.Glossary(ctx, tx, glossaryID)
}
