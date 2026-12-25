package runsvc

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/lockfile"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/srx"
	config "github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
	"go.opentelemetry.io/otel/attribute"
)

func (s *Service) Run(ctx context.Context, in Input) (report Report, err error) {
	run := *s
	return run.run(ctx, in)
}

func (s *Service) run(ctx context.Context, in Input) (report Report, err error) {
	reportJSONDetail, detailErr := NormalizeReportJSONDetail(in.ReportJSONDetail)
	if detailErr != nil {
		return Report{}, detailErr
	}
	summaryReportMode := reportJSONDetail == ReportJSONDetailSummary

	s.results = newRunResults(in)
	emitter := newEventEmitter(in.OnEvent)
	defer emitter.close()
	defer func() {
		if !summaryReportMode {
			materializeReportTaskPrompts(&report)
		}
	}()
	emitter.emit(Event{Kind: EventPhase, Phase: PhasePlanning})

	_, planSpan := startRunSpan(ctx, "run.plan")
	cfg, err := s.loadConfig(in.ConfigPath)
	if err != nil {
		endRunSpan(planSpan, err, "load_config")
		return Report{}, fmt.Errorf("load config: %w", err)
	}
	if cfg.Cache.Enabled {
		err = fmt.Errorf("remote cache client not yet implemented")
		endRunSpan(planSpan, err, "cache_unsupported")
		return Report{}, err
	}
	if err := s.configureProjectPathRoot(in.ConfigPath); err != nil {
		endRunSpan(planSpan, err, "config_path_root")
		return Report{}, err
	}
	s.srxOverride = strings.TrimSpace(in.SRX)

	planned, planWarnings, err := s.planTasks(cfg, in.Bucket, in.Group, in.TargetLocales, in.SourcePaths, in.FixTargets, in.FixMarkdownScopes)
	if err != nil {
		endRunSpan(planSpan, err, "plan_tasks")
		return Report{}, err
	}
	legacyPromptWarnings := warningsForLegacyPrompts(planned)
	if in.ExperimentalContextMemory {
		scope, maxChars, normalizeErr := normalizeContextMemoryOptions(in)
		if normalizeErr != nil {
			endRunSpan(planSpan, normalizeErr, "context_memory_options")
			return Report{}, normalizeErr
		}
		reportScope := scope
		in.ContextMemoryScope = reportScope
		in.ContextMemoryMaxChars = maxChars
		assignContextKeys(planned, reportScope)
	}
	copyTasks, translatePlanned := splitCopyTasks(planned)
	endRunSpan(planSpan, nil, "")
	if in.CollectEntries {
		defer func() {
			report.Entries = s.entriesResult(planned, report.Failures)
		}()
	}

	_, lockSpan := startRunSpan(ctx, "run.lock")
	state, err := s.loadLock(in.LockPath)
	if err != nil {
		endRunSpan(lockSpan, err, "load_lock")
		return Report{}, fmt.Errorf("load lock state: %w", err)
	}
	initializeLockState(state)

	activeRunID := ensureActiveRunID(state)
	report, executable, checkpointStaged, _, err := applyLockFilterWithReader(translatePlanned, state.RunCompleted, state.RunCheckpoint, activeRunID, in.Force, s.readProjectFile, s.projectRoot)
	if err != nil {
		endRunSpan(lockSpan, err, "lock_filter")
		return Report{}, err
	}
	report.PlannedTotal = len(planned)
	if checkpointStaged == nil {
		checkpointStaged = map[string]stagedOutput{}
	}
	s.markResumedTasks(translatePlanned, checkpointStaged)
	beforePrefill := executable
	executable, reusedByPrefill, prefillWarnings, prefillErr := applyPrefilledEntriesWith(executable, checkpointStaged, in.PrefilledEntries, in.PrefilledByLocale, in.PrefilledTargetPath, s.lookupPrefill)
	if prefillErr != nil {
		endRunSpan(lockSpan, prefillErr, "apply_prefilled_entries")
		return Report{}, prefillErr
	}
	s.markRemovedTasks(s.results.reused, beforePrefill, executable)
	report.Warnings = append(report.Warnings, prefillWarnings...)
	if reusedByPrefill > 0 {
		report.SkippedByLock += reusedByPrefill
		report.ExecutableTotal = len(executable)
	}
	executable, copiedAsSource, copyErr := s.copyHTMLSegmentsWithNothingToTranslate(executable, checkpointStaged)
	if copyErr != nil {
		endRunSpan(lockSpan, copyErr, "copy_untranslatable")
		return Report{}, fmt.Errorf("stage strings with nothing to translate: %w", copyErr)
	}
	if copiedAsSource > 0 {
		report.SkippedByLock += copiedAsSource
		report.ExecutableTotal = len(executable)
		report.Warnings = append(report.Warnings, fmt.Sprintf("copied_nothing_to_translate count=%d", copiedAsSource))
	}

	if in.MaxTranslations < 0 {
		err := fmt.Errorf("invalid max translations %d: must be >= 0", in.MaxTranslations)
		endRunSpan(lockSpan, err, "max_translations")
		return Report{}, err
	}
	beforeLimit := executable
	executable, deferredByLimit := applyMaxTranslationsLimit(executable, in.MaxTranslations)
	s.markRemovedTasks(s.results.deferred, beforeLimit, executable)
	markTasks(s.results.executed, s.projectRoot, executable)
	markTasks(s.results.copied, s.projectRoot, copyTasks)
	report.DeferredByLimit = deferredByLimit
	addExamples(executable, in.ExamplesByLocale)
	report.Executable = append(append([]Task(nil), executable...), copyTasks...)
	report.ExecutableTotal = len(executable) + len(copyTasks)

	report.GeneratedAt = s.now()
	report.ConfigPath = in.ConfigPath
	report.Warnings = append(report.Warnings, planWarnings...)
	report.Warnings = append(report.Warnings, legacyPromptWarnings...)
	if in.ExperimentalContextMemory {
		report.ContextMemoryEnabled = true
		report.ContextMemoryScope = in.ContextMemoryScope
	}
	emitter.emit(Event{
		Kind:            EventPlanned,
		PlannedTotal:    report.PlannedTotal,
		SkippedByLock:   report.SkippedByLock,
		ExecutableTotal: report.ExecutableTotal,
		DeferredByLimit: report.DeferredByLimit,
	})
	lockSpan.SetAttributes(
		attribute.Int("run.planned_total", report.PlannedTotal),
		attribute.Int("run.skipped_by_lock", report.SkippedByLock),
		attribute.Int("run.executable_total", report.ExecutableTotal),
		attribute.Int("run.deferred_by_limit", report.DeferredByLimit),
	)
	endRunSpan(lockSpan, nil, "")

	_, pruneSpan := startRunSpan(ctx, "run.prune")
	pruneTargets, pruneMetadata, err := s.collectPruneTargets(in, planned, &report, emitter)
	if err != nil {
		endRunSpan(pruneSpan, err, "prune_collect")
		return report, err
	}
	endRunSpan(pruneSpan, nil, "")

	if in.DryRun || (len(executable) == 0 && len(copyTasks) == 0 && len(report.PruneCandidates) == 0 && len(checkpointStaged) == 0) {
		if !in.DryRun {
			s.reconcileLockEntries(in, planned, state)
			if err := s.saveLock(in.LockPath, *state); err != nil {
				return report, fmt.Errorf("persist lock state: %w", err)
			}
		}
		emitter.emit(completedEvent(report))
		return report, nil
	}

	// Prebuild engines for all selected MT profiles before task execution so
	// invalid runtime configuration fails the run before any work begins.
	var mtEngines *mtEngineFactory
	if mtProfileNames := selectedMTProfileNames(executable); len(mtProfileNames) > 0 {
		mtProfiles := mtProfilesFromConfig(cfg)
		mtEngines = newMTEngineFactory(mtProfiles)
		_, mtSpan := startRunSpan(ctx, "run.mt_engines")
		mtSpan.SetAttributes(
			attribute.StringSlice("run.mt_profiles", mtProfileNames),
			attribute.StringSlice("mt.provider", distinctConfiguredProviders(mtProfiles, mtProfileNames)),
		)
		if err := mtEngines.BuildSelected(mtProfileNames); err != nil {
			endRunSpan(mtSpan, err, "mt_engines")
			emitter.emit(completedEvent(report))
			return report, err
		}
		endRunSpan(mtSpan, nil, "")
	}

	// Context memory applies only to the LLM execution path.
	llmTasks, mtTasks := partitionMTTasks(executable)

	contextPlan := contextMemoryPlan{}
	if in.ExperimentalContextMemory && len(llmTasks) > 0 {
		_, cmSpan := startRunSpan(ctx, "run.context_memory")
		emitter.emit(Event{Kind: EventPhase, Phase: PhaseContextMemory})
		contextPlan = buildContextMemoryPlan(llmTasks, in.ContextMemoryScope, in.ContextMemoryMaxChars)
		endRunSpan(cmSpan, nil, "")
	}

	if len(executable) > 0 || len(copyTasks) > 0 {
		emitter.emit(Event{Kind: EventPhase, Phase: PhaseExecuting})
		if state.ActiveRunID == "" {
			state.ActiveRunID = nextRunID(s.now())
			activeRunID = state.ActiveRunID
		}
	} else if len(checkpointStaged) > 0 && state.ActiveRunID == "" {
		// Prefill-only runs still flush outputs and must leave a lockfile so
		// platform collect can tell completed keys from source fallbacks.
		state.ActiveRunID = nextRunID(s.now())
		activeRunID = state.ActiveRunID
	}
	parityRetry := &markdownParityRetryInput{
		cfg:           cfg,
		bucket:        in.Bucket,
		group:         in.Group,
		targetLocales: in.TargetLocales,
		sourcePaths:   in.SourcePaths,
	}
	staged := checkpointStaged
	if staged == nil {
		staged = map[string]stagedOutput{}
	}
	flushedTargets := map[string]struct{}{}
	if len(llmTasks) > 0 || len(mtTasks) > 0 {
		execCtx, execSpan := startRunSpan(ctx, "run.execute_pool")
		var translationTypes []string
		if len(llmTasks) > 0 {
			translationTypes = append(translationTypes, config.TranslationTypeLLM)
		}
		if len(mtTasks) > 0 {
			translationTypes = append(translationTypes, config.TranslationTypeMT)
		}
		execSpan.SetAttributes(
			attribute.Int("run.workers", in.Workers),
			attribute.StringSlice("translation.type", translationTypes),
			attribute.Int("run.llm_task_count", len(llmTasks)),
			attribute.Int("run.mt_task_count", len(mtTasks)),
		)
		var execReport executionReport
		staged, flushedTargets, execReport, err = s.executePool(execCtx, llmTasks, mtTasks, checkpointStaged, in.LockPath, state, in.Workers, activeRunID, pruneTargets, contextPlan, mtEngines, emitter, summaryReportMode, parityRetry, in.KeepCompletedOnFailure)
		endRunSpan(execSpan, err, "execute_pool")
		report.Succeeded = execReport.Succeeded
		report.Failed = execReport.Failed
		report.PersistedToLock = execReport.PersistedToLock
		report.TokenUsage = addTokenUsage(report.TokenUsage, execReport.TokenUsage)
		report.LocaleUsage = mergeLocaleUsage(report.LocaleUsage, execReport.LocaleUsage)
		report.MTUsage = addMTUsage(report.MTUsage, execReport.MTUsage)
		report.LocaleMTUsage = mergeLocaleMTUsage(report.LocaleMTUsage, execReport.LocaleMTUsage)
		report.MTUsageByProfile = mergeMTUsageByProfile(report.MTUsageByProfile, execReport.MTUsageByProfile)
		report.Batches = execReport.Batches
		report.Failures = append(report.Failures, execReport.Failures...)
		report.ContextMemoryGenerated = execReport.ContextMemoryGenerated
		report.ContextMemoryFallbackGroups = execReport.ContextMemoryFallbackGroups
		report.Warnings = append(report.Warnings, execReport.Warnings...)
		if err != nil {
			emitter.emit(completedEvent(report))
			return report, err
		}
	}

	if len(copyTasks) > 0 {
		_, copySpan := startRunSpan(ctx, "run.copy_locales")
		copied, copyErr := s.applyLocaleCopies(copyTasks, staged)
		if copyErr != nil {
			endRunSpan(copySpan, copyErr, "copy_locales")
			emitter.emit(completedEvent(report))
			return report, copyErr
		}
		report.Succeeded += copied
		report.PersistedToLock += s.persistCopyLockEntries(state, copyTasks, staged)
		copySpan.SetAttributes(attribute.Int("run.copy_task_count", len(copyTasks)), attribute.Int("run.copied", copied))
		endRunSpan(copySpan, nil, "")
	}

	emitter.emit(Event{Kind: EventPhase, Phase: PhaseFinalizingOutput})
	remainingPruneTargets, remainingPruneMetadata := remainingPruneTargets(pruneTargets, pruneMetadata, flushedTargets)
	_, outSpan := startRunSpan(ctx, "run.output")
	flushWarnings, err := s.flushOutputs(ctx, parityRetry, staged, remainingPruneTargets, remainingPruneMetadata)
	endRunSpan(outSpan, err, "flush_output")
	report.Warnings = append(report.Warnings, flushWarnings...)
	if err != nil {
		if in.KeepCompletedOnFailure {
			thisRunTasks := make([]Task, 0, len(executable)+len(copyTasks))
			thisRunTasks = append(thisRunTasks, executable...)
			thisRunTasks = append(thisRunTasks, copyTasks...)
			removed, rbErr := s.rollbackLockAfterFailedFlush(in.LockPath, state, thisRunTasks, err)
			if rbErr != nil {
				err = errors.Join(err, rbErr)
			}
			report.PersistedToLock -= removed
			if report.PersistedToLock < 0 {
				report.PersistedToLock = 0
			}
		}
		emitter.emit(completedEvent(report))
		return report, err
	}
	if len(llmTasks) == 0 && len(mtTasks) == 0 {
		// executePool already persists LLM/MT completions and rolls them back
		// when a sibling key fails. Prefill-only runs never enter that path.
		report.PersistedToLock += s.persistStagedLockEntries(state, translatePlanned, staged)
	}
	if s.reconcileRunResults(planned, state, &report) {
		if err := s.saveLock(in.LockPath, *state); err != nil {
			emitter.emit(completedEvent(report))
			return report, fmt.Errorf("persist lock state: %w", err)
		}
	}
	s.reconcileLockEntries(in, planned, state)
	if err := s.clearRunCheckpoints(in.LockPath, state); err != nil {
		emitter.emit(completedEvent(report))
		return report, err
	}

	report.PruneApplied = len(report.PruneCandidates)
	emitter.emit(completedEvent(report))
	return report, nil
}

// prefillLookup finds a task's prefilled value. scope is the task's locale for locale-keyed maps
// and empty for the flat map.
//
// settle is called once the value is checked: applied is false when the value was rejected and
// the task is translated instead.
type prefillLookup func(task Task, scope string, entries map[string]string) (value string, ok bool, settle func(applied bool))

func directPrefillLookup(task Task, _ string, entries map[string]string) (string, bool, func(bool)) {
	value, ok := entries[task.EntryKey]
	return value, ok, func(bool) {}
}

func applyPrefilledEntries(
	tasks []Task,
	staged map[string]stagedOutput,
	flatEntries map[string]string,
	byLocale map[string]map[string]string,
	targetPath string,
) (filtered []Task, reused int, warnings []string, err error) {
	return applyPrefilledEntriesWith(tasks, staged, flatEntries, byLocale, targetPath, directPrefillLookup)
}

func applyPrefilledEntriesWith(
	tasks []Task,
	staged map[string]stagedOutput,
	flatEntries map[string]string,
	byLocale map[string]map[string]string,
	targetPath string,
	lookup prefillLookup,
) (filtered []Task, reused int, warnings []string, err error) {
	hasFlat := len(flatEntries) > 0
	hasByLocale := len(byLocale) > 0
	if hasFlat && hasByLocale {
		return nil, 0, nil, fmt.Errorf("prefilled entries: flat and locale-keyed maps are mutually exclusive")
	}
	if !hasFlat && !hasByLocale {
		return tasks, 0, nil, nil
	}
	if hasFlat {
		trimmedTargetPath := strings.TrimSpace(targetPath)
		if trimmedTargetPath == "" {
			return nil, 0, nil, fmt.Errorf("prefilled entries: --prefilled-target-path is required for flat entry maps")
		}
		var rejected int
		filtered, reused, rejected, err = applyFlatPrefilledEntries(tasks, staged, flatEntries, trimmedTargetPath, lookup)
		if err != nil {
			return nil, 0, nil, err
		}
		if reused > 0 {
			warnings = append(warnings, fmt.Sprintf("prefilled_entries_reused target=%s count=%d", trimmedTargetPath, reused))
		}
		if rejected > 0 {
			warnings = append(warnings, fmt.Sprintf("prefilled_entries_rejected target=%s count=%d", trimmedTargetPath, rejected))
		}
		return filtered, reused, warnings, nil
	}
	if strings.TrimSpace(targetPath) != "" {
		return nil, 0, nil, fmt.Errorf("prefilled entries: --prefilled-target-path must not be set for locale-keyed entry maps")
	}
	return applyLocaleKeyedPrefilledEntries(tasks, staged, byLocale, lookup)
}

func applyFlatPrefilledEntries(tasks []Task, staged map[string]stagedOutput, entries map[string]string, targetPath string, lookup prefillLookup) (filtered []Task, reused, rejected int, err error) {
	trimmedTargetPath := filepath.Clean(strings.TrimSpace(targetPath))
	filtered = make([]Task, 0, len(tasks))
	for _, task := range tasks {
		if filepath.Clean(task.TargetPath) != trimmedTargetPath || isImageTask(task) {
			filtered = append(filtered, task)
			continue
		}
		value, ok, settle := lookup(task, "", entries)
		if !ok || strings.TrimSpace(value) == "" {
			filtered = append(filtered, task)
			continue
		}
		accepted, valid := acceptPrefilledEntry(task, value)
		settle(valid)
		if !valid {
			// Translated like any other task, within this session's limit.
			filtered = append(filtered, task)
			rejected++
			continue
		}
		if err := stageTaskOutput(staged, task, accepted, nil); err != nil {
			return nil, 0, 0, fmt.Errorf("stage prefilled output for %s: %w", taskIdentity(task.TargetPath, task.EntryKey), err)
		}
		reused++
	}
	return filtered, reused, rejected, nil
}

func applyLocaleKeyedPrefilledEntries(tasks []Task, staged map[string]stagedOutput, byLocale map[string]map[string]string, lookup prefillLookup) (filtered []Task, reused int, warnings []string, err error) {
	var rejected int
	localeKeys := make([]string, 0, len(byLocale))
	for locale := range byLocale {
		localeKeys = append(localeKeys, locale)
	}
	sort.Strings(localeKeys)

	matchedLocales := map[string]struct{}{}
	filtered = make([]Task, 0, len(tasks))
	for _, task := range tasks {
		entries, ok := byLocale[task.TargetLocale]
		if !ok || isImageTask(task) {
			filtered = append(filtered, task)
			continue
		}
		matchedLocales[task.TargetLocale] = struct{}{}
		value, hasValue, settle := lookup(task, task.TargetLocale, entries)
		if !hasValue || strings.TrimSpace(value) == "" {
			filtered = append(filtered, task)
			continue
		}
		accepted, valid := acceptPrefilledEntry(task, value)
		settle(valid)
		if !valid {
			// Translated like any other task, within this session's limit.
			filtered = append(filtered, task)
			rejected++
			continue
		}
		if err := stageTaskOutput(staged, task, accepted, nil); err != nil {
			return nil, 0, nil, fmt.Errorf("stage prefilled output for %s: %w", taskIdentity(task.TargetPath, task.EntryKey), err)
		}
		reused++
	}

	for _, locale := range localeKeys {
		if _, ok := matchedLocales[locale]; ok {
			continue
		}
		warnings = append(warnings, fmt.Sprintf("prefilled_entries_unknown_locale locale=%s", locale))
	}
	if len(matchedLocales) == 0 && len(byLocale) > 0 {
		return nil, 0, warnings, fmt.Errorf("prefilled entries: locale-keyed map matched no planned locales")
	}
	if reused > 0 {
		warnings = append(warnings, fmt.Sprintf("prefilled_entries_reused_by_locale count=%d locales=%d", reused, len(matchedLocales)))
	}
	if rejected > 0 {
		warnings = append(warnings, fmt.Sprintf("prefilled_entries_rejected_by_locale count=%d", rejected))
	}
	return filtered, reused, warnings, nil
}

func warningsForLegacyPrompts(tasks []Task) []string {
	seenProfiles := map[string]struct{}{}
	for _, task := range tasks {
		if !task.LegacyPrompt {
			continue
		}
		if strings.TrimSpace(task.ProfileName) == "" {
			continue
		}
		seenProfiles[task.ProfileName] = struct{}{}
	}
	if len(seenProfiles) == 0 {
		return nil
	}

	profiles := make([]string, 0, len(seenProfiles))
	for profileName := range seenProfiles {
		profiles = append(profiles, profileName)
	}
	sort.Strings(profiles)

	warnings := make([]string, 0, len(profiles))
	for _, profileName := range profiles {
		warnings = append(warnings, fmt.Sprintf(
			`legacy_prompt profile=%s message="llm.profiles.%s.prompt is deprecated; migrate to system_prompt and user_prompt"`,
			profileName,
			profileName,
		))
	}
	return warnings
}

func initializeLockState(state *lockfile.File) {
	if state.RunCompleted == nil {
		state.RunCompleted = map[string]lockfile.RunCompletion{}
	}
	if state.RunCheckpoint == nil {
		state.RunCheckpoint = map[string]lockfile.RunCheckpoint{}
	}
}

func applyLockFilter(planned []Task, completed map[string]lockfile.RunCompletion, checkpoints map[string]lockfile.RunCheckpoint, activeRunID string, force bool) (Report, []Task, map[string]stagedOutput, bool, error) {
	return applyLockFilterWithReader(planned, completed, checkpoints, activeRunID, force, nil, "")
}

func applyLockFilterWithReader(planned []Task, completed map[string]lockfile.RunCompletion, checkpoints map[string]lockfile.RunCheckpoint, activeRunID string, force bool, readFile func(string) ([]byte, error), projectRoot string) (Report, []Task, map[string]stagedOutput, bool, error) {
	report := Report{PlannedTotal: len(planned)}
	executable := make([]Task, 0, len(planned))
	checkpointStaged := map[string]stagedOutput{}
	lockMigrated := false
	if force {
		report.Executable = append(report.Executable, planned...)
		report.ExecutableTotal = len(planned)
		return report, planned, checkpointStaged, lockMigrated, nil
	}

	for _, task := range planned {
		identity := taskLockIdentity(projectRoot, task.TargetPath, task.TargetLocale, task.EntryKey)
		sourceHash := taskLockSourceHash(task)
		taskHashes := lockTaskHashCandidates(task)
		taskHash := taskHashes[0]
		if cp, matchedIdentity, ok := findCheckpointForTask(checkpoints, task, projectRoot, activeRunID, sourceHash, taskHashes); ok {
			if !lockFingerprintEqual(cp.TaskHash, taskHash) {
				cp.TaskHash = taskHash
				lockMigrated = true
			}
			if matchedIdentity != identity {
				delete(checkpoints, matchedIdentity)
				lockMigrated = true
			}
			checkpoints[identity] = cp
			var stageErr error
			if isImageTask(task) {
				content, err := readImageCheckpointContent(cp.Value, task.TargetPath, readFile)
				if err != nil {
					if isImageCheckpointHash(cp.Value) {
						report.Executable = append(report.Executable, task)
						executable = append(executable, task)
						continue
					}
					return Report{}, nil, nil, false, fmt.Errorf("stage checkpoint output for %s: %w", identity, err)
				}
				stageErr = stageImageOutput(checkpointStaged, task.TargetPath, task.SourcePath, task.SourceLocale, task.TargetLocale, content, nil)
			} else {
				stageErr = stageTaskOutput(checkpointStaged, task, cp.Value, nil)
			}
			if stageErr != nil {
				return Report{}, nil, nil, false, fmt.Errorf("stage checkpoint output for %s: %w", identity, stageErr)
			}
		}
		if completion, matchedIdentity, ok := findCompletionForTask(completed, task, projectRoot, sourceHash, taskHashes); ok {
			if !lockFingerprintEqual(completion.TaskHash, taskHash) {
				completion.TaskHash = taskHash
				lockMigrated = true
			}
			if matchedIdentity != identity {
				delete(completed, matchedIdentity)
				lockMigrated = true
			}
			completed[identity] = completion
			report.SkippedByLock++
			report.Skipped = append(report.Skipped, task)
			continue
		}
		report.Executable = append(report.Executable, task)
		executable = append(executable, task)
	}
	report.ExecutableTotal = len(executable)
	return report, executable, checkpointStaged, lockMigrated, nil
}

func taskLockSourceHash(task Task) string {
	if isImageTask(task) {
		return strings.TrimSpace(task.sourceFingerprint)
	}
	return lockStoredFingerprint(task.SourceText)
}

func findCompletionForTask(
	completed map[string]lockfile.RunCompletion,
	task Task,
	projectRoot string,
	sourceHash string,
	taskHashes []string,
) (lockfile.RunCompletion, string, bool) {
	for _, identity := range taskIdentityCandidates(task, projectRoot) {
		if completion, ok := completed[identity]; ok && completionMatchesTask(completion, sourceHash, taskHashes, task) {
			return completion, identity, true
		}
	}
	return lockfile.RunCompletion{}, "", false
}

func findCheckpointForTask(
	checkpoints map[string]lockfile.RunCheckpoint,
	task Task,
	projectRoot string,
	activeRunID string,
	sourceHash string,
	taskHashes []string,
) (lockfile.RunCheckpoint, string, bool) {
	for _, identity := range taskIdentityCandidates(task, projectRoot) {
		if checkpoint, ok := checkpoints[identity]; ok &&
			checkpointMatchesActiveRun(checkpoint, activeRunID) &&
			checkpointMatchesTask(checkpoint, sourceHash, taskHashes, task) {
			return checkpoint, identity, true
		}
	}
	return lockfile.RunCheckpoint{}, "", false
}

func lockTaskHashCandidates(task Task) []string {
	candidates := []string{lockTaskHash(task)}
	if task.TranslationType != config.TranslationTypeMT && task.TranslationType != config.TranslationTypeCopy {
		// Type-less legacy hashes represent LLM state; MT and copy tasks must match
		// a hash that explicitly includes translation_type.
		candidates = append(candidates, legacyPreTranslationTypeLockTaskHash(task))
		if isMarkdownEntryKey(task.EntryKey) {
			candidates = append(candidates, legacyMarkdownContextSensitiveLockTaskHashCandidates(task)...)
		} else {
			candidates = append(candidates, legacyDefaultLockTaskHash(task))
		}
	}

	seen := map[string]struct{}{}
	out := make([]string, 0, len(candidates))
	for _, candidate := range candidates {
		if strings.TrimSpace(candidate) == "" {
			continue
		}
		if _, ok := seen[candidate]; ok {
			continue
		}
		seen[candidate] = struct{}{}
		out = append(out, candidate)
	}
	return out
}

func ensureActiveRunID(state *lockfile.File) string {
	return state.ActiveRunID
}

func checkpointMatchesActiveRun(cp lockfile.RunCheckpoint, activeRunID string) bool {
	return activeRunID != "" && cp.RunID == activeRunID
}

func completionMatchesTask(completion lockfile.RunCompletion, sourceHash string, taskHashes []string, task Task) bool {
	if strings.TrimSpace(completion.TaskHash) != "" {
		return lockFingerprintEqualAny(completion.TaskHash, taskHashes)
	}
	if task.TranslationType == config.TranslationTypeMT || task.TranslationType == config.TranslationTypeCopy {
		// Source-only legacy rows are LLM-era state. MT and copy must match an
		// explicit task hash so switching type cannot reuse stale output.
		return false
	}
	return lockFingerprintEqual(completion.SourceHash, sourceHash)
}

func checkpointMatchesTask(checkpoint lockfile.RunCheckpoint, sourceHash string, taskHashes []string, task Task) bool {
	if strings.TrimSpace(checkpoint.TaskHash) != "" {
		return lockFingerprintEqualAny(checkpoint.TaskHash, taskHashes)
	}
	if task.TranslationType == config.TranslationTypeMT || task.TranslationType == config.TranslationTypeCopy {
		return false
	}
	return lockFingerprintEqual(checkpoint.SourceHash, sourceHash)
}

func lockFingerprintEqualAny(stored string, computed []string) bool {
	for _, candidate := range computed {
		if lockFingerprintEqual(stored, candidate) {
			return true
		}
	}
	return false
}

func nextRunID(now time.Time) string {
	return "run_" + strconv.FormatInt(now.UnixNano(), 10)
}

func assignContextKeys(tasks []Task, scope string) {
	for i := range tasks {
		tasks[i].ContextKey = contextMemoryKey(tasks[i], scope)
	}
}

func (s *Service) persistStagedLockEntries(lockState *lockfile.File, tasks []Task, staged map[string]stagedOutput) int {
	if lockState == nil || len(tasks) == 0 || len(staged) == 0 {
		return 0
	}
	if lockState.RunCompleted == nil {
		lockState.RunCompleted = map[string]lockfile.RunCompletion{}
	}

	persisted := 0
	for _, task := range tasks {
		if isImageTask(task) {
			continue
		}
		identity := taskLockIdentity(s.projectRoot, task.TargetPath, task.TargetLocale, task.EntryKey)
		if _, exists := lockState.RunCompleted[identity]; exists {
			continue
		}
		output, ok := staged[stagedOutputKey(task.TargetPath, task.TargetLocale)]
		if !ok {
			output, ok = staged[task.TargetPath]
		}
		if !ok {
			continue
		}
		if _, exists := output.entries[task.EntryKey]; !exists {
			continue
		}
		lockState.RunCompleted[identity] = lockfile.RunCompletion{
			SourceHash: taskLockSourceHash(task),
			TaskHash:   lockTaskHash(task),
		}
		persisted++
	}
	return persisted
}

func (s *Service) clearRunCheckpoints(lockPath string, state *lockfile.File) error {
	if len(state.RunCheckpoint) == 0 && state.ActiveRunID == "" {
		return nil
	}
	state.RunCheckpoint = map[string]lockfile.RunCheckpoint{}
	state.ActiveRunID = ""
	if err := s.saveLock(lockPath, *state); err != nil {
		return fmt.Errorf("clear run checkpoints: %w", err)
	}
	return nil
}

func (s *Service) collectPruneTargets(in Input, planned []Task, report *Report, emitter *eventEmitter) (map[string]map[string]struct{}, map[string]stagedOutput, error) {
	pruneTargets := map[string]map[string]struct{}{}
	pruneMetadata := map[string]stagedOutput{}
	if !in.Prune {
		return pruneTargets, pruneMetadata, nil
	}

	// A target written through import filters keeps the values its filters leave out (context
	// and limit fields), which prune would read as stale keys and delete.
	for _, task := range planned {
		if task.ImportSettings != "" {
			return nil, nil, fmt.Errorf("prune: %s is read through import_settings; run without --prune", task.SourcePath)
		}
	}

	emitter.emit(Event{Kind: EventPhase, Phase: PhaseScanningPrune})
	var err error
	pruneMetadata, err = buildPlannedTargetMetadata(planned)
	if err != nil {
		return nil, nil, err
	}
	pruneTargets = buildPlannedTargetKeySet(planned)
	candidates, err := s.planPruneCandidates(pruneTargets)
	if err != nil {
		return nil, nil, err
	}
	report.PruneCandidates = candidates
	if err := validatePruneLimit(in, len(report.PruneCandidates)); err != nil {
		return nil, nil, err
	}
	return pruneTargets, pruneMetadata, nil
}

func remainingPruneTargets(pruneTargets map[string]map[string]struct{}, pruneMetadata map[string]stagedOutput, flushedTargets map[string]struct{}) (map[string]map[string]struct{}, map[string]stagedOutput) {
	remaining := map[string]map[string]struct{}{}
	remainingMetadata := map[string]stagedOutput{}
	for path, keep := range pruneTargets {
		if _, alreadyFlushed := flushedTargets[path]; alreadyFlushed {
			continue
		}
		remaining[path] = keep
		if metadata, ok := pruneMetadata[path]; ok {
			remainingMetadata[path] = metadata
		}
	}
	return remaining, remainingMetadata
}

// applyMaxTranslationsLimit keeps the first max tasks in plan order and reports
// how many executable tasks were deferred for a later session. max <= 0 means unlimited.
//
// SRX sibling spans that share a target path and original file key are kept atomic:
// the limit never cuts between them, otherwise flush would join a partial span set
// and historically fell back to source text for the missing siblings.
func applyMaxTranslationsLimit(executable []Task, max int) (limited []Task, deferred int) {
	if max <= 0 || len(executable) <= max {
		return executable, 0
	}
	cut := 0
	for cut < len(executable) {
		groupEnd := nextSRXSiblingGroupEnd(executable, cut)
		if cut > 0 && groupEnd > max {
			break
		}
		cut = groupEnd
		if cut >= max {
			break
		}
	}
	if cut == 0 {
		cut = nextSRXSiblingGroupEnd(executable, 0)
	}
	return executable[:cut], len(executable) - cut
}

func nextSRXSiblingGroupEnd(executable []Task, start int) int {
	if start < 0 || start >= len(executable) {
		return start
	}
	end := start + 1
	fileKey, _, ok := srx.SplitSpanKey(executable[start].EntryKey)
	if !ok {
		return end
	}
	targetPath := executable[start].TargetPath
	for end < len(executable) {
		nextKey, _, isSpan := srx.SplitSpanKey(executable[end].EntryKey)
		if !isSpan || nextKey != fileKey || executable[end].TargetPath != targetPath {
			break
		}
		end++
	}
	return end
}

func completedEvent(report Report) Event {
	usage := NormalizeTokenUsage(report.TokenUsage)
	return eventWithMTUsage(eventWithTokenUsage(Event{
		Kind:            EventCompleted,
		PlannedTotal:    report.PlannedTotal,
		SkippedByLock:   report.SkippedByLock,
		ExecutableTotal: report.ExecutableTotal,
		DeferredByLimit: report.DeferredByLimit,
		Succeeded:       report.Succeeded,
		Failed:          report.Failed,
		PersistedToLock: report.PersistedToLock,
		PruneCandidates: len(report.PruneCandidates),
		PruneApplied:    report.PruneApplied,
	}, usage), report.MTUsage)
}

func eventWithTokenUsage(event Event, usage TokenUsage) Event {
	usage = NormalizeTokenUsage(usage)
	event.PromptTokens = usage.PromptTokens
	event.CompletionTokens = usage.CompletionTokens
	event.TotalTokens = usage.TotalTokens
	event.InputTokens = usage.InputTokens
	event.OutputTokens = usage.OutputTokens
	event.CachedInputTokens = usage.CachedInputTokens
	event.CacheWriteInputTokens = usage.CacheWriteInputTokens
	event.ReasoningTokens = usage.ReasoningTokens
	event.TextInputTokens = usage.TextInputTokens
	event.ImageInputTokens = usage.ImageInputTokens
	event.AudioInputTokens = usage.AudioInputTokens
	event.TextOutputTokens = usage.TextOutputTokens
	event.ImageOutputTokens = usage.ImageOutputTokens
	event.AudioOutputTokens = usage.AudioOutputTokens
	event.ToolInputTokens = usage.ToolInputTokens
	event.AcceptedPredictionTokens = usage.AcceptedPredictionTokens
	event.RejectedPredictionTokens = usage.RejectedPredictionTokens
	return event
}

func eventWithMTUsage(event Event, usage MTUsage) Event {
	event.SourceChars = usage.SourceChars
	event.TranslatedChars = usage.TranslatedChars
	event.RequestCount = usage.RequestCount
	event.DurationMillis = usage.DurationMillis
	return event
}
