package segmentvalidate

import (
	"regexp"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/stretchr/testify/require"
)

// markdownTokens returns the text that Markdown is stored with, and its placeholders in order.
func markdownTokens(t *testing.T, line string) (string, []string) {
	t.Helper()
	entries, err := (translationfileparser.MarkdownParser{}).Parse([]byte(line + "\n"))
	require.NoError(t, err)
	text := entries["md.Paragraph[0]/line[0]"]
	return text, regexp.MustCompile("\x1e[^\x1f]+\x1f").FindAllString(text, -1)
}

func TestMarkdownLinkAddresses(t *testing.T) {
	source, _ := markdownTokens(t, "Read the [guide](https://harbour.example/tides)")

	status := func(target string) string {
		checks := ValidateSegment(Request{SourcePath: "docs/guide.md", SourceText: source, TargetText: target})
		require.NotEmpty(t, checks)
		return checks[0].Status
	}
	own := "Lisez le [guide](https://harbour.example/marees)"
	require.Equal(t, StatusPass, status(own), "people may link to the page in their language")
	require.Equal(t, StatusFail, status("Lisez le guide"))
	require.Equal(t, StatusFail, status("Lisez le [guide](javascript:alert(1))"))

	require.Error(t, FirstValidationError("docs/guide.md", source, own), "machine output keeps the source's address")
}

func TestMarkdownLinkAddressesBesidePlaceholders(t *testing.T) {
	source, tokens := markdownTokens(t, "Read the [guide](/tides), or see the [map](/map)")
	require.Len(t, tokens, 4)

	status := func(source, target string) string {
		return ValidateSegment(Request{SourcePath: "docs/guide.md", SourceText: source, TargetText: target})[0].Status
	}
	require.Equal(t, StatusPass, status(source, "Lisez le "+tokens[0]+"guide"+tokens[1]+" ou voyez la [carte](/fr/carte)"))
	require.Equal(t, StatusFail, status(source, "Lisez le "+tokens[0]+"guide"+tokens[1]+" ou voyez la carte"))

	// The second sentence of a split paragraph, whose placeholders do not count from zero.
	sentence := "See the " + tokens[2] + "map" + tokens[3]
	require.Equal(t, StatusPass, status(sentence, "Voyez la [carte](/fr/carte)"))
}
