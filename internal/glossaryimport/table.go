package glossaryimport

import (
	"bufio"
	"bytes"
	"encoding/csv"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"strings"
	"unicode/utf8"

	"github.com/xuri/excelize/v2"
)

// Layout is how a file arranges its terms.
type Layout string

const (
	// LayoutLong has one row per term, with its language in a column. Our own exports use it.
	LayoutLong Layout = "long"
	// LayoutWide has one row per concept and one column per language. It needs a column mapping.
	LayoutWide Layout = "wide"
	// LayoutTBX is a TBX document. It names its languages itself.
	LayoutTBX Layout = "tbx"
)

const (
	// sampleRows is how many rows Inspect looks at for sample values, layout and languages.
	sampleRows = 1000
	// sampleValues is how many values Inspect returns for a column.
	sampleValues = 3
	// sampleRunes bounds one sample value.
	sampleRunes = 80
	// maxUnzippedBytes bounds what a workbook may unpack to.
	maxUnzippedBytes = 256 * 1024 * 1024
)

var (
	// ErrEmpty is a file without a header row.
	ErrEmpty = errors.New("the file has no rows")
	// ErrNotUTF8 is a CSV file in another text encoding.
	ErrNotUTF8 = errors.New("the file is not UTF-8 text")
	// ErrUnreadable is a file that is not in the format it claims.
	ErrUnreadable = errors.New("the file could not be read")
	// errStop ends a row walk early.
	errStop = errors.New("stop")
)

// Column is one column of an uploaded file. Exact says the suggestion comes from a header that is
// a known language or field name; without one a person has to choose.
type Column struct {
	Header     string   `json:"header"`
	Sample     []string `json:"sample"`
	Suggestion *Target  `json:"suggestion"`
	Exact      bool     `json:"exact"`
}

// Inspection describes an uploaded file. Locales are the languages found in it.
type Inspection struct {
	Layout  Layout   `json:"layout"`
	Columns []Column `json:"columns"`
	Locales []string `json:"locales"`
}

// Row is a row of a CSV file or sheet, with its number as an editor or spreadsheet shows it.
type Row struct {
	Number int
	Cells  []string
}

// Inspect reads a file's header and first rows.
func Inspect(format string, body io.Reader, knownLocales []string) (Inspection, error) {
	if format == "tbx" {
		locales, err := tbxLocales(body)
		return Inspection{Layout: LayoutTBX, Columns: []Column{}, Locales: locales}, err
	}
	var rows []Row
	collect := func(row Row) error {
		rows = append(rows, row)
		if len(rows) > sampleRows {
			return errStop
		}
		return nil
	}
	var err error
	if format == "xlsx" {
		var workbook []byte
		if workbook, err = io.ReadAll(body); err != nil {
			return Inspection{}, err
		}
		err = walkWorkbook(workbook, true, collect)
	} else {
		err = walkCSV(body, collect)
	}
	if err != nil && !errors.Is(err, errStop) {
		return Inspection{}, err
	}
	if len(rows) == 0 {
		return Inspection{}, ErrEmpty
	}
	for _, row := range rows {
		for _, cell := range row.Cells {
			if !utf8.ValidString(cell) {
				return Inspection{}, ErrNotUTF8
			}
		}
	}
	return inspectRows(rows, knownLocales), nil
}

func inspectRows(rows []Row, knownLocales []string) Inspection {
	header, body := rows[0].Cells, rows[1:]
	if isHeaderlessLong(rows, knownLocales) {
		// The worker reads the first three columns of such a file by position.
		names := append([]string{"conceptId", "locale", "term"}, make([]string, len(header)-3)...)
		return longInspection(names, rows)
	}
	if IsLongHeader(header) {
		return longInspection(header, body)
	}
	names := ColumnNames(header)
	inspection := Inspection{Layout: LayoutWide, Columns: make([]Column, len(names)), Locales: []string{}}
	for i, suggestion := range suggestWideTargets(names, knownLocales) {
		inspection.Columns[i] = Column{Header: names[i], Sample: columnSample(body, i), Suggestion: suggestion, Exact: suggestion != nil}
		if suggestion != nil && suggestion.Kind == KindLocale {
			inspection.Locales = append(inspection.Locales, suggestion.Value)
		}
	}
	return inspection
}

func longInspection(header []string, body []Row) Inspection {
	names := ColumnNames(header)
	inspection := Inspection{Layout: LayoutLong, Columns: make([]Column, len(names)), Locales: []string{}}
	for i, name := range names {
		target := longTarget(name)
		inspection.Columns[i] = Column{Header: name, Sample: columnSample(body, i), Suggestion: target, Exact: target != nil}
		if target == nil || target.Value != "locale" {
			continue
		}
		seen := map[string]bool{}
		for _, row := range body {
			if i >= len(row.Cells) {
				continue
			}
			if locale, ok := CanonicalLocale(row.Cells[i]); ok && !seen[locale] {
				seen[locale] = true
				inspection.Locales = append(inspection.Locales, locale)
			}
		}
	}
	return inspection
}

// isHeaderlessLong recognises "conceptId,locale,term" rows without a header: a known language in
// the second column of the first two rows. In a wide file that column's second row is a term.
func isHeaderlessLong(rows []Row, knownLocales []string) bool {
	if IsLongHeader(rows[0].Cells) {
		return false
	}
	known := make(map[string]bool, len(knownLocales))
	for _, locale := range knownLocales {
		known[localeKey(locale)] = true
	}
	for _, row := range rows[:min(2, len(rows))] {
		if len(row.Cells) < 3 || !known[localeKey(row.Cells[1])] {
			return false
		}
	}
	return len(rows) > 1
}

func columnSample(rows []Row, column int) []string {
	sample := []string{}
	for _, row := range rows {
		if column >= len(row.Cells) {
			continue
		}
		value := strings.TrimSpace(row.Cells[column])
		if value == "" {
			continue
		}
		if runes := []rune(value); len(runes) > sampleRunes {
			value = string(runes[:sampleRunes-1]) + "…"
		}
		if sample = append(sample, value); len(sample) == sampleValues {
			break
		}
	}
	return sample
}

// ReadTable reads every row of a CSV file, or of a workbook's first sheet with content. The first
// row is the header. Blank rows are left out.
func ReadTable(format string, data []byte) ([]Row, error) {
	var rows []Row
	collect := func(row Row) error {
		rows = append(rows, row)
		return nil
	}
	if format == "xlsx" {
		if err := walkWorkbook(data, false, collect); err != nil {
			return nil, err
		}
	} else {
		if !utf8.Valid(data) {
			return nil, ErrNotUTF8
		}
		if err := walkCSV(bytes.NewReader(data), collect); err != nil {
			return nil, err
		}
	}
	if len(rows) == 0 {
		return nil, ErrEmpty
	}
	return rows, nil
}

func walkCSV(body io.Reader, visit func(Row) error) error {
	buffered := bufio.NewReader(body)
	if prefix, err := buffered.Peek(3); err == nil && bytes.Equal(prefix, []byte{0xef, 0xbb, 0xbf}) {
		_, _ = buffered.Discard(3)
	}
	reader := csv.NewReader(buffered)
	reader.FieldsPerRecord = -1
	for {
		cells, err := reader.Read()
		if errors.Is(err, io.EOF) {
			return nil
		}
		var parseErr *csv.ParseError
		if errors.As(err, &parseErr) {
			return fmt.Errorf("%w: %w", ErrUnreadable, err)
		}
		if err != nil {
			return err
		}
		if isBlank(cells) {
			continue
		}
		line, _ := reader.FieldPos(0)
		if err := visit(Row{Number: line, Cells: cells}); err != nil {
			return err
		}
	}
}

// walkWorkbook visits our own export's Terms sheet when preferTerms is set and the workbook has
// one, and otherwise its first sheet with content.
func walkWorkbook(data []byte, preferTerms bool, visit func(Row) error) error {
	file, err := excelize.OpenReader(bytes.NewReader(data), excelize.Options{UnzipSizeLimit: maxUnzippedBytes})
	if err != nil {
		return fmt.Errorf("%w: %w", ErrUnreadable, err)
	}
	defer func() { _ = file.Close() }()
	sheets := file.GetSheetList()
	if preferTerms && HasInterchangeSheets(file) {
		sheets = []string{"Terms"}
	}
	for _, sheet := range sheets {
		found, err := walkSheet(file, sheet, visit)
		if err != nil {
			return err
		}
		if found {
			return nil
		}
	}
	return nil
}

// HasInterchangeSheets reports whether a workbook has the two sheets our exports write.
func HasInterchangeSheets(file *excelize.File) bool {
	var concepts, terms bool
	for _, sheet := range file.GetSheetList() {
		concepts = concepts || sheet == "Concepts"
		terms = terms || sheet == "Terms"
	}
	return concepts && terms
}

func walkSheet(file *excelize.File, sheet string, visit func(Row) error) (bool, error) {
	rows, err := file.Rows(sheet)
	if err != nil {
		// A chart sheet has no rows.
		return false, nil //nolint:nilerr // Another sheet may hold the table.
	}
	defer func() { _ = rows.Close() }()
	found := false
	for number := 1; rows.Next(); number++ {
		cells, err := rows.Columns()
		if err != nil {
			return found, fmt.Errorf("%w: %w", ErrUnreadable, err)
		}
		if isBlank(cells) {
			continue
		}
		found = true
		if err := visit(Row{Number: number, Cells: cells}); err != nil {
			return found, err
		}
	}
	if err := rows.Error(); err != nil {
		return found, fmt.Errorf("%w: %w", ErrUnreadable, err)
	}
	return found, nil
}

func isBlank(cells []string) bool {
	for _, cell := range cells {
		if strings.TrimSpace(cell) != "" {
			return false
		}
	}
	return true
}

func tbxLocales(body io.Reader) ([]string, error) {
	decoder := xml.NewDecoder(body)
	// A document type or entity we do not know must not fail the scan.
	decoder.Strict = false
	// Only element and attribute names matter here, and those are ASCII in any charset.
	decoder.CharsetReader = func(_ string, input io.Reader) (io.Reader, error) { return input, nil }
	locales := []string{}
	seen := map[string]bool{}
	elements := 0
	for {
		token, err := decoder.Token()
		if errors.Is(err, io.EOF) {
			break
		}
		var syntaxErr *xml.SyntaxError
		if errors.As(err, &syntaxErr) {
			return nil, fmt.Errorf("%w: %w", ErrUnreadable, err)
		}
		if err != nil {
			return nil, err
		}
		start, ok := token.(xml.StartElement)
		if !ok {
			continue
		}
		elements++
		if start.Name.Local != "langSec" && start.Name.Local != "langSet" {
			continue
		}
		for _, attr := range start.Attr {
			if attr.Name.Local != "lang" {
				continue
			}
			if locale, ok := CanonicalLocale(attr.Value); ok && !seen[locale] && len(locales) < MaxColumns {
				seen[locale] = true
				locales = append(locales, locale)
			}
		}
	}
	if elements == 0 {
		return nil, ErrUnreadable
	}
	return locales, nil
}
