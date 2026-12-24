package spellcheck

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"golang.org/x/text/unicode/norm"
)

func TestWordListsAreClean(t *testing.T) {
	// A file is for a locale or for all locales of a language.
	names := map[string]bool{}
	for _, locale := range LoadRegistry().SupportedLocales() {
		names[locale], names[languageOf(locale)] = true, true
	}
	files, err := wordFiles.ReadDir(wordListDir)
	require.NoError(t, err)
	require.NotEmpty(t, files)
	for _, file := range files {
		t.Run(file.Name(), func(t *testing.T) {
			locale := strings.TrimSuffix(file.Name(), dictionaryFileExt)
			require.True(t, names[locale], "no dictionary for %s", locale)
			data, err := wordFiles.ReadFile(wordListDir + "/" + file.Name())
			require.NoError(t, err)

			seen := map[string]bool{}
			for line := range strings.Lines(string(data)) {
				word := strings.TrimSuffix(line, "\n")
				if word == "" || strings.HasPrefix(word, "#") {
					continue
				}
				require.Equal(t, []string{word}, Tokenize(word), "one word on each line")
				require.Equal(t, norm.NFC.String(word), word, "save the file in Unicode NFC")
				if languageOf(locale) == "ko" {
					word = strings.TrimSuffix(word, koreanVerbEnding)
				}
				key := listKey(locale, word)
				require.False(t, seen[key], "%s is listed twice", word)
				seen[key] = true
			}
		})
	}
}
