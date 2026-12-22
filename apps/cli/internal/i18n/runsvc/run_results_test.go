package runsvc

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/lockfile"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	config "github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
)

// htmlResultsRun is one HTML source translated to French on disk, with the saved lock kept.
type htmlResultsRun struct {
	svc        *Service
	sourcePath string
	targetPath string
	sources    map[string]string // key -> parsed source text
	mu         sync.Mutex
	requests   []string
	lock       lockfile.File
}

func newHTMLResultsRun(t *testing.T, page string, translate func(source string) string) *htmlResultsRun {
	t.Helper()
	return newFormatResultsRun(t, ".html", translationfileparser.HTMLParser{}.Parse, page, translate)
}

// newFormatResultsRun translates one source file of the given extension to French on disk.
func newFormatResultsRun(t *testing.T, ext string, parse func([]byte) (map[string]string, error), page string, translate func(source string) string) *htmlResultsRun {
	t.Helper()
	dir := t.TempDir()
	run := &htmlResultsRun{sourcePath: filepath.Join(dir, "page"+ext), targetPath: filepath.Join(dir, "fr"+ext)}
	if err := os.WriteFile(run.sourcePath, []byte(page), 0o644); err != nil {
		t.Fatalf("write source: %v", err)
	}
	sources, err := parse([]byte(page))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	run.sources = sources
	cfg := testConfig(run.sourcePath, run.targetPath)
	svc := newTestService()
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) { return &cfg, nil }
	svc.readFile = os.ReadFile
	svc.writeFile = serialWriteFile(func(path string, data []byte) error { return os.WriteFile(path, data, 0o644) })
	svc.saveLock = func(_ string, file lockfile.File) error {
		run.mu.Lock()
		defer run.mu.Unlock()
		run.lock = file
		run.lock.RunCompleted = map[string]lockfile.RunCompletion{}
		for id, completion := range file.RunCompleted {
			run.lock.RunCompleted[id] = completion
		}
		return nil
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		run.mu.Lock()
		run.requests = append(run.requests, req.Source)
		run.mu.Unlock()
		return translate(req.Source), nil
	}
	svc.numCPU = func() int { return 1 }
	run.svc = svc
	return run
}

func (run *htmlResultsRun) keyFor(t *testing.T, source string) string {
	t.Helper()
	for key, text := range run.sources {
		if text == source {
			return key
		}
	}
	t.Fatalf("no segment %q in %q", source, run.sources)
	return ""
}

func (run *htmlResultsRun) completed(t *testing.T, key string) bool {
	t.Helper()
	run.mu.Lock()
	defer run.mu.Unlock()
	for id := range run.lock.RunCompleted {
		if strings.HasSuffix(id, "::"+key) {
			return true
		}
	}
	return false
}

func onlyFile(t *testing.T, report Report) EntriesResultFile {
	t.Helper()
	if report.Entries == nil || report.Entries.SchemaVersion != EntriesResultSchemaVersion || len(report.Entries.Files) != 1 {
		t.Fatalf("entries = %+v", report.Entries)
	}
	return report.Entries.Files[0]
}

func TestRunOutputEntriesHTML(t *testing.T) {
	page := `<html><body><p>Get the <b>app</b> today.</p><table><tr><td>2026</td><td>${coupon}</td><td>Download</td></tr></table><img src="a.png" alt="App Store"></body></html>`
	run := newHTMLResultsRun(t, page, func(source string) string {
		return strings.NewReplacer("Get the ", "Obtenez l'", "app", "application", " today.", " aujourd'hui.").Replace(source)
	})
	downloadKey := run.keyFor(t, "Download")

	report, err := run.svc.Run(context.Background(), Input{
		Workers:           1,
		CollectEntries:    true,
		PrefilledByLocale: map[string]map[string]string{"fr": {downloadKey: "Télécharger"}},
	})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if report.Failed != 0 {
		t.Fatalf("unexpected failures: %+v", report.Failures)
	}
	for _, request := range run.requests {
		if request == "2026" || request == "${coupon}" || request == "Download" {
			t.Fatalf("model was asked to translate %q", request)
		}
	}

	file := onlyFile(t, report)
	if file.Locale != "fr" || !strings.HasSuffix(file.Source, "page.html") || !strings.HasSuffix(file.Target, "fr.html") {
		t.Fatalf("file = %+v", file)
	}
	var keys []string
	for _, entry := range file.Entries {
		keys = append(keys, entry.Key)
	}
	if want := translationfileparser.HTMLEntryKeysInOrder([]byte(page)); !slices.Equal(keys, want) {
		t.Fatalf("entry keys = %q, want document order %q", keys, want)
	}

	byKey := map[string]EntryResult{}
	for _, entry := range file.Entries {
		byKey[entry.Key] = entry
	}
	sentence := byKey[run.keyFor(t, run.sources["html.body.p"])]
	if sentence.Status != EntryStatusTranslated || !strings.Contains(sentence.Value, "Obtenez") || sentence.Error != nil {
		t.Fatalf("sentence = %+v", sentence)
	}
	if year := byKey[run.keyFor(t, "2026")]; year.Status != EntryStatusCopied || year.Value != "2026" {
		t.Fatalf("2026 = %+v", year)
	}
	if token := byKey[run.keyFor(t, "${coupon}")]; token.Status != EntryStatusCopied || token.Value != "${coupon}" {
		t.Fatalf("${coupon} = %+v", token)
	}
	if download := byKey[downloadKey]; download.Status != EntryStatusReused || download.Value != "Télécharger" {
		t.Fatalf("Download = %+v", download)
	}
	// A brand name that stays the same is a translation like any other.
	if alt := byKey["html.body.img.alt"]; alt.Status != EntryStatusTranslated || alt.Value != "App Store" {
		t.Fatalf("alt = %+v", alt)
	}
	for _, key := range keys {
		if !run.completed(t, key) {
			t.Fatalf("lock does not list %q as completed", key)
		}
	}
	if len(report.Entries.UnusedPrefills) != 0 {
		t.Fatalf("unused prefills = %+v", report.Entries.UnusedPrefills)
	}
}

func TestRunTakesRenderFallbacksOutOfTheLock(t *testing.T) {
	page := `<html><body><p>Hello</p><p>World</p></body></html>`
	run := newHTMLResultsRun(t, page, func(string) string { return "Monde" })
	helloKey := run.keyFor(t, "Hello")
	worldKey := run.keyFor(t, "World")

	// A stored translation that adds raw HTML passes the prefill check but not the renderer,
	// which writes the source in its place.
	report, err := run.svc.Run(context.Background(), Input{
		Workers:           1,
		CollectEntries:    true,
		PrefilledByLocale: map[string]map[string]string{"fr": {helloKey: "Bonjour <i>tout</i>"}},
	})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	out, err := os.ReadFile(run.targetPath)
	if err != nil {
		t.Fatalf("read target: %v", err)
	}
	if !strings.Contains(string(out), "Hello") || !strings.Contains(string(out), "Monde") {
		t.Fatalf("target = %s", out)
	}
	if run.completed(t, helloKey) {
		t.Fatalf("lock lists %q, whose file has the source", helloKey)
	}
	if !run.completed(t, worldKey) {
		t.Fatalf("lock does not list %q", worldKey)
	}
	if report.Failed != 1 || len(report.Failures) != 1 || report.Failures[0].EntryKey != helloKey {
		t.Fatalf("failed=%d failures=%+v", report.Failed, report.Failures)
	}
	for _, entry := range onlyFile(t, report).Entries {
		switch entry.Key {
		case helloKey:
			if entry.Status != EntryStatusFailed || entry.Error == nil || entry.Error.Code != EntryErrorRenderFallback || entry.Value != "" {
				t.Fatalf("hello = %+v", entry)
			}
		case worldKey:
			if entry.Status != EntryStatusTranslated || entry.Value != "Monde" {
				t.Fatalf("world = %+v", entry)
			}
		}
	}
}

func TestRunConvertsSplitLayoutHTMLPrefills(t *testing.T) {
	page := `<html><body><p>Hello <strong>bold</strong> world.</p><p>Second <em>line</em> here.</p></body></html>`
	run := newHTMLResultsRun(t, page, strings.ToUpper)

	// Stored under CLI 1.13.4–1.15.x split keys. The second sentence is missing its <em> piece.
	report, err := run.svc.Run(context.Background(), Input{
		Workers:        1,
		CollectEntries: true,
		PrefilledByLocale: map[string]map[string]string{"fr": {
			"html.body.p":        "Bonjour",
			"html.body.p.strong": "gras",
			"html.body.p.2":      "monde.",
			"html.body.p.3":      "Deuxième",
			"html.body.p.4":      "ici.",
		}},
	})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if len(run.requests) != 1 || !strings.HasPrefix(run.requests[0], "Second ") {
		t.Fatalf("model requests = %q, want only the incomplete second sentence", run.requests)
	}
	entries := onlyFile(t, report).Entries
	if len(entries) != 2 {
		t.Fatalf("entries = %+v", entries)
	}
	first, second := entries[0], entries[1]
	if first.Key != "html.body.p" || first.Status != EntryStatusReused || !strings.HasPrefix(first.Value, "Bonjour ") || !strings.HasSuffix(first.Value, " monde.") {
		t.Fatalf("first = %+v", first)
	}
	if second.Key != "html.body.p.2" || second.Status != EntryStatusTranslated || !strings.HasPrefix(second.Value, "SECOND ") {
		t.Fatalf("second = %+v", second)
	}
	out, err := os.ReadFile(run.targetPath)
	if err != nil {
		t.Fatalf("read target: %v", err)
	}
	if !strings.Contains(string(out), "<p>Bonjour <strong>gras</strong> monde.</p>") {
		t.Fatalf("target = %s", out)
	}
	unused := report.Entries.UnusedPrefills
	if len(unused) != 1 || unused[0].Locale != "fr" || !slices.Equal(unused[0].Keys, []string{"html.body.p.3", "html.body.p.4"}) {
		t.Fatalf("unused prefills = %+v", unused)
	}
}

func TestRunOutputEntriesMarksDeferredStringsPending(t *testing.T) {
	page := `<html><body><p>One</p><p>Two</p></body></html>`
	run := newHTMLResultsRun(t, page, strings.ToUpper)
	report, err := run.svc.Run(context.Background(), Input{Workers: 1, CollectEntries: true, MaxTranslations: 1})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	statuses := map[string]int{}
	for _, entry := range onlyFile(t, report).Entries {
		statuses[entry.Status]++
		if entry.Status == EntryStatusPending && (entry.Value != "" || run.completed(t, entry.Key)) {
			t.Fatalf("pending entry %+v has a value or a lock entry", entry)
		}
	}
	if statuses[EntryStatusTranslated] != 1 || statuses[EntryStatusPending] != 1 {
		t.Fatalf("statuses = %v", statuses)
	}
}

func TestRunOutputEntriesReportsProviderFailures(t *testing.T) {
	page := `<html><body><p>Good</p><p>Broken</p></body></html>`
	run := newHTMLResultsRun(t, page, strings.ToUpper)
	translate := run.svc.translate
	run.svc.translate = func(ctx context.Context, req translator.Request) (string, error) {
		if req.Source == "Broken" {
			return "", errors.New("provider unavailable")
		}
		return translate(ctx, req)
	}
	report, err := run.svc.Run(context.Background(), Input{Workers: 1, CollectEntries: true, KeepCompletedOnFailure: true})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	brokenKey, goodKey := run.keyFor(t, "Broken"), run.keyFor(t, "Good")
	for _, entry := range onlyFile(t, report).Entries {
		switch entry.Key {
		case brokenKey:
			if entry.Status != EntryStatusFailed || entry.Error == nil || entry.Error.Code != EntryErrorTranslationFailed || !strings.Contains(entry.Error.Message, "provider unavailable") || entry.Value != "" {
				t.Fatalf("broken = %+v %+v", entry, entry.Error)
			}
		case goodKey:
			if entry.Status != EntryStatusTranslated || entry.Value != "GOOD" {
				t.Fatalf("good = %+v", entry)
			}
		}
	}
	if run.completed(t, brokenKey) || !run.completed(t, goodKey) {
		t.Fatalf("lock = %+v", run.lock.RunCompleted)
	}
}

func TestRunOutputEntriesSecondRunIsSkipped(t *testing.T) {
	page := `<html><body><p>Hello</p><p>2026</p></body></html>`
	run := newHTMLResultsRun(t, page, strings.ToUpper)
	if _, err := run.svc.Run(context.Background(), Input{Workers: 1}); err != nil {
		t.Fatalf("first run: %v", err)
	}
	run.svc.loadLock = func(string) (*lockfile.File, error) {
		run.mu.Lock()
		defer run.mu.Unlock()
		lock := run.lock
		return &lock, nil
	}
	run.requests = nil
	report, err := run.svc.Run(context.Background(), Input{Workers: 1, CollectEntries: true})
	if err != nil {
		t.Fatalf("second run: %v", err)
	}
	if len(run.requests) != 0 {
		t.Fatalf("second run asked the model for %q", run.requests)
	}
	for _, entry := range onlyFile(t, report).Entries {
		if entry.Status != EntryStatusSkipped || entry.Value != "" || entry.Error != nil {
			t.Fatalf("entry = %+v", entry)
		}
	}
}

func TestRunOutputEntriesFlatPrefills(t *testing.T) {
	page := `<html><body><p>Hello</p><p>World</p></body></html>`
	run := newHTMLResultsRun(t, page, strings.ToUpper)
	helloKey := run.keyFor(t, "Hello")
	report, err := run.svc.Run(context.Background(), Input{
		Workers:             1,
		CollectEntries:      true,
		PrefilledTargetPath: run.targetPath,
		PrefilledEntries:    map[string]string{helloKey: "Bonjour", "html.gone": "Parti"},
	})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if !slices.Equal(run.requests, []string{"World"}) {
		t.Fatalf("model requests = %q", run.requests)
	}
	for _, entry := range onlyFile(t, report).Entries {
		if entry.Key == helloKey && (entry.Status != EntryStatusReused || entry.Value != "Bonjour") {
			t.Fatalf("hello = %+v", entry)
		}
	}
	if !run.completed(t, helloKey) {
		t.Fatal("reused string is not in the lock")
	}
	unused := report.Entries.UnusedPrefills
	if len(unused) != 1 || unused[0].Locale != "" || !slices.Equal(unused[0].Keys, []string{"html.gone"}) {
		t.Fatalf("unused = %+v", unused)
	}
}

func TestRunOutputEntriesDryRun(t *testing.T) {
	page := `<html><body><p>Hello</p></body></html>`
	run := newHTMLResultsRun(t, page, strings.ToUpper)
	report, err := run.svc.Run(context.Background(), Input{Workers: 1, CollectEntries: true, DryRun: true})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if len(run.requests) != 0 {
		t.Fatalf("dry run asked the model for %q", run.requests)
	}
	if _, err := os.Stat(run.targetPath); !os.IsNotExist(err) {
		t.Fatalf("dry run wrote the target: %v", err)
	}
	for _, entry := range onlyFile(t, report).Entries {
		if entry.Status != EntryStatusPending {
			t.Fatalf("entry = %+v", entry)
		}
	}
}

var testPlaceholderToken = regexp.MustCompile("\x1e[^\x1e\x1f]*\x1f")

func frenchPrefix(source string) string { return "FR " + source }

// entryByKey runs svc with in and returns the only file's entries by key.
func (run *htmlResultsRun) entriesByKey(t *testing.T, in Input) (Report, map[string]EntryResult) {
	t.Helper()
	in.Workers, in.CollectEntries = 1, true
	report, err := run.svc.Run(context.Background(), in)
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	byKey := map[string]EntryResult{}
	for _, entry := range onlyFile(t, report).Entries {
		byKey[entry.Key] = entry
	}
	if len(byKey) != len(run.sources) {
		t.Fatalf("entries %v, want one per source key %v", byKey, run.sources)
	}
	return report, byKey
}

func (run *htmlResultsRun) target(t *testing.T) string {
	t.Helper()
	out, err := os.ReadFile(run.targetPath)
	if err != nil {
		t.Fatalf("read target: %v", err)
	}
	return string(out)
}

func (run *htmlResultsRun) keyContaining(t *testing.T, text string) string {
	t.Helper()
	for key, source := range run.sources {
		if strings.Contains(source, text) {
			return key
		}
	}
	t.Fatalf("no segment contains %q in %q", text, run.sources)
	return ""
}

// The post-render check works for every template format, not only HTML: a stored translation the
// renderer cannot write is failed and kept out of the lock, and its siblings are unaffected.
func TestRunTakesRenderFallbacksOutOfTheLockInEveryFormat(t *testing.T) {
	cases := []struct {
		name   string
		ext    string
		parse  func([]byte) (map[string]string, error)
		page   string
		broken string // text of the segment whose prefill cannot render
		other  string
		bad    func(source string) string
	}{
		{
			name: "liquid raw html", ext: ".liquid", parse: translationfileparser.LiquidParser{}.Parse,
			page:   "<p>Hello {{ customer.name }}, welcome.</p>\n<p>Goodbye now.</p>\n",
			broken: "Hello", other: "Goodbye",
			bad: func(source string) string { return source + " <i>x</i>" },
		},
		{
			name: "liquid dropped placeholder", ext: ".liquid", parse: translationfileparser.LiquidParser{}.Parse,
			page:   "<p>Hello {{ customer.name }}, welcome.</p>\n<p>Goodbye now.</p>\n",
			broken: "Hello", other: "Goodbye",
			bad: func(source string) string { return testPlaceholderToken.ReplaceAllString(source, "") },
		},
		{
			name: "asciidoc dropped placeholder", ext: ".adoc", parse: translationfileparser.AsciiDocParser{}.Parse,
			page:   "= Guide\n\nRead the `hl init` output first.\n\nSecond paragraph here.\n",
			broken: "Read the", other: "Second",
			bad: func(source string) string { return testPlaceholderToken.ReplaceAllString(source, "") },
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			run := newFormatResultsRun(t, c.ext, c.parse, c.page, frenchPrefix)
			brokenKey, otherKey := run.keyContaining(t, c.broken), run.keyContaining(t, c.other)
			report, entries := run.entriesByKey(t, Input{
				PrefilledByLocale: map[string]map[string]string{"fr": {brokenKey: c.bad(run.sources[brokenKey])}},
			})
			if got := entries[brokenKey]; got.Status != EntryStatusFailed || got.Error == nil || got.Error.Code != EntryErrorRenderFallback || got.Value != "" {
				t.Fatalf("broken = %+v %+v", got, got.Error)
			}
			if got := entries[otherKey]; got.Status != EntryStatusTranslated || !strings.HasPrefix(got.Value, "FR ") {
				t.Fatalf("other = %+v", got)
			}
			if run.completed(t, brokenKey) || !run.completed(t, otherKey) {
				t.Fatalf("lock = %v", run.lock.RunCompleted)
			}
			if want := len(run.sources) - 1; report.Failed != 1 || report.Succeeded != want || report.PersistedToLock != want {
				t.Fatalf("failed=%d succeeded=%d persisted=%d", report.Failed, report.Succeeded, report.PersistedToLock)
			}
			if out := run.target(t); !strings.Contains(out, c.broken) || strings.ContainsAny(out, "\x1e\x1f") {
				t.Fatalf("target = %q", out)
			}
		})
	}
}

// A Markdown or HTML prefill that cannot render is checked before it is used: the string is
// translated instead and the stored key is reported as rejected, never dropped silently.
func TestRunRetranslatesPrefillsThatCannotRender(t *testing.T) {
	cases := []struct {
		name  string
		ext   string
		parse func([]byte) (map[string]string, error)
		page  string
		text  string
		bad   func(source string) string
		keep  []string // markup the written file must keep
	}{
		{
			name: "markdown dropped placeholders", ext: ".md", parse: translationfileparser.MarkdownParser{}.Parse,
			page: "# Guide\n\nRead the [install guide](/install) and `hl init` first.\n", text: "Read the",
			bad:  func(source string) string { return testPlaceholderToken.ReplaceAllString(source, "") },
			keep: []string{"[install guide](/install)", "`hl init`"},
		},
		{
			name: "html dropped placeholder", ext: ".html", parse: translationfileparser.HTMLParser{}.Parse,
			page: `<html><body><p>Get the <b>app</b> now.</p></body></html>`, text: "Get the",
			bad:  func(source string) string { return testPlaceholderToken.ReplaceAllString(source, "") },
			keep: []string{"<b>"},
		},
		{
			name: "html attribute with marker byte", ext: ".html", parse: translationfileparser.HTMLParser{}.Parse,
			page: `<html><body><img src="a.png" alt="App Store"><p>Other text</p></body></html>`, text: "App Store",
			bad:  func(source string) string { return source + "\x1f" },
			keep: []string{`alt="FR App Store"`},
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			run := newFormatResultsRun(t, c.ext, c.parse, c.page, frenchPrefix)
			key := run.keyContaining(t, c.text)
			report, entries := run.entriesByKey(t, Input{
				PrefilledByLocale: map[string]map[string]string{"fr": {key: c.bad(run.sources[key])}},
			})
			if got := entries[key]; got.Status != EntryStatusTranslated || !strings.HasPrefix(got.Value, "FR ") {
				t.Fatalf("entry = %+v", got)
			}
			out := run.target(t)
			for _, markup := range c.keep {
				if !strings.Contains(out, markup) {
					t.Fatalf("target lost %q: %q", markup, out)
				}
			}
			rejected := report.Entries.RejectedPrefills
			if len(rejected) != 1 || rejected[0].Locale != "fr" || !slices.Equal(rejected[0].Keys, []string{key}) {
				t.Fatalf("rejected = %+v", rejected)
			}
			if len(report.Entries.UnusedPrefills) != 0 {
				t.Fatalf("a rejected prefill is also listed unused: %+v", report.Entries.UnusedPrefills)
			}
			if report.Failed != 0 || !run.completed(t, key) {
				t.Fatalf("failed=%d lock=%v", report.Failed, run.lock.RunCompleted)
			}
		})
	}
}

// Model output the renderer cannot write fails validation and is retried, for every format,
// instead of passing and being written as source.
func TestRunRejectsUnrenderableModelOutputInEveryFormat(t *testing.T) {
	cases := []struct {
		name  string
		ext   string
		parse func([]byte) (map[string]string, error)
		page  string
		text  string
		bad   func(source string) string
	}{
		{
			name: "markdown link placeholders reordered", ext: ".md", parse: translationfileparser.MarkdownParser{}.Parse,
			page: "Read the [install guide](/install) first.\n", text: "Read the",
			bad: func(source string) string {
				tokens := testPlaceholderToken.FindAllString(source, -1)
				slices.Reverse(tokens)
				return "Lisez " + strings.Join(tokens, " guide ")
			},
		},
		{
			name: "markdown stray marker", ext: ".md", parse: translationfileparser.MarkdownParser{}.Parse,
			page: "Run `hl init` first.\n", text: "Run",
			bad: func(source string) string { return "FR " + source + "\x1f" },
		},
		{
			name: "mdx stray marker", ext: ".mdx", parse: translationfileparser.MarkdownParser{MDX: true}.Parse,
			page: "Run `hl init` first.\n", text: "Run",
			bad: func(source string) string { return "\x1eFR " + source },
		},
		{
			name: "liquid stray marker", ext: ".liquid", parse: translationfileparser.LiquidParser{}.Parse,
			page: "<p>Hello {{ customer.name }}, welcome.</p>\n", text: "Hello",
			bad: func(source string) string { return "FR " + source + "\x1f" },
		},
		{
			name: "asciidoc stray marker", ext: ".adoc", parse: translationfileparser.AsciiDocParser{}.Parse,
			page: "Read the `hl init` output first.\n", text: "Read the",
			bad: func(source string) string { return "FR " + source + "\x1e" },
		},
		{
			name: "html dropped placeholder", ext: ".html", parse: translationfileparser.HTMLParser{}.Parse,
			page: "<html><body><p>Get the <b>app</b> now.</p></body></html>", text: "Get the",
			bad: func(source string) string { return testPlaceholderToken.ReplaceAllString(source, "") },
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var calls int
			run := newFormatResultsRun(t, c.ext, c.parse, c.page, func(source string) string {
				calls++
				if strings.Contains(source, c.text) {
					return c.bad(source)
				}
				return frenchPrefix(source)
			})
			key := run.keyContaining(t, c.text)
			report, entries := run.entriesByKey(t, Input{})
			got := entries[key]
			if got.Status != EntryStatusFailed || got.Error == nil || got.Error.Code != EntryErrorValidationFailed {
				t.Fatalf("entry = %+v %+v", got, got.Error)
			}
			if calls < 2 {
				t.Fatalf("model called %d times, want a retry", calls)
			}
			if run.completed(t, key) {
				t.Fatal("failed string is in the lock")
			}
			for _, failure := range report.Failures {
				if failure.resultCode == EntryErrorRenderFallback {
					t.Fatalf("output reached the renderer: %+v", failure)
				}
			}
		})
	}
}
