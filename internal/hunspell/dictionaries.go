//go:build cgo_hunspell

package hunspell

import (
	"fmt"
	"os"
	"path/filepath"
	"sync"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/spellcheck"
)

// Dictionaries holds the dictionaries of a folder. Each is loaded when a word of its locale is
// first looked up, and then stays loaded: all of them together take several hundred megabytes.
// It is safe for concurrent use.
type Dictionaries struct {
	byLocale map[string]*lazyDictionary
}

type lazyDictionary struct {
	affPath, dicPath string

	// mu also guards the dictionary itself, which is not safe for concurrent use.
	mu      sync.Mutex
	dict    *Dictionary
	loadErr error
}

// OpenDictionaries finds the dictionaries of the registry's locales in dir. It fails when one is
// missing, because the words of that locale would go unchecked.
func OpenDictionaries(dir string, registry *spellcheck.Registry) (*Dictionaries, error) {
	dictionaries := &Dictionaries{byLocale: map[string]*lazyDictionary{}}
	// Locales with the same files share one dictionary, so it is in memory once.
	byFiles := map[spellcheck.DictionaryFiles]*lazyDictionary{}
	for _, locale := range registry.SupportedLocales() {
		files, err := registry.Resolve(locale)
		if err != nil {
			return nil, err
		}
		if shared := byFiles[files]; shared != nil {
			dictionaries.byLocale[locale] = shared
			continue
		}
		dictionary := &lazyDictionary{affPath: filepath.Join(dir, files.AffFile), dicPath: filepath.Join(dir, files.DicFile)}
		for _, path := range []string{dictionary.affPath, dictionary.dicPath} {
			if _, err := os.Stat(path); err != nil {
				return nil, fmt.Errorf("hunspell: dictionary of %s: %w", locale, err)
			}
		}
		dictionaries.byLocale[locale], byFiles[files] = dictionary, dictionary
	}
	return dictionaries, nil
}

// Supports reports whether the locale has a dictionary.
func (d *Dictionaries) Supports(locale string) bool {
	return d.byLocale[locale] != nil
}

// Spell reports whether the locale's dictionary has the word.
func (d *Dictionaries) Spell(locale, word string) (bool, error) {
	var known bool
	err := d.with(locale, func(dict *Dictionary) (err error) {
		known, err = dict.Spell(word)
		return err
	})
	return known, err
}

// Suggest returns the locale's suggestions for a misspelled word.
func (d *Dictionaries) Suggest(locale, word string) ([]string, error) {
	var suggestions []string
	err := d.with(locale, func(dict *Dictionary) (err error) {
		suggestions, err = dict.Suggest(word)
		return err
	})
	return suggestions, err
}

func (d *Dictionaries) with(locale string, use func(*Dictionary) error) error {
	dictionary := d.byLocale[locale]
	if dictionary == nil {
		return fmt.Errorf("%w: %q", spellcheck.ErrUnsupportedLocale, locale)
	}
	dictionary.mu.Lock()
	defer dictionary.mu.Unlock()
	if dictionary.dict == nil && dictionary.loadErr == nil {
		// A dictionary that cannot be read is not tried again.
		dictionary.dict, dictionary.loadErr = New(dictionary.affPath, dictionary.dicPath)
	}
	if dictionary.loadErr != nil {
		return dictionary.loadErr
	}
	return use(dictionary.dict)
}
