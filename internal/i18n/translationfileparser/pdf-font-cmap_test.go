package translationfileparser

import (
	"testing"

	"github.com/stretchr/testify/require"
	"golang.org/x/image/font/sfnt"
)

func TestPDFFontForRunesListsOnlyTheGivenCharacters(t *testing.T) {
	runes := map[rune]struct{}{}
	// ABC have glyphs in a row. The last one is in no bundled font.
	for _, char := range "ABCz翻訳é\U0010FFFF" {
		runes[char] = struct{}{}
	}
	reduced := pdfFontForRunes(pdfCJKFontData, runes)
	require.Zero(t, len(reduced)%4)
	require.Equal(t, uint32(sfntChecksumTotal), sfntChecksum(reduced))
	original, err := sfnt.Parse(pdfCJKFontData)
	require.NoError(t, err)
	font, err := sfnt.Parse(reduced)
	require.NoError(t, err)

	var buffer sfnt.Buffer
	for _, char := range "ABCz翻訳é" {
		want, err := original.GlyphIndex(&buffer, char)
		require.NoError(t, err)
		require.NotZero(t, want)
		got, err := font.GlyphIndex(&buffer, char)
		require.NoError(t, err)
		require.Equal(t, want, got, string(char))
	}
	other, err := font.GlyphIndex(&buffer, 'D')
	require.NoError(t, err)
	require.Zero(t, other)
	require.Equal(t, original.NumGlyphs(), font.NumGlyphs())
}

func TestPDFFontForRunesLeavesOtherDataAlone(t *testing.T) {
	require.Equal(t, []byte("no font"), pdfFontForRunes([]byte("no font"), map[rune]struct{}{'a': {}}))
	require.Equal(t, len(pdfThaiFontData), len(pdfFontForRunes(pdfThaiFontData, map[rune]struct{}{'\U0010FFFF': {}})))
}

func TestMarshalPDFWritesTabsAndLineBreaksAsSpaces(t *testing.T) {
	template, err := buildTestPDFDocument([]string{"A long enough source line for the translation"})
	require.NoError(t, err)
	key := pdfEntryKey(1, 1)
	// No translation has a space of its own.
	out, _, err := MarshalPDF(template, map[string]string{key: "翻訳\tABC\nDEF"})
	require.NoError(t, err)
	entries, err := ReadPDFEntries(out)
	require.NoError(t, err)
	require.Len(t, entries, 1)
	require.Equal(t, "翻訳 ABC DEF", entries[0].Text)
}
