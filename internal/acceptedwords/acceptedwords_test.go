package acceptedwords

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestForLocalePrefersTheVariantsOwnEntry(t *testing.T) {
	rows := []Word{
		{DictionaryID: "a", Locale: "en-US", Word: "iPhone", Folded: "iphone"},
		{DictionaryID: "a", Locale: "en-GB", Word: "IPhone", Folded: "iphone", MatchCase: true},
		{DictionaryID: "a", Locale: "zh-TW", Word: "AuthKit", Folded: "authkit"},
	}
	require.Equal(t, rows[1:2], ForLocale(rows, "en-GB"))
	// Another dictionary's shared word is still added.
	rows[0].DictionaryID = "b"
	require.Equal(t, rows[:2], ForLocale(rows, "en-GB"))
}

func TestMergeMatchCase(t *testing.T) {
	t.Run("any casing in one dictionary wins over match case in another", func(t *testing.T) {
		words := Merge([]Word{
			{DictionaryID: "a", Word: "iPhone", Folded: "iphone", MatchCase: true},
			{DictionaryID: "b", Word: "iphone", Folded: "iphone", Priority: 1},
		})
		require.Equal(t, []string{"iphone"}, words.Words)
		require.Empty(t, words.CaseSensitive)
	})
	t.Run("different casings are separate words", func(t *testing.T) {
		words := Merge([]Word{
			{DictionaryID: "a", Word: "iPhone", Folded: "iphone", MatchCase: true},
			{DictionaryID: "b", Word: "IPHONE", Folded: "iphone", MatchCase: true, Priority: 1},
			{DictionaryID: "c", Word: "iPhone", Folded: "iphone", MatchCase: true, Priority: 2},
		})
		require.ElementsMatch(t, []string{"iPhone", "IPHONE"}, words.Words)
		require.ElementsMatch(t, []string{"iPhone", "IPHONE"}, words.CaseSensitive)
	})
}

func TestCapWordsLimitsCountAndSize(t *testing.T) {
	words := make([]string, 6000)
	for i := range words {
		words[i] = "word"
	}
	require.Len(t, capWords(words, nil), 5000)
	for i := range words {
		words[i] = strings.Repeat("界", 64)
	}
	capped := capWords(words, nil)
	require.Less(t, len(capped), 5000)
	encoded, err := json.Marshal(capped)
	require.NoError(t, err)
	require.LessOrEqual(t, len(encoded), MaxBytes)
	next, err := json.Marshal(append(capped, words[0]))
	require.NoError(t, err)
	require.Greater(t, len(next), MaxBytes)
}

func TestIsSimpleASCIIJSON(t *testing.T) {
	for _, word := range []string{"", "AuthKit", "word-1", "A Z", "~!@#$%^*()", "0123456789"} {
		require.True(t, isSimpleASCIIJSON(word), word)
		encoded, err := json.Marshal(word)
		require.NoError(t, err)
		require.Equal(t, len(word)+2, len(encoded), "fast-path length must match json.Marshal for %q", word)
	}

	for _, word := range []string{
		`quote"here`,
		`back\slash`,
		"a&b",
		"a<b",
		"a>b",
		"line\nbreak",
		"tab\there",
		"hi\x1f",
		string([]byte{0x00}),
	} {
		require.False(t, isSimpleASCIIJSON(word), word)
		encoded, err := json.Marshal(word)
		require.NoError(t, err)
		require.NotEqual(t, len(word)+2, len(encoded), "escaped JSON length must differ from raw+2 for %q", word)
	}

	for _, word := range []string{"café", "你好", "\x7f"} {
		// Reject non-simple input even when marshaled length happens to equal len+2.
		require.False(t, isSimpleASCIIJSON(word), word)
	}
}

func TestCapWordsFastPathMatchesMarshalBudget(t *testing.T) {
	referenceCap := func(words []string) []string {
		result := make([]string, 0, min(len(words), MaxWords))
		bytes := 2
		for _, word := range words {
			encoded, err := json.Marshal(word)
			if err != nil {
				break
			}
			extra := len(encoded)
			if len(result) > 0 {
				extra++
			}
			if len(result) >= MaxWords || bytes+extra > MaxBytes {
				break
			}
			result = append(result, word)
			bytes += extra
		}
		return result
	}

	t.Run("simple ascii only", func(t *testing.T) {
		words := make([]string, 100)
		for i := range words {
			words[i] = "Brand" + strings.Repeat("x", i%8)
		}
		require.Equal(t, referenceCap(words), capWords(words, nil))
	})

	t.Run("html and quote escapes near byte budget", func(t *testing.T) {
		// Escaped forms are longer than len(word)+2; misclassifying them as
		// simple ASCII would over-fill the resolved dictionary payload.
		filler := strings.Repeat("w", 200)
		words := []string{}
		for len(words) < 2000 {
			words = append(words, filler, `a&b`, `a<b`, `a>b`, `say"hi`, `path\ok`, "café")
		}
		got := capWords(words, nil)
		want := referenceCap(words)
		require.Equal(t, want, got)
		encoded, err := json.Marshal(got)
		require.NoError(t, err)
		require.LessOrEqual(t, len(encoded), MaxBytes)
		if len(got) < len(words) {
			next, err := json.Marshal(append(got, words[len(got)]))
			require.NoError(t, err)
			require.Greater(t, len(next), MaxBytes)
		}
	})

	t.Run("control characters use marshal path", func(t *testing.T) {
		words := []string{"ok", "bad\x00", "also\x1f", "fine"}
		require.Equal(t, referenceCap(words), capWords(words, nil))
	})
}
