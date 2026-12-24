package editor_export

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/csvsafe"
)

var csvHeader = []string{
	"key",
	"source_locale",
	"target_locale",
	"source_text",
	"target_text",
	"source_path",
}

func escapeCSVCell(value string) string {
	if strings.ContainsAny(value, "\",\n\r") {
		return "\"" + strings.ReplaceAll(value, "\"", "\"\"") + "\""
	}
	return value
}

// csvInlineTagsColumn holds a row's inline tags as JSON, so an import can turn
// the tags written into the text cells back into placeholders.
const csvInlineTagsColumn = "inline_tags"

// csvEscapedColumnsColumn names, separated by spaces, the columns of a row whose text has an
// apostrophe in front so that a spreadsheet does not run it as a formula. An import removes only
// those apostrophes: a text such as "'@name' is taken" starts with one of its own.
const csvEscapedColumnsColumn = "escaped_columns"

func rowsHaveInlineTags(rows []Row) bool {
	for _, row := range rows {
		if len(row.InlineTags) > 0 {
			return true
		}
	}
	return false
}

// spreadsheetHeader is the CSV/XLSX header; the inline_tags column is added
// only when a row has inline tags.
func spreadsheetHeader(withInlineTags bool) []string {
	if !withInlineTags {
		return csvHeader
	}
	header := make([]string, 0, len(csvHeader)+1)
	header = append(header, csvHeader...)
	return append(header, csvInlineTagsColumn)
}

// spreadsheetCells returns one row's CSV/XLSX cells: inline tags appear as the
// tags they stand for.
func spreadsheetCells(row Row, withInlineTags bool) []string {
	cells := []string{
		row.Key,
		row.SourceLocale,
		row.TargetLocale,
		readableInternalSegmentPlaceholders(row.SourceText, row.InlineTags),
		readableInternalSegmentPlaceholders(row.TargetText, row.InlineTags),
		row.SourcePath,
	}
	if withInlineTags {
		cells = append(cells, encodeInlineTags(row.InlineTags))
	}
	return cells
}

func encodeInlineTags(tags map[string]string) string {
	if len(tags) == 0 {
		return ""
	}
	// json.Marshal sorts map keys, so the cell is stable.
	encoded, err := json.Marshal(tags)
	if err != nil {
		return ""
	}
	return string(encoded)
}

func decodeInlineTags(cell string) map[string]string {
	cell = strings.TrimSpace(cell)
	if cell == "" {
		return nil
	}
	var tags map[string]string
	if err := json.Unmarshal([]byte(cell), &tags); err != nil {
		return nil
	}
	return tags
}

// spreadsheetRow reads one CSV/XLSX record, restoring escaped formulas and inline tags in the text.
func spreadsheetRow(record []string, index map[string]int) (Row, bool) {
	unescapeFormulas(record, index)
	key := strings.TrimSpace(csvCell(record, index, "key"))
	if key == "" {
		return Row{}, false
	}
	tags := decodeInlineTags(csvCell(record, index, csvInlineTagsColumn))
	return Row{
		Key:          key,
		SourceLocale: strings.TrimSpace(csvCell(record, index, "source_locale")),
		TargetLocale: strings.TrimSpace(csvCell(record, index, "target_locale")),
		SourceText:   restoreSpreadsheetPlaceholders(csvCell(record, index, "source_text"), tags),
		TargetText:   restoreSpreadsheetPlaceholders(csvCell(record, index, "target_text"), tags),
		SourcePath:   strings.TrimSpace(csvCell(record, index, "source_path")),
		InlineTags:   tags,
	}, true
}

// SerializeCSV writes a UTF-8 CSV with every text exactly as it is, for scripts. A spreadsheet may
// run a text such as "=SUM(A1:A3)" as a formula: a person's download uses SerializeSpreadsheetCSV.
func SerializeCSV(rows []Row) []byte {
	return writeCSV(csvRecords(rows))
}

// SerializeSpreadsheetCSV writes a UTF-8 CSV that is safe to open in a spreadsheet: a text it could
// run as a formula gets an apostrophe in front, which ParseCSV removes. The escaped_columns column
// is added only when a row has such a text.
func SerializeSpreadsheetCSV(rows []Row) []byte {
	records := csvRecords(rows)
	header := records[0]
	escaped := make([]string, len(records))
	anyEscaped := false
	for i, record := range records[1:] {
		var columns []string
		for column, cell := range record {
			if csvsafe.HasFormulaTrigger(cell) {
				record[column] = "'" + cell
				columns = append(columns, header[column])
				anyEscaped = true
			}
		}
		escaped[i+1] = strings.Join(columns, " ")
	}
	if anyEscaped {
		escaped[0] = csvEscapedColumnsColumn
		for i := range records {
			// The header may be the shared csvHeader, so it is not appended to in place.
			records[i] = append(slices.Clip(records[i]), escaped[i])
		}
	}
	return writeCSV(records)
}

// unescapeFormulas removes the apostrophes that SerializeSpreadsheetCSV added to a record. A cell
// that the reviewer rewrote without one stays as it is.
func unescapeFormulas(record []string, index map[string]int) {
	for _, name := range strings.Fields(csvCell(record, index, csvEscapedColumnsColumn)) {
		column, ok := index[name]
		if !ok || column >= len(record) {
			continue
		}
		if text, found := strings.CutPrefix(record[column], "'"); found && csvsafe.HasFormulaTrigger(text) {
			record[column] = text
		}
	}
}

// csvRecords returns the header and one record for each row.
func csvRecords(rows []Row) [][]string {
	withInlineTags := rowsHaveInlineTags(rows)
	records := make([][]string, 0, len(rows)+1)
	records = append(records, spreadsheetHeader(withInlineTags))
	for _, row := range rows {
		records = append(records, spreadsheetCells(row, withInlineTags))
	}
	return records
}

func writeCSV(records [][]string) []byte {
	var b strings.Builder
	for _, record := range records {
		for i, cell := range record {
			if i > 0 {
				b.WriteByte(',')
			}
			b.WriteString(escapeCSVCell(cell))
		}
		b.WriteByte('\n')
	}
	return []byte(b.String())
}

func csvColumnIndex(header []string) map[string]int {
	index := make(map[string]int, len(header))
	for i, name := range header {
		normalized := strings.ToLower(strings.TrimSpace(name))
		if normalized == "" {
			continue
		}
		if _, exists := index[normalized]; !exists {
			index[normalized] = i
		}
	}
	return index
}

func csvCell(record []string, index map[string]int, names ...string) string {
	for _, name := range names {
		column, ok := index[name]
		if !ok || column < 0 || column >= len(record) {
			continue
		}
		return record[column]
	}
	return ""
}

// errCSVNotUTF8 is shown to the person who uploaded the file. Excel's plain "CSV" type saves in the
// computer's own encoding, and reading that as UTF-8 would damage every accented letter.
var errCSVNotUTF8 = errors.New("the CSV file is not UTF-8: in Excel, save it as “CSV UTF-8”")

// csvSeparator returns the separator of a CSV file. Excel writes semicolons in countries that use
// the comma in numbers. The header's own names hold neither character.
func csvSeparator(body []byte) rune {
	header, _, _ := bytes.Cut(body, []byte("\n"))
	if bytes.Count(header, []byte(";")) > bytes.Count(header, []byte(",")) {
		return ';'
	}
	return ','
}

// ParseCSV reads a UTF-8 CSV bilingual export, separated by commas or semicolons.
func ParseCSV(body []byte) ([]Row, error) {
	if !utf8.Valid(body) {
		return nil, errCSVNotUTF8
	}
	reader := csv.NewReader(bytes.NewReader(body))
	reader.Comma = csvSeparator(body)
	reader.FieldsPerRecord = -1
	reader.LazyQuotes = true
	records, err := reader.ReadAll()
	if err != nil {
		return nil, fmt.Errorf("parse csv: %w", err)
	}
	if len(records) == 0 {
		return nil, nil
	}
	index := csvColumnIndex(records[0])
	if _, ok := index["key"]; !ok {
		return nil, fmt.Errorf("parse csv: missing key column")
	}
	rows := make([]Row, 0, len(records)-1)
	for _, record := range records[1:] {
		if row, ok := spreadsheetRow(record, index); ok {
			rows = append(rows, row)
		}
	}
	return rows, nil
}
