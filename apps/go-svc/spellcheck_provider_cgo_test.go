//go:build cgo_hunspell

package main

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/hunspell"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/spellcheck"
)

var (
	validDictDir     = filepath.Join("..", "..", "internal", "hunspell", "testdata", "valid")
	malformedDictDir = filepath.Join("..", "..", "internal", "hunspell", "testdata", "malformed")
	nonUTF8DictDir   = filepath.Join("..", "..", "internal", "hunspell", "testdata", "non_utf8")
	noSetDictDir     = filepath.Join("..", "..", "internal", "hunspell", "testdata", "no_set")
)

func newTestHunspellChecker(t *testing.T, dictDir string, dictionaries map[string]spellcheck.DictionaryFiles) *hunspellSpellChecker {
	t.Helper()

	registry := spellcheck.NewRegistry(dictionaries)
	checker := newHunspellSpellChecker(dictDir, registry)
	t.Cleanup(func() {
		if err := checker.Close(); err != nil {
			t.Errorf("Close() error = %v, want nil", err)
		}
	})
	return checker
}

func writeFixtureCopy(t *testing.T, dstDir, dstBase, srcDir string) {
	t.Helper()

	for _, ext := range []string{"aff", "dic"} {
		data, err := os.ReadFile(filepath.Join(srcDir, "test."+ext))
		if err != nil {
			t.Fatalf("read fixture: %v", err)
		}
		if err := os.WriteFile(filepath.Join(dstDir, dstBase+"."+ext), data, 0o600); err != nil {
			t.Fatalf("write fixture copy: %v", err)
		}
	}
}

func TestHunspellSpellCheckerCheckSupportedLocale(t *testing.T) {
	checker := newTestHunspellChecker(t, validDictDir, map[string]spellcheck.DictionaryFiles{
		"xx-YY": {AffFile: "test.aff", DicFile: "test.dic"},
	})

	tests := []struct {
		name string
		word string
		want []SpellingIssue
	}{
		{name: "known word has no issues", word: "hello", want: nil},
		{name: "misspelling produces an issue with suggestions", word: "helo", want: []SpellingIssue{{Word: spellcheck.Word{Text: "helo"}, Suggestions: []string{"hello"}}}},
		{name: "word absent from the dictionary has no suggestions", word: "zzzqqqxxx", want: []SpellingIssue{{Word: spellcheck.Word{Text: "zzzqqqxxx"}, Suggestions: nil}}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := checker.Check(context.Background(), "xx-YY", spellcheck.NewWords(tt.word))
			if err != nil {
				t.Fatalf("Check() error = %v, want nil", err)
			}
			if !reflect.DeepEqual(got, tt.want) {
				t.Errorf("Check(%q) = %+v, want %+v", tt.word, got, tt.want)
			}
		})
	}
}

func TestHunspellSpellCheckerCheckReportsEveryIssueAndLimitsSuggestions(t *testing.T) {
	checker := newTestHunspellChecker(t, validDictDir, map[string]spellcheck.DictionaryFiles{
		"xx-YY": {AffFile: "test.aff", DicFile: "test.dic"},
	})

	// "helo" has a suggestion. It comes first in one call and after the limit in the other.
	var unknown []string
	for i := 0; i < maxSpellingIssues+3; i++ {
		unknown = append(unknown, "zzq"+strings.Repeat("x", i+1))
	}
	for _, tt := range []struct {
		name            string
		words           []string
		wantSuggestions []string
	}{
		{name: "within the suggestion limit", words: append([]string{"hello", "helo"}, unknown...), wantSuggestions: []string{"hello"}},
		{name: "past the suggestion limit", words: append(append([]string{"hello"}, unknown...), "helo")},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got, err := checker.Check(context.Background(), "xx-YY", spellcheck.NewWords(tt.words...))
			if err != nil {
				t.Fatalf("Check() error = %v, want nil", err)
			}
			gotWords := make([]string, 0, len(got))
			for _, issue := range got {
				gotWords = append(gotWords, issue.Word.Text)
				if issue.Word.Text == "helo" && !reflect.DeepEqual(issue.Suggestions, tt.wantSuggestions) {
					t.Errorf("suggestions for helo = %v, want %v", issue.Suggestions, tt.wantSuggestions)
				}
			}
			if !reflect.DeepEqual(gotWords, tt.words[1:]) {
				t.Errorf("flagged words = %v, want every misspelling in source order: %v", gotWords, tt.words[1:])
			}
		})
	}
}

func TestHunspellSpellCheckerCheckDeduplicatesRepeatedWords(t *testing.T) {
	checker := newTestHunspellChecker(t, validDictDir, map[string]spellcheck.DictionaryFiles{
		"xx-YY": {AffFile: "test.aff", DicFile: "test.dic"},
	})

	got, err := checker.Check(context.Background(), "xx-YY", spellcheck.NewWords(
		"helo", "hello", "helo", "helo", "zzzqqqxxx", "hello", "zzzqqqxxx",
	))
	if err != nil {
		t.Fatalf("Check() error = %v, want nil", err)
	}

	want := []SpellingIssue{
		{Word: spellcheck.Word{Text: "helo"}, Suggestions: []string{"hello"}},
		{Word: spellcheck.Word{Text: "zzzqqqxxx"}, Suggestions: nil},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("Check() = %+v, want %+v", got, want)
	}
}

func TestHunspellSpellCheckerCheckUnsupportedLocale(t *testing.T) {
	checker := newTestHunspellChecker(t, validDictDir, map[string]spellcheck.DictionaryFiles{
		"xx-YY": {AffFile: "test.aff", DicFile: "test.dic"},
	})

	_, err := checker.Check(context.Background(), "zz-WW", spellcheck.NewWords("hello"))
	if !errors.Is(err, spellcheck.ErrUnsupportedLocale) {
		t.Fatalf("Check() error = %v, want error wrapping spellcheck.ErrUnsupportedLocale", err)
	}
}

func TestHunspellSpellCheckerCheckPropagatesContextCancellation(t *testing.T) {
	checker := newTestHunspellChecker(t, validDictDir, map[string]spellcheck.DictionaryFiles{
		"xx-YY": {AffFile: "test.aff", DicFile: "test.dic"},
	})

	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	_, err := checker.Check(ctx, "xx-YY", spellcheck.NewWords("hello"))
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("Check() error = %v, want error wrapping context.Canceled", err)
	}
}

func TestNewHunspellSpellCheckerPartialLoadFromFixtures(t *testing.T) {
	dir := t.TempDir()
	writeFixtureCopy(t, dir, "locale-ok", validDictDir)
	writeFixtureCopy(t, dir, "locale-bad", noSetDictDir)

	checker := newTestHunspellChecker(t, dir, map[string]spellcheck.DictionaryFiles{
		"aa-AA": {AffFile: "locale-ok.aff", DicFile: "locale-ok.dic"},
		"zz-ZZ": {AffFile: "locale-bad.aff", DicFile: "locale-bad.dic"},
	})

	got, err := checker.Check(context.Background(), "aa-AA", spellcheck.NewWords("hello"))
	if err != nil {
		t.Fatalf("Check(aa-AA) error = %v, want nil", err)
	}
	if len(got) != 0 {
		t.Errorf("Check(aa-AA, %q) = %+v, want no issues", "hello", got)
	}

	_, err = checker.Check(context.Background(), "zz-ZZ", spellcheck.NewWords("hello"))
	if !errors.Is(err, spellcheck.ErrUnsupportedLocale) {
		t.Fatalf("Check(zz-ZZ) error = %v, want error wrapping spellcheck.ErrUnsupportedLocale", err)
	}
}

func TestHunspellSpellCheckerChecksAreIsolatedPerLocale(t *testing.T) {
	dir := t.TempDir()
	writeFixtureCopy(t, dir, "locale-a", validDictDir)
	writeFixtureCopy(t, dir, "locale-b", malformedDictDir)

	checker := newTestHunspellChecker(t, dir, map[string]spellcheck.DictionaryFiles{
		"aa-AA": {AffFile: "locale-a.aff", DicFile: "locale-a.dic"},
		"bb-BB": {AffFile: "locale-b.aff", DicFile: "locale-b.dic"},
	})

	gotA, err := checker.Check(context.Background(), "aa-AA", spellcheck.NewWords("hello"))
	if err != nil {
		t.Fatalf("Check(aa-AA) error = %v, want nil", err)
	}
	if len(gotA) != 0 {
		t.Errorf("Check(aa-AA, %q) = %+v, want no issues (word is in this locale's dictionary)", "hello", gotA)
	}

	_, err = checker.Check(context.Background(), "bb-BB", spellcheck.NewWords("hello"))
	if !errors.Is(err, spellcheck.ErrUnsupportedLocale) {
		t.Fatalf("Check(bb-BB) error = %v, want error wrapping spellcheck.ErrUnsupportedLocale (malformed header must skip the locale, not flag every word)", err)
	}
}

func TestNewHunspellSpellCheckerSkipsMissingDictionaryFile(t *testing.T) {
	registry := spellcheck.NewRegistry(map[string]spellcheck.DictionaryFiles{
		"xx-YY": {AffFile: "does-not-exist.aff", DicFile: "does-not-exist.dic"},
	})

	checker := newHunspellSpellChecker(t.TempDir(), registry)
	t.Cleanup(func() {
		if err := checker.Close(); err != nil {
			t.Errorf("Close() error = %v, want nil", err)
		}
	})

	_, err := checker.Check(context.Background(), "xx-YY", spellcheck.NewWords("hello"))
	if !errors.Is(err, spellcheck.ErrUnsupportedLocale) {
		t.Fatalf("Check() error = %v, want error wrapping spellcheck.ErrUnsupportedLocale for a locale whose files are missing", err)
	}
}

func TestNewHunspellSpellCheckerLoadsISO88591Dictionary(t *testing.T) {
	checker := newTestHunspellChecker(t, nonUTF8DictDir, map[string]spellcheck.DictionaryFiles{
		"de-DE": {AffFile: "test.aff", DicFile: "test.dic"},
	})

	got, err := checker.Check(context.Background(), "de-DE", spellcheck.NewWords("hello"))
	if err != nil {
		t.Fatalf("Check() error = %v, want nil (ISO8859-1 dictionaries are transcoded to UTF-8)", err)
	}
	if len(got) != 0 {
		t.Errorf("Check() = %+v, want no issues for a word present in the ISO8859-1 dictionary", got)
	}
}

func TestNewHunspellSpellCheckerSkipsInvalidDictionary(t *testing.T) {
	unknownDir := t.TempDir()
	if err := os.WriteFile(filepath.Join(unknownDir, "test.aff"), []byte("SET EBCDIC\n"), 0o600); err != nil {
		t.Fatalf("write unknown-encoding aff: %v", err)
	}
	if err := os.WriteFile(filepath.Join(unknownDir, "test.dic"), []byte("1\nhello\n"), 0o600); err != nil {
		t.Fatalf("write unknown-encoding dic: %v", err)
	}

	tests := []struct {
		name    string
		dictDir string
	}{
		{name: "unknown encoding", dictDir: unknownDir},
		{name: "missing SET declaration", dictDir: noSetDictDir},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			registry := spellcheck.NewRegistry(map[string]spellcheck.DictionaryFiles{
				"xx-YY": {AffFile: "test.aff", DicFile: "test.dic"},
			})

			checker := newHunspellSpellChecker(tt.dictDir, registry)
			t.Cleanup(func() {
				if err := checker.Close(); err != nil {
					t.Errorf("Close() error = %v, want nil", err)
				}
			})

			_, err := checker.Check(context.Background(), "xx-YY", spellcheck.NewWords("hello"))
			if !errors.Is(err, spellcheck.ErrUnsupportedLocale) {
				t.Fatalf("Check() error = %v, want error wrapping spellcheck.ErrUnsupportedLocale for a locale whose dictionary failed to load", err)
			}
		})
	}
}

func TestNewHunspellSpellCheckerKeepsLoadedLocalesWhenOneFails(t *testing.T) {
	original := newHunspellDictionary
	t.Cleanup(func() { newHunspellDictionary = original })

	syntheticErr := errors.New("synthetic dictionary load failure")

	newHunspellDictionary = func(affPath, dicPath string) (*hunspell.Dictionary, error) {
		if strings.Contains(affPath, "fail") {
			return nil, syntheticErr
		}
		return original(affPath, dicPath)
	}

	registry := spellcheck.NewRegistry(map[string]spellcheck.DictionaryFiles{
		"aa-AA": {AffFile: "test.aff", DicFile: "test.dic"},
		"bb-BB": {AffFile: "test.aff", DicFile: "test.dic"},
		"cc-CC": {AffFile: "fail.aff", DicFile: "test.dic"},
	})

	dir := t.TempDir()
	writeFixtureCopy(t, dir, "test", validDictDir)
	writeFixtureCopy(t, dir, "fail", validDictDir)
	checker := newHunspellSpellChecker(dir, registry)
	t.Cleanup(func() {
		if err := checker.Close(); err != nil {
			t.Errorf("Close() error = %v, want nil", err)
		}
	})

	got, err := checker.Check(context.Background(), "aa-AA", spellcheck.NewWords("hello"))
	if err != nil {
		t.Fatalf("Check(aa-AA) error = %v, want nil (a later locale failure must not drop locales that already loaded)", err)
	}
	if len(got) != 0 {
		t.Errorf("Check(aa-AA, %q) = %+v, want no issues", "hello", got)
	}

	_, err = checker.Check(context.Background(), "cc-CC", spellcheck.NewWords("hello"))
	if !errors.Is(err, spellcheck.ErrUnsupportedLocale) {
		t.Fatalf("Check(cc-CC) error = %v, want error wrapping spellcheck.ErrUnsupportedLocale for the failed locale", err)
	}
}

func TestHunspellSpellCheckerLoadsADictionaryOnFirstUse(t *testing.T) {
	original := newHunspellDictionary
	t.Cleanup(func() { newHunspellDictionary = original })

	var loaded []string
	newHunspellDictionary = func(affPath, dicPath string) (*hunspell.Dictionary, error) {
		loaded = append(loaded, filepath.Base(affPath))
		if strings.HasSuffix(affPath, "bad.aff") {
			return nil, errors.New("synthetic dictionary load failure")
		}
		return original(affPath, dicPath)
	}

	dir := t.TempDir()
	dictionaries := map[string]spellcheck.DictionaryFiles{}
	for locale, name := range map[string]string{"aa-AA": "used", "bb-BB": "unused", "cc-CC": "variant", "cc-DD": "bad"} {
		writeFixtureCopy(t, dir, name, validDictDir)
		dictionaries[locale] = spellcheck.DictionaryFiles{AffFile: name + ".aff", DicFile: name + ".dic"}
	}
	checker := newTestHunspellChecker(t, dir, dictionaries)
	if loaded != nil {
		t.Fatalf("loaded %v at startup, want nothing", loaded)
	}

	check := func(locale, target, source string) []SpellingIssue {
		t.Helper()
		issues, err := checker.Check(context.Background(), locale, spellcheck.WordsToCheck(target, source, spellcheck.AcceptedWords{}))
		if err != nil {
			t.Fatalf("Check(%s) error = %v, want nil", locale, err)
		}
		return issues
	}
	for range 2 {
		check("aa-AA", "hello", "")
	}
	if want := []string{"used.aff"}; !reflect.DeepEqual(loaded, want) {
		t.Errorf("loaded %v, want %v", loaded, want)
	}

	// The source word is looked up in the variant, which cannot be read.
	for range 2 {
		if issues := check("cc-CC", "Crowdin", "Crowdin"); len(issues) != 0 {
			t.Errorf("Check(cc-CC) = %+v, want no issues", issues)
		}
		if _, err := checker.Check(context.Background(), "cc-DD", spellcheck.NewWords("hello")); !errors.Is(err, spellcheck.ErrUnsupportedLocale) {
			t.Errorf("Check(cc-DD) error = %v, want error wrapping spellcheck.ErrUnsupportedLocale", err)
		}
	}
	if want := []string{"used.aff", "variant.aff", "bad.aff"}; !reflect.DeepEqual(loaded, want) {
		t.Errorf("loaded %v, want each used dictionary tried once: %v", loaded, want)
	}
}

func TestHunspellSpellCheckerSharesADictionaryBetweenLocales(t *testing.T) {
	files := spellcheck.DictionaryFiles{AffFile: "test.aff", DicFile: "test.dic"}
	checker := newTestHunspellChecker(t, validDictDir, map[string]spellcheck.DictionaryFiles{"en": files, "en-US": files})
	if checker.handles["en"] != checker.handles["en-US"] {
		t.Error("two locales with the same files should share one dictionary")
	}
	issues, err := checker.Check(context.Background(), "en", spellcheck.NewWords("hello", "helo"))
	if err != nil || len(issues) != 1 {
		t.Errorf("Check(en) = %+v, %v, want one issue", issues, err)
	}
}

func TestHunspellSpellCheckerCloseIsIdempotentAndClosesEveryHandle(t *testing.T) {
	registry := spellcheck.NewRegistry(map[string]spellcheck.DictionaryFiles{
		"aa-AA": {AffFile: "test.aff", DicFile: "test.dic"},
		"bb-BB": {AffFile: "test.aff", DicFile: "test.dic"},
	})

	checker := newHunspellSpellChecker(validDictDir, registry)

	if err := checker.Close(); err != nil {
		t.Fatalf("first Close() error = %v, want nil", err)
	}
	if err := checker.Close(); err != nil {
		t.Fatalf("second Close() error = %v, want nil (idempotent)", err)
	}

	if _, err := checker.Check(context.Background(), "aa-AA", spellcheck.NewWords("hello")); err == nil {
		t.Error("Check() after Close() error = nil, want a non-nil error since the underlying handle is closed")
	}
}

func TestNewSpellCheckerStartsWhenDictionariesAreMissing(t *testing.T) {
	checker, closeFn, err := newSpellChecker(t.TempDir())
	if err != nil {
		t.Fatalf("newSpellChecker() error = %v, want nil (missing dictionaries must not fail startup)", err)
	}
	if checker == nil {
		t.Fatal("newSpellChecker() checker = nil, want a checker that skips spelling")
	}
	if closeFn == nil {
		t.Fatal("newSpellChecker() closeFn is nil, want a close function")
	}
	t.Cleanup(func() {
		if err := closeFn(); err != nil {
			t.Errorf("closeFn() error = %v, want nil", err)
		}
	})

	_, err = checker.Check(context.Background(), "de-DE", spellcheck.NewWords("Hallo"))
	if !errors.Is(err, spellcheck.ErrUnsupportedLocale) {
		t.Fatalf("Check() error = %v, want error wrapping spellcheck.ErrUnsupportedLocale when no dictionaries loaded", err)
	}
}

func TestHunspellSpellCheckerCheckConcurrent(t *testing.T) {
	checker := newTestHunspellChecker(t, validDictDir, map[string]spellcheck.DictionaryFiles{
		"aa-AA": {AffFile: "test.aff", DicFile: "test.dic"},
		"bb-BB": {AffFile: "test.aff", DicFile: "test.dic"},
	})

	locales := []string{"aa-AA", "bb-BB"}
	words := []string{"hello", "helo", "zzzqqqxxx", "apple", "appel"}

	const goroutines = 50
	var wg sync.WaitGroup
	for i := 0; i < goroutines; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			locale := locales[i%len(locales)]
			word := words[i%len(words)]
			if _, err := checker.Check(context.Background(), locale, spellcheck.NewWords(word)); err != nil {
				t.Errorf("Check(%q, %q) error = %v, want nil", locale, word, err)
			}
		}(i)
	}
	wg.Wait()
}

func TestHunspellSpellCheckerAcceptsSourceWordsAcrossVariants(t *testing.T) {
	checker := newIntegrationSpellChecker(t)
	check := func(target, source string) []string {
		words := spellcheck.WordsToCheck(target, source, spellcheck.AcceptedWords{})
		issues, err := checker.Check(context.Background(), integrationLocaleEnGB, words)
		if err != nil {
			t.Fatalf("Check() error = %v, want nil", err)
		}
		var flagged []string
		for _, issue := range issues {
			flagged = append(flagged, issue.Word.Text)
		}
		return flagged
	}

	if got := check("please update Crowdin", "please update Crowdin"); got != nil {
		t.Errorf("flagged %v, want nothing for a word from the source", got)
	}
	if got, want := check("please update Crowdin", "please update"), []string{"Crowdin"}; !reflect.DeepEqual(got, want) {
		t.Errorf("flagged %v, want %v for a word missing from the source", got, want)
	}
	if got, want := check("please update color", "please update color"), []string{"color"}; !reflect.DeepEqual(got, want) {
		t.Errorf("flagged %v, want %v for the en-US spelling in en-GB", got, want)
	}
}
