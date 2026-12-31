package main

import (
	"context"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
)

// saveResult is what a message saved while its job was translating, for its log line.
type saveResult struct {
	Saved    int
	NotTaken int
	Err      error
}

func (r saveResult) fields() []any {
	return []any{"saved_count", r.Saved, "not_taken_count", r.NotTaken}
}

// saveFinished saves the strings a job has finished so far to its project file, so that people see
// them and can review them before the job ends. The languages take turns, a batch each. It goes on
// until nothing is left, the deadline, or the job stops translating. The caller holds the job's
// lock, so an undo of the job's translations waits for it.
//
// A string the project does not take, such as one a person has edited, is offered once more when the
// job finishes. So is everything after an error.
func (h *finishHandler) saveFinished(ctx context.Context, run runState, deadline time.Time, result *saveResult) {
	if run.Plan.RepositorySourcePath == "" {
		return
	}
	sourceFileHash, err := h.files.SourceHash(ctx, run.OrganizationID, run.Plan.SourceFileID)
	if err != nil {
		result.Err = inPhase("load_source", err)
		return
	}
	for {
		locales, err := h.store.UnsavedLocales(ctx, run.JobID)
		if err != nil {
			result.Err = inPhase("save", err)
			return
		}
		if len(locales) == 0 {
			return
		}
		for _, locale := range locales {
			if !h.now().Before(deadline) {
				return
			}
			// A job that was cancelled or taken over saves nothing more, and one that is ready to
			// finish does the rest there.
			current, found, err := h.store.LoadRun(ctx, run.JobID)
			if err != nil {
				result.Err = inPhase("load", err)
				return
			}
			if !found || current.RunID != run.RunID || !holdsLease(current, pipeline.RunTranslating) {
				return
			}
			if err := h.saveBatch(ctx, run, locale, sourceFileHash, result); err != nil {
				result.Err = inPhase("save", err)
				return
			}
		}
	}
}

func (h *finishHandler) saveBatch(ctx context.Context, run runState, locale, sourceFileHash string, result *saveResult) error {
	rows, err := h.store.UnsavedStrings(ctx, run.JobID, locale, persistBatchSize)
	if err != nil || len(rows) == 0 {
		return err
	}
	matched, unsaved, err := h.persistBatch(ctx, h.logger, run, locale, sourceFileHash, rows)
	if err != nil {
		return err
	}
	keys, notTaken := make([]string, len(rows)), []string{}
	for i, row := range rows {
		keys[i] = row.Key
		// Without a match, the file may not be in the project at all.
		if matched == 0 || unsaved[row.Key] {
			notTaken = append(notTaken, row.Key)
		}
	}
	if err := h.store.MarkSaved(ctx, run, locale, keys, notTaken); err != nil {
		return err
	}
	result.Saved += len(rows) - len(notTaken)
	result.NotTaken += len(notTaken)
	return nil
}
