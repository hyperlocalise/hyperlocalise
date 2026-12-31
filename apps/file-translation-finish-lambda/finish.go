package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/projecttm"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/reportcapture"
	"github.com/hyperlocalise/hyperlocalise/internal/storedfile"
)

// persistBatchSize is FILE_TRANSLATION_PIPELINE_BATCH_SIZE: strings one persist step saves.
const persistBatchSize = 500

// How a finish ended.
const (
	outcomeSucceeded = "succeeded"
	outcomeFailed    = "failed"
	// outcomeNotOwned: the job moved to another run while this one finished; nothing was written.
	outcomeNotOwned = "not_owned"
)

// finishResult is what a finish did, for its log line. Settled is true once the job's outcome is
// written: an error after that must not fail the job.
type finishResult struct {
	Outcome string
	Code    string
	// Cause is why most of the job's failed strings failed, and FailureCounts is all of them.
	Cause             string
	FailureCounts     joblifecycle.FailureCounts
	Settled           bool
	LocaleCount       int
	OutputCount       int
	FailedLocaleCount int
	// IncompleteCount is how many of the failed locales have a file all the same.
	IncompleteCount int
	// KeptCount are the strings that were translated before the job, and LostCount those of them
	// that have no translation any more.
	KeptCount          int
	LostCount          int
	PersistedCount     int
	ProjectMatchedKeys int
	UnmatchedValues    int
	InputTokens        int
	OutputTokens       int
	PersistMs          int64
	RenderMs           int64
}

func (r finishResult) fields() []any {
	return []any{
		"job_outcome", r.Outcome,
		"code", r.Code,
		"cause", r.Cause,
		"failure_counts", r.FailureCounts,
		"locale_count", r.LocaleCount,
		"output_count", r.OutputCount,
		"failed_locale_count", r.FailedLocaleCount,
		"incomplete_count", r.IncompleteCount,
		"kept_count", r.KeptCount,
		"lost_count", r.LostCount,
		"persisted_count", r.PersistedCount,
		"project_matched_key_count", r.ProjectMatchedKeys,
		"unmatched_value_count", r.UnmatchedValues,
		"input_tokens", r.InputTokens,
		"output_tokens", r.OutputTokens,
		"persist_ms", r.PersistMs,
		"render_ms", r.RenderMs,
	}
}

// finish does what the web app's file translation workflow did once its chunk pipeline returned:
// it saves every locale's finished strings, writes each locale's file, and completes or fails
// the job. Locales that failed are named in its outcome: the chunk worker already retried their
// strings, so no other job is made for them. One where only a few strings failed gets an
// incomplete file, which people can download but nothing delivers. Every step can run again after a
// crash: saves are upserts, outputs have fixed IDs, events already recorded are not recorded
// again, and the job's outcome is written once, by the run that still holds it.
func (h *finishHandler) finish(ctx context.Context, log *slog.Logger, run runState) (finishResult, error) {
	plan := run.Plan
	targets := plan.TargetLocales
	result := finishResult{LocaleCount: len(targets)}
	detection := detectionFor(plan.FileFormat, plan.SourceFilename)

	// A locale fails when prepare could not plan it or any of its strings has no usable answer.
	progress, err := h.store.LocaleProgress(ctx, run.JobID)
	if err != nil {
		return result, inPhase("load", err)
	}
	kept := 0
	for _, locale := range targets {
		if slices.Contains(plan.FailedLocales, locale) {
			continue
		}
		counts := progress[locale]
		counts.Kept = max(run.StringCount-counts.Total, 0)
		counts.Total += counts.Kept
		counts.Settled += counts.Kept
		progress[locale] = counts
		kept += counts.Kept
	}
	result.KeptCount = kept
	failedLocales := []string{}
	failures := map[string]joblifecycle.LocaleFailure{}
	for _, locale := range targets {
		counts := progress[locale].Failures
		switch {
		case slices.Contains(plan.FailedLocales, locale):
			failures[locale] = joblifecycle.LocaleFailure{Cause: joblifecycle.CausePrepareFailed}
		case counts.Total() > 0:
			failures[locale] = joblifecycle.LocaleFailure{Cause: counts.Main(), Counts: counts}
		default:
			continue
		}
		failedLocales = append(failedLocales, locale)
	}
	var leftover *joblifecycle.WorkflowError
	if len(failedLocales) > 0 {
		leftover = joblifecycle.NewWorkflowError(joblifecycle.CodeLocaleTranslationFailed, localeTranslationFailedMessage)
	}

	source, err := h.files.LoadSource(ctx, run.OrganizationID, plan.SourceFileID)
	switch {
	case errors.Is(err, errSourceNotFound):
		return h.failJob(ctx, run, result, joblifecycle.CodeSourceFileNotFound,
			fmt.Sprintf("source file %s not found", plan.SourceFileID), nil)
	case errors.Is(err, errSourceUnavailable):
		return h.failJob(ctx, run, result, joblifecycle.CodeSourceFileUnavailable,
			fmt.Sprintf("source file %s could not be retrieved from storage", plan.SourceFileID), nil)
	case err != nil:
		return result, inPhase("load_source", err)
	}
	sourceFilename := source.Filename
	if sourceFilename == "" {
		sourceFilename = plan.SourceFilename
	}
	detection = detectionFor(plan.FileFormat, sourceFilename)

	persistStarted := h.now()
	persisted, err := h.persistResults(ctx, log, run, source.SHA256)
	result.PersistMs = h.now().Sub(persistStarted).Milliseconds()
	result.PersistedCount = persisted.rows
	result.ProjectMatchedKeys = persisted.matchedKeys
	if err != nil {
		return result, inPhase("persist", err)
	}
	// Results that reach none of the file's project strings leave the editor at 0%, so the job
	// fails instead of reporting success.
	if persisted.projectAccepted > 0 && persisted.matchedKeys == 0 && kept == 0 {
		log.WarnContext(ctx, "file_translation.finish.project_write_back_failed",
			"accepted_count", persisted.projectAccepted, "used_import_settings", len(plan.ImportSettings) > 0)
		return h.failJob(ctx, run, result, joblifecycle.CodeProjectWriteBackFailed, projectWriteBackFailedMessage, nil)
	}

	renderStarted := h.now()
	outputs := []joblifecycle.OutputFile{}
	incomplete := []joblifecycle.IncompleteFile{}
	for _, locale := range targets {
		failure, failed := failures[locale]
		if failed && !joblifecycle.AllowsIncompleteFile(failure.Counts.Total(), progress[locale].Total) {
			continue
		}
		rows, err := h.store.RenderEntries(ctx, run, locale)
		if err != nil {
			return result, inPhase("render", err)
		}
		// A translation that was removed or rejected during the job leaves its string to people.
		lost := 0
		for _, row := range rows {
			if row.Lost {
				lost++
			}
		}
		if lost > 0 {
			counts := progress[locale]
			counts.Held += lost
			progress[locale] = counts
			result.LostCount += lost
		}
		content, unmatched, err := renderLocale(sourceFilename, source.Content, run.SourceLocale, locale, rows)
		if err != nil {
			// The parser's message can quote the file, so only the locale is logged.
			log.WarnContext(ctx, "file_translation.finish.locale_render_failed", "locale", locale,
				"extension", detection.SandboxInputExtension)
			if failed {
				// It keeps why its strings failed: a retry has to fix those first.
				continue
			}
			failedLocales = append(failedLocales, locale)
			failures[locale] = joblifecycle.LocaleFailure{Cause: joblifecycle.CodeOutputAssemblyFailed}
			if leftover == nil {
				leftover = joblifecycle.NewWorkflowError(joblifecycle.CodeOutputAssemblyFailed, outputAssemblyFailedMessage)
			}
			continue
		}
		result.UnmatchedValues += unmatched
		filename := outputFilename(sourceFilename, locale)
		fileID, err := h.files.StoreOutput(ctx, storedfile.JobOutputInput{
			OrganizationID: run.OrganizationID,
			ProjectID:      projectIDOf(run),
			JobID:          run.JobID,
			RunID:          run.RunID,
			Locale:         locale,
			Filename:       filename,
			ContentType:    source.ContentType,
			Content:        content,
		})
		if err != nil {
			return result, inPhase("store_output", err)
		}
		output := joblifecycle.OutputFile{FileID: fileID, Locale: locale, Filename: filename}
		if !failed {
			outputs = append(outputs, output)
			continue
		}
		file := joblifecycle.IncompleteFile{OutputFile: output, FailedCount: failure.Counts.Total(), TotalCount: progress[locale].Total}
		incomplete = append(incomplete, file)
		failure.File = &file
		failures[locale] = failure
	}
	result.RenderMs = h.now().Sub(renderStarted).Milliseconds()
	result.OutputCount = len(outputs)
	result.IncompleteCount = len(incomplete)

	leftoverLocales := joblifecycle.UniqueLocales(failedLocales)
	result.FailedLocaleCount = len(leftoverLocales)
	if err := h.recordOutcomeEvents(ctx, run, outputs, leftoverLocales, failures, progress); err != nil {
		return result, inPhase("record_events", err)
	}
	result.Cause, result.FailureCounts = mainCause(leftoverLocales, failures)

	if len(outputs) == 0 && len(incomplete) == 0 {
		if leftover == nil {
			message := localeTranslationFailedMessage
			if len(leftoverLocales) > 0 {
				message += ": " + strings.Join(leftoverLocales, ",")
			}
			leftover = joblifecycle.NewWorkflowError(joblifecycle.CodeLocaleTranslationFailed, message)
		}
		return h.failJob(ctx, run, result, joblifecycle.CodeFileTranslationFailed, causeReason(result.Cause, failureReason(leftover, detection)),
			joblifecycle.UniqueLocales(targets))
	}

	tokens, err := h.store.TokenUsage(ctx, run.JobID)
	if err != nil {
		return result, inPhase("token_usage", err)
	}
	usages := modelUsage(run, tokens)
	for _, usage := range usages {
		result.InputTokens += usage.InputTokens
		result.OutputTokens += usage.OutputTokens
	}
	complete := joblifecycle.CompleteInput{
		JobID:           run.JobID,
		ProjectID:       projectIDOf(run),
		WorkflowRunID:   run.RunID,
		OutputFiles:     outputs,
		IncompleteFiles: incomplete,
		TokenUsage:      &usages[0],
		OtherModelUsage: usages[1:],
		FailedLocales:   leftoverLocales,
		Metered:         run.Plan.Metered,
	}
	if len(leftoverLocales) > 0 {
		complete.Message, complete.Code = leftoverDetails(leftover, detection)
		complete.Message = causeReason(result.Cause, complete.Message)
		complete.Cause, complete.FailureCounts = result.Cause, result.FailureCounts
		result.Code = complete.Code
		log.WarnContext(ctx, "file_translation.finish.leftover_locales", "failed_locales", leftoverLocales,
			"completed_locale_count", len(outputs), "incomplete_count", len(incomplete), "error_kind", complete.Code, "cause", result.Cause)
	}
	if err := h.jobs.Complete(ctx, complete); err != nil {
		if errors.Is(err, joblifecycle.ErrNotOwned) {
			result.Outcome = outcomeNotOwned
			return result, nil
		}
		return result, inPhase("complete", err)
	}
	result.Settled = true
	result.Outcome = outcomeSucceeded
	if err := h.store.MarkRun(ctx, run.JobID, run.RunID, pipeline.RunDone); err != nil {
		return result, inPhase("mark_run", err)
	}
	return result, nil
}

// modelUsage is the tokens the run spent on each of its models, so each is billed at its own price.
// The run's own model comes first.
func modelUsage(run runState, byLocale map[string]tokenCount) []joblifecycle.TokenUsage {
	usages := []joblifecycle.TokenUsage{}
	add := func(model string, count tokenCount) {
		index := slices.IndexFunc(usages, func(usage joblifecycle.TokenUsage) bool { return usage.ModelID == model })
		if index < 0 {
			index = len(usages)
			usages = append(usages, joblifecycle.TokenUsage{ModelID: model, CredentialSource: joblifecycle.CredentialSourceGateway})
		}
		usages[index].InputTokens += count.Input
		usages[index].OutputTokens += count.Output
		usages[index].TotalTokens += count.Input + count.Output
	}
	add(run.Model, tokenCount{Input: run.Plan.InputTokens, Output: run.Plan.OutputTokens})
	for _, locale := range slices.Sorted(maps.Keys(byLocale)) {
		add(run.Plan.ModelFor(locale, run.Model), byLocale[locale])
	}
	return usages
}

// failJob fails the job with code and message and closes the run as failed.
func (h *finishHandler) failJob(ctx context.Context, run runState, result finishResult, code, message string, failedLocales []string) (finishResult, error) {
	result.Code = code
	if err := h.jobs.Fail(ctx, joblifecycle.FailInput{
		JobID:         run.JobID,
		ProjectID:     projectIDOf(run),
		WorkflowRunID: run.RunID,
		Code:          code,
		Message:       message,
		Cause:         result.Cause,
		FailureCounts: result.FailureCounts,
		FailedLocales: failedLocales,
	}); err != nil {
		if errors.Is(err, joblifecycle.ErrNotOwned) {
			result.Outcome = outcomeNotOwned
			return result, nil
		}
		return result, inPhase("fail_job", err)
	}
	result.Settled = true
	result.Outcome = outcomeFailed
	if err := h.store.MarkRun(ctx, run.JobID, run.RunID, pipeline.RunFailed); err != nil {
		return result, inPhase("mark_run", err)
	}
	return result, nil
}

type persistTotals struct {
	rows int
	// projectAccepted and matchedKeys are the strings offered to the project file and how many
	// matched one of its keys (only for a project file).
	projectAccepted int
	matchedKeys     int
}

// persistResults ports persistPipelineLocaleBatchStep for every locale, the failed ones too: the
// strings they did finish are saved. Those the project took while the job was translating
// (saveFinished) are left out. Each locale is read once and saved in batches.
func (h *finishHandler) persistResults(ctx context.Context, log *slog.Logger, run runState, sourceFileHash string) (persistTotals, error) {
	totals := persistTotals{}
	if run.Plan.RepositorySourcePath != "" {
		// Strings the project took while the job was translating. They matched keys of the file.
		saved, err := h.store.SavedCount(ctx, run.JobID)
		if err != nil {
			return totals, err
		}
		totals = persistTotals{rows: saved, projectAccepted: saved, matchedKeys: saved}
	}
	for _, locale := range run.Plan.TargetLocales {
		finished, err := h.store.FinishedStrings(ctx, run.JobID, locale)
		if err != nil {
			return totals, err
		}
		for rows := range slices.Chunk(finished, persistBatchSize) {
			matched, _, err := h.persistBatch(ctx, log, run, locale, sourceFileHash, rows)
			if err != nil {
				return totals, err
			}
			totals.rows += len(rows)
			if run.Plan.RepositorySourcePath != "" {
				totals.projectAccepted += len(rows)
				totals.matchedKeys += matched
			}
		}
	}
	return totals, nil
}

// persistBatch saves one batch of a locale's finished strings to the project and its memory (for
// a project file) and records them in Reports. It returns how many matched a key of the file, and
// the strings the project did not take.
func (h *finishHandler) persistBatch(ctx context.Context, log *slog.Logger, run runState, locale, sourceFileHash string, rows []persistRow) (matched int, unsaved map[string]bool, err error) {
	plan := run.Plan
	memoryKeys := []string{}
	for _, row := range rows {
		if row.Origin == projecttm.OriginMemory {
			memoryKeys = append(memoryKeys, row.Key)
		}
	}
	unsaved = map[string]bool{}
	if plan.RepositorySourcePath != "" {
		targets := make([]projecttm.KeyText, len(rows))
		approved, locked := []string{}, []string{}
		for i, row := range rows {
			targets[i] = projecttm.KeyText{Key: row.Key, Text: row.Text}
			if row.Approved {
				approved = append(approved, row.Key)
			}
			if row.Locked {
				locked = append(locked, row.Key)
			}
		}
		persisted, err := h.results.PersistProject(ctx, projecttm.PersistInput{
			OrganizationID: run.OrganizationID,
			ProjectID:      projectIDOf(run),
			JobID:          run.JobID,
			SourcePath:     plan.RepositorySourcePath,
			TargetLocale:   locale,
			Targets:        targets,
			ApprovedKeys:   approved,
			LockKeys:       locked,
			MemoryKeys:     memoryKeys,
		})
		if err != nil {
			return 0, nil, fmt.Errorf("save project translations: %w", err)
		}
		matched = persisted.MatchedKeyCount
		for _, key := range persisted.UnsavedKeys {
			unsaved[key] = true
		}
		// Answers saved for review still break a glossary term, so they stay out of the memory.
		memory := []projecttm.MemoryString{}
		for _, row := range rows {
			if row.Status != "review" {
				memory = append(memory, projecttm.MemoryString{Key: row.Key, SourceText: row.SourceText, TargetText: row.Text})
			}
		}
		if (!persisted.FileFound || persisted.MatchedKeyCount > 0) && len(memory) > 0 {
			if _, err := h.results.PersistMemory(ctx, projecttm.MemoryPersistInput{
				ProjectID:      projectIDOf(run),
				JobID:          run.JobID,
				SourceLocale:   run.SourceLocale,
				TargetLocale:   locale,
				SourcePath:     plan.RepositorySourcePath,
				SourceFileHash: sourceFileHash,
				Strings:        memory,
			}); err != nil {
				return 0, nil, fmt.Errorf("save memory entries: %w", err)
			}
		}
	}

	// Reports counts only what the job did: not the project's own translations, which were counted
	// when they were saved, and not an answer the project did not take because a person had locked,
	// approved or changed the string.
	sourceEntries, targetEntries := map[string]string{}, map[string]string{}
	capturedMemoryKeys := []string{}
	for _, row := range rows {
		if row.Origin == projecttm.OriginProject || unsaved[row.Key] || strings.TrimSpace(row.Text) == "" {
			continue
		}
		sourceEntries[row.Key] = row.SourceText
		targetEntries[row.Key] = row.Text
		if row.Origin == projecttm.OriginMemory {
			capturedMemoryKeys = append(capturedMemoryKeys, row.Key)
		}
	}
	if len(sourceEntries) > 0 {
		if err := h.results.CaptureCompletions(ctx, reportcapture.FileCompletionsInput{
			OrganizationID: run.OrganizationID,
			JobID:          run.JobID,
			TargetLocale:   locale,
			SourceEntries:  sourceEntries,
			TargetEntries:  targetEntries,
			MemoryKeys:     capturedMemoryKeys,
		}); err != nil {
			// Reports are best-effort, as captureCompletions: the job carries on.
			log.WarnContext(ctx, "file_translation.finish.capture_completions_failed", "locale", locale, "error_code", errorCode(err))
		}
	}
	return matched, unsaved, nil
}

// mainCause is why most strings of the failed locales failed, with every count. Without a failed
// string it is why the first locale failed.
func mainCause(failedLocales []string, failures map[string]joblifecycle.LocaleFailure) (string, joblifecycle.FailureCounts) {
	counts := joblifecycle.FailureCounts{}
	for _, locale := range failedLocales {
		counts.Add(failures[locale].Counts)
	}
	if cause := counts.Main(); cause != "" {
		return cause, counts
	}
	if len(failedLocales) > 0 {
		return failures[failedLocales[0]].Cause, nil
	}
	return "", nil
}

// recordOutcomeEvents records locale_completed and locale_failed, leaving out any an earlier
// delivery of this run already recorded. A failed locale's last count comes first: progress is
// only recorded every so many strings, so the job page can be behind.
func (h *finishHandler) recordOutcomeEvents(ctx context.Context, run runState, outputs []joblifecycle.OutputFile, failedLocales []string,
	failures map[string]joblifecycle.LocaleFailure, progress map[string]localeProgress,
) error {
	held := make(map[string]int, len(progress))
	for locale, counts := range progress {
		held[locale] = counts.Held
	}
	events := joblifecycle.LocaleOutcomeEvents(outputs, failedLocales, failures, held)
	if len(events) == 0 {
		return nil
	}
	recorded, err := h.store.OutcomeEvents(ctx, run.JobID, run.RunID)
	if err != nil {
		return err
	}
	seen := map[outcomeEvent]bool{}
	for _, event := range recorded {
		seen[event] = true
	}
	fresh := make([]joblifecycle.Event, 0, len(events))
	for _, event := range events {
		if seen[outcomeEvent{Type: event.Type, Locale: event.Locale}] {
			continue
		}
		if last := progress[event.Locale]; event.Type == joblifecycle.EventLocaleFailed && last.Settled > last.Reported {
			fresh = append(fresh, joblifecycle.Event{Type: joblifecycle.EventLocaleProgress, Locale: event.Locale, Payload: joblifecycle.LocaleProgress{
				TranslatedCount: last.Settled - last.Held,
				HeldCount:       last.Held,
				TotalCount:      last.Total,
			}})
		}
		fresh = append(fresh, event)
	}
	// Progress events are best-effort, as recordJobEvents: a failure is logged there.
	_ = h.jobs.RecordEvents(ctx, joblifecycle.RecordEventsInput{JobID: run.JobID, WorkflowRunID: run.RunID, Events: fresh})
	return nil
}

func projectIDOf(run runState) string {
	if run.JobProjectID != "" {
		return run.JobProjectID
	}
	return run.Plan.ProjectID
}
