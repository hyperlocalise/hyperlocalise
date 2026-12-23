package runsvc

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/lockfile"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/mt"
	config "github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
)

const outcomeTarget = "/tmp/out/fr.json"

func outcomeTask(key string) Task {
	return Task{
		SourceLocale: "en", TargetLocale: "fr",
		SourcePath: "/tmp/src/en.json", TargetPath: outcomeTarget,
		EntryKey: key, SourceText: "Source " + key,
		ProfileName: "default", Provider: "openai", Model: "gpt-4.1-mini",
		TranslationType: config.TranslationTypeLLM,
	}
}

func newOutcomeService(in Input) *Service {
	svc := newTestService()
	svc.results = newRunResults(in)
	return svc
}

func (s *Service) markOutcome(set func(*runResults) map[string]bool, tasks ...Task) {
	markTasks(set(s.results), s.projectRoot, tasks)
}

func executedSet(r *runResults) map[string]bool { return r.executed }
func reusedSet(r *runResults) map[string]bool   { return r.reused }
func copiedSet(r *runResults) map[string]bool   { return r.copied }
func deferredSet(r *runResults) map[string]bool { return r.deferred }
func resumedSet(r *runResults) map[string]bool  { return r.resumed }

// Every status and error code, decided from what the run did, what it wrote and what failed.
func TestTaskOutcomesCoverEveryStatus(t *testing.T) {
	copyTask := outcomeTask("copy")
	copyTask.TranslationType = config.TranslationTypeCopy

	tasks := map[string]Task{}
	for _, key := range []string{
		"translated", "validation", "provider", "uncoded", "unwritten", "fallback", "srx#srx.1",
		"reused", "reused-fallback", "letterless", "resumed", "deferred", "skipped", "skipped-fallback",
	} {
		tasks[key] = outcomeTask(key)
	}
	tasks["copy"] = copyTask

	svc := newOutcomeService(Input{})
	svc.markOutcome(executedSet, tasks["translated"], tasks["validation"], tasks["provider"], tasks["uncoded"], tasks["unwritten"], tasks["fallback"], tasks["srx#srx.1"])
	svc.markOutcome(reusedSet, tasks["reused"], tasks["reused-fallback"])
	svc.markOutcome(copiedSet, tasks["letterless"], tasks["copy"])
	svc.markOutcome(resumedSet, tasks["resumed"])
	svc.markOutcome(deferredSet, tasks["deferred"])

	written := map[string]string{}
	for key := range tasks {
		if key != "unwritten" && key != "deferred" && key != "validation" && key != "provider" && key != "uncoded" {
			written[key] = "FR " + key
		}
	}
	svc.results.recordFlush(outcomeTarget, "fr", written, []string{"fallback", "srx", "reused-fallback", "skipped-fallback"})

	failures := []Failure{
		{TargetPath: outcomeTarget, TargetLocale: "fr", EntryKey: "validation", Reason: "kept no placeholder", resultCode: EntryErrorValidationFailed},
		{TargetPath: outcomeTarget, TargetLocale: "fr", EntryKey: "provider", Reason: "429", resultCode: EntryErrorTranslationFailed},
		// Failures from older code paths carry no code.
		{TargetPath: outcomeTarget, EntryKey: "uncoded", Reason: "boom"},
		// A failure for a string an earlier run completed does not change it.
		{TargetPath: outcomeTarget, TargetLocale: "fr", EntryKey: "skipped", Reason: "stale"},
	}

	want := map[string]struct{ status, value, code string }{
		"translated":       {EntryStatusTranslated, "FR translated", ""},
		"validation":       {EntryStatusFailed, "", EntryErrorValidationFailed},
		"provider":         {EntryStatusFailed, "", EntryErrorTranslationFailed},
		"uncoded":          {EntryStatusFailed, "", EntryErrorTranslationFailed},
		"unwritten":        {EntryStatusFailed, "", EntryErrorNotWritten},
		"fallback":         {EntryStatusFailed, "", EntryErrorRenderFallback},
		"srx#srx.1":        {EntryStatusFailed, "", EntryErrorRenderFallback},
		"reused":           {EntryStatusReused, "FR reused", ""},
		"reused-fallback":  {EntryStatusFailed, "", EntryErrorRenderFallback},
		"letterless":       {EntryStatusCopied, "FR letterless", ""},
		"copy":             {EntryStatusCopied, "FR copy", ""},
		"resumed":          {EntryStatusTranslated, "FR resumed", ""},
		"deferred":         {EntryStatusPending, "", ""},
		"skipped":          {EntryStatusSkipped, "", ""},
		"skipped-fallback": {EntryStatusFailed, "", EntryErrorRenderFallback},
	}

	planned := make([]Task, 0, len(tasks))
	for _, task := range tasks {
		planned = append(planned, task)
	}
	outcomes := svc.taskOutcomes(planned, failures)
	if len(outcomes) != len(want) {
		t.Fatalf("got %d outcomes, want %d", len(outcomes), len(want))
	}
	for _, outcome := range outcomes {
		key := outcome.task.EntryKey
		w := want[key]
		code := ""
		if outcome.err != nil {
			code = outcome.err.Code
		}
		if outcome.status != w.status || outcome.value != w.value || code != w.code {
			t.Errorf("%s: got status=%q value=%q code=%q, want %+v", key, outcome.status, outcome.value, code, w)
		}
		if w.status == EntryStatusFailed && (outcome.err == nil || outcome.err.Message == "") {
			t.Errorf("%s: failed without a message", key)
		}
	}
	// succeeded says the report counted the string in Succeeded, which reconcile then takes back
	// for a render fallback. Reused and letterless strings were never counted.
	for _, outcome := range outcomes {
		wantSucceeded := map[string]bool{"translated": true, "copy": true, "fallback": true, "srx#srx.1": true, "unwritten": true}[outcome.task.EntryKey]
		if outcome.succeeded != wantSucceeded {
			t.Errorf("%s: succeeded=%v, want %v", outcome.task.EntryKey, outcome.succeeded, wantSucceeded)
		}
	}
}

func TestTaskOutcomesTargetWriteFailureFailsEveryStringOfThisRun(t *testing.T) {
	svc := newOutcomeService(Input{})
	translated, reused, skipped := outcomeTask("a"), outcomeTask("b"), outcomeTask("c")
	svc.markOutcome(executedSet, translated)
	svc.markOutcome(reusedSet, reused)
	failures := []Failure{{TargetPath: outcomeTarget, Reason: "disk full", resultCode: EntryErrorWriteFailed}}

	for _, outcome := range svc.taskOutcomes([]Task{translated, reused, skipped}, failures) {
		switch outcome.task.EntryKey {
		case "a", "b":
			if outcome.status != EntryStatusFailed || outcome.err.Code != EntryErrorWriteFailed || outcome.err.Message != "disk full" {
				t.Errorf("%s: %+v %+v", outcome.task.EntryKey, outcome, outcome.err)
			}
		case "c":
			if outcome.status != EntryStatusSkipped {
				t.Errorf("c: status %q, want skipped", outcome.status)
			}
		}
	}
}

func TestTaskOutcomesDryRunIsPending(t *testing.T) {
	svc := newOutcomeService(Input{DryRun: true})
	planned := []Task{outcomeTask("a"), outcomeTask("b"), outcomeTask("c")}
	svc.markOutcome(executedSet, planned[0])
	svc.markOutcome(reusedSet, planned[1])
	for _, outcome := range svc.taskOutcomes(planned, nil) {
		want := EntryStatusPending
		if outcome.task.EntryKey == "c" {
			want = EntryStatusSkipped
		}
		if outcome.status != want || outcome.value != "" || outcome.err != nil {
			t.Errorf("%s: %+v, want %s", outcome.task.EntryKey, outcome, want)
		}
	}
}

func TestTaskOutcomesSkipImageTasks(t *testing.T) {
	svc := newOutcomeService(Input{})
	image := outcomeTask("img")
	image.Kind = taskKindImage
	if outcomes := svc.taskOutcomes([]Task{image}, nil); len(outcomes) != 0 {
		t.Fatalf("image outcomes = %+v", outcomes)
	}
}

func TestReconcileRunResultsMakesLockAndCountsAgreeWithFile(t *testing.T) {
	svc := newOutcomeService(Input{})
	fellBack, fellBackEarlier, good, reused, reusedLocked, copyTask := outcomeTask("fell-back"), outcomeTask("fell-back-earlier"), outcomeTask("good"), outcomeTask("reused"), outcomeTask("reused-locked"), outcomeTask("copy")
	copyTask.TranslationType = config.TranslationTypeCopy
	svc.markOutcome(executedSet, fellBack, good)
	svc.markOutcome(reusedSet, reused, reusedLocked)
	svc.markOutcome(copiedSet, copyTask)
	svc.results.recordFlush(outcomeTarget, "fr", map[string]string{
		"fell-back": "x", "fell-back-earlier": "y", "good": "z", "reused": "r", "reused-locked": "r", "copy": "c",
	}, []string{"fell-back", "fell-back-earlier"})

	id := func(task Task) string { return resultIdentity(svc.projectRoot, task) }
	lock := lockfile.File{
		RunCompleted: map[string]lockfile.RunCompletion{
			id(fellBack):        {SourceHash: "h"},
			id(fellBackEarlier): {SourceHash: "h"},
			id(good):            {SourceHash: "h"},
			id(reusedLocked):    {SourceHash: "h"},
			id(copyTask):        {SourceHash: "h"},
		},
		RunCheckpoint: map[string]lockfile.RunCheckpoint{id(fellBack): {}},
	}
	report := Report{Succeeded: 3, PersistedToLock: 3, Failed: 0}

	planned := []Task{fellBack, fellBackEarlier, good, reused, reusedLocked, copyTask}
	if !svc.reconcileRunResults(planned, &lock, &report) {
		t.Fatal("expected the lock to change")
	}
	for _, task := range []Task{fellBack, fellBackEarlier} {
		if _, ok := lock.RunCompleted[id(task)]; ok {
			t.Errorf("%s is still completed in the lock", task.EntryKey)
		}
	}
	if _, ok := lock.RunCheckpoint[id(fellBack)]; ok {
		t.Error("checkpoint for the fallen-back string was kept")
	}
	for _, task := range []Task{good, reused, reusedLocked, copyTask} {
		if _, ok := lock.RunCompleted[id(task)]; !ok {
			t.Errorf("%s is not completed in the lock", task.EntryKey)
		}
	}
	added := lock.RunCompleted[id(reused)]
	if added.SourceHash != taskLockSourceHash(reused) || added.TaskHash != lockTaskHash(reused) {
		t.Errorf("reused lock entry = %+v", added)
	}
	if lock.RunCompleted[id(reusedLocked)].SourceHash != "h" {
		t.Error("an existing lock entry was overwritten")
	}

	// fell-back: this run's success becomes a failure. fell-back-earlier: an earlier run's entry
	// is removed, so it is a new failure but was never counted in this run's success or persists.
	// reused: one new persist.
	if report.Succeeded != 2 || report.Failed != 2 || report.PersistedToLock != 3 {
		t.Errorf("succeeded=%d failed=%d persisted=%d, want 2, 2, 3", report.Succeeded, report.Failed, report.PersistedToLock)
	}
	if len(report.Failures) != 2 {
		t.Fatalf("failures = %+v", report.Failures)
	}
	for _, failure := range report.Failures {
		if failure.resultCode != EntryErrorRenderFallback || failure.TargetLocale != "fr" || failure.TargetPath != outcomeTarget || failure.Reason == "" {
			t.Errorf("failure = %+v", failure)
		}
	}

	// A second pass finds nothing left to change.
	again := report
	if svc.reconcileRunResults(planned, &lock, &again) {
		// The fallen-back strings are reported again, but the lock must not change.
		t.Error("second reconcile changed the lock")
	}
}

func TestReconcileRunResultsWithoutResultsIsNoop(t *testing.T) {
	svc := newTestService()
	lock := lockfile.File{RunCompleted: map[string]lockfile.RunCompletion{}}
	if svc.reconcileRunResults([]Task{outcomeTask("a")}, &lock, &Report{}) {
		t.Fatal("reconcile without results changed the lock")
	}
}

func TestUnusedPrefillsIgnoresUsedPlannedAndBlank(t *testing.T) {
	r := newRunResults(Input{
		PrefilledEntries:    map[string]string{"used": "x", "planned": "x", "orphan": "x", "blank": "  "},
		PrefilledTargetPath: outcomeTarget,
		PrefilledByLocale: map[string]map[string]string{
			"fr": {"planned": "x", "orphan-fr": "x"},
			"de": {"planned": "x"},
		},
	})
	r.markPrefillUsed("", "used")
	planned := []Task{outcomeTask("planned")}
	got := r.unusedPrefills(planned)
	want := fmt.Sprint([]UnusedPrefills{{Keys: []string{"orphan"}}, {Locale: "de", Keys: []string{"planned"}}, {Locale: "fr", Keys: []string{"orphan-fr"}}})
	if fmt.Sprint(got) != want {
		t.Fatalf("unused = %v, want %v", got, want)
	}
}

func TestFailureResultCode(t *testing.T) {
	cases := []struct {
		name string
		task Task
		err  error
		want string
	}{
		{"whole target", Task{TargetPath: outcomeTarget}, errors.New("disk full"), EntryErrorWriteFailed},
		{"invariant", outcomeTask("a"), fmt.Errorf("retry: %w", &invariantViolationError{msg: "placeholder"}), EntryErrorValidationFailed},
		{"post-translate", outcomeTask("a"), &postTranslateValidationError{msg: "tag"}, EntryErrorValidationFailed},
		{"provider", outcomeTask("a"), errors.New("429"), EntryErrorTranslationFailed},
	}
	for _, c := range cases {
		if got := failureResultCode(c.task, c.err); got != c.want {
			t.Errorf("%s: %q, want %q", c.name, got, c.want)
		}
	}
}

func TestFailureResultReason(t *testing.T) {
	cases := []struct {
		name string
		code string
		err  error
		want string
	}{
		{"timeout", EntryErrorTranslationFailed, fmt.Errorf("translate: %w", context.DeadlineExceeded), "model_timeout"},
		{"unknown provider error", EntryErrorTranslationFailed, errors.New("quotes SECRET"), "model_error"},
		{"mt key refused", EntryErrorTranslationFailed, &mt.Error{Code: mt.ErrorCodeAuthFailed}, "model_auth_failed"},
		{"mt rate limited", EntryErrorTranslationFailed, &mt.Error{Code: mt.ErrorCodeRateLimited}, "model_rate_limited"},
		{"no column", EntryErrorWriteFailed, &targetFlushError{Err: fmt.Errorf("sheet: %w", translationfileparser.ErrXLSXTargetColumnMissing)}, EntryReasonTargetColumnMissing},
		{"disk full", EntryErrorWriteFailed, errors.New("disk full"), ""},
		{"validation", EntryErrorValidationFailed, &postTranslateValidationError{msg: "tag"}, ""},
	}
	for _, c := range cases {
		if got := failureResultReason(c.code, c.err); got != c.want {
			t.Errorf("%s: %q, want %q", c.name, got, c.want)
		}
	}
}

func TestTaskOutcomesCarryTheReason(t *testing.T) {
	svc := newOutcomeService(Input{})
	task := outcomeTask("a")
	svc.markOutcome(executedSet, task)
	outcomes := svc.taskOutcomes([]Task{task}, []Failure{{
		TargetPath: task.TargetPath, TargetLocale: task.TargetLocale, EntryKey: "a", Reason: "429",
		resultCode: EntryErrorTranslationFailed, resultReason: "model_rate_limited",
	}})
	if len(outcomes) != 1 || outcomes[0].err == nil || outcomes[0].err.Reason != "model_rate_limited" {
		t.Fatalf("outcomes = %+v", outcomes)
	}
}

func TestEntriesResultGroupsAndOrders(t *testing.T) {
	svc := newOutcomeService(Input{})
	fr := []Task{outcomeTask("b"), outcomeTask("a#srx.2"), outcomeTask("a#srx.1")}
	de := outcomeTask("z")
	de.TargetLocale, de.TargetPath = "de", "/tmp/out/de.json"
	svc.markOutcome(executedSet, append(fr, de)...)
	svc.results.recordFlush(outcomeTarget, "fr", map[string]string{"b": "B", "a#srx.1": "A1", "a#srx.2": "A2"}, nil)
	svc.results.recordFlush(de.TargetPath, "de", map[string]string{"z": "Z"}, nil)

	result := svc.entriesResult(append([]Task{de}, fr...), nil)
	if len(result.Files) != 2 || result.Files[0].Locale != "de" || result.Files[1].Locale != "fr" {
		t.Fatalf("files = %+v", result.Files)
	}
	// Not HTML: plan order, with sentence spans of one key in span order.
	var keys []string
	for _, entry := range result.Files[1].Entries {
		keys = append(keys, entry.Key)
	}
	if fmt.Sprint(keys) != "[b a#srx.1 a#srx.2]" {
		t.Fatalf("fr keys = %v", keys)
	}
}

func TestEntriesResultWithoutResultsIsEmptyDocument(t *testing.T) {
	result := newTestService().entriesResult([]Task{outcomeTask("a")}, nil)
	if result.SchemaVersion != EntriesResultSchemaVersion || result.Files == nil || len(result.Files) != 0 {
		t.Fatalf("result = %+v", result)
	}
}
