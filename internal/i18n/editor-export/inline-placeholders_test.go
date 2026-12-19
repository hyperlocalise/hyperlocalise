package editor_export

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

const (
	testLinkOpen  = "\x1eHLHTPH_0A1B2C3D4E5F_0\x1f"
	testLinkClose = "\x1eHLHTPH_9F8E7D6C5B4A_1\x1f"
	testBoldOpen  = "\x1eHLHTPH_112233445566_2\x1f"
	testBoldClose = "\x1eHLHTPH_665544332211_3\x1f"
)

func inlineTagRow() Row {
	return Row{
		Key:          "html.body.p",
		SourceText:   "Read the " + testLinkOpen + "terms" + testLinkClose + " and " + testBoldOpen + "agree" + testBoldClose + ".",
		TargetText:   "Lisez les " + testLinkOpen + "conditions" + testLinkClose + " et " + testBoldOpen + "acceptez" + testBoldClose + ".",
		SourceLocale: "en",
		TargetLocale: "fr",
		SourcePath:   "pages/terms.html",
	}
}

func TestSerializeXLIFFWritesInlineTagsAsPlaceholders(t *testing.T) {
	xliff := string(SerializeXLIFF([]Row{inlineTagRow()}))
	requireValidXML(t, []byte(xliff))
	require.Contains(t, xliff, `Read the <x id="HLHTPH_0A1B2C3D4E5F_0" ctype="x-hl-inline" equiv-text="{HLHTPH_0A1B2C3D4E5F_0}"/>terms<x id="HLHTPH_9F8E7D6C5B4A_1"`)
	require.NotContains(t, xliff, "\x1e")
}

func TestXLIFFRoundTripKeepsInlineTags(t *testing.T) {
	row := inlineTagRow()
	parsed, err := Parse(FormatXLIFF, SerializeXLIFF([]Row{row}))
	require.NoError(t, err)
	require.Len(t, parsed, 1)
	require.Equal(t, row.SourceText, parsed[0].SourceText)
	require.Equal(t, row.TargetText, parsed[0].TargetText)
}

func TestXLIFFImportKeepsCorrectionWithMovedTags(t *testing.T) {
	// A CAT tool moved the bold pair and changed the words: the correction keeps both tags.
	xliff := string(SerializeXLIFF([]Row{inlineTagRow()}))
	corrected := strings.Replace(xliff,
		`et <x id="HLHTPH_112233445566_2" ctype="x-hl-inline" equiv-text="{HLHTPH_112233445566_2}"/>acceptez<x id="HLHTPH_665544332211_3" ctype="x-hl-inline" equiv-text="{HLHTPH_665544332211_3}"/>.`,
		`et <x id="HLHTPH_112233445566_2"/>les accepter<x id="HLHTPH_665544332211_3"/>.`, 1)
	require.NotEqual(t, xliff, corrected)
	parsed, err := ParseXLIFF([]byte(corrected))
	require.NoError(t, err)
	require.Len(t, parsed, 1)
	require.Equal(t, "Lisez les "+testLinkOpen+"conditions"+testLinkClose+" et "+testBoldOpen+"les accepter"+testBoldClose+".", parsed[0].TargetText)
}

func TestParseXLIFFReadsPhPlaceholders(t *testing.T) {
	body := `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2"><file original="a.html" source-language="en" target-language="fr"><body>
<trans-unit id="k"><source>a</source><target>Voir <ph id="HLHTPH_0A1B2C3D4E5F_0">{HLHTPH_0A1B2C3D4E5F_0}</ph>ici<ph id="HLHTPH_9F8E7D6C5B4A_1"/> <ph id="1">&lt;br/&gt;</ph></target></trans-unit>
</body></file></xliff>`
	parsed, err := ParseXLIFF([]byte(body))
	require.NoError(t, err)
	require.Len(t, parsed, 1)
	require.Equal(t, "Voir "+testLinkOpen+"ici"+testLinkClose+` <ph id="1"><br/></ph>`, parsed[0].TargetText)
}

func TestSpreadsheetRoundTripKeepsInlineTags(t *testing.T) {
	row := inlineTagRow()
	for _, format := range []Format{FormatCSV, FormatDOCX, FormatXLSX} {
		result, err := Serialize(format, []Row{row})
		require.NoError(t, err)
		parsed, err := Parse(format, result.Body)
		require.NoError(t, err, format)
		require.Len(t, parsed, 1, format)
		require.Equal(t, row.SourceText, parsed[0].SourceText, format)
		require.Equal(t, row.TargetText, parsed[0].TargetText, format)
	}
}

func TestSerializeCSVShowsInlineTagsReadably(t *testing.T) {
	csv := string(SerializeCSV([]Row{inlineTagRow()}))
	require.NotContains(t, csv, "\x1e")
	require.Contains(t, csv, "Read the {HLHTPH_0A1B2C3D4E5F_0}terms{HLHTPH_9F8E7D6C5B4A_1} and")
}

func TestRestoreReadableSegmentPlaceholdersLeavesOtherBraces(t *testing.T) {
	require.Equal(t, "Hi {name}, {HL_lookalike}", restoreReadableSegmentPlaceholders("Hi {name}, {HL_lookalike}"))
}

func TestTMXRoundTripKeepsInlineTags(t *testing.T) {
	row := inlineTagRow()
	tmx := SerializeTMX([]Row{row})
	requireValidXML(t, tmx)
	require.Contains(t, string(tmx), `Read the <ph x="1" type="x-HLHTPH_0A1B2C3D4E5F_0">{HLHTPH_0A1B2C3D4E5F_0}</ph>terms<ph x="2" type="x-HLHTPH_9F8E7D6C5B4A_1">`)
	parsed, err := Parse(FormatTMX, tmx)
	require.NoError(t, err)
	require.Len(t, parsed, 1)
	require.Equal(t, row.SourceText, parsed[0].SourceText)
	require.Equal(t, row.TargetText, parsed[0].TargetText)
}

func TestParseTMXKeepsOtherPhMarkup(t *testing.T) {
	body := `<tmx version="1.4"><header srclang="en"/><body><tu tuid="k"><tuv xml:lang="en"><seg>a</seg></tuv><tuv xml:lang="fr"><seg>b<ph x="1" type="x-other">c</ph></seg></tuv></tu></body></tmx>`
	parsed, err := ParseTMX([]byte(body))
	require.NoError(t, err)
	require.Len(t, parsed, 1)
	require.Equal(t, `b<ph x="1" type="x-other">c</ph>`, parsed[0].TargetText)
}

func TestParseXLIFFIgnoresAltTransAndSegSource(t *testing.T) {
	body := `<?xml version="1.0"?><xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2"><file original="a" source-language="en" target-language="fr"><body>
<trans-unit id="k"><source>Hello</source><seg-source><mrk mtype="seg" mid="1">Hello</mrk></seg-source><target>Bonjour corrigé</target><alt-trans origin="tm"><source>Hello!</source><target>Salut</target></alt-trans></trans-unit>
</body></file></xliff>`
	parsed, err := ParseXLIFF([]byte(body))
	require.NoError(t, err)
	require.Len(t, parsed, 1)
	require.Equal(t, "Hello", parsed[0].SourceText)
	require.Equal(t, "Bonjour corrigé", parsed[0].TargetText)
}

func TestParseXLIFFUnwrapsSegmentMarkers(t *testing.T) {
	body := `<?xml version="1.0"?><xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2"><file original="a" source-language="en" target-language="fr"><body>
<trans-unit id="k"><source>Read the terms.</source><target><mrk mtype="seg" mid="1">Lisez <x id="HLHTPH_0A1B2C3D4E5F_0"/>les conditions<x id="HLHTPH_9F8E7D6C5B4A_1"/>.</mrk></target></trans-unit>
</body></file></xliff>`
	parsed, err := ParseXLIFF([]byte(body))
	require.NoError(t, err)
	require.Len(t, parsed, 1)
	require.Equal(t, "Lisez "+testLinkOpen+"les conditions"+testLinkClose+".", parsed[0].TargetText)
}

func taggedRow() Row {
	row := inlineTagRow()
	row.InlineTags = map[string]string{
		"HLHTPH_0A1B2C3D4E5F_0": `<a href="/terms?x=1&y=2">`,
		"HLHTPH_9F8E7D6C5B4A_1": "</a>",
		"HLHTPH_112233445566_2": "<b>",
		"HLHTPH_665544332211_3": "</b>",
	}
	return row
}

func TestSerializeXLIFFShowsRealTags(t *testing.T) {
	xliff := string(SerializeXLIFF([]Row{taggedRow()}))
	requireValidXML(t, []byte(xliff))
	require.Contains(t, xliff, `Read the <ph id="HLHTPH_0A1B2C3D4E5F_0" ctype="x-hl-inline">&lt;a href=&quot;/terms?x=1&amp;y=2&quot;&gt;</ph>terms<ph id="HLHTPH_9F8E7D6C5B4A_1" ctype="x-hl-inline">&lt;/a&gt;</ph>`)
	parsed, err := ParseXLIFF([]byte(xliff))
	require.NoError(t, err)
	require.Equal(t, taggedRow().TargetText, parsed[0].TargetText)
}

func TestSerializeTMXShowsRealTags(t *testing.T) {
	tmx := SerializeTMX([]Row{taggedRow()})
	requireValidXML(t, tmx)
	require.Contains(t, string(tmx), `<ph x="3" type="x-HLHTPH_112233445566_2">&lt;b&gt;</ph>agree`)
	parsed, err := ParseTMX(tmx)
	require.NoError(t, err)
	require.Equal(t, taggedRow().SourceText, parsed[0].SourceText)
}

func TestSpreadsheetShowsRealTagsAndRoundTrips(t *testing.T) {
	row := taggedRow()
	csv := string(SerializeCSV([]Row{row, {Key: "plain", SourceText: "Hi", TargetText: "Salut"}}))
	require.Contains(t, csv, "source_path,inline_tags\n")
	require.Contains(t, csv, `"Read the <a href=""/terms?x=1&y=2"">terms</a> and <b>agree</b>."`)
	require.NotContains(t, csv, "{HLHTPH")
	for _, format := range []Format{FormatCSV, FormatDOCX, FormatXLSX} {
		result, err := Serialize(format, []Row{row})
		require.NoError(t, err)
		parsed, err := Parse(format, result.Body)
		require.NoError(t, err, format)
		require.Len(t, parsed, 1, format)
		require.Equal(t, row.SourceText, parsed[0].SourceText, format)
		require.Equal(t, row.TargetText, parsed[0].TargetText, format)
	}
}

func TestSerializeCSVWithoutTagsKeepsHeader(t *testing.T) {
	csv := string(SerializeCSV([]Row{inlineTagRow()}))
	require.True(t, strings.HasPrefix(csv, "key,source_locale,target_locale,source_text,target_text,source_path\n"))
}

func TestRestoreSpreadsheetPlaceholdersAfterEdit(t *testing.T) {
	tags := map[string]string{
		"HLHTPH_AAAAAAAAAAAA_0": "<b>",
		"HLHTPH_BBBBBBBBBBBB_1": "</b>",
		"HLHTPH_CCCCCCCCCCCC_2": "<b>",
		"HLHTPH_DDDDDDDDDDDD_3": "</b>",
		"HLHTPH_EEEEEEEEEEEE_4": `<a href="/b">`,
	}
	// Repeated tags take their placeholders in order; a tag used once too often stays text;
	// a tag the source does not have stays text.
	got := restoreSpreadsheetPlaceholders(`<b>un</b> <a href="/b">deux <b>trois</b> <b>quatre <i>`, tags)
	require.Equal(t,
		"\x1eHLHTPH_AAAAAAAAAAAA_0\x1fun\x1eHLHTPH_BBBBBBBBBBBB_1\x1f \x1eHLHTPH_EEEEEEEEEEEE_4\x1fdeux \x1eHLHTPH_CCCCCCCCCCCC_2\x1ftrois\x1eHLHTPH_DDDDDDDDDDDD_3\x1f <b>quatre <i>",
		got)
}

func TestDecodeInlineTagsIgnoresBadJSON(t *testing.T) {
	require.Nil(t, decodeInlineTags("not json"))
	require.Nil(t, decodeInlineTags(""))
}

func TestInlineTagsMatch(t *testing.T) {
	require.True(t, InlineTagsMatch("plain", "simple"))
	require.True(t, InlineTagsMatch("a"+testLinkOpen+"b"+testLinkClose, testLinkClose+"x"+testLinkOpen))
	require.False(t, InlineTagsMatch("a"+testLinkOpen+"b"+testLinkClose, "a"+testLinkOpen+"b"))
	require.False(t, InlineTagsMatch("a"+testLinkOpen+"b"+testLinkClose, "a"+testLinkOpen+testLinkOpen+"b"+testLinkClose))
	require.False(t, InlineTagsMatch("plain", "with "+testBoldOpen))
	require.False(t, InlineTagsMatch("a"+testLinkOpen, "a{HLHTPH_0A1B2C3D4E5F_0}"))
}
