package runsvc

// Run results record what happened to every planned string: which value was written, where it
// came from, and why a string has none. They back two guarantees:
//
//   - The lock lists a string as completed only when its value is in the written file. A string
//     the renderer wrote the source for is taken back out of the lock and reported as failed.
//   - `hl run --output-entries` writes the results as a versioned JSON contract, so callers stop
//     reading the lockfile and parsing target files to learn the same thing.

import (
	"errors"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/lockfile"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	"github.com/hyperlocalise/hyperlocalise/internal/mt"
	"github.com/hyperlocalise/hyperlocalise/internal/pathguard"
)

// EntriesResultSchemaVersion is the --output-entries schema. Fields are only added within a
// version; a change that breaks a reader raises it.
const EntriesResultSchemaVersion = 1

// Entry statuses.
const (
	// EntryStatusTranslated: translated in this run and written.
	EntryStatusTranslated = "translated"
	// EntryStatusReused: a prefilled translation was written.
	EntryStatusReused = "reused"
	// EntryStatusCopied: nothing to translate (no letters), or copied from another locale.
	EntryStatusCopied = "copied"
	// EntryStatusFailed: no translation was written. Error says why.
	EntryStatusFailed = "failed"
	// EntryStatusPending: left for a later run, for example by --max-translations.
	EntryStatusPending = "pending"
	// EntryStatusSkipped: completed by an earlier run according to the lock. No value.
	EntryStatusSkipped = "skipped"
)

// Entry error codes.
const (
	EntryErrorValidationFailed  = "validation_failed"
	EntryErrorTranslationFailed = "translation_failed"
	EntryErrorRenderFallback    = "render_fallback"
	EntryErrorWriteFailed       = "write_failed"
	EntryErrorNotWritten        = "not_written"
)

// EntryReasonTargetColumnMissing is the reason of a write_failed workbook that has no column for
// the locale. The other reasons are the translator's failure codes, such as model_rate_limited.
const EntryReasonTargetColumnMissing = "excel_target_column_missing"

// EntriesResult is the --output-entries document.
type EntriesResult struct {
	SchemaVersion int                 `json:"schemaVersion"`
	Files         []EntriesResultFile `json:"files"`
	// UnusedPrefills lists prefilled keys that no string of this run took, so a caller can see
	// stored translations that were not applied instead of losing them silently.
	UnusedPrefills []UnusedPrefills `json:"unusedPrefills,omitempty"`
	// RejectedPrefills lists prefilled keys whose value could not be written as it is (a missing
	// inline-tag placeholder, for one). Their strings were translated instead.
	RejectedPrefills []UnusedPrefills `json:"rejectedPrefills,omitempty"`
}

// EntriesResultFile is one target file and locale.
type EntriesResultFile struct {
	Source string `json:"source"`
	Target string `json:"target"`
	Locale string `json:"locale"`
	// Entries are in document order for HTML sources and in plan order for other formats.
	Entries []EntryResult `json:"entries"`
}

// EntryResult is one string, keyed like `hl entries` keys the source file.
type EntryResult struct {
	Key    string            `json:"key"`
	Status string            `json:"status"`
	Value  string            `json:"value,omitempty"`
	Error  *EntryResultError `json:"error,omitempty"`
}

// EntryResultError explains a failed entry. Code and Reason are stable; Message is for people
// and can quote the provider or the text.
type EntryResultError struct {
	Code string `json:"code"`
	// Reason says why within Code, or is empty when Code says it all.
	Reason  string `json:"reason,omitempty"`
	Message string `json:"message,omitempty"`
}

// UnusedPrefills are the unused keys of one prefilled map. Locale is empty for the flat map.
type UnusedPrefills struct {
	Locale string   `json:"locale,omitempty"`
	Keys   []string `json:"keys"`
}

// runResults collects outcomes while a run executes. Target writes record from several
// goroutines; everything else runs on the orchestrating goroutine.
type runResults struct {
	mu      sync.Mutex
	flushes map[string]flushRecord
	// dryRun plans without translating or writing: what the run would do is pending.
	dryRun bool

	executed map[string]bool
	reused   map[string]bool
	copied   map[string]bool
	deferred map[string]bool
	resumed  map[string]bool

	prefillFlat       map[string]string
	prefillTargetPath string
	prefillByLocale   map[string]map[string]string
	prefillUsed       map[string]map[string]bool
	prefillRejected   map[string]map[string]bool
	htmlPrefills      map[string]htmlPrefillConversion
}

// flushRecord is what one target write took and what its renderer fell back on.
type flushRecord struct {
	entries  map[string]string
	fallback map[string]bool
}

type htmlPrefillConversion struct {
	values  map[string]string
	sources map[string][]string
	// consumed holds every stored key some converted value was built from.
	consumed map[string]bool
}

func newRunResults(in Input) *runResults {
	return &runResults{
		flushes:           map[string]flushRecord{},
		dryRun:            in.DryRun,
		executed:          map[string]bool{},
		reused:            map[string]bool{},
		copied:            map[string]bool{},
		deferred:          map[string]bool{},
		resumed:           map[string]bool{},
		prefillFlat:       in.PrefilledEntries,
		prefillTargetPath: strings.TrimSpace(in.PrefilledTargetPath),
		prefillByLocale:   in.PrefilledByLocale,
		prefillUsed:       map[string]map[string]bool{},
		prefillRejected:   map[string]map[string]bool{},
		htmlPrefills:      map[string]htmlPrefillConversion{},
	}
}

// recordFlush keeps the values written to a target and the keys its renderer fell back on.
// A later write of the same target replaces the earlier record.
func (r *runResults) recordFlush(targetPath, targetLocale string, entries map[string]string, fallbackKeys []string) {
	if r == nil {
		return
	}
	record := flushRecord{entries: make(map[string]string, len(entries)), fallback: make(map[string]bool, len(fallbackKeys))}
	for key, value := range entries {
		record.entries[key] = value
	}
	for _, key := range fallbackKeys {
		record.fallback[key] = true
	}
	r.mu.Lock()
	r.flushes[stagedOutputKey(targetPath, targetLocale)] = record
	r.mu.Unlock()
}

func (r *runResults) flushFor(task Task) (flushRecord, bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	record, ok := r.flushes[stagedOutputKey(task.TargetPath, task.TargetLocale)]
	return record, ok
}

func markTasks(set map[string]bool, projectRoot string, tasks []Task) {
	for _, task := range tasks {
		set[resultIdentity(projectRoot, task)] = true
	}
}

func resultIdentity(projectRoot string, task Task) string {
	return taskLockIdentity(projectRoot, task.TargetPath, task.TargetLocale, task.EntryKey)
}

// lookupPrefill finds the prefilled value of task. scope is the task's locale for locale-keyed
// maps and empty for the flat map. HTML values stored in an older key layout are converted onto
// the sentence keys the parser writes now, once per source file and map.
func (s *Service) lookupPrefill(task Task, scope string, entries map[string]string) (string, bool, func(bool)) {
	r := s.results
	if r == nil || !isHTMLFileExt(strings.ToLower(filepath.Ext(task.SourcePath))) || strings.Contains(task.EntryKey, "#srx.") {
		value, ok := entries[task.EntryKey]
		return value, ok, r.settlePrefill(scope, []string{task.EntryKey})
	}
	cacheKey := scope + "\x00" + task.SourcePath
	conversion, ok := r.htmlPrefills[cacheKey]
	if !ok {
		conversion = htmlPrefillConversion{values: entries}
		if template, err := s.readProjectFile(task.SourcePath); err == nil {
			conversion.values, conversion.sources = translationfileparser.HTMLValuesForSentenceKeys(template, entries)
		}
		conversion.consumed = map[string]bool{}
		for key := range conversion.values {
			sources, ok := conversion.sources[key]
			if !ok {
				sources = []string{key}
			}
			for _, source := range sources {
				conversion.consumed[source] = true
			}
		}
		r.htmlPrefills[cacheKey] = conversion
	}
	value, ok := conversion.values[task.EntryKey]
	if !ok {
		// A value stored under this string's own key that no sentence could use, such as a
		// sentence missing an inline-tag placeholder, is rejected rather than lost.
		if stored, had := entries[task.EntryKey]; had && strings.TrimSpace(stored) != "" && !conversion.consumed[task.EntryKey] {
			r.settlePrefill(scope, []string{task.EntryKey})(false)
		}
		return "", false, func(bool) {}
	}
	sources, converted := conversion.sources[task.EntryKey]
	if !converted {
		sources = []string{task.EntryKey}
	}
	return value, true, r.settlePrefill(scope, sources)
}

// settlePrefill records the stored keys a value was built from as used once it is written, or
// as rejected when it cannot be.
func (r *runResults) settlePrefill(scope string, keys []string) func(bool) {
	return func(applied bool) {
		if r == nil {
			return
		}
		set := r.prefillRejected
		if applied {
			set = r.prefillUsed
		}
		for _, key := range keys {
			markPrefill(set, scope, key)
		}
	}
}

func (r *runResults) markPrefillUsed(scope, key string) {
	markPrefill(r.prefillUsed, scope, key)
}

func markPrefill(set map[string]map[string]bool, scope, key string) {
	keys := set[scope]
	if keys == nil {
		keys = map[string]bool{}
		set[scope] = keys
	}
	keys[key] = true
}

// rejectedPrefills lists prefilled keys whose value was rejected and not also used elsewhere.
func (r *runResults) rejectedPrefills() []UnusedPrefills {
	scopes := make([]string, 0, len(r.prefillRejected))
	for scope := range r.prefillRejected {
		scopes = append(scopes, scope)
	}
	slices.Sort(scopes)
	var out []UnusedPrefills
	for _, scope := range scopes {
		var keys []string
		for key := range r.prefillRejected[scope] {
			if !r.prefillUsed[scope][key] {
				keys = append(keys, key)
			}
		}
		if len(keys) == 0 {
			continue
		}
		slices.Sort(keys)
		out = append(out, UnusedPrefills{Locale: scope, Keys: keys})
	}
	return out
}

// unusedPrefills lists prefilled keys that neither a string of this run took nor name a planned
// string, which an earlier run may have completed.
func (r *runResults) unusedPrefills(planned []Task) []UnusedPrefills {
	plannedKeys := map[string]map[string]bool{}
	addPlanned := func(scope, key string) {
		if plannedKeys[scope] == nil {
			plannedKeys[scope] = map[string]bool{}
		}
		plannedKeys[scope][key] = true
	}
	for _, task := range planned {
		addPlanned(task.TargetLocale, task.EntryKey)
		if r.prefillTargetPath != "" && filepath.Clean(task.TargetPath) == filepath.Clean(r.prefillTargetPath) {
			addPlanned("", task.EntryKey)
		}
	}
	unused := func(scope string, entries map[string]string) []string {
		var keys []string
		for key, value := range entries {
			if strings.TrimSpace(value) == "" || r.prefillUsed[scope][key] || r.prefillRejected[scope][key] || plannedKeys[scope][key] {
				continue
			}
			keys = append(keys, key)
		}
		slices.Sort(keys)
		return keys
	}
	var out []UnusedPrefills
	if keys := unused("", r.prefillFlat); len(keys) > 0 {
		out = append(out, UnusedPrefills{Keys: keys})
	}
	locales := make([]string, 0, len(r.prefillByLocale))
	for locale := range r.prefillByLocale {
		locales = append(locales, locale)
	}
	slices.Sort(locales)
	for _, locale := range locales {
		if keys := unused(locale, r.prefillByLocale[locale]); len(keys) > 0 {
			out = append(out, UnusedPrefills{Locale: locale, Keys: keys})
		}
	}
	return out
}

// copyHTMLSegmentsWithNothingToTranslate writes HTML strings that have no letters (years,
// prices, symbols) as their own translation instead of sending them to a model.
func (s *Service) copyHTMLSegmentsWithNothingToTranslate(tasks []Task, staged map[string]stagedOutput) ([]Task, int, error) {
	filtered := make([]Task, 0, len(tasks))
	copied := 0
	for _, task := range tasks {
		if isImageTask(task) || !isHTMLFileExt(strings.ToLower(filepath.Ext(task.SourcePath))) || !translationfileparser.HTMLSegmentHasNothingToTranslate(task.SourceText) {
			filtered = append(filtered, task)
			continue
		}
		if err := stageTaskOutput(staged, task, task.SourceText, nil); err != nil {
			return nil, 0, err
		}
		if s.results != nil {
			s.results.copied[resultIdentity(s.projectRoot, task)] = true
		}
		copied++
	}
	return filtered, copied, nil
}

// failureKey finds the failures of a task: its own, or one for its whole target.
type failureIndex map[string]Failure

func failureIndexKey(targetPath, targetLocale, entryKey string) string {
	return targetPath + "\x00" + targetLocale + "\x00" + entryKey
}

func newFailureIndex(failures []Failure) failureIndex {
	index := failureIndex{}
	for _, failure := range failures {
		index[failureIndexKey(failure.TargetPath, failure.TargetLocale, failure.EntryKey)] = failure
	}
	return index
}

func (index failureIndex) find(task Task) (Failure, bool) {
	for _, key := range []string{
		failureIndexKey(task.TargetPath, task.TargetLocale, task.EntryKey),
		failureIndexKey(task.TargetPath, "", task.EntryKey),
		failureIndexKey(task.TargetPath, task.TargetLocale, ""),
		failureIndexKey(task.TargetPath, "", ""),
	} {
		if failure, ok := index[key]; ok {
			return failure, true
		}
	}
	return Failure{}, false
}

// taskOutcome is the result of one planned task before it is written out.
type taskOutcome struct {
	task   Task
	status string
	value  string
	err    *EntryResultError
	// succeeded is true when the report counted the task in Succeeded.
	succeeded bool
	// thisRun is true when the task's value came from this run.
	thisRun bool
}

func (s *Service) taskOutcomes(planned []Task, failures []Failure) []taskOutcome {
	r := s.results
	index := newFailureIndex(failures)
	outcomes := make([]taskOutcome, 0, len(planned))
	for _, task := range planned {
		if isImageTask(task) {
			continue
		}
		id := resultIdentity(s.projectRoot, task)
		outcome := taskOutcome{task: task}
		record, flushed := r.flushFor(task)
		value, written := record.entries[task.EntryKey]
		switch {
		case r.deferred[id], r.dryRun && (r.executed[id] || r.reused[id] || r.copied[id] || r.resumed[id]):
			outcome.status = EntryStatusPending
		case r.reused[id]:
			outcome.status, outcome.thisRun = EntryStatusReused, true
		case r.copied[id]:
			outcome.status, outcome.thisRun = EntryStatusCopied, true
			outcome.succeeded = isCopyTask(task)
		case r.executed[id]:
			outcome.status, outcome.thisRun, outcome.succeeded = EntryStatusTranslated, true, true
		case r.resumed[id]:
			outcome.status, outcome.thisRun = EntryStatusTranslated, true
		default:
			outcome.status = EntryStatusSkipped
		}
		if failure, failed := index.find(task); failed && (outcome.thisRun || outcome.status == EntryStatusPending) {
			outcome.status, outcome.succeeded = EntryStatusFailed, false
			outcome.err = &EntryResultError{Code: failure.resultCode, Reason: failure.resultReason, Message: failure.Reason}
			if outcome.err.Code == "" {
				outcome.err.Code = EntryErrorTranslationFailed
			}
		}
		if outcome.thisRun && outcome.status != EntryStatusFailed {
			if !written {
				outcome.status = EntryStatusFailed
				outcome.err = &EntryResultError{Code: EntryErrorNotWritten, Message: "the target file was not written with this string"}
			} else {
				outcome.value = value
			}
		}
		base, _, _ := strings.Cut(task.EntryKey, "#srx.")
		if flushed && (record.fallback[task.EntryKey] || record.fallback[base]) && outcome.status != EntryStatusPending && outcome.status != EntryStatusFailed {
			outcome.status, outcome.value = EntryStatusFailed, ""
			outcome.err = &EntryResultError{Code: EntryErrorRenderFallback, Message: "the file was written with the source text in place of this translation"}
		}
		outcomes = append(outcomes, outcome)
	}
	return outcomes
}

// reconcileRunResults makes the lock agree with the written files: strings the renderer wrote
// the source for come out of the lock and count as failures, and prefilled or copied strings
// that were written go in. It returns whether the lock changed.
func (s *Service) reconcileRunResults(planned []Task, lockState *lockfile.File, report *Report) bool {
	if s.results == nil {
		return false
	}
	changed := false
	for _, outcome := range s.taskOutcomes(planned, report.Failures) {
		task := outcome.task
		switch {
		case outcome.err != nil && outcome.err.Code == EntryErrorRenderFallback:
			for _, id := range taskIdentityCandidates(task, s.projectRoot) {
				if _, ok := lockState.RunCompleted[id]; ok {
					delete(lockState.RunCompleted, id)
					changed = true
					if outcome.thisRun && report.PersistedToLock > 0 {
						report.PersistedToLock--
					}
				}
				if _, ok := lockState.RunCheckpoint[id]; ok {
					delete(lockState.RunCheckpoint, id)
					changed = true
				}
			}
			if outcome.succeeded && report.Succeeded > 0 {
				report.Succeeded--
			}
			report.Failed++
			report.Failures = append(report.Failures, Failure{
				TargetPath:      task.TargetPath,
				TargetLocale:    task.TargetLocale,
				EntryKey:        task.EntryKey,
				Reason:          outcome.err.Message,
				TranslationType: task.TranslationType,
				resultCode:      EntryErrorRenderFallback,
			})
		case outcome.status == EntryStatusReused || (outcome.status == EntryStatusCopied && !isCopyTask(task)):
			id := resultIdentity(s.projectRoot, task)
			if _, ok := lockState.RunCompleted[id]; ok {
				continue
			}
			lockState.RunCompleted[id] = lockfile.RunCompletion{
				SourceHash: taskLockSourceHash(task),
				TaskHash:   lockTaskHash(task),
			}
			report.PersistedToLock++
			changed = true
		}
	}
	return changed
}

// entriesResult builds the --output-entries document for planned.
func (s *Service) entriesResult(planned []Task, failures []Failure) *EntriesResult {
	result := &EntriesResult{SchemaVersion: EntriesResultSchemaVersion, Files: []EntriesResultFile{}}
	if s.results == nil {
		return result
	}
	type fileGroup struct {
		file  EntriesResultFile
		order []int
		plan  []int
	}
	groups := map[string]*fileGroup{}
	var groupKeys []string
	htmlOrder := map[string]map[string]int{}
	for plannedIndex, outcome := range s.taskOutcomes(planned, failures) {
		task := outcome.task
		key := stagedOutputKey(task.TargetPath, task.TargetLocale)
		group, ok := groups[key]
		if !ok {
			group = &fileGroup{file: EntriesResultFile{
				Source:  resultPath(s.projectRoot, task.SourcePath),
				Target:  resultPath(s.projectRoot, task.TargetPath),
				Locale:  task.TargetLocale,
				Entries: []EntryResult{},
			}}
			groups[key] = group
			groupKeys = append(groupKeys, key)
		}
		group.file.Entries = append(group.file.Entries, EntryResult{Key: task.EntryKey, Status: outcome.status, Value: outcome.value, Error: outcome.err})
		group.order = append(group.order, s.documentIndex(htmlOrder, task))
		group.plan = append(group.plan, plannedIndex)
	}
	slices.Sort(groupKeys)
	for _, key := range groupKeys {
		group := groups[key]
		indexes := make([]int, len(group.file.Entries))
		for i := range indexes {
			indexes[i] = i
		}
		slices.SortStableFunc(indexes, func(a, b int) int {
			if group.order[a] != group.order[b] {
				return group.order[a] - group.order[b]
			}
			if sa, sb := srxSpanIndex(group.file.Entries[a].Key), srxSpanIndex(group.file.Entries[b].Key); sa != sb {
				return sa - sb
			}
			return group.plan[a] - group.plan[b]
		})
		entries := make([]EntryResult, len(indexes))
		for i, index := range indexes {
			entries[i] = group.file.Entries[index]
		}
		group.file.Entries = entries
		result.Files = append(result.Files, group.file)
	}
	result.UnusedPrefills = s.results.unusedPrefills(planned)
	result.RejectedPrefills = s.results.rejectedPrefills()
	return result
}

// resultPath is path relative to the project root when it is under it. The root is resolved
// through symlinks, so an absolute path from the config is resolved the same way before it is
// compared (on macOS the temp folder /var is /private/var).
func resultPath(projectRoot, path string) string {
	if rel, ok := relativizeProjectPath(projectRoot, path); ok {
		return rel
	}
	if canonical, err := pathguard.CanonicalForContainment(path); err == nil {
		if rel, ok := relativizeProjectPath(projectRoot, canonical); ok {
			return rel
		}
	}
	return path
}

// documentIndex is the position of task's key in its HTML source, or 0 for other formats, which
// keep plan order.
func (s *Service) documentIndex(cache map[string]map[string]int, task Task) int {
	if !isHTMLFileExt(strings.ToLower(filepath.Ext(task.SourcePath))) {
		return 0
	}
	order, ok := cache[task.SourcePath]
	if !ok {
		order = map[string]int{}
		if content, err := s.readProjectFile(task.SourcePath); err == nil {
			for i, key := range translationfileparser.HTMLEntryKeysInOrder(content) {
				if _, seen := order[key]; !seen {
					order[key] = i
				}
			}
		}
		cache[task.SourcePath] = order
	}
	base, _, _ := strings.Cut(task.EntryKey, "#srx.")
	if index, ok := order[base]; ok {
		return index
	}
	return len(order)
}

func srxSpanIndex(key string) int {
	_, span, ok := strings.Cut(key, "#srx.")
	if !ok {
		return 0
	}
	index, err := strconv.Atoi(span)
	if err != nil {
		return 0
	}
	return index
}

// failureResultCode is the --output-entries code for a failed task. A task with no entry key
// stands for its whole target, which failed to write.
func failureResultCode(task Task, err error) string {
	if task.EntryKey == "" {
		return EntryErrorWriteFailed
	}
	var invariant *invariantViolationError
	var validation *postTranslateValidationError
	if errors.As(err, &invariant) || errors.As(err, &validation) {
		return EntryErrorValidationFailed
	}
	return EntryErrorTranslationFailed
}

// failureResultReason says why a task failed with code, or "" when code says it all.
func failureResultReason(code string, err error) string {
	switch code {
	case EntryErrorWriteFailed:
		if errors.Is(err, translationfileparser.ErrXLSXTargetColumnMissing) {
			return EntryReasonTargetColumnMissing
		}
		return ""
	case EntryErrorTranslationFailed:
		if mtErr, ok := mt.AsError(err); ok {
			return string(mtFailureReason(mtErr.Code))
		}
		return string(translator.ClassifyFailure(err).Code)
	default:
		return ""
	}
}

// mtFailureReason names a machine translation failure with the codes model failures use.
func mtFailureReason(code mt.ErrorCode) translator.FailureCode {
	switch code {
	case mt.ErrorCodeAuthFailed:
		return translator.FailureAuth
	case mt.ErrorCodeRateLimited:
		return translator.FailureRateLimited
	case mt.ErrorCodeUpstreamUnavailable:
		return translator.FailureUnavailable
	case mt.ErrorCodeUnsupportedLanguagePair, mt.ErrorCodeValidation:
		return translator.FailureRequestRejected
	default:
		return translator.FailureUnknown
	}
}

// markResumedTasks records the tasks whose translation an interrupted run of the same lock
// already staged, so this run writes it without translating again.
func (s *Service) markResumedTasks(tasks []Task, staged map[string]stagedOutput) {
	for _, task := range tasks {
		output, ok := staged[stagedOutputKey(task.TargetPath, task.TargetLocale)]
		if !ok {
			output, ok = staged[task.TargetPath]
		}
		if !ok {
			continue
		}
		if _, ok := output.entries[task.EntryKey]; ok {
			s.results.resumed[resultIdentity(s.projectRoot, task)] = true
		}
	}
}

// markRemovedTasks records in set the tasks of before that after no longer has.
func (s *Service) markRemovedTasks(set map[string]bool, before, after []Task) {
	kept := make(map[string]bool, len(after))
	for _, task := range after {
		kept[resultIdentity(s.projectRoot, task)] = true
	}
	for _, task := range before {
		if id := resultIdentity(s.projectRoot, task); !kept[id] {
			set[id] = true
		}
	}
}
