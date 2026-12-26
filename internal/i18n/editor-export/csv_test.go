package editor_export

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/csvsafe"
	"github.com/stretchr/testify/require"
)

var csvFixtureRow = Row{
	Key:          `greet,"user"`,
	SourceText:   "Hello\nworld",
	TargetText:   "Xin chào",
	SourceLocale: "en",
	TargetLocale: "vi",
	SourcePath:   "locales/en.json",
}

func TestSerializeCSVHeaderAndEscaping(t *testing.T) {
	csv := string(SerializeCSV([]Row{csvFixtureRow}))
	require.True(t, strings.HasPrefix(csv, "key,source_locale,target_locale,source_text,target_text,source_path\n"))
	require.Contains(t, csv, `"greet,""user"""`)
	require.Contains(t, csv, "\"Hello\nworld\"")
	require.Contains(t, csv, "Xin chào")
	require.Contains(t, csv, "locales/en.json")
}

func TestSerializeCSVEmptyRows(t *testing.T) {
	csv := string(SerializeCSV(nil))
	require.Equal(t, "key,source_locale,target_locale,source_text,target_text,source_path\n", csv)
}

func TestSerializeCSVMultipleRows(t *testing.T) {
	rows := []Row{
		{Key: "a", SourceLocale: "en", TargetLocale: "de", SourceText: "A", TargetText: "B"},
		{Key: "b", SourceLocale: "en", TargetLocale: "de", SourceText: "C", TargetText: "D"},
	}
	csv := string(SerializeCSV(rows))
	lines := strings.Split(strings.TrimSuffix(csv, "\n"), "\n")
	require.Len(t, lines, 3)
}

func TestSerializeCSVSpecialCharacters(t *testing.T) {
	row := Row{
		Key:          "k",
		SourceText:   "a,b\r\nc",
		TargetText:   `"quoted"`,
		SourceLocale: "en",
		TargetLocale: "de",
	}
	csv := string(SerializeCSV([]Row{row}))
	require.Contains(t, csv, `"a,b`+"\r\n"+`c"`)
	require.Contains(t, csv, `"""quoted"""`)
}

func TestSerializeCSVResultMetadata(t *testing.T) {
	result, err := Serialize(FormatCSV, []Row{csvFixtureRow})
	require.NoError(t, err)
	require.Equal(t, "csv", result.Extension)
	require.Equal(t, "text/csv; charset=utf-8", result.ContentType)
	require.NotEmpty(t, result.Body)
}

func TestParseCSVSavedByExcel(t *testing.T) {
	row := Row{
		Key:          "cart, total",
		SourceText:   "One; two, three\nfour",
		TargetText:   "Un ; \"deux\", trois\nquatre é",
		SourceLocale: "en",
		TargetLocale: "fr",
		SourcePath:   "locales/en.json",
	}
	cells := []string{row.Key, row.SourceLocale, row.TargetLocale, row.SourceText, row.TargetText, row.SourcePath}
	for name, separator := range map[string]string{"commas": ",", "semicolons": ";"} {
		t.Run(name, func(t *testing.T) {
			quoted := make([]string, len(cells))
			for i, cell := range cells {
				quoted[i] = `"` + strings.ReplaceAll(cell, `"`, `""`) + `"`
			}
			saved := "\uFEFF" + strings.Join(csvHeader, separator) + "\r\n" + strings.Join(quoted, separator) + "\r\n"
			parsed, err := Parse(FormatCSV, []byte(saved))
			require.NoError(t, err)
			require.Equal(t, []Row{row}, parsed)
		})
	}
}

func TestParseCSVRefusesOtherEncodings(t *testing.T) {
	// "Déjà" in Windows-1252, as Excel's plain "CSV" type saves it.
	body := "key;source_locale;target_locale;source_text;target_text;source_path\r\nk;en;fr;Already;D\xe9j\xe0;en.json\r\n"
	_, err := Parse(FormatCSV, []byte(body))
	require.ErrorIs(t, err, errCSVNotUTF8)
}

func formulaRows() []Row {
	texts := []string{
		"=SUM(A1:A3)", "- First item", "+33 1 23", "@name", "  =1+1", "\ttab", "-",
		"'@name' is taken", "''=twice", "'tis", "Plain - text", "",
	}
	rows := make([]Row, 0, len(texts)+1)
	for i, text := range texts {
		rows = append(rows, Row{
			Key: fmt.Sprintf("row.%d", i), SourceLocale: "en", TargetLocale: "fr",
			SourceText: "Source", TargetText: text, SourcePath: "en.json",
		})
	}
	return append(rows, Row{Key: "-key", SourceText: "=A1", TargetText: "Plain", SourcePath: "@app/en.json"})
}

func TestSerializeSpreadsheetCSVEscapesFormulas(t *testing.T) {
	rows := formulaRows()
	body := SerializeSpreadsheetCSV(rows)

	records, err := csv.NewReader(bytes.NewReader(body)).ReadAll()
	require.NoError(t, err)
	require.Equal(t, append(slices.Clone(csvHeader), csvEscapedColumnsColumn), records[0])
	for _, record := range records {
		for _, cell := range record {
			require.False(t, csvsafe.HasFormulaTrigger(cell), "cell %q", cell)
		}
	}
	require.Equal(t, []string{"row.0", "en", "fr", "Source", "'=SUM(A1:A3)", "en.json", "target_text"}, records[1])
	require.Equal(t, []string{"'-key", "", "", "'=A1", "Plain", "'@app/en.json", "key source_text source_path"}, records[len(records)-1])

	parsed, err := ParseCSV(body)
	require.NoError(t, err)
	require.Equal(t, rows, parsed)
}

func TestSerializeSpreadsheetCSVWithoutFormulasAddsNothing(t *testing.T) {
	rows := []Row{{Key: "k", SourceText: "Hi", TargetText: "'@name' est pris"}}
	require.Equal(t, SerializeCSV(rows), SerializeSpreadsheetCSV(rows))
	require.Equal(t, SerializeCSV(nil), SerializeSpreadsheetCSV(nil))
}

func TestSerializeCSVKeepsFormulasForScripts(t *testing.T) {
	rows := formulaRows()
	result, err := Serialize(FormatCSV, rows)
	require.NoError(t, err)
	require.Contains(t, string(result.Body), "Source,=SUM(A1:A3),")
	require.NotContains(t, string(result.Body), csvEscapedColumnsColumn)

	parsed, err := ParseCSV(result.Body)
	require.NoError(t, err)
	require.Equal(t, rows, parsed)
}

func TestParseCSVReadsEditedEscapedCells(t *testing.T) {
	header := "key,target_text,escaped_columns\n"
	for cell, want := range map[string]string{
		"'- Second item": "- Second item",
		// The reviewer or their program took the apostrophe away.
		"- Second item": "- Second item",
		"Second item":   "Second item",
		"'tis":          "'tis",
	} {
		rows, err := ParseCSV([]byte(header + "k," + cell + ",target_text\n"))
		require.NoError(t, err)
		require.Equal(t, want, rows[0].TargetText)
	}
}
