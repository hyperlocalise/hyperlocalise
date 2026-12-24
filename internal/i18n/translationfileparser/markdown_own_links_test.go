package translationfileparser

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

const (
	ownLinksSource = "Read the [guide](https://harbour.example/tides) and `run` it {#h_1}\n"
	ownLinksKey    = "md.Paragraph[0]/line[0]"
)

// ownLinksKeyFor returns the key of a document that is one paragraph.
func ownLinksKeyFor(t *testing.T, source string, mdx bool) string {
	t.Helper()
	paths := MarkdownASTPaths([]byte(source+"\n"), mdx)
	require.Len(t, paths, 1)
	return "md." + paths[0]
}

func TestMarshalMarkdownKeepsOwnLinkAddresses(t *testing.T) {
	cases := map[string]struct{ source, target string }{
		"link":                    {"Read the [guide](https://harbour.example/tides).", "Lisez le [guide](https://harbour.example/marees)."},
		"relative link":           {"Read the [guide](/en/tides).", "Lisez le [guide](/fr/marees?q=a:b)."},
		"link with a title":       {`Read the [guide](/tides "Tides").`, `Lisez le [guide](/marees "Marées").`},
		"image":                   {"See ![map](/en.png) here.", "Voir ![carte](/fr.png) ici."},
		"image inside a link":     {"See [![map](/en.png)](/en) here.", "Voir [![carte](/fr.png)](/fr) ici."},
		"one of two links":        {"One [a](/a) and [b](/b).", "Un [a](/fr/a) et [b](/b)."},
		"links that swap places":  {"One [a](/a) and [b](/b).", "Deux [b](/b) et [a](/a)."},
		"link next to other code": {"Read the [guide](/tides) and `run` it.", "Lisez le [guide](/marees) et faites `run`."},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			for _, mdx := range []bool{false, true} {
				content, diags := MarshalMarkdownWithDiagnostics([]byte(tc.source+"\n"), map[string]string{ownLinksKeyFor(t, tc.source, mdx): tc.target}, mdx)
				require.Equal(t, tc.target+"\n", string(content))
				require.Empty(t, diags.SourceFallbackKeys)
			}
		})
	}
}

func TestMarshalMarkdownRefusesOtherMarkupChanges(t *testing.T) {
	cases := map[string]string{
		"missing link":              "Lisez le guide et faites `run` {#h_1}",
		"extra link":                "Lisez [le](/x) [guide](/marees) et faites `run` {#h_1}",
		"changed code":              "Lisez le [guide](/marees) et faites `courir` {#h_1}",
		"changed heading id":        "Lisez le [guide](/marees) et faites `run` {#h_2}",
		"image for a link":          "Lisez le ![guide](/marees) et faites `run` {#h_1}",
		"closer before opener":      "Lisez le](/marees) [guide et faites `run` {#h_1}",
		"reference link":            "Lisez le [guide][fr] et faites `run` {#h_1}",
		"empty address":             "Lisez le [guide]() et faites `run` {#h_1}",
		"address that never closes": "Lisez le [guide](/marees et faites `run` {#h_1}",
		"script":                    "Lisez le [guide](javascript:alert(1)) et faites `run` {#h_1}",
		"script in capitals":        "Lisez le [guide]( JavaScript:alert(1)) et faites `run` {#h_1}",
		"script with a tab":         "Lisez le [guide](<java\tscript:alert(1)>) et faites `run` {#h_1}",
		"script with entities":      "Lisez le [guide](java&#115;cript:alert(1)) et faites `run` {#h_1}",
		"data address":              "Lisez le [guide](data:text/html,x) et faites `run` {#h_1}",
	}
	source := ownLinksSource
	for name, target := range cases {
		t.Run(name, func(t *testing.T) {
			content, diags := MarshalMarkdownWithDiagnostics([]byte(source), map[string]string{ownLinksKey: target}, false)
			require.Equal(t, source, string(content))
			require.Equal(t, []string{ownLinksKey}, diags.SourceFallbackKeys)
		})
	}
}

func TestRecoverMarkdownPlaceholders(t *testing.T) {
	entries, err := (MarkdownParser{}).Parse([]byte(ownLinksSource))
	require.NoError(t, err)
	source := entries[ownLinksKey]

	t.Run("gives the source's placeholders to a link with the same address", func(t *testing.T) {
		target := "Lisez le [guide](https://harbour.example/tides) et faites `run` {#h_1}"
		recovered, err := RecoverMarkdownPlaceholdersKeepingOwnLinks(source, target)
		require.NoError(t, err)
		require.Equal(t, MarkdownInternalPlaceholderTokens(source), MarkdownInternalPlaceholderTokens(recovered))
	})

	t.Run("writes only an own address out", func(t *testing.T) {
		target := "Lisez le [guide](https://harbour.example/marees) et faites `run` {#h_1}"
		recovered, err := RecoverMarkdownPlaceholdersKeepingOwnLinks(source, target)
		require.NoError(t, err)
		require.Len(t, MarkdownInternalPlaceholderTokens(recovered), 3)
		require.True(t, strings.Contains(recovered, "guide](https://harbour.example/marees) et"))

		_, err = RecoverMarkdownInternalPlaceholders(source, target)
		require.Error(t, err, "machine output keeps the source's address")
	})
}

func TestNormalizeMarkdownTranslation(t *testing.T) {
	parse := func(document string) (string, map[string]string) {
		entries, err := (MarkdownParser{}).Parse([]byte(document))
		require.NoError(t, err)
		return entries[ownLinksKey], MarkdownPlaceholderLiterals([]byte(document), false)
	}
	source, _ := parse(ownLinksSource)
	same, literals := parse("Lisez le [guide](https://harbour.example/tides) et faites `run` {#h_1}\n")
	require.Equal(t, same, NormalizeMarkdownTranslation(source, same, literals))
	require.Equal(t, same, NormalizeMarkdownTranslation(source, expandMarkdownPlaceholders(same, literals), nil))

	own := "Lisez le [guide](/marees) et faites `run` {#h_1}"
	parsed, literals := parse(own + "\n")
	require.Equal(t, own, NormalizeMarkdownTranslation(source, parsed, literals))
	require.Equal(t, own, NormalizeMarkdownTranslation(source, own, nil))

	added, literals := parse("Lisez [ceci](/ceci)\n")
	require.Equal(t, "Lisez [ceci](/ceci)", NormalizeMarkdownTranslation("Read this", added, literals))
}
