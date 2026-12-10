package runsvc

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/lockfile"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	config "github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
)

const hashedLayoutPage = `<html><body><p>Hello <b>world</b>.</p><p>Bye now</p></body></html>`

// CLI 1.13.3 keyed these segments by hash. The format is frozen, so the keys are too.
const (
	hashedSentenceKey = "html.77b48c7f17353646"
	hashedByeKey      = "html.2defd6b49f162849"
)

func TestRunConvertsHashedHTMLPrefills(t *testing.T) {
	run := newHTMLResultsRun(t, hashedLayoutPage, strings.ToUpper)
	sentence := strings.NewReplacer("Hello", "Bonjour", "world", "monde").Replace(run.sources["html.body.p"])

	_, entries := run.entriesByKey(t, Input{
		PrefilledByLocale: map[string]map[string]string{"fr": {hashedSentenceKey: sentence, hashedByeKey: "Au revoir"}},
	})
	if len(run.requests) != 0 {
		t.Fatalf("model requests = %q", run.requests)
	}
	if got := entries["html.body.p"]; got.Status != EntryStatusReused || got.Value != sentence {
		t.Fatalf("sentence = %+v", got)
	}
	if got := entries["html.body.p.2"]; got.Status != EntryStatusReused || got.Value != "Au revoir" {
		t.Fatalf("bye = %+v", got)
	}
	if out := run.target(t); !strings.Contains(out, "<p>Bonjour <b>monde</b>.</p><p>Au revoir</p>") {
		t.Fatalf("target = %s", out)
	}
}

// A value stored under the current key wins over a hashed one for the same string; the hashed
// one is reported unused rather than dropped.
func TestRunPrefersSentenceKeysOverHashedPrefills(t *testing.T) {
	run := newHTMLResultsRun(t, hashedLayoutPage, strings.ToUpper)
	report, entries := run.entriesByKey(t, Input{
		PrefilledByLocale: map[string]map[string]string{"fr": {"html.body.p.2": "Salut", hashedByeKey: "Au revoir"}},
	})
	if got := entries["html.body.p.2"]; got.Status != EntryStatusReused || got.Value != "Salut" {
		t.Fatalf("bye = %+v", got)
	}
	unused := report.Entries.UnusedPrefills
	if len(unused) != 1 || !slices.Equal(unused[0].Keys, []string{hashedByeKey}) {
		t.Fatalf("unused = %+v", unused)
	}
}

// localeRun is two HTML sources translated to two locales plus a copied locale.
type localeRun struct {
	svc      *Service
	dir      string
	requests atomic.Int64
	mu       sync.Mutex
	lock     lockfile.File
}

func newLocaleRun(t *testing.T, pages map[string]string, translate func(locale, source string) (string, error)) *localeRun {
	t.Helper()
	run := &localeRun{dir: t.TempDir()}
	var files []config.BucketFileMapping
	for name, page := range pages {
		source := filepath.Join(run.dir, "en", name)
		if err := os.MkdirAll(filepath.Dir(source), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(source, []byte(page), 0o644); err != nil {
			t.Fatal(err)
		}
		files = append(files, config.BucketFileMapping{From: source, To: filepath.Join(run.dir, "{{target}}", name)})
	}
	slices.SortFunc(files, func(a, b config.BucketFileMapping) int { return strings.Compare(a.From, b.From) })
	cfg := testConfig("", "")
	cfg.Locales = config.LocaleConfig{Source: "en", Targets: []string{"fr", "de", "fr-CA"}, Copies: map[string]string{"fr-CA": "fr"}}
	cfg.Buckets = map[string]config.BucketConfig{"ui": {Files: files}}
	cfg.Groups = map[string]config.GroupConfig{"default": {Targets: []string{"fr", "de", "fr-CA"}, Buckets: []string{"ui"}}}

	svc := newTestService()
	svc.loadConfig = func(string) (*config.I18NConfig, error) { return &cfg, nil }
	svc.readFile = os.ReadFile
	svc.writeFile = serialWriteFile(func(path string, data []byte) error {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			return err
		}
		return os.WriteFile(path, data, 0o644)
	})
	svc.saveLock = func(_ string, file lockfile.File) error {
		run.mu.Lock()
		defer run.mu.Unlock()
		run.lock = file
		return nil
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		run.requests.Add(1)
		return translate(req.TargetLanguage, req.Source)
	}
	run.svc = svc
	return run
}

func TestRunOutputEntriesAcrossFilesAndLocales(t *testing.T) {
	pages := map[string]string{
		"a.html": `<html><body><p>Alpha <b>one</b>.</p><p>2026</p></body></html>`,
		"b.html": `<html><body><h1>Beta</h1><img src="x.png" alt="App Store"></body></html>`,
	}
	run := newLocaleRun(t, pages, func(locale, source string) (string, error) {
		return strings.ToUpper(locale) + " " + source, nil
	})
	report, err := run.svc.Run(context.Background(), Input{Workers: 3, CollectEntries: true})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if report.Failed != 0 {
		t.Fatalf("failures = %+v", report.Failures)
	}

	var got []string
	values := map[string]string{}
	for _, file := range report.Entries.Files {
		for _, entry := range file.Entries {
			got = append(got, fmt.Sprintf("%s %s %s %s", filepath.Base(file.Source), file.Locale, entry.Key, entry.Status))
			values[file.Locale+" "+filepath.Base(file.Source)+" "+entry.Key] = entry.Value
			if entry.Value == "" {
				t.Errorf("%s %s %s has no value", file.Locale, file.Target, entry.Key)
			}
		}
		if !strings.Contains(file.Target, "/"+file.Locale+"/") {
			t.Errorf("file %+v has another locale's target", file)
		}
	}
	// Files are sorted by target, entries in document order; the copied locale copies fr.
	want := []string{
		"a.html de html.body.p translated", "a.html de html.body.p.2 copied",
		"b.html de html.body.h1 translated", "b.html de html.body.img.alt translated",
		"a.html fr html.body.p translated", "a.html fr html.body.p.2 copied",
		"b.html fr html.body.h1 translated", "b.html fr html.body.img.alt translated",
		"a.html fr-CA html.body.p copied", "a.html fr-CA html.body.p.2 copied",
		"b.html fr-CA html.body.h1 copied", "b.html fr-CA html.body.img.alt copied",
	}
	slices.Sort(want)
	sorted := slices.Clone(got)
	slices.Sort(sorted)
	if !slices.Equal(sorted, want) {
		t.Fatalf("entries:\n%s\nwant:\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
	for key, value := range values {
		if strings.HasPrefix(key, "fr-CA ") {
			if fr := values["fr "+strings.TrimPrefix(key, "fr-CA ")]; value != fr {
				t.Errorf("%s = %q, want the fr value %q", key, value, fr)
			}
		}
	}
	if values["de a.html html.body.p.2"] != "2026" || values["fr b.html html.body.img.alt"] != "FR App Store" {
		t.Fatalf("values = %v", values)
	}
	// Two locales translate a sentence, a heading and an alt text each; 2026 never reaches the model.
	if n := run.requests.Load(); n != 6 {
		t.Fatalf("model requests = %d, want 6", n)
	}
}

func TestRunOutputEntriesResumesFromCheckpoint(t *testing.T) {
	page := `<html><body><p>One</p><p>Two</p></body></html>`
	run := newHTMLResultsRun(t, page, strings.ToUpper)
	twoKey := run.keyFor(t, "Two")
	now := time.Unix(1700000000, 0).UTC()
	id := taskIdentity(run.targetPath, twoKey)
	run.svc.loadLock = func(string) (*lockfile.File, error) {
		return &lockfile.File{
			ActiveRunID: "run_1",
			// The interrupted run finished Two but never wrote the file: completed and checkpointed.
			RunCompleted: map[string]lockfile.RunCompletion{id: {SourceHash: hashSourceText("Two")}},
			RunCheckpoint: map[string]lockfile.RunCheckpoint{id: {
				RunID: "run_1", TargetPath: run.targetPath, SourcePath: run.sourcePath, TargetLocale: "fr",
				EntryKey: twoKey, Value: "Deux", SourceHash: hashSourceText("Two"), UpdatedAt: now,
			}},
		}, nil
	}
	_, entries := run.entriesByKey(t, Input{})
	if !strings.Contains(run.target(t), "<p>ONE</p><p>Deux</p>") {
		t.Fatalf("target = %s", run.target(t))
	}
	if !slices.Equal(run.requests, []string{"One"}) {
		t.Fatalf("model requests = %q", run.requests)
	}
	if got := entries[twoKey]; got.Status != EntryStatusTranslated || got.Value != "Deux" {
		t.Fatalf("resumed = %+v", got)
	}
	if got := entries[run.keyFor(t, "One")]; got.Status != EntryStatusTranslated || got.Value != "ONE" {
		t.Fatalf("one = %+v", got)
	}
}

func TestRunOutputEntriesSRXSpans(t *testing.T) {
	page := `<html><body><p>First sentence. Second sentence. Third one.</p><p>Alone</p></body></html>`
	run := newHTMLResultsRun(t, page, strings.ToUpper)
	report, err := run.svc.Run(context.Background(), Input{Workers: 1, CollectEntries: true, SRX: "default"})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	var keys []string
	for _, entry := range onlyFile(t, report).Entries {
		keys = append(keys, entry.Key)
		if entry.Status != EntryStatusTranslated || entry.Value != strings.ToUpper(entry.Value) || entry.Value == "" {
			t.Errorf("entry = %+v", entry)
		}
	}
	paragraph, alone := run.keyFor(t, "First sentence. Second sentence. Third one."), run.keyFor(t, "Alone")
	want := []string{paragraph + "#srx.0", paragraph + "#srx.1", paragraph + "#srx.2", alone}
	if !slices.Equal(keys, want) {
		t.Fatalf("keys = %q, want %q", keys, want)
	}
	if out := run.target(t); !strings.Contains(out, "FIRST SENTENCE. SECOND SENTENCE. THIRD ONE.") {
		t.Fatalf("target = %s", out)
	}
}

// Without --keep-completed-on-failure a failed string rolls back its siblings' lock entries so the
// next run translates the file again. The results file still says what the written file holds.
func TestRunOutputEntriesRollbackOnFailure(t *testing.T) {
	page := `<html><body><p>Good</p><p>Broken</p></body></html>`
	run := newHTMLResultsRun(t, page, strings.ToUpper)
	translate := run.svc.translate
	run.svc.translate = func(ctx context.Context, req translator.Request) (string, error) {
		if req.Source == "Broken" {
			return "", errors.New("provider unavailable")
		}
		return translate(ctx, req)
	}
	report, entries := run.entriesByKey(t, Input{})
	goodKey, brokenKey := run.keyFor(t, "Good"), run.keyFor(t, "Broken")
	if got := entries[goodKey]; got.Status != EntryStatusTranslated || got.Value != "GOOD" {
		t.Fatalf("good = %+v", got)
	}
	if got := entries[brokenKey]; got.Status != EntryStatusFailed || got.Error.Code != EntryErrorTranslationFailed {
		t.Fatalf("broken = %+v", got)
	}
	if run.completed(t, goodKey) || run.completed(t, brokenKey) {
		t.Fatalf("lock kept entries after rollback: %v", run.lock.RunCompleted)
	}
	if !strings.Contains(run.target(t), "GOOD") {
		t.Fatalf("target = %s", run.target(t))
	}
	if report.Failed != 1 {
		t.Fatalf("failed = %d", report.Failed)
	}
}

// A run whose strings are all prefilled or have nothing to translate writes the lock once per
// string: the prefill-only path and the reconciliation must not both count them.
func TestRunPrefillOnlyCountsEachStringOnce(t *testing.T) {
	page := `<html><body><p>Hello</p><p>World</p><p>2026</p></body></html>`
	run := newHTMLResultsRun(t, page, strings.ToUpper)
	report, entries := run.entriesByKey(t, Input{
		PrefilledByLocale: map[string]map[string]string{"fr": {run.keyFor(t, "Hello"): "Bonjour", run.keyFor(t, "World"): "Monde"}},
	})
	if len(run.requests) != 0 {
		t.Fatalf("model requests = %q", run.requests)
	}
	if report.PersistedToLock != 3 || report.Failed != 0 {
		t.Fatalf("persisted=%d failed=%d", report.PersistedToLock, report.Failed)
	}
	for key, entry := range entries {
		if entry.Status != EntryStatusReused && entry.Status != EntryStatusCopied {
			t.Errorf("%s = %+v", key, entry)
		}
		if !run.completed(t, key) {
			t.Errorf("%s not in the lock", key)
		}
	}
	if !strings.Contains(run.target(t), "<p>Bonjour</p><p>Monde</p><p>2026</p>") {
		t.Fatalf("target = %s", run.target(t))
	}
}

// Prefilled and letterless strings do not count against --max-translations.
func TestRunOutputEntriesMaxTranslationsWithPrefills(t *testing.T) {
	page := `<html><body><p>One</p><p>Two</p><p>Three</p><p>$9.99</p></body></html>`
	run := newHTMLResultsRun(t, page, strings.ToUpper)
	report, entries := run.entriesByKey(t, Input{
		MaxTranslations:   1,
		PrefilledByLocale: map[string]map[string]string{"fr": {run.keyFor(t, "One"): "Un"}},
	})
	statuses := map[string]int{}
	for _, entry := range entries {
		statuses[entry.Status]++
	}
	if statuses[EntryStatusReused] != 1 || statuses[EntryStatusCopied] != 1 || statuses[EntryStatusTranslated] != 1 || statuses[EntryStatusPending] != 1 {
		t.Fatalf("statuses = %v", statuses)
	}
	if len(run.requests) != 1 || report.DeferredByLimit != 1 {
		t.Fatalf("requests=%q deferred=%d", run.requests, report.DeferredByLimit)
	}
}

// Many workers translate, reuse and copy at once; every string still gets exactly the value
// the file holds. Run with -race.
func TestRunOutputEntriesConcurrentWorkers(t *testing.T) {
	var b strings.Builder
	b.WriteString("<html><body>")
	for i := range 60 {
		switch i % 3 {
		case 0:
			fmt.Fprintf(&b, "<p>Sentence <b>%d</b> here.</p>", i)
		case 1:
			fmt.Fprintf(&b, "<p>%d</p>", 1000+i)
		default:
			fmt.Fprintf(&b, "<p>Plain %d</p>", i)
		}
	}
	b.WriteString("</body></html>")
	run := newHTMLResultsRun(t, b.String(), func(source string) string { return "FR " + source })
	prefills := map[string]string{}
	for key, source := range run.sources {
		if strings.HasPrefix(source, "Plain ") {
			prefills[key] = "Simple " + strings.TrimPrefix(source, "Plain ")
		}
	}
	report, err := run.svc.Run(context.Background(), Input{Workers: 8, CollectEntries: true, PrefilledByLocale: map[string]map[string]string{"fr": prefills}})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if report.Failed != 0 {
		t.Fatalf("failures = %+v", report.Failures)
	}
	out := run.target(t)
	entries := onlyFile(t, report).Entries
	if len(entries) != 60 {
		t.Fatalf("entries = %d", len(entries))
	}
	for i, entry := range entries {
		source := run.sources[entry.Key]
		var want string
		switch {
		case strings.HasPrefix(source, "Plain "):
			want = EntryStatusReused
		case strings.HasPrefix(source, "Sentence "):
			want = EntryStatusTranslated
		default:
			want = EntryStatusCopied
		}
		if entry.Status != want || !run.completed(t, entry.Key) {
			t.Errorf("%d %s = %+v, want %s", i, entry.Key, entry, want)
		}
		for _, piece := range testPlaceholderToken.Split(entry.Value, -1) {
			if !strings.Contains(out, piece) {
				t.Errorf("%s value %q is not in the file", entry.Key, entry.Value)
			}
		}
	}
	if len(run.requests) != 20 {
		t.Fatalf("model requests = %d, want 20", len(run.requests))
	}
}
