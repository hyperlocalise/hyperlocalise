package translationfileparser

import (
	"bytes"
	"fmt"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/xuri/excelize/v2"
)

// mergedRangesXLSX has keys, English and notes in columns A to C, with each note merged over
// two rows, and as many more merged ranges without text after each note as emptyRanges says.
func mergedRangesXLSX(t testing.TB, notes, emptyRanges int) []byte {
	t.Helper()
	workbook := excelize.NewFile()
	defer func() { _ = workbook.Close() }()
	writer, err := workbook.NewStreamWriter("Sheet1")
	require.NoError(t, err)
	require.NoError(t, writer.SetRow("A1", []any{"Key", "English", "Description"}))
	for i := range notes {
		first, second := 2*i+2, 2*i+3
		require.NoError(t, writer.SetRow(fmt.Sprintf("A%d", first), []any{fmt.Sprintf("title.%d", i), fmt.Sprintf("Title %d", i), fmt.Sprintf("Screen %d", i)}))
		require.NoError(t, writer.SetRow(fmt.Sprintf("A%d", second), []any{fmt.Sprintf("body.%d", i), fmt.Sprintf("Body %d", i)}))
		for column := range 1 + emptyRanges {
			start, _ := xlsxCellName(2+column, first-1)
			end, _ := xlsxCellName(2+column, second-1)
			require.NoError(t, writer.MergeCell(start, end))
		}
	}
	require.NoError(t, writer.Flush())
	buffer, err := workbook.WriteToBuffer()
	require.NoError(t, err)
	return buffer.Bytes()
}

// mergedXLSX has one sheet with the given rows and merged ranges, and leaves text in the cells
// the ranges hide.
func mergedXLSX(t *testing.T, rows [][]string, refs ...string) []byte {
	t.Helper()
	var sheet strings.Builder
	for i, row := range rows {
		fmt.Fprintf(&sheet, `<row r="%d">`, i+1)
		for j, text := range row {
			cell, ok := xlsxCellName(j, i)
			require.True(t, ok)
			if text != "" {
				fmt.Fprintf(&sheet, `<c r="%s" t="inlineStr"><is><t>%s</t></is></c>`, cell, text)
			}
		}
		sheet.WriteString(`</row>`)
	}
	var merged strings.Builder
	for _, ref := range refs {
		merged.WriteString(`<mergeCell ref="` + ref + `"/>`)
	}
	return replaceZipPart(t, roundTripFormatNamed(t, "xlsx").sample(t), "xl/worksheets/sheet1.xml", []byte(
		`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>`+sheet.String()+
			`</sheetData><mergeCells>`+merged.String()+`</mergeCells><pageMargins left="1" right="1" top="1" bottom="1" header="1" footer="1"/></worksheet>`))
}

func mergedRefs(t *testing.T, content []byte, sheet string) []string {
	t.Helper()
	workbook, err := excelize.OpenReader(bytes.NewReader(content))
	require.NoError(t, err)
	defer func() { _ = workbook.Close() }()
	merges, err := workbook.GetMergeCells(sheet, true)
	require.NoError(t, err)
	var refs []string
	for _, merge := range merges {
		refs = append(refs, merge.GetStartAxis()+":"+merge.GetEndAxis())
	}
	return refs
}

// Translations must not change a sheet's merged ranges, which are taken out while it is written.
func TestXLSXKeepsMergedRanges(t *testing.T) {
	rows := [][]string{{"Key", "English", "French"}, {"a", "One"}, {"b", "Two"}, {"c", "Three"}, {"d", "Four"}}
	for name, tc := range map[string]struct{ refs, want []string }{
		"one":           {[]string{"A2:A3"}, []string{"A2:A3"}},
		"several":       {[]string{"D4:E5", "A2:A3", "F1:XFD1"}, []string{"D4:E5", "A2:A3", "F1:XFD1"}},
		"whole columns": {[]string{"E1:E1048576", "F1:G1048576"}, []string{"E1:E1048576", "F1:G1048576"}},
		"other forms":   {[]string{"$A$2:$A$3", "D4"}, []string{"A2:A3", "D4:D4"}},
		// Excel does not write overlapping ranges. Excelize joins them.
		"overlapping": {[]string{"D1:E2", "A4:A5", "E2:F3"}, []string{"D1:F3", "A4:A5"}},
	} {
		t.Run(name, func(t *testing.T) {
			content := mergedXLSX(t, rows, tc.refs...)
			values, err := ParseXLSXLocale(content, "en", "en")
			require.NoError(t, err)
			require.Len(t, values, 4)
			for key, value := range values {
				values[key] = value + " (fr)"
			}
			out, err := MarshalXLSX(content, values, "en", "fr")
			require.NoError(t, err)
			require.Equal(t, tc.want, mergedRefs(t, out, "Strings"))
			sheet := string(zipPart(t, out, "xl/worksheets/sheet1.xml"))
			require.Equal(t, 1, strings.Count(sheet, "<mergeCells "))
			require.Contains(t, sheet, fmt.Sprintf(`<mergeCells count="%d">`, len(tc.want)))
			require.Less(t, strings.Index(sheet, "</mergeCells>"), strings.Index(sheet, "<pageMargins"))
			translated, err := ParseXLSXLocale(out, "en", "fr")
			require.NoError(t, err)
			require.Equal(t, values, translated)
		})
	}
}

func TestXLSXKeepsTheMergedRangesOfEachSheet(t *testing.T) {
	workbook := excelize.NewFile()
	defer func() { _ = workbook.Close() }()
	want := map[string][]string{"Sheet1": {"D1:E1", "D3:E3"}, "Plain": nil, "Hidden": {"A1:B1", "A3:B3"}, "Last": {"F2:F4", "G2:G4", "H2:H4"}}
	for _, sheet := range []string{"Sheet1", "Plain", "Hidden", "Last"} {
		_, err := workbook.NewSheet(sheet)
		require.NoError(t, err)
		require.NoError(t, workbook.SetCellStr(sheet, "A1", "Text"))
		for _, ref := range want[sheet] {
			start, end, _ := strings.Cut(ref, ":")
			require.NoError(t, workbook.MergeCell(sheet, start, end))
		}
	}
	require.NoError(t, workbook.SetSheetVisible("Hidden", false))
	content, err := workbook.WriteToBuffer()
	require.NoError(t, err)

	out, err := MarshalXLSX(content.Bytes(), map[string]string{"Sheet1!A1": "Texte", "Last!A1": "Texte"}, "en", "fr")
	require.NoError(t, err)
	for sheet, refs := range want {
		require.Equal(t, refs, mergedRefs(t, out, sheet), sheet)
	}
}

func TestXLSXWithAnUnreadableMergedRangeIsRefused(t *testing.T) {
	_, err := ParseXLSXLocale(mergedXLSX(t, [][]string{{"Text"}}, "A1:B1", "A:A"), "en", "en")
	require.ErrorContains(t, err, "merged cells")
}

// Text under a merged range that shows a formula is not an entry.
func TestXLSXTextHiddenByAMergedFormulaIsNotTranslated(t *testing.T) {
	content := mergedXLSX(t, [][]string{{"Text", "", "Hidden"}}, "B1:C1")
	sheet := string(zipPart(t, content, "xl/worksheets/sheet1.xml"))
	content = replaceZipPart(t, content, "xl/worksheets/sheet1.xml", []byte(
		strings.Replace(sheet, `<c r="C1"`, `<c r="B1" t="str"><f>A1</f><v>Text</v></c><c r="C1"`, 1)))
	values, err := ParseXLSXLocale(content, "en", "en")
	require.NoError(t, err)
	require.Equal(t, map[string]string{"Strings!A1": "Text"}, values)
}

// Source text may be merged over the empty columns after it, where a new language goes.
func TestXLSXNewColumnDoesNotReplaceMergedSourceText(t *testing.T) {
	rows := [][]string{{"Key", "English"}, {"a", "Hello"}, {"Section"}}
	for name, tc := range map[string]struct {
		ref, column, want string
	}{
		"source text":                        {"B2:D2", "E", "Bonjour"},
		"source header":                      {"B1:C1", "D", "Bonjour"},
		"a row without text to translate":    {"A3:F3", "C", "Bonjour"},
		"empty cells":                        {"C2:D2", "E", "Bonjour"},
		"source text up to the last column":  {"B2:XFD2", "C", ""},
		"a header row up to the last column": {"B1:XFD1", "C", "Bonjour"},
	} {
		t.Run(name, func(t *testing.T) {
			for _, opts := range []ExcelImportOptions{{}, {Columns: ExcelColumnScheme{Identifier: intPtr(0), Source: intPtr(1)}}} {
				out, err := MarshalXLSXWithOptions(mergedXLSX(t, rows, tc.ref), map[string]string{"a": "Bonjour"}, "en", "fr", opts)
				require.NoError(t, err)
				workbook, err := excelize.OpenReader(bytes.NewReader(out))
				require.NoError(t, err)
				got, err := workbook.GetRows("Strings")
				require.NoError(t, err)
				require.NoError(t, workbook.Close())
				require.Equal(t, "English", got[0][1])
				require.Equal(t, "Hello", got[1][1])
				column, err := excelize.ColumnNameToNumber(tc.column)
				require.NoError(t, err)
				require.Equal(t, "fr", xlsxRowValue(got[0], column-1))
				require.Equal(t, tc.want, xlsxRowValue(got[1], column-1))
			}
		})
	}
}

// A header merged over nearly the whole sheet would move the new column so far that the workbook
// has too many blank cells to be read again.
func TestXLSXNewColumnKeepsTheWorkbookReadable(t *testing.T) {
	rows := [][]string{{"Key", "English"}}
	values := map[string]string{}
	for i := range 400 {
		key := fmt.Sprintf("key.%d", i)
		rows = append(rows, []string{key, "Hello"})
		values[key] = "Bonjour"
	}
	out, err := MarshalXLSX(mergedXLSX(t, rows, "B1:XFC1"), values, "en", "fr")
	require.NoError(t, err)
	for locale, want := range map[string]string{"en": "Hello", "fr": "Bonjour"} {
		got, err := ParseXLSXLocale(out, "en", locale)
		require.NoError(t, err)
		require.Len(t, got, 400)
		require.Equal(t, want, got["key.0"])
	}
}

// An excelize version that keeps merged ranges in another way gives an error, not a panic.
func TestXLSXMergedRangesOfAnUnknownTypeAreRefused(t *testing.T) {
	type cell struct{ Range string }
	for name, sheet := range map[string]any{
		"no pointer":     struct{}{},
		"no list":        &struct{}{},
		"list by value":  &struct{ MergeCells []string }{},
		"no cells":       &struct{ MergeCells *struct{ Items []*cell } }{},
		"cells by value": &struct{ MergeCells *struct{ Cells []cell } }{},
		"no reference":   &struct{ MergeCells *struct{ Cells []*cell } }{},
	} {
		t.Run(name, func(t *testing.T) {
			workbook := &excelize.File{}
			workbook.Sheet.Store("xl/worksheets/sheet1.xml", sheet)
			_, err := findXLSXMergedRanges(workbook)
			require.ErrorIs(t, err, errXLSXMergedRanges)
		})
	}
}

// Nothing is written to a mapped column where a merged range shows the source text.
func TestXLSXMappedColumnDoesNotReplaceMergedSourceText(t *testing.T) {
	content := mergedXLSX(t, [][]string{{"Key", "English"}, {"a", "Hello"}, {"b", "Bye"}}, "B2:D2")
	out, err := MarshalXLSXWithOptions(content, map[string]string{"a": "Bonjour", "b": "Au revoir"}, "en", "fr", ExcelImportOptions{
		Columns: ExcelColumnScheme{Identifier: intPtr(0), Source: intPtr(1), Targets: map[string]int{"fr": 3}},
	})
	require.NoError(t, err)
	workbook, err := excelize.OpenReader(bytes.NewReader(out))
	require.NoError(t, err)
	defer func() { _ = workbook.Close() }()
	rows, err := workbook.GetRows("Strings")
	require.NoError(t, err)
	require.Equal(t, [][]string{{"Key", "English"}, {"a", "Hello"}, {"b", "Bye", "", "Au revoir"}}, rows)
}

func BenchmarkXLSXManyMergedRanges(b *testing.B) {
	content := mergedRangesXLSX(b, formatBenchmarkEntries, 9)
	parse := func(content []byte) (map[string]string, error) { return ParseXLSXLocale(content, "en", "en") }
	values := benchmarkFixtureValues(b, parse, content, 2*formatBenchmarkEntries)
	b.Run("Parse", func(b *testing.B) { benchmarkParse(b, parse, content) })
	b.Run("Marshal", func(b *testing.B) {
		benchmarkMarshal(b, content, values, func(template []byte, values map[string]string) ([]byte, error) {
			return MarshalXLSX(template, values, "en", "fr")
		})
	})
}
