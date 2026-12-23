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
