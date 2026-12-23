package main

import (
	"context"
	"errors"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/spellcheck"
)

type SpellingIssue struct {
	Word        spellcheck.Word
	Suggestions []string
}

var ErrSpellCheckUnavailable = errors.New("spell checking is not available")

const QA_MODE_SPELLING = "spelling"

type SpellChecker interface {
	Check(ctx context.Context, locale string, words []spellcheck.Word) ([]SpellingIssue, error)
}

type NoopSpellChecker struct{}

func (NoopSpellChecker) Check(_ context.Context, _ string, _ []spellcheck.Word) ([]SpellingIssue, error) {
	return nil, ErrSpellCheckUnavailable
}

// uniqueWords returns words in first-seen order, dropping later duplicates.
func uniqueWords(words []spellcheck.Word) []spellcheck.Word {
	if len(words) < 2 {
		return words
	}

	seen := make(map[spellcheck.Word]struct{}, len(words))
	unique := make([]spellcheck.Word, 0, len(words))
	for _, word := range words {
		if _, ok := seen[word]; ok {
			continue
		}
		seen[word] = struct{}{}
		unique = append(unique, word)
	}
	return unique
}
