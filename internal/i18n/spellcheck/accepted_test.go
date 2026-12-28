package spellcheck

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestNewAcceptedWordsFoldsCaseAndSkipsInvalid(t *testing.T) {
	accepted := NewAcceptedWords([]string{" Hyperlocalise ", "AUTHKIT", "not/valid", "", "ok"})

	require.True(t, accepted.Accept("hyperlocalise"))
	require.True(t, accepted.Accept("HYPERLOCALISE"))
	require.True(t, accepted.Accept("AuthKit"))
	require.True(t, accepted.Accept("ok"))
	require.False(t, accepted.Accept("missing"))
	require.Equal(t, 3, accepted.Len())
}

func TestAcceptedWordsMatchAcrossNormalizationAndApostrophes(t *testing.T) {
	accepted := NewAcceptedWords([]string{"caf\u00e9", "don't", "O\u2019Brien", "e\u2011mail"})

	// Decomposed (NFD) text, as produced by some keyboards and macOS.
	require.True(t, accepted.Accept("cafe\u0301"))
	require.True(t, accepted.Accept("CAFE\u0301"))
	// Typographic and ASCII apostrophes and hyphens are interchangeable.
	require.True(t, accepted.Accept("don\u2019t"))
	require.True(t, accepted.Accept("o'brien"))
	require.True(t, accepted.Accept("e-mail"))
	require.False(t, accepted.Accept("dont"))
}

func TestAcceptedWordsEmptySetRejectsEverything(t *testing.T) {
	var accepted AcceptedWords

	require.True(t, accepted.Empty())
	require.False(t, Accept("Hyperlocalise", accepted))
	require.Equal(t, []string{"Hyperlocalise"}, UnacceptedWords("Hyperlocalise", accepted))
}

func TestUnacceptedWordsDropsAcceptedTokens(t *testing.T) {
	accepted := NewAcceptedWords([]string{"Hyperlocalise", "AuthKit"})

	require.Equal(t, []string{"Please", "update", "and"}, UnacceptedWords("Please update Hyperlocalise and AuthKit", accepted))
}

func TestNewAcceptedWordsCapsResolvedSetStably(t *testing.T) {
	words := make([]string, 0, MaxResolvedWords+10)
	for i := MaxResolvedWords + 9; i >= 0; i-- {
		words = append(words, "w"+strings.Repeat("x", i%8)+strconv.Itoa(i))
	}

	accepted := NewAcceptedWords(words)
	require.Equal(t, MaxResolvedWords, accepted.Len())

	again := NewAcceptedWords(words)
	require.Equal(t, accepted.folded, again.folded)
}

func TestNormalizeWord(t *testing.T) {
	for _, invalid := range []string{"", " ", "...", "&", "a/b", "hello!", strings.Repeat("a", MaxWordLength+1)} {
		_, ok := NormalizeWord(invalid)
		require.False(t, ok, invalid)
	}
	for _, valid := range []string{"Hyper Localise", "Node.js", "AT&T", ".NET", "Windows 11", "Intel·ligent"} {
		word, ok := NormalizeWord(valid)
		require.True(t, ok, valid)
		require.Equal(t, valid, word)
	}

	word, ok := NormalizeWord(" Hyper \t\u00a0Localise ")
	require.True(t, ok)
	require.Equal(t, "Hyper Localise", word)

	word, ok = NormalizeWord("  Café  ")
	require.True(t, ok)
	require.Equal(t, "Café", word)
}

func TestLoadAcceptedWordsFromDir(t *testing.T) {
	dir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(dir, "en-US.txt"), []byte("# brands\nHyperlocalise\nAuthKit\n\nbad!phrase\n"), 0o600))

	accepted, err := LoadAcceptedWordsFromDir(dir, "en-US")
	require.NoError(t, err)
	require.True(t, accepted.Accept("hyperlocalise"))
	require.True(t, accepted.Accept("authkit"))
	require.False(t, accepted.Accept("phrase"))

	missing, err := LoadAcceptedWordsFromDir(dir, "de-DE")
	require.NoError(t, err)
	require.True(t, missing.Empty())

	_, err = LoadAcceptedWordsFromDir(dir, "../en-US")
	require.Error(t, err)
}

func TestCaseSensitiveWordsMatchOnlyAsWritten(t *testing.T) {
	// The entry is also in words, as callers send it for older readers.
	accepted := NewAcceptedWordsWithCase([]string{"iPhone", "AuthKit"}, []string{"iPhone", "O\u2019Brien"})

	require.Equal(t, 3, accepted.Len())
	require.True(t, accepted.Accept("iPhone"))
	require.False(t, accepted.Accept("iphone"))
	require.False(t, accepted.Accept("IPhone"))
	require.True(t, accepted.Accept("O'Brien"))
	require.False(t, accepted.Accept("o'brien"))
	require.True(t, accepted.Accept("authkit"))
	require.Equal(t, []string{"iphone"}, UnacceptedWords("iPhone iphone AUTHKIT", accepted))
}

func TestCaseSensitivePhrasesMatchOnlyAsWritten(t *testing.T) {
	accepted := NewAcceptedWordsWithCase([]string{"Hyper Localise"}, []string{"Node.js", "Windows Hello"})

	require.Empty(t, UnacceptedWords("Node.<b>js</b> windows hello hyper localise Windows&nbsp;Hello", accepted.withoutCase(t)))
	require.Empty(t, UnacceptedWords("Node.<b>js</b> hyper localise Windows&nbsp;Hello", accepted))
	require.Equal(t, []string{"windows", "Hello"}, UnacceptedWords("windows Hello", accepted))
	require.NotEmpty(t, UnacceptedWords("node.js", accepted))
}

// withoutCase is the same entries matched in any casing.
func (a AcceptedWords) withoutCase(t *testing.T) AcceptedWords {
	t.Helper()
	words := []string{}
	for _, set := range []entrySet{a.folded, a.exact} {
		for word := range set.words {
			words = append(words, word)
		}
	}
	return NewAcceptedWords(words)
}
