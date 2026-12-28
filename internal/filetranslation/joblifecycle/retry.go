package joblifecycle

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// PreviousStatusKey is the field of a job_retried event with the status the job had, written only
// when a succeeded job's unfinished languages are retried.
const PreviousStatusKey = "previousStatus"

// PartialResult is what a job has when only some of its languages are translated.
type PartialResult struct {
	OutputFiles       []OutputFile
	IncompleteFiles   []IncompleteFile
	UnfinishedLocales []string
}

// Outcome is the outcome_payload of a job that keeps this result after a retry that failed with
// code and message.
func (r PartialResult) Outcome(code, message string) map[string]any {
	outcome := map[string]any{"outputFiles": r.OutputFiles}
	addIncompleteFiles(outcome, r.IncompleteFiles)
	if len(r.UnfinishedLocales) > 0 {
		outcome["failedLocales"] = r.UnfinishedLocales
		outcome["code"] = code
		outcome["message"] = message
	}
	return outcome
}

// KeepFilesOnCancel adds the files a job already had to the outcome of its cancel, when the cancel
// stops a retry of a succeeded job's unfinished languages (ResultBeforeRetry). Any other job's
// outcome stays as it is. Call it before the cancel is written, in its transaction. Matches
// cancelNativeJob in cancel-native-job.ts.
func KeepFilesOnCancel(ctx context.Context, tx pgx.Tx, jobID string, outcome map[string]any) error {
	before, err := ResultBeforeRetry(ctx, tx, jobID)
	if err != nil || before == nil {
		return err
	}
	outcome["outputFiles"] = before.OutputFiles
	addIncompleteFiles(outcome, before.IncompleteFiles)
	if _, err := tx.Exec(ctx, `update translation_job_details set outcome_kind = 'file_result' where job_id = $1`, jobID); err != nil {
		return fmt.Errorf("keep job files: %w", err)
	}
	return nil
}

// ResultBeforeRetry returns what a job already had when its last retry was of a succeeded job's
// unfinished languages. Such a retry never takes the finished languages away: when it fails, the
// job is succeeded again with them. It returns nil for any other job. A language is finished when
// its latest outcome, in any run, is locale_completed.
func ResultBeforeRetry(ctx context.Context, db DB, jobID string) (*PartialResult, error) {
	var previous *string
	err := db.QueryRow(ctx, `
        select payload->>'`+PreviousStatusKey+`' from job_events
        where job_id = $1 and type = 'job_retried'
        order by created_at desc, id desc limit 1`, jobID).Scan(&previous)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (previous == nil || *previous != "succeeded")) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read last retry: %w", err)
	}
	rows, err := db.Query(ctx, `
        select l.locale, coalesce(e.type = 'locale_completed', false), f.id, f.filename
        from jobs j
        cross join lateral jsonb_array_elements_text(j.input_payload->'targetLocales') with ordinality as l(locale, n)
        left join lateral (
            select type, payload from job_events
            where job_id = j.id and locale = l.locale and type in ('locale_completed', 'locale_failed')
            order by created_at desc, id desc limit 1
        ) e on true
        left join stored_files f on e.type = 'locale_completed' and f.id = e.payload->>'fileId'
            and f.organization_id = j.organization_id
        where j.id = $1
        order by l.n`, jobID)
	if err != nil {
		return nil, fmt.Errorf("list languages before retry: %w", err)
	}
	result := PartialResult{OutputFiles: []OutputFile{}}
	var locale string
	var finished bool
	var fileID, filename *string
	if _, err := pgx.ForEachRow(rows, []any{&locale, &finished, &fileID, &filename}, func() error {
		if !finished {
			result.UnfinishedLocales = append(result.UnfinishedLocales, locale)
		} else if fileID != nil && filename != nil {
			result.OutputFiles = append(result.OutputFiles, OutputFile{FileID: *fileID, Locale: locale, Filename: *filename})
		}
		return nil
	}); err != nil {
		return nil, fmt.Errorf("read languages before retry: %w", err)
	}
	if result.IncompleteFiles, err = earlierIncompleteFiles(ctx, db, jobID, result.UnfinishedLocales); err != nil {
		return nil, err
	}
	if len(result.OutputFiles) == 0 && len(result.IncompleteFiles) == 0 {
		return nil, nil
	}
	return &result, nil
}

// wasRetried reports whether someone retried the job, so that its runs are more than one.
func wasRetried(ctx context.Context, db DB, jobID string) (bool, error) {
	var retried bool
	if err := db.QueryRow(ctx, `select exists (select 1 from job_events where job_id = $1 and type = 'job_retried')`,
		jobID).Scan(&retried); err != nil {
		return false, fmt.Errorf("read job retries: %w", err)
	}
	return retried, nil
}
