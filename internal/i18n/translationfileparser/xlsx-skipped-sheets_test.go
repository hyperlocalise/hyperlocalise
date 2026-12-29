package translationfileparser

import (
	"bytes"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/xuri/excelize/v2"
)

// threeSheetXLSX has a string table, a sheet of notes whose first key repeats one of the table,
// and a second table with the same key again.
func threeSheetXLSX(t *testing.T, hidden ...string) []byte {
	t.Helper()
	table := func(text string) []xlsxTestCell {
		return []xlsxTestCell{
			{cell: "A1", value: "Key"},
			{cell: "B1", value: "English"},
			{cell: "A2", value: "title"},
			{cell: "B2", value: text},
		}
	}
	return buildXLSX(t, map[string][]xlsxTestCell{
		"App":        table("Welcome"),
		"Notes & Co": {{cell: "A1", value: "Do not translate"}},
		"Site":       table("Home"),
	}, []string{"App", "Notes & Co", "Site"}, hidden...)
}

func xlsxEntryTexts(entries []XLSXEntry) map[string]string {
	texts := map[string]string{}
	for _, entry := range entries {
		texts[entry.Key] = entry.Text
	}
	return texts
}

func TestSkippedSheetsAreNotRead(t *testing.T) {
	content := threeSheetXLSX(t)
	source := 1
	key := 0
	for name, columns := range map[string]ExcelColumnScheme{
		"columns found by their header": {},
		"mapped columns":                {Source: &source, Identifier: &key},
	} {
		t.Run(name, func(t *testing.T) {
			read := func(locale string, skipped ...string) map[string]string {
				t.Helper()
				entries, err := ReadXLSXEntriesWithOptions(content, "en", locale, ExcelImportOptions{Columns: columns, SkippedSheets: skipped})
				require.NoError(t, err)
				return xlsxEntryTexts(entries)
			}
			all := read("en")
			require.Equal(t, "Welcome", all["title"])
			require.Equal(t, "Home", all["Site!2:2"])

			// The other sheets keep their keys, also when the skipped one had the key first.
			require.Equal(t, map[string]string{"Site!2:2": "Home"}, read("en", "App", "Notes & Co"))
			withoutNotes := read("en", "Notes & Co")
			require.Equal(t, map[string]string{"title": "Welcome", "Site!2:2": "Home"}, withoutNotes)

			require.Equal(t, all, read("en", "app", "Gone"), "names that match no sheet change nothing")
			require.Equal(t, all, read("en", "App", "Notes & Co", "Site"), "a list of every sheet is ignored")
		})
	}
}

func TestSkippedSheetsIgnoreHiddenOnes(t *testing.T) {
	entries, err := ReadXLSXEntriesWithOptions(threeSheetXLSX(t, "Site"), "en", "en",
		ExcelImportOptions{SkippedSheets: []string{"App", "Notes & Co"}})
	require.NoError(t, err)
	require.Len(t, entries, 2, "only a hidden sheet would be left, so nothing is skipped")
}

func TestSkippedSheetsAreWrittenBackUnchanged(t *testing.T) {
	content := threeSheetXLSX(t)
	source := 1
	for name, columns := range map[string]ExcelColumnScheme{
		"columns found by their header": {},
		"mapped source column":          {Source: &source},
	} {
		t.Run(name, func(t *testing.T) {
			options := ExcelImportOptions{Columns: columns, SkippedSheets: []string{"App", "Notes & Co"}}
			out, err := MarshalXLSXWithOptions(content, map[string]string{
				"title": "Bienvenue", "Notes & Co!A1": "Ne pas traduire", "Site!2:2": "Accueil",
			}, "en", "fr", options)
			require.NoError(t, err)

			require.Equal(t, "fr", readXLSXCell(t, out, "Site", "C1"))
			require.Equal(t, "Accueil", readXLSXCell(t, out, "Site", "C2"))
			require.Empty(t, readXLSXCell(t, out, "App", "C1"), "a skipped sheet gets no language column")
			require.Equal(t, "Welcome", readXLSXCell(t, out, "App", "B2"))
			require.Equal(t, "Do not translate", readXLSXCell(t, out, "Notes & Co", "A1"))

			values, err := ParseXLSXLocaleWithOptions(out, "en", "fr", options)
			require.NoError(t, err)
			require.Equal(t, map[string]string{"Site!2:2": "Accueil"}, values)
		})
	}
}

func TestSkippedSheetsKeepTheirPageHeaders(t *testing.T) {
	content := xlsxWithHeaderFooter(t, map[string]string{"A1": "Total"}, excelize.HeaderFooterOptions{OddHeader: "&LAnnual report"})
	workbook, err := excelize.OpenReader(bytes.NewReader(content))
	require.NoError(t, err)
	defer func() { _ = workbook.Close() }()
	_, err = workbook.NewSheet("Prices")
	require.NoError(t, err)
	require.NoError(t, workbook.SetCellStr("Prices", "A1", "Price"))
	var withPrices bytes.Buffer
	require.NoError(t, workbook.Write(&withPrices))

	options := ExcelImportOptions{HeadersFooters: true, SkippedSheets: []string{"Sheet1"}}
	entries, err := ReadXLSXEntriesWithOptions(withPrices.Bytes(), "en", "en", options)
	require.NoError(t, err)
	require.Equal(t, map[string]string{"Prices!A1": "Price"}, xlsxEntryTexts(entries))

	out, err := MarshalXLSXWithOptions(withPrices.Bytes(), map[string]string{"Sheet1!header:left": "Rapport"}, "en", "fr", options)
	require.NoError(t, err)
	require.Equal(t, "&LAnnual report", readXLSXHeaderFooter(t, out).OddHeader)
}

func TestStrategySkipsSheetsNamedInImportSettings(t *testing.T) {
	options, err := ParseImportOptionsJSON([]byte(`{"excel":{"columns":{},"skippedSheets":["App","Notes & Co"]}}`))
	require.NoError(t, err)
	entries, err := NewDefaultStrategy().ParseIngestEntriesWithOptions("book.xlsx", threeSheetXLSX(t), "en", "en", options)
	require.NoError(t, err)
	require.Len(t, entries, 1)
	require.Equal(t, "Home", entries["Site!2:2"].Text)
}

func TestXLSXSheetNames(t *testing.T) {
	names := func(content []byte) ([]string, error) {
		return XLSXSheetNames(bytes.NewReader(content), int64(len(content)))
	}
	got, err := names(threeSheetXLSX(t))
	require.NoError(t, err)
	require.Equal(t, []string{"App", "Notes & Co", "Site"}, got)

	got, err = names(threeSheetXLSX(t, "Site"))
	require.NoError(t, err)
	require.Equal(t, []string{"App", "Notes & Co"}, got, "hidden sheets are never read")

	workbook := excelize.NewFile()
	defer func() { _ = workbook.Close() }()
	require.NoError(t, workbook.AddChartSheet("Chart", &excelize.Chart{Type: excelize.Col, Series: []excelize.ChartSeries{{Values: "Sheet1!$A$1:$A$2"}}}))
	var withChart bytes.Buffer
	require.NoError(t, workbook.Write(&withChart))
	got, err = names(withChart.Bytes())
	require.NoError(t, err)
	require.Equal(t, []string{"Sheet1"}, got, "a chart sheet has no cells")

	_, err = names([]byte("not a workbook"))
	require.Error(t, err)
}
