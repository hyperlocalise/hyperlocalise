package joblifecycle

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/jobwrite"
	"github.com/jackc/pgx/v5"
)

// Codes of a file translation that failed, as file-translation-partial.ts names them.
const (
	CodeOutputStoreFailed         = "output_store_failed"
	CodeDocumentVariantFailed     = "document_variant_failed"
	CodeTranslationPagination     = "translation_pagination_failed"
	CodeLocaleTranslationFailed   = "locale_translation_failed"
	CodeOutputAssemblyFailed      = "output_assembly_failed"
	CodePDFRenderFailed           = "pdf_render_failed"
	CodePDFScriptUnsupported      = "pdf_script_unsupported"
	CodeLeftoverLocales           = "leftover_locales"
	CodeExcelTargetColumnMissing  = "excel_target_column_missing"
	CodeFileTranslationFailed     = "file_translation_failed"
	CodeInvalidFileJobInput       = "invalid_file_job_input"
	CodeTranslationProjectMissing = "translation_project_not_found"
	CodeSourceFileNotFound        = "source_file_not_found"
	CodeSourceFileUnavailable     = "source_file_unavailable"
	CodeSourceTextUnavailable     = "source_text_unavailable"
	CodeInvalidSourceFile         = "invalid_source_file"
	CodeProjectWriteBackFailed    = "project_write_back_failed"
	CodeOfficeFileManualCAT       = "office_file_manual_cat"
)

// WorkflowError is a file translation failure with a code people's outcome shows, as
// FileTranslationWorkflowError.
type WorkflowError struct {
	Code    string
	Message string
}

func (e *WorkflowError) Error() string { return e.Message }

// NewWorkflowError makes a WorkflowError.
func NewWorkflowError(code, message string) *WorkflowError {
	return &WorkflowError{Code: code, Message: message}
}

// ErrorKind ports fileTranslationWorkflowErrorKind: the code of an error that has one, else
// unknown.
func ErrorKind(err error) string {
	var workflowErr *WorkflowError
	if errors.As(err, &workflowErr) && workflowErr.Code != "" {
		return workflowErr.Code
	}
	var coded interface{ ErrorCode() string }
	if errors.As(err, &coded) && coded.ErrorCode() != "" {
		return coded.ErrorCode()
	}
	return "unknown"
}

// LeftoverLocalesMessage is the message of a job that finished without every locale and has no
// error to explain it.
const LeftoverLocalesMessage = "the translation could not finish every locale. This is usually temporary — try again."

// FailInput is a run failing its job.
type FailInput struct {
	JobID         string
	ProjectID     string
	WorkflowRunID string
	Code          string
	Message       string
	// Cause is why most strings failed, when known. Code stays the general code.
	Cause         string
	FailureCounts FailureCounts
	FailedLocales []string
}

// Fail ports failTranslationJobStep: the job fails with {code, message, cause?, failureCounts?,
// failedLocales?}, owned by its run, then Reports hears of it and job_failed is recorded. It
// returns the job, or ErrNotOwned when the run no longer holds it.
//
// A run that retried the unfinished languages of a succeeded job does not fail it: the job is
// succeeded again with the files it had (ResultBeforeRetry). Matches fail in jobs.ts. As for any run
// that finishes no language, its AI tokens are not charged.
func (s *Store) Fail(ctx context.Context, input FailInput) (StoredJob, error) {
	outcome := map[string]any{"code": input.Code, "message": input.Message}
	addOutcomeDetails(outcome, input.FailedLocales)
	addCause(outcome, input.Cause, input.FailureCounts)
	var organizationID string
	status, outcomeKind, lastError := "failed", "error", &input.Message
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		before, err := ResultBeforeRetry(ctx, tx, input.JobID)
		if err != nil {
			return err
		}
		if before != nil {
			status, outcomeKind, lastError = "succeeded", "file_result", nil
			outcome = before.Outcome(input.Code, input.Message)
			if len(before.UnfinishedLocales) > 0 {
				addCause(outcome, input.Cause, input.FailureCounts)
			}
		}
		encoded, err := encodeJSON(outcome)
		if err != nil {
			return err
		}
		updated, err := jobwrite.UpdateTracked(ctx, tx, "",
			`status = $6::job_status, outcome_payload = $4::jsonb, last_error = $5, completed_at = now(), updated_at = now()`,
			`j.kind = 'translation' and j.id = $1 and j.project_id = $2 and j.workflow_run_id = $3`,
			input.JobID, input.ProjectID, input.WorkflowRunID, encoded, lastError, status)
		if err != nil {
			return err
		}
		if len(updated) == 0 {
			return fmt.Errorf("%w: job %s, run %s", ErrNotOwned, input.JobID, input.WorkflowRunID)
		}
		organizationID = updated[0].OrganizationID
		if _, err := tx.Exec(ctx, `update translation_job_details set outcome_kind = $2 where job_id = $1`, input.JobID, outcomeKind); err != nil {
			return fmt.Errorf("record job outcome kind: %w", err)
		}
		return nil
	})
	if err != nil {
		return StoredJob{}, err
	}
	// A job that stopped holds its unfinished strings no more, so Reports recounts its days.
	s.captureStatus(ctx, organizationID, input.JobID, status)
	failed, err := GetStored(ctx, s.Pool, input.JobID, input.ProjectID)
	if err != nil {
		return StoredJob{}, err
	}
	payload := map[string]any{
		"code":          input.Code,
		"failedLocales": nonNilStrings(input.FailedLocales),
		"followUpJobId": nil,
	}
	addCause(payload, input.Cause, input.FailureCounts)
	_ = s.RecordEvents(ctx, RecordEventsInput{
		JobID:         input.JobID,
		WorkflowRunID: input.WorkflowRunID,
		Events:        []Event{{Type: EventJobFailed, Payload: payload}},
	})
	return failed, nil
}

// FailureDetails is why a job failed, as readJobFailureDetails reads it.
type FailureDetails struct {
	Reason        string
	FailedLocales []string
	FollowUpJobID string
	Code          string
}

// ReadFailureDetails ports readJobFailureDetails: the reason is last_error, or the outcome's
// message.
func ReadFailureDetails(lastError *string, outcomePayload []byte) FailureDetails {
	var payload map[string]any
	_ = json.Unmarshal(outcomePayload, &payload)
	text := func(value any) string {
		s, _ := value.(string)
		return strings.TrimSpace(s)
	}
	details := FailureDetails{
		FollowUpJobID: text(payload["followUpJobId"]),
		Code:          text(payload["code"]),
		FailedLocales: []string{},
	}
	if lastError != nil {
		details.Reason = strings.TrimSpace(*lastError)
	}
	if details.Reason == "" {
		details.Reason = text(payload["message"])
	}
	if locales, ok := payload["failedLocales"].([]any); ok {
		seen := map[string]bool{}
		for _, value := range locales {
			// Kept as written, as asStringList keeps them: only blank ones are dropped.
			locale, isString := value.(string)
			if !isString || strings.TrimSpace(locale) == "" || seen[locale] {
				continue
			}
			seen[locale] = true
			details.FailedLocales = append(details.FailedLocales, locale)
		}
	}
	return details
}

// FormatFailureReason ports formatJobFailureReason: the reason trimmed, starting upper case.
func FormatFailureReason(reason string) string {
	trimmed := strings.TrimSpace(reason)
	if trimmed == "" {
		return trimmed
	}
	first, size := utf8.DecodeRuneInString(trimmed)
	return string(unicode.ToUpper(first)) + trimmed[size:]
}

// ExcelTargetColumnMissingMessage ports excelTargetColumnMissingMessage.
func ExcelTargetColumnMissingMessage(locales []string) string {
	return "set a target column for " + strings.Join(locales, ", ") + " in the file's Import filters, then run the job again."
}
