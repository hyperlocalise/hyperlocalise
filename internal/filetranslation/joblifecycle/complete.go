package joblifecycle

import (
	"context"
	"fmt"
	"slices"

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

// CompleteInput is a run finishing its job with at least one file, complete or not.
type CompleteInput struct {
	JobID         string
	ProjectID     string
	WorkflowRunID string
	OutputFiles   []OutputFile
	// IncompleteFiles are the files of failed locales where only a few strings failed.
	IncompleteFiles []IncompleteFile
	// TokenUsage is the tokens the run used. Its credential source is set from BYOK, and its model
	// too unless it names one.
	TokenUsage *TokenUsage
	// OtherModelUsage is the tokens of the run's other gateway models, when its languages use more
	// than one.
	OtherModelUsage []TokenUsage
	// BYOK is the workspace's own model key the run used, or nil for the gateway model.
	BYOK          *BYOKModel
	FailedLocales []string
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
	var organizationID string
	var retried bool
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		var err error
		if retried, err = wasRetried(ctx, tx, input.JobID); err != nil {
			return err
		}
		earlier, err := earlierOutputFiles(ctx, tx, input)
		if err != nil {
			return err
		}
		withoutFile := slices.DeleteFunc(slices.Clone(input.FailedLocales), func(locale string) bool {
			return slices.ContainsFunc(input.IncompleteFiles, func(file IncompleteFile) bool { return file.Locale == locale })
		})
		incomplete, err := earlierIncompleteFiles(ctx, tx, input.JobID, withoutFile)
		if err != nil {
			return err
		}
		outcome, err := encodeJSON(completedOutcome(append(earlier, outputFiles...), append(incomplete, input.IncompleteFiles...), input))
		if err != nil {
			return err
		}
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
			"followUpJobId":    nil,
		}}},
	})
	s.captureStatus(ctx, organizationID, input.JobID, "succeeded")

	operationKey := "job:" + input.JobID + ":translation_jobs"
	runKey := ""
	if retried {
		// An earlier run may have been charged for its tokens already.
		runKey = input.WorkflowRunID
	}
	if _, err := s.CompleteAndTrackBillableUsage(ctx, s.Pool, BillableUsageInput{
		OrganizationID:  organizationID,
		OperationKey:    operationKey,
		AutumnEventName: translationJobCompletedEvent,
		Unit:            "job",
		TokenUsage:      WithBillingMetadata(input.TokenUsage, input.BYOK),
		OtherModelUsage: input.OtherModelUsage,
		RunKey:          runKey,
		JobID:           input.JobID,
		AICreditSource:  translationJobCompleteSource,
		Metered:         input.Metered,
	}); err != nil {
		s.logger().ErrorContext(ctx, "translation_job_usage_tracking_failed", "job_id", input.JobID,
			"operation_key", operationKey, "error", err)
	}
	return nil
}

// earlierOutputFiles returns the files earlier runs of the job made for languages this run did not
// cover, so retrying the remaining languages keeps the finished ones in the job's outcome. A run of
// the whole job covers every language and has none.
func earlierOutputFiles(ctx context.Context, tx pgx.Tx, input CompleteInput) ([]OutputFile, error) {
	covered := append([]string{}, input.FailedLocales...)
	for _, file := range input.OutputFiles {
		covered = append(covered, file.Locale)
	}
	rows, err := tx.Query(ctx, `
        select distinct on (e.locale) f.id, e.locale, f.filename
        from jobs j
        join job_events e on e.job_id = j.id and e.type = 'locale_completed'
        join stored_files f on f.id = e.payload->>'fileId' and f.organization_id = j.organization_id
        where j.id = $1 and j.input_payload->'targetLocales' ? e.locale and e.locale <> all($2::text[])
        order by e.locale, e.created_at desc, e.id desc`, input.JobID, covered)
	if err != nil {
		return nil, fmt.Errorf("list earlier output files: %w", err)
	}
	files, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (OutputFile, error) {
		var file OutputFile
		err := row.Scan(&file.FileID, &file.Locale, &file.Filename)
		return file, err
	})
	if err != nil {
		return nil, fmt.Errorf("read earlier output files: %w", err)
	}
	return files, nil
}

// completedOutcome is the succeeded job's outcome_payload: its output files (always written),
// and the incomplete files, failed locales, message and code when there are any.
func completedOutcome(outputFiles []OutputFile, incompleteFiles []IncompleteFile, input CompleteInput) map[string]any {
	outcome := map[string]any{"outputFiles": outputFiles}
	addIncompleteFiles(outcome, incompleteFiles)
	addOutcomeDetails(outcome, input.FailedLocales)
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

func addIncompleteFiles(outcome map[string]any, files []IncompleteFile) {
	if len(files) > 0 {
		outcome["incompleteFiles"] = files
	}
}

func addOutcomeDetails(outcome map[string]any, failedLocales []string) {
	if len(failedLocales) > 0 {
		outcome["failedLocales"] = failedLocales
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
