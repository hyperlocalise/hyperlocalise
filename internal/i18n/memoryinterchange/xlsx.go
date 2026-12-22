package memoryinterchange

import (
	"bytes"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"unicode/utf16"

	"github.com/xuri/excelize/v2"
)

const (
	xlsxSheetName = "Translation memory"
	// maxXLSXUnzippedBytes bounds what a workbook may unpack to, as glossary imports do.
	maxXLSXUnzippedBytes = 256 * 1024 * 1024
)

// xlsxCellText returns a cell as it is: XLSX stores text cells as text, so exports add no formula
// escape and imports must not remove one.
func xlsxCellText(value string) string { return value }

// ParseXLSX reads the first sheet with content, laid out like the CSV format.
func ParseXLSX(content string) ([]Candidate, []Issue) {
	fail := func(code, message string) ([]Candidate, []Issue) {
		return nil, []Issue{{Severity: "error", Code: code, Message: message}}
	}
	rows, ignoredSheets, err := readXLSXRows(content)
	if errors.Is(err, excelize.ErrWorkbookFileFormat) || errors.Is(err, excelize.ErrWorkbookPassword) {
		return fail("invalid_xlsx", "The file is not a readable XLSX workbook. If it is password-protected or in the older XLS format, save it as XLSX without a password.")
	}
	if err != nil {
		return fail("invalid_xlsx", "The workbook could not be read. It may be damaged, or unpack to more than 256 MB. Save it again as XLSX, or split it into smaller files.")
	}
	if len(rows) == 0 {
		return fail("empty_workbook", "The workbook has no rows.")
	}
	var candidates []Candidate
	var issues []Issue
	if index, ok := namedTableColumns(rows[0]); ok {
		candidates, issues = parseNamedTable(rows, index, xlsxCellText)
	} else if candidates = parseCSVCrowdinTwoColumn(rows, xlsxCellText); len(candidates) == 0 {
		return fail("missing_columns", "The first row must name the columns "+strings.Join(requiredTableColumns, ", ")+", or hold two locale codes.")
	}
	for _, sheet := range ignoredSheets {
		issues = append(issues, Issue{Severity: "warning", Code: "ignored_sheet", Message: fmt.Sprintf("Sheet %q was not imported. Only the first sheet with content is read.", sheet)})
	}
	return candidates, issues
}

// readXLSXRows returns the first sheet with content, from its first row, and the names of the
// other visible sheets.
func readXLSXRows(content string) ([][]string, []string, error) {
	file, err := excelize.OpenReader(strings.NewReader(content), excelize.Options{UnzipSizeLimit: maxXLSXUnzippedBytes})
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = file.Close() }()
	var found [][]string
	var ignored []string
	for _, sheet := range file.GetSheetList() {
		if visible, err := file.GetSheetVisible(sheet); err != nil || !visible {
			continue
		}
		if found != nil {
			ignored = append(ignored, sheet)
			continue
		}
		rows, err := file.Rows(sheet)
		if err != nil {
			continue // A chart sheet has no rows.
		}
		var sheetRows [][]string
		hasContent := false
		for rows.Next() {
			cells, err := rows.Columns(excelize.Options{RawCellValue: true})
			if err != nil {
				_ = rows.Close()
				return nil, nil, err
			}
			hasContent = hasContent || !isBlankRow(cells)
			sheetRows = append(sheetRows, cells)
		}
		err = rows.Error()
		_ = rows.Close()
		if err != nil {
			return nil, nil, err
		}
		if hasContent {
			found = sheetRows
		}
	}
	return found, ignored, nil
}

func serializeXLSX(rows []Candidate, metadata ExportMetadata) ([]byte, error) {
	if len(rows) >= excelize.TotalRows {
		return nil, &ExportError{Code: "xlsx_too_many_entries", Message: "An XLSX sheet holds at most 1,048,575 entries. Export one locale pair, or choose TMX or CSV."}
	}
	file := excelize.NewFile()
	defer func() { _ = file.Close() }()
	if err := file.SetSheetName(file.GetSheetName(0), xlsxSheetName); err != nil {
		return nil, err
	}
	writer, err := file.NewStreamWriter(xlsxSheetName)
	if err != nil {
		return nil, err
	}
	columns := tableColumns(metadata)
	cells := make([]any, len(columns))
	for i, column := range columns {
		cells[i] = column
	}
	if err := writer.SetRow("A1", cells); err != nil {
		return nil, err
	}
	for rowIndex, row := range rows {
		for i, column := range columns {
			value := tableCell(row, column)
			// Excel would cut the text without a warning.
			if len(value) > excelize.TotalCellChars && len(utf16.Encode([]rune(value))) > excelize.TotalCellChars {
				return nil, &ExportError{Code: "xlsx_text_too_long", Message: "An XLSX cell holds at most 32,767 characters, and an entry in this memory is longer. Choose TMX, XLIFF, or CSV."}
			}
			cells[i] = value
			if column == columnMatchScore {
				cells[i] = row.MatchScore
			}
		}
		if err := writer.SetRow("A"+strconv.Itoa(rowIndex+2), cells); err != nil {
			return nil, err
		}
	}
	if err := writer.Flush(); err != nil {
		return nil, err
	}
	var buffer bytes.Buffer
	if err := file.Write(&buffer); err != nil {
		return nil, fmt.Errorf("write xlsx: %w", err)
	}
	return buffer.Bytes(), nil
}
