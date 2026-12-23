//go:build cgo_hunspell

package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"path/filepath"
	"sync"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/hunspell"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/spellcheck"
	"golang.org/x/text/unicode/norm"
)

var newHunspellDictionary = hunspell.New

type localeHandle struct {
	mu   sync.Mutex
	dict *hunspell.Dictionary
}

type hunspellSpellChecker struct {
	handles map[string]*localeHandle
	// siblings holds the loaded regional variants of each locale.
	siblings map[string][]string
}

var _ SpellChecker = (*hunspellSpellChecker)(nil)

func newHunspellSpellChecker(dictDir string, registry *spellcheck.Registry) *hunspellSpellChecker {
	locales := registry.SupportedLocales()
	handles := make(map[string]*localeHandle, len(locales))

	for _, locale := range locales {
		files, err := registry.Resolve(locale)
		if err != nil {
			slog.Warn("spellcheck: dictionary resolve failed",
				"locale", locale,
				"error", err,
			)
			continue
		}

		affPath := filepath.Join(dictDir, files.AffFile)
		dicPath := filepath.Join(dictDir, files.DicFile)

		dict, err := newHunspellDictionary(affPath, dicPath)
		if err != nil {
			slog.Warn("spellcheck: dictionary load failed",
				"locale", locale,
				"aff_path", affPath,
				"dic_path", dicPath,
				"error", err,
			)
			continue
		}

		handles[locale] = &localeHandle{dict: dict}
	}

	if len(handles) == 0 {
		slog.Warn("spellcheck: no dictionaries loaded; spelling will be skipped for all locales")
	} else if len(handles) < len(locales) {
		slog.Warn("spellcheck: loaded a subset of dictionaries",
			"loaded", len(handles),
			"configured", len(locales),
		)
	} else {
		slog.Info("spellcheck: dictionaries loaded", "loaded", len(handles))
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

func closeHandles(handles map[string]*localeHandle) error {
	var errs []error
	for locale, h := range handles {
		h.mu.Lock()
		err := h.dict.Close()
		h.mu.Unlock()
		if err != nil {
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
	return handle.spell(word)
}

// spell and suggest hold the lock per call rather than per request, so a long
// segment cannot block other requests for the same locale.
func (h *localeHandle) spell(word string) (bool, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.dict.Spell(word)
}

func (h *localeHandle) suggest(word string) ([]string, error) {
	// Hunspell dictionaries are NFC; decomposed input would get no suggestions.
	word = norm.NFC.String(word)
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.dict.Suggest(word)
}

func (c *hunspellSpellChecker) Close() error {
	return closeHandles(c.handles)
}

func newSpellChecker(dictDir string) (SpellChecker, func() error, error) {
	checker := newHunspellSpellChecker(dictDir, spellcheck.LoadRegistry())
	return checker, checker.Close, nil
}
