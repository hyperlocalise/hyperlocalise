package qavalidate

import (
	"context"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/spellcheck"
	"golang.org/x/text/unicode/norm"
)

// maxWordSuggestions is how many suggestions a spelling finding shows.
const maxWordSuggestions = 3

// Speller looks words up in Hunspell dictionaries that stay loaded. It must be safe for use by
// several goroutines, as each language is checked in its own.
type Speller interface {
	// Supports reports whether the locale has a dictionary.
	Supports(locale string) bool
	Spell(locale, word string) (bool, error)
	Suggest(locale, word string) ([]string, error)
}

// spelling finds the misspelled words of a locale.
type spelling interface {
	supports(locale string) bool
	// misspelled returns the suggestions for each misspelled word, by the word's key in words.
	misspelled(ctx context.Context, locale string, words map[spellcheck.Word]spellcheck.Word) (map[spellcheck.Word][]string, error)
}

type spellerSpelling struct {
	speller  Speller
	registry *spellcheck.Registry
}

func (s spellerSpelling) supports(locale string) bool {
	return s.speller.Supports(locale)
}

func (s spellerSpelling) misspelled(ctx context.Context, locale string, words map[spellcheck.Word]spellcheck.Word) (map[spellcheck.Word][]string, error) {
	var siblings []string
	for _, sibling := range s.registry.Siblings(locale) {
		if s.speller.Supports(sibling) {
			siblings = append(siblings, sibling)
		}
	}
	lookup := func(dictionary, text string) (bool, error) {
		if !s.speller.Supports(dictionary) {
			return false, nil
		}
		return s.speller.Spell(dictionary, text)
	}
	issues := map[spellcheck.Word][]string{}
	for key, word := range words {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		correct, err := spellcheck.IsCorrect(locale, siblings, word, lookup)
		if err != nil {
			return nil, err
		}
		if correct {
			continue
		}
		// Hunspell dictionaries are NFC; decomposed input would get no suggestions.
		suggestions, err := s.speller.Suggest(locale, norm.NFC.String(word.Text))
		if err != nil {
			return nil, err
		}
		issues[key] = firstSuggestions(suggestions)
	}
	return issues, nil
}

func firstSuggestions(suggestions []string) []string {
	return suggestions[:min(len(suggestions), maxWordSuggestions)]
}
