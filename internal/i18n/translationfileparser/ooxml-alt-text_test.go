package translationfileparser

import (
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
)

func altTextFixture(t *testing.T, name string) []byte {
	t.Helper()
	return zipOOXMLFixture(t, filepath.Join("testdata", "ooxml", name))
}

func TestOfficeAltTextIsReadOnlyWhenAsked(t *testing.T) {
	strategy := NewDefaultStrategy()
	options, err := ParseImportOptionsJSON([]byte(`{"office":{"altText":true}}`))
	require.NoError(t, err)
	for _, tc := range []struct{ fixture, path, key, text string }{
		{"docx-alt-text", "guide.docx", "word/document.xml#alt:0", "A map of the office"},
		{"pptx-alt-text", "deck.PPTX", "ppt/slides/slide1.xml#alt:2", "The team at the lake"},
	} {
		content := altTextFixture(t, tc.fixture)

		without, _, err := strategy.ParseSourceWithImportOptions(tc.path, content, "en", ImportOptions{})
		require.NoError(t, err)
		require.NotContains(t, without, tc.key)

		with, contexts, err := strategy.ParseSourceWithImportOptions(tc.path, content, "en", options)
		require.NoError(t, err)
		require.Equal(t, tc.text, with[tc.key])
		require.Contains(t, contexts[tc.key], "alternative text")
		// Turning the setting on moves no paragraph to another key.
		for key, text := range without {
			require.Equal(t, text, with[key])
		}
	}
}

// Old Office versions put the name of the inserted file into the description.
func TestOfficeAltTextLeavesOutFilenamesAndTextsWithoutLetters(t *testing.T) {
	entries, err := ReadDOCXEntriesWithOptions(altTextFixture(t, "docx-alt-text"), OfficeImportOptions{AltText: true})
	require.NoError(t, err)
	for _, entry := range entries {
		require.NotContains(t, entry.Text, "front door")
		require.NotEqual(t, "2026", entry.Text)
	}
}

func TestOfficeAltTextIsWrittenWithoutTheSetting(t *testing.T) {
	out, err := MarshalDOCX(altTextFixture(t, "docx-alt-text"), map[string]string{
		"word/document.xml#alt:0": `Un "plan" & <bureau>`,
		"word/document.xml#alt:4": "a file name has no entry",
	})
	require.NoError(t, err)
	document := string(readZipParts(t, out)["word/document.xml"])
	// Word's copy of the text on the picture itself follows.
	require.Contains(t, document, `<wp:docPr id="1" name="Picture 1" descr="Un &quot;plan&quot; &amp; &lt;bureau&gt;"/>`)
	require.Contains(t, document, `<pic:cNvPr id="0" name="map.png" descr="Un &quot;plan&quot; &amp; &lt;bureau&gt;"/>`)
	require.NotContains(t, document, "a file name has no entry")
}
