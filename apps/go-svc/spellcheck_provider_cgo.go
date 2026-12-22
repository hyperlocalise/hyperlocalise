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

	return &hunspellSpellChecker{handles: handles}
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

func (c *hunspellSpellChecker) Check(ctx context.Context, locale string, words []string) ([]SpellingIssue, error) {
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

		// Suggest is by far the most expensive Hunspell call, so only the first
		// issues get suggestions. Every misspelled word is still reported: words
		// can come from many segments, and each one shows its own warnings.
		issue, misspelled, err := handle.check(word, len(issues) < maxSpellingIssues)
		if err != nil {
			return nil, fmt.Errorf("spellcheck: locale %q: %w", locale, err)
		}
		if !misspelled {
			continue
		}
		issues = append(issues, issue)
	}

	return issues, nil
}

// check spells one word, and looks up suggestions for a misspelled one when
// suggest is set. The lock is held per word rather than per request so
// a long segment cannot block other requests for the same locale.
func (h *localeHandle) check(word string, suggest bool) (SpellingIssue, bool, error) {
	// Hunspell dictionaries are NFC; decomposed input would be flagged.
	query := word
	if !norm.NFC.IsNormalString(query) {
		query = norm.NFC.String(query)
	}

	h.mu.Lock()
	defer h.mu.Unlock()

	correct, err := h.dict.Spell(query)
	if err != nil {
		return SpellingIssue{}, false, fmt.Errorf("check: %w", err)
	}
	if correct {
		return SpellingIssue{}, false, nil
	}
	if !suggest {
		return SpellingIssue{Word: word}, true, nil
	}

	suggestions, err := h.dict.Suggest(query)
	if err != nil {
		return SpellingIssue{}, false, fmt.Errorf("suggest: %w", err)
	}
	return SpellingIssue{Word: word, Suggestions: suggestions}, true, nil
}

func (c *hunspellSpellChecker) Close() error {
	return closeHandles(c.handles)
}

func newSpellChecker(dictDir string) (SpellChecker, func() error, error) {
	checker := newHunspellSpellChecker(dictDir, spellcheck.LoadRegistry())
	return checker, checker.Close, nil
}
