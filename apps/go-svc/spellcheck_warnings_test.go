package main

import (
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/spellcheck"
	"github.com/stretchr/testify/require"
)

func TestSpellingWarningChecksNilAndEmpty(t *testing.T) {
	require.Empty(t, spellingWarningChecks(nil))
	require.Empty(t, spellingWarningChecks([]SpellingIssue{}))
}

func TestSpellingWarningChecksFieldShape(t *testing.T) {
	checks := spellingWarningChecks([]SpellingIssue{
		{Word: spellcheck.Word{Text: "recieve"}, Suggestions: []string{"receive", "relieve"}},
	})

	require.Len(t, checks, 1)
	check := checks[0]
	require.Equal(t, "spelling-recieve", check.ID)
	require.Equal(t, "Spelling", check.Label)
	require.Equal(t, segmentvalidate.StatusWarn, check.Status)
	require.Equal(t, QA_MODE_SPELLING, check.Category)
	require.Equal(t, []string{"recieve", "receive", "relieve"}, check.RelatedTokens)
	require.Contains(t, check.Message, "recieve")
	require.Contains(t, check.Message, "receive")
}

func TestSpellingWarningChecksZeroSuggestions(t *testing.T) {
	checks := spellingWarningChecks([]SpellingIssue{
		{Word: spellcheck.Word{Text: "xyzzy"}, Suggestions: nil},
	})

	require.Len(t, checks, 1)
	require.Equal(t, []string{"xyzzy"}, checks[0].RelatedTokens)
	require.NotContains(t, checks[0].Message, "Suggestions:")
}

func TestSpellingWarningChecksCapsSuggestionsAtThree(t *testing.T) {
	checks := spellingWarningChecks([]SpellingIssue{
		{Word: spellcheck.Word{Text: "helo"}, Suggestions: []string{"hello", "help", "held", "helot", "halo"}},
	})

	require.Len(t, checks, 1)
	require.Equal(t, []string{"helo", "hello", "help", "held"}, checks[0].RelatedTokens)
}

func TestSpellingWarningChecksDistinctMisspellingsProduceDistinctStableIDs(t *testing.T) {
	checks := spellingWarningChecks([]SpellingIssue{
		{Word: spellcheck.Word{Text: "recieve"}, Suggestions: []string{"receive"}},
		{Word: spellcheck.Word{Text: "teh"}, Suggestions: []string{"the"}},
	})

	require.Len(t, checks, 2)
	require.Equal(t, "spelling-recieve", checks[0].ID)
	require.Equal(t, "spelling-teh", checks[1].ID)
	require.NotEqual(t, checks[0].ID, checks[1].ID, "the frontend keys rendered checks by ID; distinct misspellings must not collide")

	require.Equal(t, QA_MODE_SPELLING, checks[0].Category)
	require.Equal(t, QA_MODE_SPELLING, checks[1].Category)

	require.Equal(t, checks[0].ID, spellingCheckID("recieve"))
}

func TestSpellingWarningChecksCapsIssuesAtFivePreservingOrder(t *testing.T) {
	issues := []SpellingIssue{
		{Word: spellcheck.Word{Text: "w1"}},
		{Word: spellcheck.Word{Text: "w2"}},
		{Word: spellcheck.Word{Text: "w3"}},
		{Word: spellcheck.Word{Text: "w4"}},
		{Word: spellcheck.Word{Text: "w5"}},
		{Word: spellcheck.Word{Text: "w6"}},
		{Word: spellcheck.Word{Text: "w7"}},
	}

	checks := spellingWarningChecks(issues)

	require.Len(t, checks, maxSpellingIssues)
	var gotWords []string
	for _, check := range checks {
		gotWords = append(gotWords, check.RelatedTokens[0])
	}
	require.Equal(t, []string{"w1", "w2", "w3", "w4", "w5"}, gotWords)
}

func TestSpellingMessage(t *testing.T) {
	require.Equal(t, `"foo" may be misspelled.`, spellingMessage("foo", nil))
	require.Equal(t, `"foo" may be misspelled. Suggestions: bar, baz.`, spellingMessage("foo", []string{"bar", "baz"}))
}
