package translationfileparser

import (
	"bytes"
	"encoding/json"
	"os"
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/stretchr/testify/require"
	"github.com/xuri/excelize/v2"
)

const (
	pageToken  = "\x1eHLOXPH_2650_1\x1f"
	pagesToken = "\x1eHLOXPH_264E_0\x1f"
)

var headersFootersOptions = ExcelImportOptions{HeadersFooters: true}

func xlsxWithHeaderFooter(t *testing.T, cells map[string]string, options excelize.HeaderFooterOptions) []byte {
	t.Helper()
	workbook := excelize.NewFile()
	defer func() { _ = workbook.Close() }()
	for cell, value := range cells {
		require.NoError(t, workbook.SetCellStr("Sheet1", cell, value))
	}
	require.NoError(t, workbook.SetHeaderFooter("Sheet1", &options))
	var out bytes.Buffer
	require.NoError(t, workbook.Write(&out))
	return out.Bytes()
}

func readXLSXHeaderFooter(t *testing.T, content []byte) excelize.HeaderFooterOptions {
	t.Helper()
	workbook, err := excelize.OpenReader(bytes.NewReader(content))
	require.NoError(t, err)
	defer func() { _ = workbook.Close() }()
	options, err := workbook.GetHeaderFooter("Sheet1")
	require.NoError(t, err)
	require.NotNil(t, options)
	return *options
}

func TestXLSXHeadersFootersAreReadOnlyWhenAsked(t *testing.T) {
	content := xlsxWithHeaderFooter(t, map[string]string{"A1": "Total"}, excelize.HeaderFooterOptions{
		OddHeader: `&L&"Arial,Bold"&14 Annual report&CPage &P of &N&R&D`,
		OddFooter: "Tom && Jerry",
	})

	without, err := ReadXLSXEntries(content, "en", "en")
	require.NoError(t, err)
	require.Len(t, without, 1)

	entries, err := ReadXLSXEntriesWithOptions(content, "en", "en", headersFootersOptions)
	require.NoError(t, err)
	require.Len(t, entries, 4)
	require.Equal(t, "Sheet1!A1", entries[0].Key)

	require.Equal(t, "Sheet1!header:left", entries[1].Key)
	require.Equal(t, "Annual report", entries[1].Text)
	require.Equal(t, `Page header, left part, on sheet "Sheet1".`, entries[1].Comment)
	require.Nil(t, entries[1].InlineTags)

	require.Equal(t, "Sheet1!header:center", entries[2].Key)
	require.Equal(t, "Page "+pageToken+" of "+pagesToken, entries[2].Text)
	require.Contains(t, entries[2].Comment, "Preserve every placeholder token")
	require.Equal(t, map[string]string{"HLOXPH_2650_1": "<page/>", "HLOXPH_264E_0": "<pages/>"}, entries[2].InlineTags)

	require.Equal(t, "Sheet1!footer:center", entries[3].Key)
	require.Equal(t, "Tom & Jerry", entries[3].Text)
	require.Equal(t, 254, entries[3].MaxLength)
}

func TestXLSXHeadersFootersRoundTrip(t *testing.T) {
	content := xlsxWithHeaderFooter(t, map[string]string{"A1": "Total"}, excelize.HeaderFooterOptions{
		OddHeader: `&L&"Arial,Bold"&14Annual report&CPage &P of &N&R&D`,
		OddFooter: "&LConfidential&B draft&B only&R&F",
	})
	entries, err := ReadXLSXEntriesWithOptions(content, "en", "en", headersFootersOptions)
	require.NoError(t, err)
	footer := entries[len(entries)-1]
	require.Equal(t, "Sheet1!footer:left", footer.Key)

	values := map[string]string{
		"Sheet1!A1":            "Summe",
		"Sheet1!header:left":   "2027 Forschung & Bericht",
		"Sheet1!header:center": "Von " + pagesToken + " Seiten: " + pageToken,
		footer.Key:             strings.NewReplacer("Confidential", "Nur", "draft", "Entwurf", "only", "vertraulich").Replace(footer.Text),
	}
	out, err := MarshalXLSXWithOptions(content, values, "en", "de", headersFootersOptions)
	require.NoError(t, err)

	options := readXLSXHeaderFooter(t, out)
	require.Equal(t, `&L&"Arial,Bold"&14 2027 Forschung && Bericht&CVon &N Seiten: &P&R&D`, options.OddHeader)
	require.Equal(t, "&LNur&B Entwurf&B vertraulich&R&F", options.OddFooter)
	require.Equal(t, "Summe", readXLSXCell(t, out, "Sheet1", "A1"))

	read, err := ParseXLSXLocaleWithOptions(out, "en", "de", headersFootersOptions)
	require.NoError(t, err)
	require.Equal(t, values, read)

	unasked, err := MarshalXLSX(content, values, "en", "de")
	require.NoError(t, err)
	require.Contains(t, readXLSXHeaderFooter(t, unasked).OddHeader, "Annual report")
}

func TestXLSXHeadersFootersOfEvenAndFirstPages(t *testing.T) {
	options := excelize.HeaderFooterOptions{
		OddHeader: "Odd", EvenHeader: "Even", FirstHeader: "First", EvenFooter: "&REven end", FirstFooter: "&P",
	}
	read := func(options excelize.HeaderFooterOptions) []string {
		entries, err := ReadXLSXEntriesWithOptions(xlsxWithHeaderFooter(t, nil, options), "en", "en", headersFootersOptions)
		require.NoError(t, err)
		var keys []string
		for _, entry := range entries {
			keys = append(keys, entry.Key)
		}
		return keys
	}
	require.Equal(t, []string{"Sheet1!header:center"}, read(options))
	options.DifferentOddEven, options.DifferentFirst = true, true
	require.Equal(t, []string{
		"Sheet1!header:center", "Sheet1!even-header:center", "Sheet1!even-footer:right", "Sheet1!first-header:center",
	}, read(options))
}

func TestXLSXHeadersFootersInMultilingualSheet(t *testing.T) {
	content := xlsxWithHeaderFooter(t, map[string]string{"A1": "Key", "B1": "English", "C1": "German", "A2": "total", "B2": "Total"},
		excelize.HeaderFooterOptions{OddHeader: "Price list"})
	mapped := ExcelImportOptions{HeadersFooters: true, Columns: ExcelColumnScheme{Source: intPtr(1), Targets: map[string]int{"de": 2}}}
	for name, options := range map[string]ExcelImportOptions{"header row": headersFootersOptions, "mapped columns": mapped} {
		t.Run(name, func(t *testing.T) {
			values := map[string]string{"total": "Summe", "Sheet1!header:center": "Preisliste"}
			out, err := MarshalXLSXWithOptions(content, values, "en", "de", options)
			require.NoError(t, err)
			require.Equal(t, "Summe", readXLSXCell(t, out, "Sheet1", "C2"))
			require.Equal(t, "Total", readXLSXCell(t, out, "Sheet1", "B2"))
			require.Equal(t, "Preisliste", readXLSXHeaderFooter(t, out).OddHeader)
			read, err := ParseXLSXLocaleWithOptions(out, "en", "de", options)
			require.NoError(t, err)
			require.Equal(t, values, read)
		})
	}
}

func TestXLSXHeaderFooterOverExcelsLimitKeepsSource(t *testing.T) {
	content := xlsxWithHeaderFooter(t, nil, excelize.HeaderFooterOptions{OddHeader: "&LReport", OddFooter: "&LEnd"})
	out, err := MarshalXLSXWithOptions(content, map[string]string{
		"Sheet1!header:left": strings.Repeat("ä", 254),
		"Sheet1!footer:left": strings.Repeat("ä", 253),
	}, "en", "de", headersFootersOptions)
	require.NoError(t, err)
	options := readXLSXHeaderFooter(t, out)
	require.Equal(t, "&LReport", options.OddHeader)
	require.Equal(t, "&L"+strings.Repeat("ä", 253), options.OddFooter)
}

func TestXLSXHeadersFootersOfHiddenSheetsAreSkipped(t *testing.T) {
	workbook := excelize.NewFile()
	defer func() { _ = workbook.Close() }()
	_, err := workbook.NewSheet("Hidden")
	require.NoError(t, err)
	require.NoError(t, workbook.SetHeaderFooter("Hidden", &excelize.HeaderFooterOptions{OddHeader: "Secret"}))
	require.NoError(t, workbook.SetSheetVisible("Hidden", false))
	var out bytes.Buffer
	require.NoError(t, workbook.Write(&out))
	entries, err := ReadXLSXEntriesWithOptions(out.Bytes(), "en", "en", headersFootersOptions)
	require.NoError(t, err)
	require.Empty(t, entries)
}

func TestXLSXHeaderFooterParts(t *testing.T) {
	for source, want := range map[string]struct{ text, back string }{
		`&"-,Bold"&KFF0000 Q&&A &K01+000`: {"Q&A", ""},
		"&P+1 pages":                      {"\x1eHLOXPH_26502B31_0\x1f pages", ""},
		"One_x000A_Two":                   {"One\x1eHLOXPH_5F78303030415F_0\x1fTwo", ""},
		"Line one\nLine two":              {"Line one\nLine two", ""},
		"R&D":                             {"R\x1eHLOXPH_2644_0\x1f", ""},
		"Sales &":                         {"Sales", "Sales "},
	} {
		parts := parseXLSXHeaderFooter(source)
		require.Len(t, parts, 1, source)
		require.Equal(t, want.text, parts[0].text(), source)
		var b strings.Builder
		parts[0].write(&b, parts[0].text())
		if want.back == "" {
			want.back = source
		}
		require.Equal(t, want.back, b.String())
	}
}

func TestXLSXHeaderFooterTranslationKeepsCodes(t *testing.T) {
	part := parseXLSXHeaderFooter("Page &P of &N")[0]
	write := func(text string) string {
		var b strings.Builder
		part.write(&b, text)
		return b.String()
	}
	require.Equal(t, "Seite&P&N", write("Seite"))
	require.Equal(t, "Seite &P von &N", write("Seite "+pageToken+" von "+pagesToken+pagesToken+"\x1eHLOXPH_2644_0\x1f"))
	require.Equal(t, "&P -1 &N", write(pageToken+"-1 "+pagesToken))
}

func FuzzXLSXHeaderFooterRoundTrip(f *testing.F) {
	for _, seed := range []string{"&LA&CB&RC", "Page &P of &N", `&"a,b"&12 1&&2`, "&", "&&&", "&L&L x", "&K12", "é&P-3"} {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, source string) {
		if !utf8.ValidString(source) || strings.ContainsFunc(source, func(r rune) bool { return r < 0x20 || r > 0xFFFD || r == '\u2028' }) || strings.Contains(source, "HLOXPH_") {
			t.Skip()
		}
		var raw, written strings.Builder
		parts := parseXLSXHeaderFooter(source)
		for _, part := range parts {
			raw.WriteString(part.raw)
			part.write(&written, part.text())
		}
		require.Equal(t, source, raw.String())
		again := parseXLSXHeaderFooter(written.String())
		// A single ampersand at the end prints nothing and is not written back.
		if written.Len() == 0 {
			return
		}
		require.Len(t, again, len(parts))
		// A space can be added after a size or a page number, so spaces are not compared.
		withoutSpaces := func(text string) string { return strings.ReplaceAll(text, " ", "") }
		for i := range parts {
			require.Equal(t, withoutSpaces(parts[i].text()), withoutSpaces(again[i].text()))
		}
	})
}

func TestStrategyReadsXLSXHeadersFootersWithImportSettings(t *testing.T) {
	content := xlsxWithHeaderFooter(t, map[string]string{"A1": "Total"}, excelize.HeaderFooterOptions{OddHeader: "Annual report"})
	options, err := ParseImportOptionsJSON([]byte(`{"excel":{"headersFooters":true}}`))
	require.NoError(t, err)
	entries, err := NewDefaultStrategy().ParseIngestEntriesWithOptions("book.xlsx", content, "en", "en", options)
	require.NoError(t, err)
	require.Equal(t, "Annual report", entries["Sheet1!header:center"].Text)
	require.Equal(t, "Total", entries["Sheet1!A1"].Text)
}

// xlsxHeaderFooterCase is a sheet's header and footer, its entries, and what values makes of it.
// The web app's tests read the same file, so both parsers keep to it.
type xlsxHeaderFooterCase struct {
	Name       string                      `json:"name"`
	Source     xlsxHeaderFooterCaseFields  `json:"source"`
	Entries    []xlsxHeaderFooterCaseEntry `json:"entries"`
	Values     map[string]string           `json:"values"`
	Translated xlsxHeaderFooterCaseFields  `json:"translated"`
}

type xlsxHeaderFooterCaseFields struct {
	DifferentOddEven bool   `json:"differentOddEven,omitempty"`
	DifferentFirst   bool   `json:"differentFirst,omitempty"`
	OddHeader        string `json:"oddHeader,omitempty"`
	OddFooter        string `json:"oddFooter,omitempty"`
	EvenHeader       string `json:"evenHeader,omitempty"`
	EvenFooter       string `json:"evenFooter,omitempty"`
	FirstHeader      string `json:"firstHeader,omitempty"`
	FirstFooter      string `json:"firstFooter,omitempty"`
}

type xlsxHeaderFooterCaseEntry struct {
	Key        string            `json:"key"`
	Text       string            `json:"text"`
	Comment    string            `json:"comment"`
	MaxLength  int               `json:"maxLength"`
	InlineTags map[string]string `json:"inlineTags,omitempty"`
}

func TestXLSXHeaderFooterCases(t *testing.T) {
	raw, err := os.ReadFile("testdata/xlsx-headers-footers.json")
	require.NoError(t, err)
	var cases []xlsxHeaderFooterCase
	require.NoError(t, json.Unmarshal(raw, &cases))
	require.NotEmpty(t, cases)
	for _, c := range cases {
		t.Run(c.Name, func(t *testing.T) {
			content := xlsxWithHeaderFooter(t, nil, excelize.HeaderFooterOptions{
				DifferentOddEven: c.Source.DifferentOddEven, DifferentFirst: c.Source.DifferentFirst,
				OddHeader: c.Source.OddHeader, OddFooter: c.Source.OddFooter,
				EvenHeader: c.Source.EvenHeader, EvenFooter: c.Source.EvenFooter,
				FirstHeader: c.Source.FirstHeader, FirstFooter: c.Source.FirstFooter,
			})
			entries, err := ReadXLSXEntriesWithOptions(content, "en", "en", headersFootersOptions)
			require.NoError(t, err)
			var read []xlsxHeaderFooterCaseEntry
			for _, entry := range entries {
				read = append(read, xlsxHeaderFooterCaseEntry{entry.Key, entry.Text, entry.Comment, entry.MaxLength, entry.InlineTags})
			}
			require.Equal(t, c.Entries, read)

			out, err := MarshalXLSXWithOptions(content, c.Values, "en", "de", headersFootersOptions)
			require.NoError(t, err)
			written := readXLSXHeaderFooter(t, out)
			require.Equal(t, c.Translated, xlsxHeaderFooterCaseFields{
				DifferentOddEven: written.DifferentOddEven, DifferentFirst: written.DifferentFirst,
				OddHeader: written.OddHeader, OddFooter: written.OddFooter,
				EvenHeader: written.EvenHeader, EvenFooter: written.EvenFooter,
				FirstHeader: written.FirstHeader, FirstFooter: written.FirstFooter,
			})
		})
	}
}
