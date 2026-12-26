package memoryinterchange

import (
	"slices"
	"testing"

	editor_export "github.com/hyperlocalise/hyperlocalise/internal/i18n/editor-export"
	"github.com/stretchr/testify/require"
)

func TestExportDocumentMatchesTheWholeFile(t *testing.T) {
	t.Parallel()
	key := "greeting"
	english := []Candidate{
		{SourceLocale: "en", TargetLocale: "fr", SourceText: "Hello, <b>", TargetText: "Bonjour", ExternalKey: &key, SegmentKey: "left out"},
		{SourceLocale: "en", TargetLocale: "de", SourceText: "=1+1", TargetText: "Zwei", ReviewStatus: "pending", Context: "sum"},
		{SourceLocale: "en", TargetLocale: "fr", SourceText: "Bye", TargetText: "Au revoir"},
	}
	mixed := append(slices.Clone(english), Candidate{SourceLocale: "vi", TargetLocale: "fr", SourceText: "Chào", TargetText: "Salut"})
	for name, test := range map[string]struct {
		rows         []Candidate
		sourceLocale string
	}{
		"one source locale":      {english, "en"},
		"several source locales": {mixed, editor_export.TMX_ALL_SOURCE_LANGUAGES},
		"no entries":             {nil, ""},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			for _, metadata := range []*ExportMetadata{nil, {}, {Keys: true, Context: true, Project: true, Author: true, Dates: true}} {
				for _, format := range []string{FormatCSV, FormatTMX} {
					whole, err := SerializeExport(format, test.rows, metadata)
					require.NoError(t, err)
					document := ExportDocument{Format: format, SourceLocale: test.sourceLocale, Metadata: metadata}
					got := document.Start()
					for page := range slices.Chunk(test.rows, 2) {
						entries, err := document.Entries(page)
						require.NoError(t, err)
						got = append(got, entries...)
					}
					require.Equal(t, string(whole.Body), string(append(got, document.End()...)), format)
				}
			}
		})
	}
}
