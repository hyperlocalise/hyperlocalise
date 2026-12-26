//go:build cgo_hunspell

package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/hunspell"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/spellcheck"
	"golang.org/x/text/unicode/norm"
)

var newHunspellDictionary = hunspell.New

// localeHandle loads its dictionary when a word is first looked up. All of them
// together take several hundred megabytes, and one server rarely sees every
// language.
type localeHandle struct {
	locale  string
	affPath string
	dicPath string

	mu      sync.Mutex
	dict    *hunspell.Dictionary
	loadErr error
}

type hunspellSpellChecker struct {
	handles map[string]*localeHandle
	// siblings holds the regional variants of each locale that have files.
	siblings map[string][]string
}

var _ SpellChecker = (*hunspellSpellChecker)(nil)

func newHunspellSpellChecker(dictDir string, registry *spellcheck.Registry) *hunspellSpellChecker {
	locales := registry.SupportedLocales()
	handles := make(map[string]*localeHandle, len(locales))
	// Locales with the same files share one handle, so the dictionary is in memory once.
	byFiles := make(map[spellcheck.DictionaryFiles]*localeHandle, len(locales))

	for _, locale := range locales {
		files, err := registry.Resolve(locale)
		if err != nil {
			slog.Warn("spellcheck: dictionary resolve failed",
				"locale", locale,
				"error", err,
			)
			continue
		}

		if shared, ok := byFiles[files]; ok {
			handles[locale] = shared
			continue
		}

		handle := &localeHandle{
			locale:  locale,
			affPath: filepath.Join(dictDir, files.AffFile),
			dicPath: filepath.Join(dictDir, files.DicFile),
		}
		if err := handle.checkFiles(); err != nil {
			slog.Warn("spellcheck: dictionary file missing",
				"locale", locale,
				"error", err,
			)
			continue
		}
		handles[locale], byFiles[files] = handle, handle
	}

	if len(handles) == 0 {
		slog.Warn("spellcheck: no dictionaries found; spelling will be skipped for all locales")
	} else if len(handles) < len(locales) {
		slog.Warn("spellcheck: found a subset of dictionaries",
			"found", len(handles),
			"configured", len(locales),
		)
	} else {
		slog.Info("spellcheck: dictionaries found", "found", len(handles))
	}

	siblings := make(map[string][]string, len(handles))
	for locale := range handles {
		for _, sibling := range registry.Siblings(locale) {
			if _, ok := handles[sibling]; ok {
				siblings[locale] = append(siblings[locale], sibling)
			}
		}
	}

	return &hunspellSpellChecker{handles: handles, siblings: siblings}
}

func (h *localeHandle) checkFiles() error {
	for _, path := range []string{h.affPath, h.dicPath} {
		if _, err := os.Stat(path); err != nil {
			return err
		}
	}
	return nil
}

// load returns the dictionary, and reads it on the first call. A dictionary that
// cannot be read is not tried again. The caller holds h.mu.
func (h *localeHandle) load() (*hunspell.Dictionary, error) {
	if h.dict != nil || h.loadErr != nil {
		return h.dict, h.loadErr
	}
	start := time.Now()
	dict, err := newHunspellDictionary(h.affPath, h.dicPath)
	if err != nil {
		slog.Warn("spellcheck: dictionary load failed",
			"locale", h.locale,
			"aff_path", h.affPath,
			"dic_path", h.dicPath,
			"error", err,
		)
		h.loadErr = fmt.Errorf("%w: %q: %w", spellcheck.ErrUnsupportedLocale, h.locale, err)
		return nil, h.loadErr
	}
	slog.Info("spellcheck: dictionary loaded",
		"locale", h.locale,
		"duration_ms", time.Since(start).Milliseconds(),
	)
	h.dict = dict
	return dict, nil
}

func (h *localeHandle) ensureLoaded() error {
	h.mu.Lock()
	defer h.mu.Unlock()
	_, err := h.load()
	return err
}

func (h *localeHandle) close() error {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.dict == nil {
		h.loadErr = hunspell.ErrClosed
		return nil
	}
	return h.dict.Close()
}

func closeHandles(handles map[string]*localeHandle) error {
	var errs []error
	for locale, h := range handles {
		if err := h.close(); err != nil {
			errs = append(errs, fmt.Errorf("locale %q: %w", locale, err))
		}
	}
	return errors.Join(errs...)
}

func (c *hunspellSpellChecker) Check(ctx context.Context, locale string, words []spellcheck.Word) ([]SpellingIssue, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}

	handle, ok := c.handles[locale]
	if !ok {
		slog.InfoContext(ctx, "spellcheck: skipping check for locale without a loaded dictionary",
			"locale", locale,
			"word_count", len(words),
		)
		return nil, fmt.Errorf("%w: %q", spellcheck.ErrUnsupportedLocale, locale)
	}
	if err := handle.ensureLoaded(); err != nil {
		return nil, err
	}

	words = uniqueWords(words)

	var issues []SpellingIssue
	for _, word := range words {
		if err := ctx.Err(); err != nil {
			return issues, err
		}

		correct, err := spellcheck.IsCorrect(locale, c.siblings[locale], word, c.lookup)
		if err != nil {
			return nil, fmt.Errorf("spellcheck: locale %q: check: %w", locale, err)
		}
		if correct {
			continue
		}

		issue := SpellingIssue{Word: word}
		// Suggest is by far the most expensive Hunspell call, so only the first
		// issues get suggestions. Every misspelled word is still reported: words
		// can come from many segments, and each one shows its own warnings.
		if len(issues) < maxSpellingIssues {
			issue.Suggestions, err = handle.suggest(word.Text)
			if err != nil {
				return nil, fmt.Errorf("spellcheck: locale %q: suggest: %w", locale, err)
			}
		}
		issues = append(issues, issue)
	}

	return issues, nil
}

func (c *hunspellSpellChecker) lookup(locale, word string) (bool, error) {
	handle, ok := c.handles[locale]
	if !ok {
		return false, nil
	}
	known, err := handle.spell(word)
	if errors.Is(err, spellcheck.ErrUnsupportedLocale) {
		// A regional variant that cannot be read is like one we do not have.
		return false, nil
	}
	return known, err
}

// spell and suggest hold the lock per call rather than per request, so a long
// segment cannot block other requests for the same locale.
func (h *localeHandle) spell(word string) (bool, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	dict, err := h.load()
	if err != nil {
		return false, err
	}
	return dict.Spell(word)
}

func (h *localeHandle) suggest(word string) ([]string, error) {
	// Hunspell dictionaries are NFC; decomposed input would get no suggestions.
	word = norm.NFC.String(word)
	h.mu.Lock()
	defer h.mu.Unlock()
	dict, err := h.load()
	if err != nil {
		return nil, err
	}
	return dict.Suggest(word)
}

func (c *hunspellSpellChecker) Close() error {
	return closeHandles(c.handles)
}

func newSpellChecker(dictDir string) (SpellChecker, func() error, error) {
	checker := newHunspellSpellChecker(dictDir, spellcheck.LoadRegistry())
	return checker, checker.Close, nil
}
