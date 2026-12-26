package main

import (
	"context"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/spellcheck"
	"github.com/stretchr/testify/require"
)

type fakeSpellChecker struct {
	receivedCtx    context.Context
	receivedLocale string
	receivedWords  []spellcheck.Word

	issues []SpellingIssue
	err    error
}

func (f *fakeSpellChecker) Check(ctx context.Context, locale string, words []spellcheck.Word) ([]SpellingIssue, error) {
	f.receivedCtx = ctx
	f.receivedLocale = locale
	f.receivedWords = words
	return f.issues, f.err
}

func TestCheckSpellingInjectsConfiguredProvider(t *testing.T) {
	fake := &fakeSpellChecker{
		issues: []SpellingIssue{{Word: spellcheck.Word{Text: "recieve"}, Suggestions: []string{"receive"}}},
	}
	h := &handler{spellChecker: fake}

	text := "Please recieve the {name} update"
	issues, err := h.checkSpelling(context.Background(), "fr-FR", text, "", spellcheck.AcceptedWords{})

	require.NoError(t, err)
	require.Equal(t, fake.issues, issues)
	require.Equal(t, "fr-FR", fake.receivedLocale)
	require.Equal(t, spellcheck.NewWords(spellcheck.Tokenize(text)...), fake.receivedWords)
}

func TestCheckSpellingPropagatesContextCancellation(t *testing.T) {
	fake := &fakeSpellChecker{}
	h := &handler{spellChecker: fake}

	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	_, _ = h.checkSpelling(ctx, "", "Hello there", "", spellcheck.AcceptedWords{})

	require.NotNil(t, fake.receivedCtx)
	require.ErrorIs(t, fake.receivedCtx.Err(), context.Canceled)
}

func TestCheckSpellingNoopWhenUnconfigured(t *testing.T) {
	h := newHandler()

	issues, err := h.checkSpelling(context.Background(), "", "Hello there", "", spellcheck.AcceptedWords{})

	require.ErrorIs(t, err, ErrSpellCheckUnavailable)
	require.Nil(t, issues)
}

func TestCheckSpellingDeduplicatesTokens(t *testing.T) {
	fake := &fakeSpellChecker{}
	h := &handler{spellChecker: fake}

	_, err := h.checkSpelling(context.Background(), "en-US", "helo helo hello helo", "", spellcheck.AcceptedWords{})

	require.NoError(t, err)
	require.Equal(t, spellcheck.NewWords("helo", "hello"), fake.receivedWords)
}

func TestCheckSpellingSkipsAcceptedWordsBeforeProvider(t *testing.T) {
	fake := &fakeSpellChecker{
		issues: []SpellingIssue{{Word: spellcheck.Word{Text: "recieve"}, Suggestions: []string{"receive"}}},
	}
	h := &handler{spellChecker: fake}

	issues, err := h.checkSpelling(
		context.Background(),
		"en-US",
		"Please recieve Hyperlocalise",
		"",
		spellcheck.NewAcceptedWords([]string{"Hyperlocalise", "recieve"}),
	)

	require.NoError(t, err)
	require.Equal(t, fake.issues, issues)
	require.Equal(t, spellcheck.NewWords("Please"), fake.receivedWords)
}

func TestCheckSpellingSkipsAcceptedPhrases(t *testing.T) {
	fake := &fakeSpellChecker{}
	h := &handler{spellChecker: fake}

	_, err := h.checkSpelling(
		context.Background(),
		"en-US",
		"Hyper Localise runs on Node.js. Hyper",
		"",
		spellcheck.NewAcceptedWords([]string{"Hyper Localise", "Node.js"}),
	)

	require.NoError(t, err)
	require.Equal(t, spellcheck.NewWords("runs", "on", "Hyper"), fake.receivedWords)
}

func TestCheckSpellingNeverSendsPlaceholderNames(t *testing.T) {
	fake := &fakeSpellChecker{}
	h := &handler{spellChecker: fake}

	_, err := h.checkSpelling(
		context.Background(),
		"en-US",
		"You have {{ count }} new {{count, number}} messages, {{userName}}. {total, plural, one {# file} other {# files}} in {folder_id}",
		"",
		spellcheck.AcceptedWords{},
	)

	require.NoError(t, err)
	require.Equal(t, spellcheck.NewWords("You", "have", "new", "messages", "file", "files", "in"), fake.receivedWords)
}

func TestCheckSpellingSkipsOverlongTokens(t *testing.T) {
	fake := &fakeSpellChecker{}
	h := &handler{spellChecker: fake}

	_, err := h.checkSpelling(context.Background(), "en-US", "ok "+strings.Repeat("a", spellcheck.MaxWordLength+1), "", spellcheck.AcceptedWords{})

	require.NoError(t, err)
	require.Equal(t, spellcheck.NewWords("ok"), fake.receivedWords)
}

func TestUniqueWords(t *testing.T) {
	tests := []struct {
		name  string
		words []string
		want  []string
	}{
		{name: "nil", words: nil, want: nil},
		{name: "empty", words: []string{}, want: []string{}},
		{name: "single word", words: []string{"hello"}, want: []string{"hello"}},
		{name: "already unique", words: []string{"hello", "world"}, want: []string{"hello", "world"}},
		{name: "repeated misspelling", words: []string{"helo", "helo", "helo"}, want: []string{"helo"}},
		{name: "preserves first-seen order", words: []string{"helo", "hello", "helo", "world", "hello"}, want: []string{"helo", "hello", "world"}},
		{name: "case-sensitive", words: []string{"Hello", "hello", "Hello"}, want: []string{"Hello", "hello"}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := uniqueWords(spellcheck.NewWords(tt.words...))
			require.Equal(t, spellcheck.NewWords(tt.want...), got)
		})
	}
}
