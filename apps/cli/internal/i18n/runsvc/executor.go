package runsvc

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"strings"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/lockfile"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	"github.com/hyperlocalise/hyperlocalise/internal/mt"
	config "github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
	"go.opentelemetry.io/otel/attribute"
)

// Each save rewrites the whole lockfile, so saving every few completions makes big runs
// quadratic. The interval bounds how much finished work an interrupted run can lose; the batch
// size only caps it when completions arrive faster than that.
const (
	lockPersistBatchSize     = 256
	lockPersistFlushInterval = 250 * time.Millisecond
)

// maxBatchSavesPerRun bounds the saves the batch size causes: a run of n completions saves at
// most this many times for size, instead of n/lockPersistBatchSize times, so the bytes it
// writes grow linearly with n. The flush interval still bounds what an interruption loses.
const maxBatchSavesPerRun = 32

// lockPersistBatchSizeFor is the batch size for a run of total tasks.
func lockPersistBatchSizeFor(configured, total int) int {
	return max(configured, (total+maxBatchSavesPerRun-1)/maxBatchSavesPerRun)
}

// A finished target's file is written only after the lockfile holds its completions. Saving
// once per target rewrote the whole lockfile for every file, so a run with thousands of small
// files was quadratic. Finished targets now queue: completions already waiting join the queue,
// and saves for targets are spaced at least minTargetSaveGap apart. The cap and the flush
// interval bound how long a finished target waits for its write.
const maxQueuedTargetFlushes = 64

func minTargetSaveGap(flushInterval time.Duration) time.Duration {
	return flushInterval / 4
}

// minTargetFlushConcurrency keeps a few target writes going even with one worker, so one slow
// file (or a markdown parity retry) does not hold up every other finished target.
const minTargetFlushConcurrency = 4

type executionReport struct {
	Succeeded       int
	Failed          int
	PersistedToLock int
	TokenUsage
	LocaleUsage map[string]TokenUsage
	MTUsage
	LocaleMTUsage               map[string]MTUsage
	MTUsageByProfile            map[string]MTProfileUsage
	Batches                     []BatchUsage
	Failures                    []Failure
	ContextMemoryGenerated      int
	ContextMemoryFallbackGroups int
	Warnings                    []string
}

type taskCompletion struct {
	identity     string
	entryKey     string
	value        string
	sourceHash   string
	taskHash     string
	targetPath   string
	sourcePath   string
	targetLocale string
}

type stagedOutput struct {
	entries      map[string]string
	sourcePath   string
	sourceLocale string
	targetLocale string
	srxSpec      string
	parserMode   string
	// importSettings is the mapping's import filter file the source was read through.
	importSettings string
	binary         []byte
	binaryOutput   bool
	// replaceCatalog writes the staged key set as the whole catalog, dropping
	// destination-only keys instead of merging them.
	replaceCatalog bool
}

type executorState struct {
	total                  int
	staged                 map[string]stagedOutput
	sharedStaged           sharedStagedIndex
	flushedTargets         map[string]struct{}
	failedTargets          map[string]struct{}
	idsByTarget            map[string][]string
	pendingByTarget        map[string]int
	sourceByTarget         map[string]string
	sourceLocaleByTarget   map[string]string
	localeByTarget         map[string]string
	pruneTargets           map[string]map[string]struct{}
	contextPlan            contextMemoryPlan
	contextSlots           map[string]*contextMemorySlot
	report                 executionReport
	omitPerEntryBatches    bool
	keepCompletedOnFailure bool

	runCtx      context.Context
	parityRetry *markdownParityRetryInput

	// Shared concurrency budget for LLM and MT translation work.
	translateSem chan struct{}
	// Bounds target files the lock writer writes in the background.
	flushSem chan struct{}

	stageMu   sync.Mutex
	pendingMu sync.Mutex
	reportMu  sync.Mutex
	contextMu sync.Mutex
}

// A nil semaphore disables gating for callers outside executePool.
func acquireTranslateSem(ctx context.Context, sem chan struct{}) error {
	if sem == nil {
		return nil
	}
	select {
	case sem <- struct{}{}:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func releaseTranslateSem(sem chan struct{}) {
	if sem == nil {
		return
	}
	<-sem
}

type contextMemorySlot struct {
	done   chan struct{}
	memory string
}

func newExecutorState(tasks []Task, projectRoot string, initialStaged map[string]stagedOutput, pruneTargets map[string]map[string]struct{}, contextPlan contextMemoryPlan, omitPerEntryBatches bool) (*executorState, error) {
	staged := map[string]stagedOutput{}
	for targetPath, output := range initialStaged {
		entries := map[string]string{}
		maps.Copy(entries, output.entries)
		binary := append([]byte(nil), output.binary...)
		staged[targetPath] = stagedOutput{
			entries:        entries,
			sourcePath:     output.sourcePath,
			sourceLocale:   output.sourceLocale,
			targetLocale:   output.targetLocale,
			srxSpec:        output.srxSpec,
			parserMode:     output.parserMode,
			importSettings: output.importSettings,
			binary:         binary,
			binaryOutput:   output.binaryOutput,
		}
	}

	state := &executorState{
		total:                len(tasks),
		staged:               staged,
		sharedStaged:         buildSharedStagedIndex(staged, tasks),
		flushedTargets:       map[string]struct{}{},
		failedTargets:        map[string]struct{}{},
		idsByTarget:          map[string][]string{},
		pendingByTarget:      map[string]int{},
		sourceByTarget:       map[string]string{},
		sourceLocaleByTarget: map[string]string{},
		localeByTarget:       map[string]string{},
		pruneTargets:         pruneTargets,
		contextPlan:          contextPlan,
		contextSlots:         map[string]*contextMemorySlot{},
		report: executionReport{
			LocaleUsage:      map[string]TokenUsage{},
			LocaleMTUsage:    map[string]MTUsage{},
			MTUsageByProfile: map[string]MTProfileUsage{},
		},
		omitPerEntryBatches: omitPerEntryBatches,
	}
	for _, task := range tasks {
		state.pendingByTarget[task.TargetPath]++
		state.idsByTarget[task.TargetPath] = append(state.idsByTarget[task.TargetPath], taskLockIdentity(projectRoot, task.TargetPath, task.TargetLocale, task.EntryKey))
		existing := state.sourceByTarget[task.TargetPath]
		if existing != "" && existing != task.SourcePath {
			return nil, fmt.Errorf("output staging conflict: %s has conflicting source paths", task.TargetPath)
		}
		state.sourceByTarget[task.TargetPath] = task.SourcePath
		existingSourceLocale := state.sourceLocaleByTarget[task.TargetPath]
		if existingSourceLocale != "" && existingSourceLocale != task.SourceLocale {
			return nil, fmt.Errorf("output staging conflict: %s has conflicting source locales", task.TargetPath)
		}
		state.sourceLocaleByTarget[task.TargetPath] = task.SourceLocale
		localeKey := stagedOutputKey(task.TargetPath, task.TargetLocale)
		existingLocale := state.localeByTarget[localeKey]
		if existingLocale != "" && existingLocale != task.TargetLocale {
			return nil, fmt.Errorf("output staging conflict: %s has conflicting target locales", task.TargetPath)
		}
		state.localeByTarget[localeKey] = task.TargetLocale
		if state.localeByTarget[task.TargetPath] == "" {
			state.localeByTarget[task.TargetPath] = task.TargetLocale
		}
	}
	return state, nil
}

func (s *Service) executePool(ctx context.Context, llmTasks []Task, mtTasks []Task, initialStaged map[string]stagedOutput, lockPath string, lockState *lockfile.File, workers int, activeRunID string, pruneTargets map[string]map[string]struct{}, contextPlan contextMemoryPlan, mtEngines *mtEngineFactory, emitter *eventEmitter, omitPerEntryBatches bool, parityRetry *markdownParityRetryInput, keepCompletedOnFailure bool) (map[string]stagedOutput, map[string]struct{}, executionReport, error) {
	scheduledTasks := llmTasks
	if contextPlan.Enabled {
		scheduledTasks = interleaveTasksByContextKey(llmTasks)
	}

	// Executor state needs per-target accounting for both LLM and MT tasks.
	combined := make([]Task, 0, len(scheduledTasks)+len(mtTasks))
	combined = append(combined, scheduledTasks...)
	combined = append(combined, mtTasks...)
	state, err := newExecutorState(combined, s.projectRoot, initialStaged, pruneTargets, contextPlan, omitPerEntryBatches)
	if err != nil {
		return nil, nil, executionReport{}, err
	}
	state.runCtx = ctx
	state.parityRetry = parityRetry
	state.keepCompletedOnFailure = keepCompletedOnFailure

	if contextPlan.Enabled {
		if err := s.precomputeContextMemory(ctx, state, emitter, workers); err != nil {
			return nil, nil, state.report, err
		}
	}

	workerCount := workers
	if workerCount == 0 {
		workerCount = s.numCPU()
	}
	if workerCount < 1 {
		workerCount = 1
	}
	state.translateSem = make(chan struct{}, workerCount)
	state.flushSem = make(chan struct{}, max(workerCount, minTargetFlushConcurrency))
	if parityRetry != nil {
		// Markdown parity retries translate again, so they share the translation budget.
		parityRetry.translateSem = state.translateSem
	}

	jobs := make(chan Task)
	completions := make(chan taskCompletion)
	targetFailures := make(chan string)
	fatalLockErr := make(chan error, 1)

	ctx, cancel := context.WithCancel(ctx)
	defer cancel()

	lockWriterDone := make(chan struct{})
	go s.runLockWriter(ctx, completions, targetFailures, lockWriterDone, lockState, lockPath, activeRunID, fatalLockErr, cancel, state, emitter)

	var wg sync.WaitGroup
	for range workerCount {
		wg.Add(1)
		go s.runWorker(ctx, jobs, completions, targetFailures, state, emitter, &wg, cancel)
	}

	if len(mtTasks) > 0 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			mtCtx, mtSpan := startRunSpan(ctx, "run.execute_pool.mt")
			mtSpan.SetAttributes(
				attribute.String("translation.type", config.TranslationTypeMT),
				attribute.StringSlice("mt.provider", distinctMTTaskProviders(mtTasks)),
			)
			s.runMTTasks(mtCtx, mtTasks, mtBatchSize, mtEngines, completions, targetFailures, state, emitter)
			endRunSpan(mtSpan, nil, "")
		}()
	}

	go s.feedJobs(ctx, jobs, scheduledTasks)

	wg.Wait()
	close(completions)
	close(targetFailures)
	<-lockWriterDone

	select {
	case err := <-fatalLockErr:
		return nil, nil, state.report, err
	default:
	}

	return state.staged, state.flushedTargets, state.report, nil
}

func (s *Service) precomputeContextMemory(ctx context.Context, state *executorState, emitter *eventEmitter, workers int) error {
	if !state.contextPlan.Enabled || len(state.contextPlan.Groups) == 0 {
		return nil
	}

	workerCount := workers
	if workerCount == 0 {
		workerCount = s.numCPU()
	}
	if workerCount < 1 {
		workerCount = 1
	}
	if workerCount > len(state.contextPlan.Groups) {
		workerCount = len(state.contextPlan.Groups)
	}

	jobs := make(chan string)
	var wg sync.WaitGroup
	for range workerCount {
		wg.Go(func() {
			for {
				select {
				case <-ctx.Done():
					return
				case key, ok := <-jobs:
					if !ok {
						return
					}
					_ = s.resolveTaskContextMemory(ctx, Task{ContextKey: key}, state, emitter)
				}
			}
		})
	}

	for key := range state.contextPlan.Groups {
		select {
		case <-ctx.Done():
			close(jobs)
			wg.Wait()
			return ctx.Err()
		case jobs <- key:
		}
	}
	close(jobs)
	wg.Wait()
	if err := ctx.Err(); err != nil {
		return err
	}
	return nil
}

func (s *Service) runLockWriter(ctx context.Context, completions <-chan taskCompletion, targetFailures <-chan string, done chan<- struct{}, lockState *lockfile.File, lockPath string, activeRunID string, fatalLockErr chan<- error, cancel context.CancelFunc, state *executorState, emitter *eventEmitter) {
	defer close(done)
	flushInterval := s.lockPersistFlushInterval
	if flushInterval <= 0 {
		flushInterval = lockPersistFlushInterval
	}
	batchSize := s.lockPersistBatchSize
	if batchSize <= 0 {
		batchSize = lockPersistBatchSize
	}
	batchSize = lockPersistBatchSizeFor(batchSize, state.total)
	targetSaveGap := minTargetSaveGap(flushInterval)

	ticker := time.NewTicker(flushInterval)
	defer ticker.Stop()

	dirty := false
	pendingPersisted := map[string]struct{}{}
	var lastSave time.Time

	flushPending := func(errPrefix string, removedPersisted int) error {
		if !dirty {
			return nil
		}
		if err := s.saveLock(lockPath, *lockState); err != nil {
			return fmt.Errorf("%s: %w", errPrefix, err)
		}
		lastSave = time.Now()
		addedPersisted := len(pendingPersisted)
		pendingPersisted = map[string]struct{}{}
		dirty = false

		if addedPersisted == 0 && removedPersisted == 0 {
			return nil
		}

		state.reportMu.Lock()
		state.report.PersistedToLock += addedPersisted
		state.report.PersistedToLock -= removedPersisted
		if state.report.PersistedToLock < 0 {
			state.report.PersistedToLock = 0
		}
		persisted := state.report.PersistedToLock
		succeeded := state.report.Succeeded
		failed := state.report.Failed
		state.reportMu.Unlock()
		emitter.emit(Event{Kind: EventPersisted, PersistedToLock: persisted, Succeeded: succeeded, Failed: failed})
		return nil
	}

	reportFatal := func(err error) {
		select {
		case fatalLockErr <- err:
		default:
		}
	}

	// Target files are written off this goroutine, so a slow write or a markdown parity retry
	// does not hold up every worker waiting to hand over a completion.
	flushResults := make(chan targetFlushResult)
	inFlight := 0
	startFlush := func(flush targetFlush) {
		inFlight++
		go func() {
			state.flushSem <- struct{}{}
			err := s.writeTargetFlush(flush, state)
			<-state.flushSem
			flushResults <- targetFlushResult{targetPath: flush.targetPath, err: err}
		}()
	}
	// handleFlushResult rolls the lock back for a target whose file could not be written.
	handleFlushResult := func(result targetFlushResult) error {
		inFlight--
		if result.err == nil {
			return nil
		}
		recordTaskFailure(&state.report, &state.reportMu, state.total, Task{TargetPath: result.targetPath}, result.err, emitter)
		removedPersisted, changed := s.rollbackLockForTarget(lockState, result.targetPath, pendingPersisted, state)
		if !changed {
			return nil
		}
		dirty = true
		return flushPending(fmt.Sprintf("persist lock rollback for %q", result.targetPath), removedPersisted)
	}
	// waitForFlushes lets background writes finish before returning, so none outlive the pool.
	waitForFlushes := func() {
		for inFlight > 0 {
			if err := handleFlushResult(<-flushResults); err != nil {
				reportFatal(err)
			}
		}
	}

	// queuedFlushes are finished targets whose completions are not saved yet. startQueued saves
	// the lockfile once for all of them, then starts their writes.
	var queuedFlushes []targetFlush
	var queuedSince time.Time
	startQueued := func() error {
		if len(queuedFlushes) == 0 {
			return nil
		}
		if err := flushPending("persist lock state", 0); err != nil {
			return err
		}
		for _, flush := range queuedFlushes {
			startFlush(flush)
		}
		queuedFlushes = queuedFlushes[:0]
		return nil
	}

	// handleCompletion records one finished task. An error is fatal to the run.
	handleCompletion := func(completion taskCompletion) error {
		if isTargetFailed(completion.targetPath, &state.pendingMu, state.failedTargets) && !state.keepCompletedOnFailure {
			if err := s.flushIfTargetCompleted(completion.targetPath, completion.sourcePath, state); err != nil {
				recordTaskFailure(&state.report, &state.reportMu, state.total, Task{TargetPath: completion.targetPath}, err, emitter)
			}
			return nil
		}
		lockState.RunCompleted[completion.identity] = lockfile.RunCompletion{
			SourceHash: completion.sourceHash,
			TaskHash:   completion.taskHash,
		}
		lockState.RunCheckpoint[completion.identity] = lockfile.RunCheckpoint{
			RunID:        activeRunID,
			TargetPath:   completion.targetPath,
			SourcePath:   completion.sourcePath,
			TargetLocale: completion.targetLocale,
			EntryKey:     completion.entryKey,
			Value:        completion.value,
			SourceHash:   completion.sourceHash,
			TaskHash:     completion.taskHash,
			UpdatedAt:    s.now(),
		}
		pendingPersisted[completion.identity] = struct{}{}
		dirty = true
		if len(pendingPersisted) >= batchSize {
			if err := flushPending("persist lock state", 0); err != nil {
				return err
			}
		}
		if flush, ok := claimTargetFlush(completion.targetPath, completion.sourcePath, state); ok {
			if len(queuedFlushes) == 0 {
				queuedSince = time.Now()
			}
			queuedFlushes = append(queuedFlushes, flush)
		}
		return nil
	}

	failFatal := func(err error) {
		reportFatal(err)
		cancel()
		waitForFlushes()
	}

	// gapTimer wakes the loop when queued targets have waited out the save gap.
	gapTimer := time.NewTimer(time.Hour)
	gapTimer.Stop()
	defer gapTimer.Stop()
	var gapC <-chan time.Time

	completionCh := completions
	failureCh := targetFailures
	ctxDone := ctx.Done()
	for {
		if len(queuedFlushes) > 0 {
			// Targets finishing together share one save. Keep queueing while more work is coming,
			// up to the cap and the flush interval.
			canWait := completionCh != nil && len(queuedFlushes) < maxQueuedTargetFlushes && time.Since(queuedSince) < flushInterval
			if canWait {
				select {
				case completion, ok := <-completionCh:
					if !ok {
						completionCh = nil
						continue
					}
					if err := handleCompletion(completion); err != nil {
						failFatal(err)
						return
					}
					continue
				default:
				}
			}
			// Nothing to save means the queue's completions are already on disk: start at once.
			if wait := targetSaveGap - time.Since(lastSave); canWait && dirty && wait > 0 {
				if gapC == nil {
					gapTimer.Reset(wait)
					gapC = gapTimer.C
				}
			} else {
				if gapC != nil {
					gapTimer.Stop()
					gapC = nil
				}
				if err := startQueued(); err != nil {
					failFatal(err)
					return
				}
			}
		}
		if completionCh == nil && failureCh == nil && inFlight == 0 {
			if err := flushPending("persist lock state", 0); err != nil {
				reportFatal(err)
			}
			return
		}
		select {
		case <-gapC:
			gapC = nil
		case <-ctxDone:
			// Stop taking new work; senders give up on the cancelled context. Writes already
			// started still finish and report back below.
			ctxDone = nil
			completionCh = nil
			failureCh = nil
		case result := <-flushResults:
			if err := handleFlushResult(result); err != nil {
				reportFatal(err)
				cancel()
				waitForFlushes()
				return
			}
		case <-ticker.C:
			if err := flushPending("persist lock state", 0); err != nil {
				reportFatal(err)
				cancel()
				waitForFlushes()
				return
			}
		case completion, ok := <-completionCh:
			if !ok {
				completionCh = nil
				continue
			}
			if err := handleCompletion(completion); err != nil {
				failFatal(err)
				return
			}
		case targetPath, ok := <-failureCh:
			if !ok {
				failureCh = nil
				continue
			}
			if state.keepCompletedOnFailure {
				continue
			}
			removedPersisted, changed := s.rollbackLockForTarget(lockState, targetPath, pendingPersisted, state)
			if !changed {
				continue
			}
			dirty = true
			if err := flushPending(fmt.Sprintf("persist lock rollback for %q", targetPath), removedPersisted); err != nil {
				reportFatal(err)
				cancel()
				waitForFlushes()
				return
			}
		}
	}
}

func (s *Service) runWorker(ctx context.Context, jobs <-chan Task, completions chan<- taskCompletion, targetFailures chan<- string, state *executorState, emitter *eventEmitter, wg *sync.WaitGroup, _ context.CancelFunc) {
	defer wg.Done()
	for {
		select {
		case <-ctx.Done():
			return
		case task, ok := <-jobs:
			if !ok {
				return
			}
			if s.processTask(ctx, task, completions, targetFailures, state, emitter) {
				continue
			}
			if err := s.flushIfTargetCompleted(task.TargetPath, task.SourcePath, state); err != nil {
				recordTaskFailure(&state.report, &state.reportMu, state.total, task, err, emitter)
				continue
			}
		}
	}
}

// targetFlush is a finished target whose output is ready to write.
type targetFlush struct {
	targetPath           string
	expectedSourcePath   string
	expectedSourceLocale string
	expectedTargetLocale string
}

type targetFlushResult struct {
	targetPath string
	err        error
}

func (s *Service) flushIfTargetCompleted(targetPath, sourcePath string, state *executorState) error {
	flush, ok := claimTargetFlush(targetPath, sourcePath, state)
	if !ok {
		return nil
	}
	return s.writeTargetFlush(flush, state)
}

// claimTargetFlush counts one task of targetPath as finished. It returns the flush to run when
// that was the target's last pending task.
func claimTargetFlush(targetPath, sourcePath string, state *executorState) (targetFlush, bool) {
	shouldFlush := false
	expectedSourcePath := sourcePath
	expectedSourceLocale := ""
	expectedTargetLocale := ""
	state.pendingMu.Lock()
	remaining := state.pendingByTarget[targetPath]
	if remaining > 0 {
		remaining--
		state.pendingByTarget[targetPath] = remaining
	}
	if remaining == 0 {
		if _, done := state.flushedTargets[targetPath]; !done {
			shouldFlush = true
			if knownSourcePath := state.sourceByTarget[targetPath]; knownSourcePath != "" {
				expectedSourcePath = knownSourcePath
			}
			expectedSourceLocale = state.sourceLocaleByTarget[targetPath]
			expectedTargetLocale = state.localeByTarget[targetPath]
		}
	}
	state.pendingMu.Unlock()
	if !shouldFlush {
		return targetFlush{}, false
	}
	return targetFlush{
		targetPath:           targetPath,
		expectedSourcePath:   expectedSourcePath,
		expectedSourceLocale: expectedSourceLocale,
		expectedTargetLocale: expectedTargetLocale,
	}, true
}

func (s *Service) writeTargetFlush(flush targetFlush, state *executorState) error {
	targetPath := flush.targetPath
	expectedSourcePath := flush.expectedSourcePath
	expectedSourceLocale := flush.expectedSourceLocale
	expectedTargetLocale := flush.expectedTargetLocale
	// Failed keys still decrement pending so the target can finish. The file
	// write waits for finalize when any sibling failed, which avoids rewriting
	// an empty catalog after a validation-only failure.
	if isTargetFailed(targetPath, &state.pendingMu, state.failedTargets) {
		return nil
	}

	state.stageMu.Lock()
	outputs := snapshotStagedOutputsForPath(state.staged, state.sharedStaged, targetPath)
	state.stageMu.Unlock()

	if len(outputs) == 0 {
		outputs = []stagedOutput{{entries: map[string]string{}, sourcePath: expectedSourcePath, sourceLocale: expectedSourceLocale, targetLocale: expectedTargetLocale}}
	}
	for i := range outputs {
		if outputs[i].sourcePath == "" {
			outputs[i].sourcePath = expectedSourcePath
		}
		if outputs[i].sourceLocale == "" {
			outputs[i].sourceLocale = expectedSourceLocale
		}
		if outputs[i].targetLocale == "" {
			outputs[i].targetLocale = expectedTargetLocale
		}
	}

	ctx := state.runCtx
	if ctx == nil {
		ctx = context.Background()
	}
	var warnings []string
	for _, output := range outputs {
		targetWarnings, err := s.flushOutputForTargetWithMarkdownParityRetry(ctx, state.parityRetry, targetPath, output, state.pruneTargets[targetPath])
		if err != nil {
			state.stageMu.Lock()
			deleteStagedOutputsForPath(state.staged, state.sharedStaged, targetPath)
			state.stageMu.Unlock()
			return err
		}
		warnings = append(warnings, targetWarnings...)
	}

	state.stageMu.Lock()
	deleteStagedOutputsForPath(state.staged, state.sharedStaged, targetPath)
	state.stageMu.Unlock()

	state.pendingMu.Lock()
	state.flushedTargets[targetPath] = struct{}{}
	state.pendingMu.Unlock()

	if len(warnings) > 0 {
		state.reportMu.Lock()
		state.report.Warnings = append(state.report.Warnings, warnings...)
		state.reportMu.Unlock()
	}
	return nil
}

func (s *Service) processTask(ctx context.Context, task Task, completions chan<- taskCompletion, targetFailures chan<- string, state *executorState, emitter *eventEmitter) bool {
	state.reportMu.Lock()
	startedSucceeded := state.report.Succeeded
	startedFailed := state.report.Failed
	state.reportMu.Unlock()
	emitter.emit(Event{
		Kind:            EventTaskStart,
		TargetPath:      task.TargetPath,
		EntryKey:        task.EntryKey,
		TranslationType: task.TranslationType,
		Succeeded:       startedSucceeded,
		Failed:          startedFailed,
		ExecutableTotal: state.total,
	})

	usage := translator.Usage{}
	if state.contextPlan.Enabled {
		task.ContextMemory = s.resolveTaskContextMemory(ctx, task, state, emitter)
	}
	taskHash := lockTaskHash(task)
	sourceHash := taskLockSourceHash(task)
	var outputValue string
	if isImageTask(task) {
		sourceImage := task.sourceImage
		if len(sourceImage) == 0 {
			recordTaskFailure(&state.report, &state.reportMu, state.total, task, fmt.Errorf("read source image %q: empty image content", task.SourcePath), emitter)
			markTargetFailed(task.TargetPath, &state.pendingMu, state.failedTargets, targetFailures, ctx)
			return false
		}
		if err := acquireTranslateSem(ctx, state.translateSem); err != nil {
			recordTaskFailure(&state.report, &state.reportMu, state.total, task, err, emitter)
			markTargetFailed(task.TargetPath, &state.pendingMu, state.failedTargets, targetFailures, ctx)
			return false
		}
		edited, err := s.editImage(translator.WithUsageCollector(ctx, &usage), buildImageEditRequest(task, sourceImage))
		releaseTranslateSem(state.translateSem)
		if err != nil {
			recordTaskFailure(&state.report, &state.reportMu, state.total, task, err, emitter)
			markTargetFailed(task.TargetPath, &state.pendingMu, state.failedTargets, targetFailures, ctx)
			return false
		}
		if err := stageImageOutput(state.staged, task.TargetPath, task.SourcePath, task.SourceLocale, task.TargetLocale, edited, &state.stageMu); err != nil {
			recordTaskFailure(&state.report, &state.reportMu, state.total, task, err, emitter)
			markTargetFailed(task.TargetPath, &state.pendingMu, state.failedTargets, targetFailures, ctx)
			return false
		}
		outputValue = encodeImageCheckpoint(edited)
	} else {
		if err := acquireTranslateSem(ctx, state.translateSem); err != nil {
			recordTaskFailure(&state.report, &state.reportMu, state.total, task, err, emitter)
			markTargetFailed(task.TargetPath, &state.pendingMu, state.failedTargets, targetFailures, ctx)
			return false
		}
		translated, err := s.translateWithRetry(translator.WithUsageCollector(ctx, &usage), task)
		releaseTranslateSem(state.translateSem)
		if err != nil {
			recordTaskFailure(&state.report, &state.reportMu, state.total, task, err, emitter)
			markTargetFailed(task.TargetPath, &state.pendingMu, state.failedTargets, targetFailures, ctx)
			return false
		}
		if err := stageTaskOutput(state.staged, task, translated, &state.stageMu); err != nil {
			recordTaskFailure(&state.report, &state.reportMu, state.total, task, err, emitter)
			markTargetFailed(task.TargetPath, &state.pendingMu, state.failedTargets, targetFailures, ctx)
			return false
		}
		outputValue = translated
	}

	select {
	case completions <- taskCompletion{identity: taskLockIdentity(s.projectRoot, task.TargetPath, task.TargetLocale, task.EntryKey), entryKey: task.EntryKey, value: outputValue, sourceHash: sourceHash, taskHash: taskHash, targetPath: task.TargetPath, sourcePath: task.SourcePath, targetLocale: task.TargetLocale}:
		state.reportMu.Lock()
		state.report.Succeeded++
		state.report.TokenUsage = addTokenUsage(state.report.TokenUsage, toRunTokenUsage(usage))
		localeUsage := state.report.LocaleUsage[task.TargetLocale]
		state.report.LocaleUsage[task.TargetLocale] = addTokenUsage(localeUsage, toRunTokenUsage(usage))
		if !state.omitPerEntryBatches {
			state.report.Batches = append(state.report.Batches, BatchUsage{
				TargetLocale:    task.TargetLocale,
				TargetPath:      task.TargetPath,
				EntryKey:        task.EntryKey,
				TranslationType: task.TranslationType,
				TokenUsage:      toRunTokenUsage(usage),
			})
		}
		succeeded := state.report.Succeeded
		failed := state.report.Failed
		tokenUsage := state.report.TokenUsage
		state.reportMu.Unlock()
		emitter.emit(eventWithTokenUsage(Event{
			Kind:            EventTaskDone,
			TaskSucceeded:   true,
			TargetPath:      task.TargetPath,
			EntryKey:        task.EntryKey,
			TranslationType: task.TranslationType,
			Succeeded:       succeeded,
			Failed:          failed,
			ExecutableTotal: state.total,
		}, tokenUsage))
		return true
	case <-ctx.Done():
		return false
	}
}

func toRunTokenUsage(usage translator.Usage) TokenUsage {
	usage = translator.NormalizeUsage(usage, translator.UsageTotalFallbackInputOutput)
	return NormalizeTokenUsage(TokenUsage{
		InputTokens:              usage.InputTokens,
		OutputTokens:             usage.OutputTokens,
		TotalTokens:              usage.TotalTokens,
		PromptTokens:             usage.PromptTokens,
		CompletionTokens:         usage.CompletionTokens,
		CachedInputTokens:        usage.CachedInputTokens,
		CacheWriteInputTokens:    usage.CacheWriteInputTokens,
		ReasoningTokens:          usage.ReasoningTokens,
		TextInputTokens:          usage.TextInputTokens,
		ImageInputTokens:         usage.ImageInputTokens,
		AudioInputTokens:         usage.AudioInputTokens,
		TextOutputTokens:         usage.TextOutputTokens,
		ImageOutputTokens:        usage.ImageOutputTokens,
		AudioOutputTokens:        usage.AudioOutputTokens,
		ToolInputTokens:          usage.ToolInputTokens,
		AcceptedPredictionTokens: usage.AcceptedPredictionTokens,
		RejectedPredictionTokens: usage.RejectedPredictionTokens,
		RawProviderUsage:         usage.RawProviderUsage,
	})
}

func addTokenUsage(current TokenUsage, delta TokenUsage) TokenUsage {
	current = NormalizeTokenUsage(current)
	delta = NormalizeTokenUsage(delta)
	current.InputTokens += delta.InputTokens
	current.OutputTokens += delta.OutputTokens
	current.PromptTokens += delta.PromptTokens
	current.CompletionTokens += delta.CompletionTokens
	current.TotalTokens += delta.TotalTokens
	current.CachedInputTokens += delta.CachedInputTokens
	current.CacheWriteInputTokens += delta.CacheWriteInputTokens
	current.ReasoningTokens += delta.ReasoningTokens
	current.TextInputTokens += delta.TextInputTokens
	current.ImageInputTokens += delta.ImageInputTokens
	current.AudioInputTokens += delta.AudioInputTokens
	current.TextOutputTokens += delta.TextOutputTokens
	current.ImageOutputTokens += delta.ImageOutputTokens
	current.AudioOutputTokens += delta.AudioOutputTokens
	current.ToolInputTokens += delta.ToolInputTokens
	current.AcceptedPredictionTokens += delta.AcceptedPredictionTokens
	current.RejectedPredictionTokens += delta.RejectedPredictionTokens
	current.RawProviderUsage = nil
	return current
}

func (s *Service) feedJobs(ctx context.Context, jobs chan<- Task, tasks []Task) {
	defer close(jobs)
	for _, task := range tasks {
		select {
		case <-ctx.Done():
			return
		case jobs <- task:
		}
	}
}

func mtFailureCode(err error) string {
	if mtErr, ok := mt.AsError(err); ok {
		return string(mtErr.Code)
	}
	return ""
}

func recordTaskFailure(report *executionReport, reportMu *sync.Mutex, total int, task Task, err error, emitter *eventEmitter) {
	resultCode := failureResultCode(task, err)
	reportMu.Lock()
	report.Failed++
	report.Failures = append(report.Failures, Failure{
		TargetPath:      task.TargetPath,
		TargetLocale:    task.TargetLocale,
		EntryKey:        task.EntryKey,
		Reason:          err.Error(),
		TranslationType: task.TranslationType,
		Code:            mtFailureCode(err),
		resultCode:      resultCode,
		resultReason:    failureResultReason(resultCode, err),
	})
	succeeded := report.Succeeded
	failed := report.Failed
	tokenUsage := report.TokenUsage
	mtUsage := report.MTUsage
	reportMu.Unlock()
	event := eventWithTokenUsage(Event{
		Kind:            EventTaskDone,
		TaskSucceeded:   false,
		TargetPath:      task.TargetPath,
		EntryKey:        task.EntryKey,
		TranslationType: task.TranslationType,
		FailureReason:   err.Error(),
		Succeeded:       succeeded,
		Failed:          failed,
		ExecutableTotal: total,
	}, tokenUsage)
	if task.TranslationType == config.TranslationTypeMT {
		event = eventWithMTUsage(event, mtUsage)
	}
	emitter.emit(event)
}

func stageTaskOutput(staged map[string]stagedOutput, task Task, value string, stageMu *sync.Mutex) error {
	if stageMu != nil {
		stageMu.Lock()
		defer stageMu.Unlock()
	}

	targetPath := task.TargetPath
	sourcePath := task.SourcePath
	sourceLocale := task.SourceLocale
	targetLocale := task.TargetLocale
	entryKey := task.EntryKey
	key := stagedOutputKey(targetPath, targetLocale)

	bucket, ok := staged[key]
	if !ok {
		bucket = stagedOutput{
			entries:        map[string]string{},
			sourcePath:     sourcePath,
			sourceLocale:   sourceLocale,
			targetLocale:   targetLocale,
			srxSpec:        task.SRXSpec,
			parserMode:     task.ParserMode,
			importSettings: task.ImportSettings,
		}
		staged[key] = bucket
	} else if bucket.sourcePath != sourcePath {
		return fmt.Errorf("output staging conflict: %s has conflicting source paths", targetPath)
	} else if bucket.sourceLocale != "" && bucket.sourceLocale != sourceLocale {
		return fmt.Errorf("output staging conflict: %s has conflicting source locales", targetPath)
	} else if bucket.targetLocale != "" && bucket.targetLocale != targetLocale {
		return fmt.Errorf("output staging conflict: %s has conflicting target locales", targetPath)
	} else if bucket.srxSpec != "" && task.SRXSpec != "" && bucket.srxSpec != task.SRXSpec {
		return fmt.Errorf("output staging conflict: %s has conflicting srx specs", targetPath)
	}
	if bucket.binaryOutput {
		return fmt.Errorf("output staging conflict: %s mixes image and text outputs", targetPath)
	}
	if bucket.srxSpec == "" {
		bucket.srxSpec = task.SRXSpec
	}
	if bucket.parserMode == "" {
		bucket.parserMode = task.ParserMode
	}
	if bucket.importSettings == "" {
		bucket.importSettings = task.ImportSettings
	}

	if existing, exists := bucket.entries[entryKey]; exists && existing != value {
		return fmt.Errorf("output staging conflict: %s already staged with different value", taskIdentity(targetPath, entryKey))
	}
	bucket.entries[entryKey] = value
	staged[key] = bucket
	return nil
}

func stageImageOutput(staged map[string]stagedOutput, targetPath, sourcePath, sourceLocale, targetLocale string, content []byte, stageMu *sync.Mutex) error {
	if stageMu != nil {
		stageMu.Lock()
		defer stageMu.Unlock()
	}
	if len(content) == 0 {
		return fmt.Errorf("output staging conflict: %s has empty image content", targetPath)
	}

	bucket, ok := staged[targetPath]
	if !ok {
		bucket = stagedOutput{entries: map[string]string{}, sourcePath: sourcePath, sourceLocale: sourceLocale, targetLocale: targetLocale}
		staged[targetPath] = bucket
	} else if bucket.sourcePath != sourcePath {
		return fmt.Errorf("output staging conflict: %s has conflicting source paths", targetPath)
	} else if bucket.sourceLocale != "" && bucket.sourceLocale != sourceLocale {
		return fmt.Errorf("output staging conflict: %s has conflicting source locales", targetPath)
	} else if bucket.targetLocale != "" && bucket.targetLocale != targetLocale {
		return fmt.Errorf("output staging conflict: %s has conflicting target locales", targetPath)
	}
	if len(bucket.entries) > 0 && !bucket.binaryOutput {
		return fmt.Errorf("output staging conflict: %s mixes text and image outputs", targetPath)
	}
	if bucket.binaryOutput && len(bucket.binary) > 0 {
		return fmt.Errorf("output staging conflict: %s already staged with binary content", targetPath)
	}

	bucket.binary = append(bucket.binary[:0], content...)
	bucket.binaryOutput = true
	staged[targetPath] = bucket
	return nil
}

func markTargetFailed(targetPath string, mu *sync.Mutex, failedTargets map[string]struct{}, targetFailures chan<- string, ctx context.Context) {
	newFailure := false
	mu.Lock()
	if _, failed := failedTargets[targetPath]; !failed {
		newFailure = true
	}
	failedTargets[targetPath] = struct{}{}
	mu.Unlock()

	if !newFailure {
		return
	}

	select {
	case targetFailures <- targetPath:
	case <-ctx.Done():
	}
}

func isTargetFailed(targetPath string, mu *sync.Mutex, failedTargets map[string]struct{}) bool {
	mu.Lock()
	_, failed := failedTargets[targetPath]
	mu.Unlock()
	return failed
}

func (s *Service) rollbackLockForTarget(lockState *lockfile.File, targetPath string, pendingPersisted map[string]struct{}, state *executorState) (int, bool) {
	ids := state.idsByTarget[targetPath]
	if len(ids) == 0 {
		return 0, false
	}

	removedPersisted := 0
	checkpointRemoved := 0
	changed := false
	for _, id := range ids {
		if _, ok := lockState.RunCompleted[id]; ok {
			delete(lockState.RunCompleted, id)
			changed = true
			if _, pending := pendingPersisted[id]; pending {
				delete(pendingPersisted, id)
			} else {
				removedPersisted++
			}
		}
		if _, ok := lockState.RunCheckpoint[id]; ok {
			delete(lockState.RunCheckpoint, id)
			checkpointRemoved++
			changed = true
		}
	}
	if !changed || (removedPersisted == 0 && checkpointRemoved == 0) {
		return 0, changed
	}
	return removedPersisted, true
}

func flushRollbackTargets(flushErr error) map[string]struct{} {
	var targetErr *targetFlushError
	if !errors.As(flushErr, &targetErr) {
		return nil
	}
	targets := make(map[string]struct{}, len(targetErr.UnwrittenTargets)+1)
	add := func(path string) {
		if path = strings.TrimSpace(path); path != "" {
			targets[path] = struct{}{}
		}
	}
	add(targetErr.TargetPath)
	for _, path := range targetErr.UnwrittenTargets {
		add(path)
	}
	return targets
}

func (s *Service) rollbackLockAfterFailedFlush(lockPath string, lockState *lockfile.File, thisRunTasks []Task, flushErr error) (int, error) {
	unwritten := flushRollbackTargets(flushErr)
	if len(unwritten) == 0 {
		return 0, nil
	}

	removed := 0
	seen := map[string]struct{}{}
	for _, task := range thisRunTasks {
		if _, ok := unwritten[task.TargetPath]; !ok {
			continue
		}
		for _, id := range taskIdentityCandidates(task, s.projectRoot) {
			if _, already := seen[id]; already {
				continue
			}
			seen[id] = struct{}{}
			if _, ok := lockState.RunCompleted[id]; ok {
				delete(lockState.RunCompleted, id)
				removed++
			}
			delete(lockState.RunCheckpoint, id)
		}
	}
	if removed == 0 {
		return 0, nil
	}
	var targetErr *targetFlushError
	failedTarget := ""
	if errors.As(flushErr, &targetErr) {
		failedTarget = targetErr.TargetPath
	}
	if err := s.saveLock(lockPath, *lockState); err != nil {
		return 0, fmt.Errorf("persist lock rollback after failed flush of %q: %w", failedTarget, err)
	}
	return removed, nil
}
