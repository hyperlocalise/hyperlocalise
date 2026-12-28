//go:build cgo_hunspell

package hunspell

import (
	"errors"
	"os"
	"path/filepath"
	"sync"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/spellcheck"
)

func testDictionaries(t *testing.T, folder string) *Dictionaries {
	t.Helper()
	registry := spellcheck.NewRegistry(map[string]spellcheck.DictionaryFiles{"en-US": {AffFile: "test.aff", DicFile: "test.dic"}})
	dictionaries, err := OpenDictionaries(filepath.Join("testdata", folder), registry)
	if err != nil {
		t.Fatalf("OpenDictionaries() error = %v", err)
	}
	return dictionaries
}

func TestDictionariesAnswerSeveralGoroutines(t *testing.T) {
	dictionaries := testDictionaries(t, "valid")
	if !dictionaries.Supports("en-US") || dictionaries.Supports("fr-FR") {
		t.Fatal("Supports() should be true for en-US only")
	}
	var wait sync.WaitGroup
	for range 8 {
		wait.Go(func() {
			known, err := dictionaries.Spell("en-US", "hello")
			if err != nil || !known {
				t.Errorf("Spell(hello) = %v, %v, want true", known, err)
			}
			known, err = dictionaries.Spell("en-US", "helo")
			if err != nil || known {
				t.Errorf("Spell(helo) = %v, %v, want false", known, err)
			}
			suggestions, err := dictionaries.Suggest("en-US", "helo")
			if err != nil || len(suggestions) == 0 || suggestions[0] != "hello" {
				t.Errorf("Suggest(helo) = %v, %v, want hello first", suggestions, err)
			}
		})
	}
	wait.Wait()
}

func TestDictionariesWithTheSameFilesAreLoadedOnce(t *testing.T) {
	files := spellcheck.DictionaryFiles{AffFile: "test.aff", DicFile: "test.dic"}
	registry := spellcheck.NewRegistry(map[string]spellcheck.DictionaryFiles{"en": files, "en-US": files})
	dictionaries, err := OpenDictionaries(filepath.Join("testdata", "valid"), registry)
	if err != nil {
		t.Fatalf("OpenDictionaries() error = %v", err)
	}
	if known, err := dictionaries.Spell("en", "hello"); err != nil || !known {
		t.Errorf("Spell(hello) = %v, %v, want true", known, err)
	}
	if dictionaries.byLocale["en"] != dictionaries.byLocale["en-US"] {
		t.Error("two locales with the same files should share one dictionary")
	}
}

func TestDictionariesReportWhatTheyCannotRead(t *testing.T) {
	if _, err := testDictionaries(t, "no_set").Spell("en-US", "hello"); err == nil {
		t.Error("Spell() with an unreadable dictionary should fail")
	}
	if _, err := testDictionaries(t, "valid").Spell("fr-FR", "bonjour"); !errors.Is(err, spellcheck.ErrUnsupportedLocale) {
		t.Errorf("Spell() error = %v, want ErrUnsupportedLocale", err)
	}
	registry := spellcheck.NewRegistry(map[string]spellcheck.DictionaryFiles{"en-US": {AffFile: "test.aff", DicFile: "test.dic"}})
	if _, err := OpenDictionaries(t.TempDir(), registry); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("OpenDictionaries() error = %v, want ErrNotExist", err)
	}
}
