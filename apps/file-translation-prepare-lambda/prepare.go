package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/projecttm"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/reportcapture"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/answercheck"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/memoryusage"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/storedfile"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// defaultModel is the gateway model the pipeline translates with
	// (resolveSandboxLlmProfile with an AI Gateway key: openai/hyperlocaliseAgentModelId).
	defaultModel = "openai/gpt-6-luna"
	// defaultMatchBudget bounds memory matching across all of a job's locales, leaving the
	// Lambda's 15 minutes room to read the file and commit the plan.
	defaultMatchBudget = 8 * time.Minute
	// maxSourceBytes is the largest source file prepare reads.
	maxSourceBytes = 100 << 20
	// minLocaleMatchBudget is the budget a locale gets once the job's is spent: matching then
	// falls back to exact matches.
	minLocaleMatchBudget = time.Second

	codePrepareFailed  = "prepare_failed"
	messagePrepareFail = "the file could not be prepared for translation. This is usually temporary, so try again."
	messageParseFailed = "the file couldn't be parsed for translation."
	messageInvalidJob  = "missing or invalid file translation job input"
)

// Outcomes of a prepare.
const (
	outcomePrepared  = "prepared"
	outcomeSkipped   = "skipped"
	outcomeFailed    = "failed"
	outcomeCancelled = "cancelled"
)

// prepareOutcome is what a prepare did. Status is one of the outcome constants; Reason is why a
// prepare was skipped or the code it failed the job with.
type prepareOutcome struct {
	Status          string
	Reason          string
	OrganizationID  string
	ChunkIDs        []string
	FinishRequested bool

	StringCount       int
	LocaleCount       int
	FailedLocaleCount int
	ReusedCount       int
	PendingCount      int
	ExtractDuration   time.Duration
	MatchDuration     time.Duration
	CommitDuration    time.Duration
}

// stageError is a transient failure: the message is delivered again, and on its last delivery
// the job fails with Code and Message.
type stageError struct {
	Stage   string
	Code    string
	Message string
	Err     error
}

func (e *stageError) Error() string { return e.Stage + ": " + e.Err.Error() }
func (e *stageError) Unwrap() error { return e.Err }

func transient(stage string, err error) error {
	return &stageError{Stage: stage, Code: codePrepareFailed, Message: messagePrepareFail, Err: err}
}

// fileJobInput is a file job's input payload.
type fileJobInput struct {
	SourceFileID            string                             `json:"sourceFileId"`
	FileFormat              string                             `json:"fileFormat"`
	SourceLocale            string                             `json:"sourceLocale"`
	TargetLocales           []string                           `json:"targetLocales"`
	RawMetadata             map[string]json.RawMessage         `json:"metadata"`
	IgnoreTranslationMemory bool                               `json:"ignoreTranslationMemory"`
	Pretranslation          *nativeproject.PretranslationPatch `json:"pretranslation"`
	Branch                  string                             `json:"branch"`
	Metadata                map[string]string                  `json:"-"`
	// LocaleModels comes with the message, not with the job (pipeline.PrepareMessage).
	LocaleModels map[string]string `json:"-"`
}

// parseFileJobInput reads a file job's input. It returns an error for a job the pipeline cannot
// prepare: not a file job, a field missing, or a format the pipeline does not translate.
func parseFileJobInput(jobType string, payload []byte) (fileJobInput, error) {
	var input fileJobInput
	if jobType != "file" {
		return input, errors.New("not a file job")
	}
	if err := json.Unmarshal(payload, &input); err != nil {
		return fileJobInput{}, errors.New("unreadable input")
	}
	input.Metadata = map[string]string{}
	for key, raw := range input.RawMetadata {
		var value string
		if json.Unmarshal(raw, &value) == nil {
			input.Metadata[key] = value
		}
	}
	if len(input.Metadata) == 0 {
		input.Metadata = nil
	}
	if strings.TrimSpace(input.SourceFileID) == "" || strings.TrimSpace(input.SourceLocale) == "" || len(input.TargetLocales) == 0 {
		return input, errors.New("missing fields")
	}
	if !pipelineFileFormats[input.FileFormat] {
		return input, errors.New("format not on the pipeline")
	}
	return input, nil
}

// preparer runs one job's prepare.
type preparer struct {
	pool        *pgxpool.Pool
	store       *postgresStore
	lifecycle   *joblifecycle.Store
	autumn      *autumn.Client
	files       *storedfile.Service
	guidelines  promptctx.GuidelineRetriever
	model       string
	matchBudget time.Duration
	logger      *slog.Logger
	now         func() time.Time
}

// jobRef is the job a prepare works on.
type jobRef struct {
	JobID          string
	RunID          string
	ProjectID      string
	OrganizationID string
	Metered        bool
}

// Prepare claims a job for the message's run and plans its chunks. Expected refusals fail the
// job and return a failed outcome; other errors are transient. On the last delivery (final), a
// locale that cannot be prepared is recorded as failed instead.
func (p *preparer) Prepare(ctx context.Context, message pipeline.PrepareMessage, final bool) (prepareOutcome, error) {
	status, found, err := p.store.runStatus(ctx, message.JobID, message.RunID)
	if err != nil {
		return prepareOutcome{}, transient("load_run", err)
	}
	if found && status != pipeline.RunPreparing {
		return skipped("run_started"), nil
	}
	projectID, found, err := p.store.jobProject(ctx, message.JobID)
	if err != nil {
		return prepareOutcome{}, transient("load_job", err)
	}
	if !found {
		return skipped("job_not_found"), nil
	}
	claim, err := p.lifecycle.Claim(ctx, joblifecycle.ClaimInput{JobID: message.JobID, ProjectID: projectID, RunID: message.RunID})
	if errors.Is(err, joblifecycle.ErrJobNotFound) {
		return skipped("job_not_found"), nil
	}
	if err != nil {
		return prepareOutcome{}, transient("claim", err)
	}
	if !claim.Claimed {
		return skipped("not_claimed"), nil
	}
	job := jobRef{JobID: message.JobID, RunID: message.RunID, ProjectID: claim.Job.ProjectID, OrganizationID: claim.Job.OrganizationID, Metered: message.Metered}
	input, inputErr := parseFileJobInput(claim.Job.Type, claim.Job.InputPayload)
	if len(message.TargetLocales) > 0 {
		input.TargetLocales = message.TargetLocales
	}
	input.LocaleModels = message.LocaleModels
	servicelog.Identify(ctx, "organization_id", job.OrganizationID, "project_id", job.ProjectID, "stored_file_id", input.SourceFileID)
	servicelog.NoteContext(ctx, "file_format", input.FileFormat)
	if err := p.store.startRun(ctx, runStart{
		JobID: job.JobID, OrganizationID: job.OrganizationID, RunID: job.RunID, Model: p.model, SourceLocale: input.SourceLocale,
	}); err != nil {
		if errors.Is(err, errRunStarted) {
			return skipped("run_started"), nil
		}
		return prepareOutcome{}, transient("start_run", err)
	}
	outcome, err := p.prepareClaimed(ctx, job, input, inputErr, final)
	if errors.Is(err, errLeaseLost) {
		return skipped("stale_run"), nil
	}
	return outcome, err
}

func skipped(reason string) prepareOutcome {
	return prepareOutcome{Status: outcomeSkipped, Reason: reason}
}

// prepareClaimed ports the file translation workflow from its claim to the chunk pipeline's
// first round, in the same order and with the same events and failure codes.
func (p *preparer) prepareClaimed(ctx context.Context, job jobRef, input fileJobInput, inputErr error, final bool) (prepareOutcome, error) {
	if inputErr != nil {
		return p.refuse(ctx, job, joblifecycle.CodeInvalidFileJobInput, messageInvalidJob)
	}
	p.recordEvents(ctx, job, joblifecycle.Event{Type: joblifecycle.EventJobStarted, Payload: map[string]any{"targetLocales": input.TargetLocales}})

	project, found, err := p.store.loadProject(ctx, job.ProjectID)
	if err != nil {
		return prepareOutcome{}, transient("load_project", err)
	}
	if !found {
		return p.refuse(ctx, job, joblifecycle.CodeTranslationProjectMissing, fmt.Sprintf("project %s not found", job.ProjectID))
	}
	organizationID := project.OrganizationID

	// The pipeline always translates on Hyperlocalise's AI Gateway, whatever the workspace's model
	// preference is now, so the job is charged as managed and its AI credit is always checked.
	if err := joblifecycle.CheckAIFeatures(ctx, p.pool, p.autumn, organizationID, job.ProjectID, joblifecycle.ModelSourceManaged, nil); err != nil {
		var gate *joblifecycle.AIFeaturesError
		if errors.As(err, &gate) && gate.Code == joblifecycle.CodeAIFeaturesCheckFailed {
			// The check itself failed: try again, and fail as the web app does on the last try.
			return prepareOutcome{}, &stageError{Stage: "ai_features", Code: gate.Code, Message: gate.Message, Err: err}
		}
		if errors.As(err, &gate) {
			return p.refuse(ctx, job, gate.Code, gate.Message)
		}
		return prepareOutcome{}, transient("ai_features", err)
	}

	record, err := p.files.Load(ctx, organizationID, input.SourceFileID)
	if errors.Is(err, storedfile.ErrNotFound) {
		return p.refuse(ctx, job, joblifecycle.CodeSourceFileNotFound, fmt.Sprintf("source file %s not found", input.SourceFileID))
	}
	if err != nil {
		return prepareOutcome{}, transient("load_source", err)
	}
	repositorySourceFileID, repositorySourcePath, err := p.store.repositorySourceFile(ctx, organizationID, input.SourceFileID, input.Branch)
	if err != nil {
		return prepareOutcome{}, transient("load_source", err)
	}
	servicelog.Identify(ctx, "source_file_id", repositorySourceFileID)
	servicelog.NoteContext(ctx, "file_bytes", record.ByteSize)
	unavailable := fmt.Sprintf("source file %s could not be retrieved from storage", input.SourceFileID)
	if record.ByteSize > maxSourceBytes {
		return p.refuse(ctx, job, joblifecycle.CodeInvalidSourceFile, "the source file is too large to translate.")
	}
	content, err := p.files.ReadAll(ctx, record, maxSourceBytes)
	switch {
	case errors.Is(err, objectstore.ErrNotFound) || errors.Is(err, storedfile.ErrStorageUnavailable):
		return p.refuse(ctx, job, joblifecycle.CodeSourceFileUnavailable, unavailable)
	case err != nil:
		return prepareOutcome{}, &stageError{Stage: "read_source", Code: joblifecycle.CodeSourceFileUnavailable, Message: unavailable, Err: err}
	}

	// A file whose source text can be edited here is translated as the project has it.
	if repositorySourcePath != "" && isSourceEditablePath(repositorySourcePath) && project.SourceTextEditable {
		edited, err := p.store.editedSourceTexts(ctx, organizationID, job.ProjectID, job.JobID, repositorySourcePath)
		if err != nil {
			return prepareOutcome{}, &stageError{
				Stage: "source_text", Code: joblifecycle.CodeSourceTextUnavailable,
				Message: fmt.Sprintf("the project's source text for %s could not be read", repositorySourcePath), Err: err,
			}
		}
		content = applyEditedSourceText(content, edited)
	}

	assembled, err := p.assembleContext(ctx, job, project, input, contextSourceText(record.Filename, content))
	if err != nil {
		return prepareOutcome{}, transient("context", err)
	}
	events := []joblifecycle.Event{{Type: joblifecycle.EventContextReady, Payload: map[string]any{"glossaryTermCount": len(assembled.Context.GlossaryTerms)}}}
	p.recordEvents(ctx, job, append(events, guidelineContextEvents(assembled.GuidelinesEnabled, assembled.GuidelineTrace)...)...)

	var importRaw json.RawMessage
	var importOptions translationfileparser.ImportOptions
	if repositorySourcePath != "" {
		raw, err := p.store.importSettings(ctx, organizationID, job.ProjectID, repositorySourcePath, input.Branch)
		if err != nil {
			return prepareOutcome{}, transient("import_settings", err)
		}
		// Settings stored in an older shape read as none, as the web app's schema does.
		if options, err := translationfileparser.ParseImportOptionsJSON(raw); err == nil && importSettingsActive(repositorySourcePath, options) {
			importRaw, importOptions = raw, options
		}
	}

	extractStarted := p.now()
	entries, err := extractSourceEntries(sandboxInputFilename(record.Filename), content, importOptions)
	if err != nil {
		return p.refuse(ctx, job, joblifecycle.CodeFileTranslationFailed, messageParseFailed)
	}
	if err := p.store.writeStrings(ctx, stringsWrite{
		JobID: job.JobID, RunID: job.RunID, Entries: entries, LocaleCount: len(input.TargetLocales),
		SourceExtension: fileExtension(record.Filename),
	}); err != nil {
		return prepareOutcome{}, leaseOr("write_strings", err)
	}
	extractDuration := p.now().Sub(extractStarted)
	p.recordEvents(ctx, job, joblifecycle.Event{Type: joblifecycle.EventStringsExtracted, Payload: map[string]any{
		"stringCount": len(entries), "localeCount": len(input.TargetLocales),
	}})

	patterns := []string{}
	if repositorySourcePath != "" {
		if patterns, err = p.store.placeholderPatterns(ctx, organizationID, input.SourceFileID, input.Branch); err != nil {
			return prepareOutcome{}, transient("placeholder_patterns", err)
		}
	}
	projectPolicy, err := projecttm.LoadPretranslation(ctx, p.pool, organizationID, job.ProjectID)
	if err != nil {
		return prepareOutcome{}, transient("pretranslation", err)
	}
	policy := projecttm.ResolvePretranslation(projectPolicy, input.Pretranslation, input.IgnoreTranslationMemory)
	memoryIDs, err := projecttm.ExactMemoryIDs(ctx, p.pool, job.ProjectID)
	if err != nil {
		return prepareOutcome{}, transient("memories", err)
	}

	matchStarted := p.now()
	locales := p.prepareLocales(ctx, localesInput{
		Job: job, OrganizationID: organizationID, Input: input, RepositorySourcePath: repositorySourcePath,
		Entries: entries, Policy: policy, Patterns: patterns, MemoryIDs: memoryIDs, GlossaryTerms: assembled.Context.GlossaryTerms,
	})
	matchDuration := p.now().Sub(matchStarted)
	var prepared []localeSummary
	var failedLocales []string
	feedback := map[string][]string{}
	for _, locale := range locales {
		if locale.Err != nil {
			if errors.Is(locale.Err, errLeaseLost) || !final {
				return prepareOutcome{}, leaseOr("prepare_locale", locale.Err)
			}
			failedLocales = append(failedLocales, locale.Summary.Locale)
			continue
		}
		prepared = append(prepared, locale.Summary)
		if len(locale.Feedback) > 0 {
			feedback[locale.Summary.Locale] = locale.Feedback
		}
	}
	if len(prepared) == 0 {
		return prepareOutcome{}, transient("prepare_locale", locales[0].Err)
	}

	cancelled, err := joblifecycle.IsCancelled(ctx, p.pool, job.JobID)
	if err != nil {
		return prepareOutcome{}, transient("cancel_check", err)
	}
	if cancelled {
		_ = p.store.markRun(context.WithoutCancel(ctx), job.JobID, job.RunID, pipeline.RunCancelled)
		return prepareOutcome{Status: outcomeCancelled, Reason: "cancelled"}, nil
	}

	commitStarted := p.now()
	committed, err := p.store.commitPlan(ctx, p.lifecycle, commitInput{
		JobID: job.JobID,
		RunID: job.RunID,
		Plan: pipeline.RunPlan{
			ProjectID:               job.ProjectID,
			SourceFileID:            input.SourceFileID,
			SourceFilename:          record.Filename,
			RepositorySourcePath:    repositorySourcePath,
			RepositorySourceFileID:  repositorySourceFileID,
			Branch:                  input.Branch,
			FileFormat:              input.FileFormat,
			ImportSettings:          importRaw,
			TargetLocales:           input.TargetLocales,
			LocaleModels:            input.LocaleModels,
			Metadata:                input.Metadata,
			IgnoreTranslationMemory: input.IgnoreTranslationMemory,
			Pretranslation:          policy,
			PlaceholderPatterns:     patterns,
			MemoryIDs:               memoryIDs,
			FailedLocales:           failedLocales,
			Metered:                 job.Metered,
		},
		StringCount:       len(entries),
		PreparedLocales:   prepared,
		StrictTerminology: policy.StrictTerminology,
		Context:           assembled.Context,
		Instructions:      input.Metadata["instructions"],
		Patterns:          patterns,
		FeedbackByLocale:  feedback,
	})
	if err != nil {
		return prepareOutcome{}, leaseOr("commit", err)
	}
	outcome := prepareOutcome{
		Status:            outcomePrepared,
		OrganizationID:    committed.OrganizationID,
		ChunkIDs:          committed.ChunkIDs,
		FinishRequested:   committed.FinishRequested,
		StringCount:       len(entries),
		LocaleCount:       len(input.TargetLocales),
		FailedLocaleCount: len(failedLocales),
		PendingCount:      committed.PendingCount,
		ExtractDuration:   extractDuration,
		MatchDuration:     matchDuration,
		CommitDuration:    p.now().Sub(commitStarted),
	}
	for _, locale := range prepared {
		outcome.ReusedCount += locale.ReusedCount
	}
	return outcome, nil
}

// leaseOr passes errLeaseLost through and makes any other error transient.
func leaseOr(stage string, err error) error {
	if errors.Is(err, errLeaseLost) {
		return errLeaseLost
	}
	return transient(stage, err)
}

type localesInput struct {
	Job                  jobRef
	OrganizationID       string
	Input                fileJobInput
	RepositorySourcePath string
	Entries              []projecttm.SourceEntry
	Policy               nativeproject.Pretranslation
	Patterns             []string
	MemoryIDs            []string
	GlossaryTerms        []promptctx.GlossaryTerm
}

type localeOutcome struct {
	Summary  localeSummary
	Feedback []string
	Err      error
}

// prepareLocales prepares each locale against the memory and the project, a few at a time, and
// writes its segments. Matching shares one budget: locales started after it is spent match
// exactly only.
func (p *preparer) prepareLocales(ctx context.Context, in localesInput) []localeOutcome {
	analysisEntries := make([]reportcapture.Entry, len(in.Entries))
	for i, entry := range in.Entries {
		analysisEntries[i] = reportcapture.Entry{Key: entry.Key, SourceText: entry.SourceText}
	}
	deadline := p.now().Add(p.matchBudget)
	outcomes := make([]localeOutcome, len(in.Input.TargetLocales))
	limit := make(chan struct{}, preparationParallelism(len(in.Entries)))
	var wg sync.WaitGroup
	for i, locale := range in.Input.TargetLocales {
		outcomes[i].Summary.Locale = locale
		wg.Add(1)
		go func() {
			defer wg.Done()
			limit <- struct{}{}
			defer func() { <-limit }()
			budget := max(deadline.Sub(p.now()), minLocaleMatchBudget)
			outcomes[i] = p.prepareLocale(ctx, in, analysisEntries, locale, budget)
		}()
	}
	wg.Wait()
	return outcomes
}

func (p *preparer) prepareLocale(ctx context.Context, in localesInput, analysisEntries []reportcapture.Entry, locale string, budget time.Duration) localeOutcome {
	started := p.now()
	out := localeOutcome{Summary: localeSummary{Locale: locale}}
	log := p.logger.With("locale", locale)
	if ctx.Err() != nil {
		out.Err = ctx.Err()
		return out
	}
	result, err := projecttm.PrepareLocale(ctx, p.pool, projecttm.PrepareInput{
		OrganizationID:          in.OrganizationID,
		ProjectID:               in.Job.ProjectID,
		JobID:                   in.Job.JobID,
		SourceLocale:            in.Input.SourceLocale,
		TargetLocale:            locale,
		RepositorySourcePath:    in.RepositorySourcePath,
		IgnoreTranslationMemory: in.Input.IgnoreTranslationMemory,
		Policy:                  in.Policy,
		PlaceholderPatterns:     in.Patterns,
		Entries:                 in.Entries,
		MatchBudget:             budget,
	})
	if err != nil {
		log.WarnContext(ctx, "file_translation.prepare.locale_failed", "phase", "match", "error_code", errorKind(err))
		out.Err = err
		return out
	}

	segments := buildLocaleSegments(in.Entries, result, locale, in.GlossaryTerms, in.Patterns, in.Policy.StrictTerminology, in.Policy.AIFill)
	for _, text := range segments.NotReused {
		answercheck.Rejected{Flow: answercheck.FlowFileJob, Reason: text.Reason, Locale: locale, Key: text.Key}.Log(ctx, p.logger)
	}

	// Reports' match analysis is best effort, as captureAnalysis is in the web app.
	scores := make(map[string]int, len(result.AnalysisScores))
	for _, entry := range in.Entries {
		if score, ok := result.AnalysisScores[entry.Key]; ok {
			scores[entry.SourceText] = score
		}
	}
	saved := make(map[string]struct{}, len(segments.SavedKeys))
	for _, key := range segments.SavedKeys {
		saved[key] = struct{}{}
	}
	toDo := make([]reportcapture.Entry, 0, len(analysisEntries)-len(saved))
	for _, entry := range analysisEntries {
		if _, ok := saved[entry.Key]; !ok {
			toDo = append(toDo, entry)
		}
	}
	if _, err := reportcapture.CaptureAnalysis(ctx, p.pool, reportcapture.AnalysisInput{
		OrganizationID: in.OrganizationID,
		ProjectID:      in.Job.ProjectID,
		JobID:          in.Job.JobID,
		SourceLocale:   in.Input.SourceLocale,
		TargetLocale:   locale,
		Entries:        toDo,
		SavedKeys:      segments.SavedKeys,
		MemoryIDs:      in.MemoryIDs,
		Scores:         scores,
		WithoutMemory:  result.MatchingUnavailable,
	}); err != nil {
		log.WarnContext(ctx, "file_translation.prepare.analysis_failed", "error_code", errorKind(err))
	}

	memoryReused, matchingUnavailable := result.MemoryKeyCount, result.MatchingUnavailable
	suggested := map[string]int{}
	for _, filled := range result.Strings {
		if filled.MemoryEntryID != "" {
			suggested[filled.MemoryEntryID]++
		}
	}
	result = projecttm.LocaleResult{}
	if err := p.store.writeLocaleSegments(ctx, in.Job.JobID, in.Job.RunID, locale, segments.Rows); err != nil {
		if !errors.Is(err, errLeaseLost) {
			log.WarnContext(ctx, "file_translation.prepare.locale_failed", "phase", "write_segments", "error_code", errorKind(err))
		}
		out.Err = err
		return out
	}
	// Best effort: a usage count is not worth failing the job for.
	if err := memoryusage.Record(ctx, p.pool, suggested, p.now()); err != nil {
		log.WarnContext(ctx, "file_translation.prepare.memory_usage_failed", "entries", len(suggested), "error_code", errorKind(err))
	}
	out.Summary = localeSummary{
		Locale:       locale,
		ReusedCount:  segments.ReusedCount,
		PendingCount: segments.PendingCount,
		HeldCount:    segments.HeldCount,
		SettledCount: segments.SettledCount,
	}
	out.Feedback = segments.Feedback
	log.InfoContext(ctx, "file_translation.prepare.locale_prepared",
		"strings", len(in.Entries),
		"memory_reused", memoryReused,
		"reused", segments.ReusedCount,
		"pending", segments.PendingCount,
		"held", segments.HeldCount,
		"matching_unavailable", matchingUnavailable,
		"duration_ms", p.now().Sub(started).Milliseconds(),
	)
	return out
}

// refuse fails the job with an expected refusal and marks the run failed.
func (p *preparer) refuse(ctx context.Context, job jobRef, code, message string) (prepareOutcome, error) {
	if err := p.failJob(ctx, job, code, message); err != nil {
		return prepareOutcome{}, err
	}
	return prepareOutcome{Status: outcomeFailed, Reason: code}, nil
}

func (p *preparer) failJob(ctx context.Context, job jobRef, code, message string) error {
	ctx = context.WithoutCancel(ctx)
	_, err := p.lifecycle.Fail(ctx, joblifecycle.FailInput{
		JobID: job.JobID, ProjectID: job.ProjectID, WorkflowRunID: job.RunID, Code: code, Message: message,
	})
	if errors.Is(err, joblifecycle.ErrNotOwned) {
		// Cancelled or taken by another run: it is no longer this run's to fail.
		_ = p.store.markRun(ctx, job.JobID, job.RunID, pipeline.RunCancelled)
		return errLeaseLost
	}
	if err != nil {
		return transient("fail_job", err)
	}
	if err := p.store.markRun(ctx, job.JobID, job.RunID, pipeline.RunFailed); err != nil {
		p.logger.WarnContext(ctx, "file_translation.prepare.mark_run_failed", "error_code", errorKind(err))
	}
	return nil
}

// FailRun fails the job after its last delivery could not prepare it.
func (p *preparer) FailRun(ctx context.Context, message pipeline.PrepareMessage, code, text string) error {
	projectID, found, err := p.store.jobProject(ctx, message.JobID)
	if err != nil || !found {
		return err
	}
	err = p.failJob(ctx, jobRef{JobID: message.JobID, RunID: message.RunID, ProjectID: projectID}, code, text)
	if errors.Is(err, errLeaseLost) {
		return nil
	}
	return err
}

// MarkChunksSent records that the chunks' messages were sent.
func (p *preparer) MarkChunksSent(ctx context.Context, chunkIDs []string) error {
	return p.store.markChunksSent(ctx, chunkIDs)
}

func (p *preparer) recordEvents(ctx context.Context, job jobRef, events ...joblifecycle.Event) {
	// Progress is informational: RecordEvents logs a failed write itself.
	_ = p.lifecycle.RecordEvents(ctx, joblifecycle.RecordEventsInput{JobID: job.JobID, WorkflowRunID: job.RunID, Events: events})
}

// errorKind names an error for a log without its message, which may hold customer data.
func errorKind(err error) string {
	var pgErr *pgconn.PgError
	switch {
	case err == nil:
		return ""
	case errors.As(err, &pgErr):
		return "postgres_" + pgErr.Code
	case errors.Is(err, context.DeadlineExceeded):
		return "timeout"
	case errors.Is(err, context.Canceled):
		return "canceled"
	case errors.Is(err, errLeaseLost):
		return "lease_lost"
	case errors.Is(err, errIncompletePrepare):
		return "incomplete_prepare"
	}
	for {
		inner := errors.Unwrap(err)
		if inner == nil {
			return fmt.Sprintf("%T", err)
		}
		err = inner
	}
}

// applyEditedSourceText writes the project's edited source text into the file
// (applyProjectSourceText). A key inside a list is written only when the file still has the
// text last imported for it, since list items shift.
func applyEditedSourceText(content []byte, edited map[string]editedSourceText) []byte {
	if len(edited) == 0 {
		return content
	}
	texts := make(map[string]string, len(edited))
	for key, text := range edited {
		texts[key] = text.SourceText
	}
	updated, changed := writeJSONSourceText(content, texts, func(key, fileText string) bool {
		return !listItemKey.MatchString(key) || fileText == edited[key].ImportedSourceText
	})
	if !changed {
		return content
	}
	return updated
}
