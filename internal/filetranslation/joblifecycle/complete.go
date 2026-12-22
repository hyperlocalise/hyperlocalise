package joblifecycle

import (
	"context"
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/jobwrite"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/jackc/pgx/v5"
)

// OutputFile is a translated file a job stored for a locale.
type OutputFile struct {
	FileID   string `json:"fileId"`
	Locale   string `json:"locale"`
	Filename string `json:"filename"`
}

// CompleteInput is a run finishing its job with at least one output file.
type CompleteInput struct {
	JobID         string
	ProjectID     string
	WorkflowRunID string
	OutputFiles   []OutputFile
	// TokenUsage is the tokens the run used. Its model and credential source are set from BYOK.
	TokenUsage *TokenUsage
	// BYOK is the workspace's own model key the run used, or nil for the gateway model.
	BYOK          *BYOKModel
	FailedLocales []string
	FollowUpJobID string
	// Metered leaves the AI credit charge to the billing service.
	Metered bool
	// Message and Code explain locales that did not finish, as leftoverFileTranslationDetails.
	Message string
	Code    string
	// Cause and FailureCounts are why their strings failed, when known.
	Cause         string
	FailureCounts FailureCounts
}

// Complete ports completeFileTranslationJobStep: the job succeeds with its output files, owned by
// its run, then records job_succeeded, tells Reports, and bills the job and its AI credit. It
// returns ErrNotOwned when the run no longer holds the job. A billing failure is logged, not
// returned: the job has succeeded.
func (s *Store) Complete(ctx context.Context, input CompleteInput) error {
	outputFiles := input.OutputFiles
	if outputFiles == nil {
		outputFiles = []OutputFile{}
	}
	outcome, err := encodeJSON(completedOutcome(outputFiles, input))
	if err != nil {
		return err
	}
	var organizationID string
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		updated, err := jobwrite.UpdateTracked(ctx, tx, "",
			`status = 'succeeded', outcome_payload = $4::jsonb, last_error = null, completed_at = now(), updated_at = now()`,
			`j.kind = 'translation' and j.id = $1 and j.project_id = $2 and j.workflow_run_id = $3`,
			input.JobID, input.ProjectID, input.WorkflowRunID, outcome)
		if err != nil {
			return err
		}
		if len(updated) == 0 {
			return fmt.Errorf("%w: job %s, run %s", ErrNotOwned, input.JobID, input.WorkflowRunID)
		}
		organizationID = updated[0].OrganizationID
		if _, err := tx.Exec(ctx, `update translation_job_details set outcome_kind = 'file_result' where job_id = $1`, input.JobID); err != nil {
			return fmt.Errorf("record job outcome kind: %w", err)
		}
		return nil
	})
	if err != nil {
		return err
	}

	completedLocales := make([]string, len(outputFiles))
	for i, file := range outputFiles {
		completedLocales[i] = file.Locale
	}
	_ = s.RecordEvents(ctx, RecordEventsInput{
		JobID:         input.JobID,
		WorkflowRunID: input.WorkflowRunID,
		Events: []Event{{Type: EventJobSucceeded, Payload: map[string]any{
			"completedLocales": completedLocales,
			"failedLocales":    nonNilStrings(input.FailedLocales),
			"followUpJobId":    nullableString(input.FollowUpJobID),
		}}},
	})
	s.captureStatus(ctx, organizationID, input.JobID, "succeeded")

	operationKey := "job:" + input.JobID + ":translation_jobs"
	if _, err := s.CompleteAndTrackBillableUsage(ctx, s.Pool, BillableUsageInput{
		OrganizationID:  organizationID,
		OperationKey:    operationKey,
		AutumnEventName: translationJobCompletedEvent,
		Unit:            "job",
		TokenUsage:      WithBillingMetadata(input.TokenUsage, input.BYOK),
		JobID:           input.JobID,
		AICreditSource:  translationJobCompleteSource,
		Metered:         input.Metered,
	}); err != nil {
		s.logger().ErrorContext(ctx, "translation_job_usage_tracking_failed", "job_id", input.JobID,
			"operation_key", operationKey, "error", err)
	}
	return nil
}

// completedOutcome is the succeeded job's outcome_payload: its output files (always written),
// and the failed locales, follow-up job, message and code when there are any.
func completedOutcome(outputFiles []OutputFile, input CompleteInput) map[string]any {
	outcome := map[string]any{"outputFiles": outputFiles}
	addOutcomeDetails(outcome, input.FailedLocales, input.FollowUpJobID)
	if input.Message != "" {
		outcome["message"] = input.Message
	}
	if input.Code != "" {
		outcome["code"] = input.Code
	}
	addCause(outcome, input.Cause, input.FailureCounts)
	return outcome
}

func addCause(values map[string]any, cause string, counts FailureCounts) {
	if cause != "" {
		values["cause"] = cause
	}
	if len(counts) > 0 {
		values["failureCounts"] = counts
	}
}

func addOutcomeDetails(outcome map[string]any, failedLocales []string, followUpJobID string) {
	if len(failedLocales) > 0 {
		outcome["failedLocales"] = failedLocales
	}
	if followUpJobID != "" {
		outcome["followUpJobId"] = followUpJobID
	}
}

// captureStatus ports captureJobStatus: Reports hears the job's new status. It never fails the
// caller.
func (s *Store) captureStatus(ctx context.Context, organizationID, jobID, status string) {
	if organizationID == "" {
		return
	}
	if err := nativejob.CaptureStatus(ctx, s.Pool, organizationID, jobID, status); err != nil {
		s.logger().WarnContext(ctx, "reporting_job_status_failed", "job_id", jobID, "error", errorName(err))
	}
}

func nonNilStrings(values []string) []string {
	if values == nil {
		return []string{}
	}
	return values
}

func nullableString(value string) *string {
	if value == "" {
		return nil
	}
	return &value
}
