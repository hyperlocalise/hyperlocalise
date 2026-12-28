package translationfileparser

import (
	"bytes"
	"errors"
	"fmt"
	"math"
	"slices"
	"strconv"
	"strings"
	"unicode"

	"github.com/xuri/excelize/v2"
)

// Excel workbooks (.xlsx) are read one visible worksheet at a time, in one of
// two layouts chosen from the sheet's first row and the source locale:
//
//   - Multilingual: the first row has a column naming the source locale
//     (for example "English", "en-US", or "en"). Each later row is one entry
//     and other columns may hold its key, a translator comment, a length
//     limit, or other locales. A row's key is the value of its key column, or
//     "Sheet!N:N" when the key cell is empty or repeats an earlier key.
//   - Cell: no column names the source locale. Every text cell, including
//     the first row, is one entry keyed by its address, for example
//     "Sheet1!B3".
//
// Formulas, numbers, dates, booleans, and cells without letters are never
// entries. Hidden sheets are skipped. Page headers and footers are entries only
// when import settings ask for them; see xlsx-headers-footers.go. Import settings can also name
// sheets to skip, which are then written back unchanged.

const (
	xlsxSheetSeparator = "!"
	// xlsxMaxUnzipBytes caps the decompressed workbook to guard against zip bombs.
	xlsxMaxUnzipBytes = 512 << 20
	// xlsxMaxBlankCells caps the blank cells and rows before used ones. Excelize fills each of
	// them in memory, at about 200 bytes, so a small file with text in column A and a stray
	// value in the last column of every row needs gigabytes.
	xlsxMaxBlankCells = 5_000_000
)

// ErrXLSXTooSparse is returned when a workbook's used cells are too far apart to load.
var ErrXLSXTooSparse = errors.New("xlsx: workbook has too many blank cells between used cells")

// XLSXParser parses Excel workbooks. Without a locale every sheet uses the
// cell layout; use ParseXLSXLocale to read multilingual columns.
type XLSXParser struct{}

func (p XLSXParser) Parse(content []byte) (map[string]string, error) {
	values, _, err := p.ParseWithContext(content)
	return values, err
}

func (p XLSXParser) ParseWithContext(content []byte) (map[string]string, map[string]string, error) {
	return ParseXLSXLocaleWithContext(content, "", "")
}

// XLSXEntry is one translatable unit of a workbook.
type XLSXEntry struct {
	Key       string
	Text      string
	Sheet     string
	Cell      string
	Comment   string
	MaxLength int
	// InlineTags names what each placeholder in Text stands for, in a page header or footer.
	InlineTags map[string]string
}

// ParseXLSXLocale returns the entries stored for locale, with layouts chosen
// by sourceLocale: the locale column in multilingual sheets and every text
// cell in cell-layout sheets. An empty sourceLocale chooses layouts by locale.
func ParseXLSXLocale(content []byte, sourceLocale, locale string) (map[string]string, error) {
	values, _, err := ParseXLSXLocaleWithContext(content, sourceLocale, locale)
	return values, err
}

// ParseXLSXLocaleWithContext is ParseXLSXLocale plus each entry's comment.
func ParseXLSXLocaleWithContext(content []byte, sourceLocale, locale string) (map[string]string, map[string]string, error) {
	entries, err := ReadXLSXEntries(content, sourceLocale, locale)
	if err != nil {
		return nil, nil, err
	}
	values := make(map[string]string, len(entries))
	var entryContext map[string]string
	for _, entry := range entries {
		values[entry.Key] = entry.Text
		if entry.Comment != "" {
			if entryContext == nil {
				entryContext = map[string]string{}
			}
			entryContext[entry.Key] = entry.Comment
		}
	}
	return values, entryContext, nil
}

// ParseXLSXIngestEntries returns locale entries with their length limits and comments.
func ParseXLSXIngestEntries(content []byte, sourceLocale, locale string) (map[string]IngestEntry, error) {
	return ParseXLSXIngestEntriesWithOptions(content, sourceLocale, locale, ExcelImportOptions{})
}

func ParseXLSXIngestEntriesWithOptions(
	content []byte,
	sourceLocale, locale string,
	opts ExcelImportOptions,
) (map[string]IngestEntry, error) {
	entries, err := ReadXLSXEntriesWithOptions(content, sourceLocale, locale, opts)
	if err != nil {
		return nil, err
	}
	out := make(map[string]IngestEntry, len(entries))
	keys := make([]string, 0, len(entries))
	for _, entry := range entries {
		out[entry.Key] = IngestEntry{Text: entry.Text, MaxLength: entry.MaxLength, Context: entry.Comment, InlineTags: entry.InlineTags}
		keys = append(keys, entry.Key)
	}
	return applyPositionsByKeyOrder(out, keys), nil
}

// ReadXLSXEntries lists locale entries in sheet, row, and column order. See
// ParseXLSXLocale for how sourceLocale and locale apply.
func ReadXLSXEntries(content []byte, sourceLocale, locale string) ([]XLSXEntry, error) {
	return ReadXLSXEntriesWithOptions(content, sourceLocale, locale, ExcelImportOptions{})
}

func ReadXLSXEntriesWithOptions(
	content []byte,
	sourceLocale, locale string,
	opts ExcelImportOptions,
) ([]XLSXEntry, error) {
	if strings.TrimSpace(sourceLocale) == "" {
		sourceLocale = locale
	}
	workbook, err := openXLSX(content)
	if err != nil {
		return nil, err
	}
	defer func() { _ = workbook.Close() }()

	sheets, err := loadXLSXSheets(workbook, opts.SkippedSheets)
	if err != nil {
		return nil, err
	}

	seenKeys := map[string]struct{}{}
	var entries []XLSXEntry
	for _, sheet := range sheets {
		if sheet.skipped {
			sheet.reserveKeys(workbook, sourceLocale, opts, seenKeys)
			continue
		}
		sheetEntries, _, err := sheet.entriesForLocale(workbook, sourceLocale, locale, opts, seenKeys)
		if err != nil {
			return nil, err
		}
		entries = append(entries, sheetEntries...)
		if opts.HeadersFooters {
			// A header has no column per language, so a translated copy holds it in place.
			headerEntries, err := sheet.headerFooterEntries(workbook)
			if err != nil {
				return nil, err
			}
			entries = append(entries, headerEntries...)
		}
	}
	return entries, nil
}

// xlsxReadColumns are the zero-based columns a sheet's strings and their metadata are read
// from, -1 when absent, and the first row that holds strings.
type xlsxReadColumns struct {
	source, key, comment, maxLength int
	firstRow                        int
	// mapped is set when import settings lay the sheet out: every row is then keyed by its
	// key cell, or by sheet and row, and only the source column is read.
	mapped bool
}

// readColumns resolves where a sheet is read from. Without an active column scheme the
// first-row headers decide. With one, mapped columns win; first-row headers fill the rest
// only when the first row is a header. A sheet without a header row whose source column is
// not mapped is an error, because nothing names the language of its columns.
func (s xlsxSheet) readColumns(sourceLocale string, opts ExcelImportOptions) (xlsxReadColumns, error) {
	if !opts.active() {
		return xlsxReadColumns{
			source:    s.columns.localeColumn(sourceLocale),
			key:       s.columns.key,
			comment:   s.columns.comment,
			maxLength: s.columns.maxLength,
			firstRow:  1,
		}, nil
	}
	columns := xlsxReadColumns{source: -1, key: -1, comment: -1, maxLength: -1, firstRow: opts.firstDataRow(), mapped: true}
	if opts.headerRow() {
		columns.source = s.columns.localeColumn(sourceLocale)
		columns.key, columns.comment, columns.maxLength = s.columns.key, s.columns.comment, s.columns.maxLength
	}
	for _, mapped := range []struct {
		column int
		into   *int
	}{
		{opts.Columns.source(), &columns.source},
		{opts.Columns.identifier(), &columns.key},
		{opts.Columns.context(), &columns.comment},
		{opts.Columns.maxLength(), &columns.maxLength},
	} {
		if mapped.column >= 0 {
			*mapped.into = mapped.column
		}
	}
	if columns.source < 0 && !opts.headerRow() && len(s.rows) > 0 {
		return xlsxReadColumns{}, fmt.Errorf("xlsx: sheet %q has no header row: map its source column in the import settings", s.name)
	}
	return columns, nil
}

// roleColumns are the source, key, comment, and length-limit columns, which never receive a
// translation.
func (c xlsxReadColumns) roleColumns() []int {
	var columns []int
	for _, column := range []int{c.source, c.key, c.comment, c.maxLength} {
		if column >= 0 {
			columns = append(columns, column)
		}
	}
	return columns
}

func (s xlsxSheet) entriesForLocale(
	workbook *excelize.File,
	sourceLocale, locale string,
	opts ExcelImportOptions,
	seenKeys map[string]struct{},
) ([]XLSXEntry, xlsxReadColumns, error) {
	columns, err := s.readColumns(sourceLocale, opts)
	if err != nil {
		return nil, columns, err
	}
	if columns.source < 0 {
		entries, err := s.cellEntries(workbook)
		return entries, columns, err
	}

	readsTarget := xlsxHeaderSlug(locale) != xlsxHeaderSlug(sourceLocale)
	if columns.mapped && readsTarget {
		entries, err := s.mappedTargetEntries(workbook, sourceLocale, locale, opts, columns, seenKeys)
		return entries, columns, err
	}
	column := columns.source
	if readsTarget {
		column = s.columns.localeColumn(locale, columns.source)
	}
	if column < 0 {
		return nil, columns, nil
	}

	var entries []XLSXEntry
	for rowIndex := columns.firstRow; rowIndex < len(s.rows); rowIndex++ {
		cell, ok := xlsxCellName(column, rowIndex)
		if !ok {
			continue
		}
		text := xlsxRowValue(s.rows[rowIndex], column)
		translatable, err := s.isTranslatable(workbook, rowIndex, column)
		if err != nil {
			return nil, columns, err
		}
		if !translatable {
			continue
		}
		key := s.rowKeys[rowIndex]
		if columns.mapped || key == "" {
			// Keys are unique across the workbook, so a key repeated on another sheet is
			// keyed by its sheet and row.
			key = strings.TrimSpace(s.metaValue(rowIndex, columns.key, columns.firstRow))
			if _, duplicate := seenKeys[key]; key == "" || duplicate {
				key = uniqueXLSXRowKey(seenKeys, s.name, rowIndex)
			}
			seenKeys[key] = struct{}{}
		}
		entries = append(entries, XLSXEntry{
			Key:       key,
			Text:      text,
			Sheet:     s.name,
			Cell:      cell,
			Comment:   strings.TrimSpace(s.metaValue(rowIndex, columns.comment, columns.firstRow)),
			MaxLength: parseXLSXMaxLength(s.metaValue(rowIndex, columns.maxLength, columns.firstRow)),
		})
	}
	return entries, columns, nil
}

// mappedTargetEntries are the locale entries of a sheet read through an Excel column scheme:
// rows are keyed from the source column, as ReadXLSXEntriesWithOptions keys the source, and
// their text is read from the column MarshalXLSXWithOptions writes locale to. Rows whose
// target cell is empty are left out. The source text is never returned as the locale's.
func (s xlsxSheet) mappedTargetEntries(
	workbook *excelize.File,
	sourceLocale, locale string,
	opts ExcelImportOptions,
	columns xlsxReadColumns,
	seenKeys map[string]struct{},
) ([]XLSXEntry, error) {
	sourceEntries, _, err := s.entriesForLocale(workbook, sourceLocale, sourceLocale, opts, seenKeys)
	if err != nil || len(sourceEntries) == 0 {
		return nil, err
	}
	targetColumn, err := s.mappedTargetColumn(columns, locale, opts)
	if err != nil {
		return nil, err
	}
	if targetColumn < 0 {
		return nil, nil
	}
	entries := make([]XLSXEntry, 0, len(sourceEntries))
	for _, entry := range sourceEntries {
		rowIndex, ok := xlsxEntryRow(entry)
		if !ok {
			continue
		}
		cell, ok := xlsxCellName(targetColumn, rowIndex)
		if !ok {
			continue
		}
		text := xlsxRowValue(xlsxRowAt(s.rows, rowIndex), targetColumn)
		if strings.TrimSpace(text) == "" {
			continue
		}
		entry.Text = text
		entry.Cell = cell
		entries = append(entries, entry)
	}
	return entries, nil
}

// xlsxEntryRow is the zero-based row of an entry's cell.
func xlsxEntryRow(entry XLSXEntry) (int, bool) {
	_, row, err := excelize.CellNameToCoordinates(entry.Cell)
	if err != nil {
		return 0, false
	}
	return row - 1, true
}

// ParseXLSXLocaleWithOptions returns the targetLocale translations a workbook read through
// opts holds, keyed as ReadXLSXEntriesWithOptions keys its source rows and read from the
// column MarshalXLSXWithOptions writes targetLocale to. Without an active column scheme,
// columns are found as in ParseXLSXLocale.
func ParseXLSXLocaleWithOptions(content []byte, sourceLocale, targetLocale string, opts ExcelImportOptions) (map[string]string, error) {
	if !opts.active() {
		entries, err := ReadXLSXEntriesWithOptions(content, sourceLocale, targetLocale, opts)
		if err != nil {
			return nil, err
		}
		values := make(map[string]string, len(entries))
		for _, entry := range entries {
			values[entry.Key] = entry.Text
		}
		return values, nil
	}
	if strings.TrimSpace(sourceLocale) == "" {
		sourceLocale = targetLocale
	}
	workbook, err := openXLSX(content)
	if err != nil {
		return nil, err
	}
	defer func() { _ = workbook.Close() }()
	sheets, err := loadXLSXSheets(workbook, opts.SkippedSheets)
	if err != nil {
		return nil, err
	}

	seenKeys := map[string]struct{}{}
	out := map[string]string{}
	for _, sheet := range sheets {
		if sheet.skipped {
			sheet.reserveKeys(workbook, sourceLocale, opts, seenKeys)
			continue
		}
		if opts.HeadersFooters {
			entries, err := sheet.headerFooterEntries(workbook)
			if err != nil {
				return nil, err
			}
			for _, entry := range entries {
				out[entry.Key] = entry.Text
			}
		}
		entries, columns, err := sheet.entriesForLocale(workbook, sourceLocale, sourceLocale, opts, seenKeys)
		if err != nil {
			return nil, err
		}
		if columns.source < 0 {
			// Cell layout: a translated copy holds its translations in place.
			for _, entry := range entries {
				out[entry.Key] = entry.Text
			}
			continue
		}
		targetColumn, err := sheet.mappedTargetColumn(columns, targetLocale, opts)
		if err != nil || targetColumn < 0 {
			continue
		}
		for _, entry := range entries {
			rowIndex, ok := xlsxEntryRow(entry)
			if !ok {
				continue
			}
			if value := xlsxRowValue(xlsxRowAt(sheet.rows, rowIndex), targetColumn); strings.TrimSpace(value) != "" {
				out[entry.Key] = value
			}
		}
	}
	return out, nil
}

// MarshalXLSX writes values into a copy of template. Multilingual sheets
// receive values in the targetLocale column, which is appended after the last
// used column when the first row has none. Cell-layout sheets receive values
// in place of the source text. Empty values and unknown keys are skipped, and
// every other part of the workbook is carried over.
func MarshalXLSX(template []byte, values map[string]string, sourceLocale, targetLocale string) ([]byte, error) {
	return MarshalXLSXWithOptions(template, values, sourceLocale, targetLocale, ExcelImportOptions{})
}

// MarshalXLSXWithOptions is MarshalXLSX for a workbook read through import settings. Rows
// are keyed as ReadXLSXEntriesWithOptions keys them, and each value goes to the column the
// settings map to targetLocale, or else the first-row header naming it. A headerless sheet
// with strings and no mapped column for targetLocale is an error: the source and the other
// columns are never written.
func MarshalXLSXWithOptions(
	template []byte,
	values map[string]string,
	sourceLocale, targetLocale string,
	opts ExcelImportOptions,
) ([]byte, error) {
	workbook, err := openXLSX(template)
	if err != nil {
		return nil, err
	}
	defer func() { _ = workbook.Close() }()

	sheets, err := loadXLSXSheets(workbook, opts.SkippedSheets)
	if err != nil {
		return nil, err
	}

	if opts.active() && strings.TrimSpace(sourceLocale) == "" {
		sourceLocale = targetLocale
	}
	seenKeys := map[string]struct{}{}
	for _, sheet := range sheets {
		if sheet.skipped {
			sheet.reserveKeys(workbook, sourceLocale, opts, seenKeys)
			continue
		}
		if opts.HeadersFooters {
			if err := sheet.marshalHeaderFooter(workbook, values); err != nil {
				return nil, err
			}
		}
		if opts.active() {
			if err := sheet.marshalMappedRows(workbook, values, sourceLocale, targetLocale, opts, seenKeys); err != nil {
				return nil, err
			}
			continue
		}
		sourceColumn := sheet.columns.localeColumn(sourceLocale)
		if sourceColumn < 0 {
			if err := sheet.marshalCells(workbook, values); err != nil {
				return nil, err
			}
			continue
		}
		if err := sheet.marshalRows(workbook, values, sourceColumn, targetLocale); err != nil {
			return nil, err
		}
	}

	content, err := writeXLSX(workbook, sheets)
	if err != nil {
		return nil, fmt.Errorf("xlsx: write workbook: %w", err)
	}
	return content, nil
}

type xlsxSheet struct {
	name    string
	rows    [][]string
	columns xlsxHeaderColumns
	rowKeys map[int]string
	maxCols int
	merges  xlsxMergedRanges
	// merged maps every used cell a merged range covers, other than its top-left cell, to that
	// top-left cell.
	merged map[xlsxCoord]xlsxCoord
	// hiddenAfterUsed holds the rows merged ranges hide in columns after the used ones, for the
	// columns isCovered was asked about.
	hiddenAfterUsed map[int]map[int]struct{}
	// blankCells counts the blank cells before used ones in all sheets of the workbook.
	blankCells *int
	// skipped is set when import settings leave the sheet out.
	skipped bool
}

func openXLSX(content []byte) (*excelize.File, error) {
	workbook, err := excelize.OpenReader(bytes.NewReader(content), excelize.Options{UnzipSizeLimit: xlsxMaxUnzipBytes})
	if err != nil {
		return nil, fmt.Errorf("xlsx: open workbook: %w", err)
	}
	return workbook, nil
}

func loadXLSXSheets(workbook *excelize.File, skipped []string) ([]xlsxSheet, error) {
	seenKeys := map[string]struct{}{}
	var sheets []xlsxSheet
	blankCells := 0
	for _, name := range workbook.GetSheetList() {
		visible, err := workbook.GetSheetVisible(name)
		if err != nil {
			return nil, fmt.Errorf("xlsx: sheet %q visibility: %w", name, err)
		}
		if !visible {
			continue
		}
		rows, err := readXLSXRows(workbook, name, &blankCells)
		if err != nil {
			if errors.Is(err, excelize.ErrSheetNotExist{SheetName: name}) {
				continue
			}
			return nil, fmt.Errorf("xlsx: read sheet %q: %w", name, err)
		}
		merges, err := takeXLSXMergedRanges(workbook, name)
		if err != nil {
			return nil, fmt.Errorf("xlsx: sheet %q merged cells: %w", name, err)
		}
		sheet := xlsxSheet{name: name, rows: rows, rowKeys: map[int]string{}, merges: merges, hiddenAfterUsed: map[int]map[int]struct{}{}, blankCells: &blankCells}
		if len(rows) > 0 {
			sheet.columns = resolveXLSXHeaderColumns(rows[0])
		} else {
			sheet.columns = resolveXLSXHeaderColumns(nil)
		}
		for _, row := range rows {
			sheet.maxCols = max(sheet.maxCols, len(row))
		}
		sheet.merged = merges.anchors(len(rows), sheet.maxCols)
		for rowIndex := range rows {
			if rowIndex == 0 {
				continue
			}
			key := strings.TrimSpace(sheet.metaValue(rowIndex, sheet.columns.key, 1))
			if _, duplicate := seenKeys[key]; key == "" || duplicate {
				key = uniqueXLSXRowKey(seenKeys, name, rowIndex)
			}
			seenKeys[key] = struct{}{}
			sheet.rowKeys[rowIndex] = key
		}
		sheets = append(sheets, sheet)
	}
	skipXLSXSheets(sheets, skipped)
	return sheets, nil
}

// skipXLSXSheets marks the sheets named in skipped. A list that names every sheet is ignored: the
// sheets it left may be gone from a new version of the workbook, which would lose all its strings.
func skipXLSXSheets(sheets []xlsxSheet, skipped []string) {
	named := func(sheet xlsxSheet) bool { return slices.Contains(skipped, sheet.name) }
	if !slices.ContainsFunc(sheets, func(sheet xlsxSheet) bool { return !named(sheet) }) {
		return
	}
	for i := range sheets {
		sheets[i].skipped = named(sheets[i])
	}
}

// reserveKeys gives the rows of a skipped sheet the keys they would have, so that skipping a sheet
// never changes the keys of another one.
func (s xlsxSheet) reserveKeys(workbook *excelize.File, sourceLocale string, opts ExcelImportOptions, seenKeys map[string]struct{}) {
	// A sheet the options cannot read has no keys to keep.
	_, _, _ = s.entriesForLocale(workbook, sourceLocale, sourceLocale, opts, seenKeys)
}

// readXLSXRows is workbook.GetRows with raw values, which stops when the workbook has more than
// xlsxMaxBlankCells. blankCells counts them across the workbook's sheets.
func readXLSXRows(workbook *excelize.File, sheet string, blankCells *int) ([][]string, error) {
	iterator, err := workbook.Rows(sheet)
	if err != nil {
		return nil, err
	}
	var rows [][]string
	used := 0
	for iterator.Next() {
		row, err := iterator.Columns(excelize.Options{RawCellValue: true})
		if err != nil {
			break
		}
		if len(row) == 0 {
			*blankCells++
		}
		for _, value := range row {
			if value == "" {
				*blankCells++
			}
		}
		if *blankCells > xlsxMaxBlankCells {
			_ = iterator.Close()
			return nil, ErrXLSXTooSparse
		}
		rows = append(rows, row)
		if len(row) > 0 {
			used = len(rows)
		}
	}
	return rows[:used], iterator.Close()
}

// xlsxCoord is a zero-based row and column.
type xlsxCoord struct{ row, column int }

// metaValue is a row's key, comment, or length-limit cell. A cell inside a merged range
// reads the range's value, so a description merged over several rows applies to each.
// Text to translate is never read this way: only the merged range's top-left cell holds it.
// A merged range that starts above firstRow, in a header, is not read into data rows.
func (s xlsxSheet) metaValue(rowIndex, columnIndex, firstRow int) string {
	value := xlsxRowValue(xlsxRowAt(s.rows, rowIndex), columnIndex)
	if value != "" || columnIndex < 0 {
		return value
	}
	anchor, ok := s.merged[xlsxCoord{row: rowIndex, column: columnIndex}]
	if !ok || anchor.row < firstRow {
		return value
	}
	return xlsxRowValue(xlsxRowAt(s.rows, anchor.row), anchor.column)
}

// isCovered reports whether a merged range hides the cell, so that a value written there would
// not be shown.
func (s xlsxSheet) isCovered(rowIndex, columnIndex int) bool {
	if columnIndex < s.maxCols {
		_, covered := s.merged[xlsxCoord{row: rowIndex, column: columnIndex}]
		return covered
	}
	rows, ok := s.hiddenAfterUsed[columnIndex]
	if !ok {
		rows = s.merges.hiddenRows(len(s.rows), columnIndex)
		s.hiddenAfterUsed[columnIndex] = rows
	}
	_, covered := rows[rowIndex]
	return covered
}

func (s xlsxSheet) cellEntries(workbook *excelize.File) ([]XLSXEntry, error) {
	var entries []XLSXEntry
	for rowIndex, row := range s.rows {
		for columnIndex, text := range row {
			cell, ok := xlsxCellName(columnIndex, rowIndex)
			if !ok {
				continue
			}
			translatable, err := s.isTranslatable(workbook, rowIndex, columnIndex)
			if err != nil {
				return nil, err
			}
			if !translatable {
				continue
			}
			entries = append(entries, XLSXEntry{
				Key:   s.name + xlsxSheetSeparator + cell,
				Text:  text,
				Sheet: s.name,
				Cell:  cell,
			})
		}
	}
	return entries, nil
}

func (s xlsxSheet) marshalCells(workbook *excelize.File, values map[string]string) error {
	prefix := s.name + xlsxSheetSeparator
	for key, value := range values {
		cell, ok := strings.CutPrefix(key, prefix)
		if !ok || value == "" || strings.Contains(cell, xlsxSheetSeparator) {
			continue
		}
		column, row, err := excelize.CellNameToCoordinates(cell)
		if err != nil {
			continue
		}
		translatable, err := s.isTranslatable(workbook, row-1, column-1)
		if err != nil {
			return err
		}
		if !translatable || s.isCovered(row-1, column-1) {
			continue
		}
		if err := workbook.SetCellStr(s.name, cell, value); err != nil {
			return fmt.Errorf("xlsx: write %s: %w", key, err)
		}
	}
	return nil
}

// marshalMappedRows writes a sheet read through an Excel column scheme. Only rows the reader
// takes a string from are written, under the key it gave them.
func (s xlsxSheet) marshalMappedRows(
	workbook *excelize.File,
	values map[string]string,
	sourceLocale, targetLocale string,
	opts ExcelImportOptions,
	seenKeys map[string]struct{},
) error {
	entries, columns, err := s.entriesForLocale(workbook, sourceLocale, sourceLocale, opts, seenKeys)
	if err != nil {
		return err
	}
	if len(entries) == 0 {
		return nil
	}
	if columns.source < 0 {
		// A header sheet with no source column is read in the cell layout, keyed by address.
		return s.marshalCells(workbook, values)
	}
	targetColumn, err := s.mappedTargetColumn(columns, targetLocale, opts)
	if err != nil {
		return err
	}
	appended := targetColumn < 0
	if appended {
		targetColumn = s.newTargetColumn(columns.source)
		if err := s.appendTargetColumn(workbook, columns.source, targetColumn, targetLocale); err != nil {
			return err
		}
	}

	for _, entry := range entries {
		value := values[entry.Key]
		if value == "" {
			continue
		}
		rowIndex, ok := xlsxEntryRow(entry)
		if !ok {
			continue
		}
		if err := s.writeTargetCell(workbook, columns.source, targetColumn, rowIndex, value, appended); err != nil {
			return err
		}
	}
	return nil
}

// ErrXLSXTargetColumnMissing is wrapped by the error for a locale the workbook has no column for.
// The web app reads its text from older CLIs, so keep the wording.
var ErrXLSXTargetColumnMissing = errors.New("has no column for")

// mappedTargetColumn is the column targetLocale is written to on a sheet read through an
// Excel column scheme: its mapped column, else the first-row header naming it. It is -1 when
// a header sheet has neither, and a column is then appended. A sheet without a header row
// and no mapped column, or a mapping onto the source, key, comment, or length-limit column,
// is an error.
func (s xlsxSheet) mappedTargetColumn(columns xlsxReadColumns, targetLocale string, opts ExcelImportOptions) (int, error) {
	excluded := columns.roleColumns()
	if target := opts.Columns.target(targetLocale); target >= 0 {
		if containsInt(excluded, target) {
			return -1, fmt.Errorf("xlsx: sheet %q maps %q to a source or role column", s.name, targetLocale)
		}
		return target, nil
	}
	if opts.headerRow() {
		return s.columns.localeColumn(targetLocale, excluded...), nil
	}
	return -1, fmt.Errorf("xlsx: sheet %q %w %q: map one in the import settings", s.name, ErrXLSXTargetColumnMissing, targetLocale)
}

// newTargetColumn is where a column for another language is added: after the used columns and
// after the merged ranges that would hide its header or a translation. It does not go so far to
// the right that the blank cells before it make the workbook too sparse to read again.
func (s xlsxSheet) newTargetColumn(sourceColumn int) int {
	if len(s.merges.ranges) == 0 {
		return s.maxCols
	}
	written := func(row int) bool {
		return row == 0 || xlsxRowValue(s.rows[row], sourceColumn) != ""
	}
	writtenRows, usedCells := 0, 0
	for rowIndex, row := range s.rows {
		if written(rowIndex) {
			writtenRows++
			usedCells += len(row)
		}
	}
	blankCells := func(column int) int { return *s.blankCells + writtenRows*column - usedCells }
	column := s.merges.freeColumn(s.maxCols, len(s.rows), written, func(column int) bool {
		return column < excelize.MaxColumns && blankCells(column) <= xlsxMaxBlankCells
	})
	*s.blankCells = blankCells(column)
	return column
}

// appendTargetColumn adds a header for targetLocale in a new column styled like the source.
func (s xlsxSheet) appendTargetColumn(workbook *excelize.File, sourceColumn, targetColumn int, targetLocale string) error {
	header, ok := xlsxCellName(targetColumn, 0)
	if !ok {
		return fmt.Errorf("xlsx: sheet %q has no free column for %q", s.name, targetLocale)
	}
	if err := workbook.SetCellStr(s.name, header, strings.TrimSpace(targetLocale)); err != nil {
		return fmt.Errorf("xlsx: write %s header: %w", s.name, err)
	}
	if err := copyXLSXCellStyle(workbook, s.name, sourceColumn, targetColumn, 0); err != nil {
		return err
	}
	return copyXLSXColumnWidth(workbook, s.name, sourceColumn, targetColumn)
}

// writeTargetCell writes value into the target column of a row, leaving formulas in place.
func (s xlsxSheet) writeTargetCell(workbook *excelize.File, sourceColumn, targetColumn, rowIndex int, value string, appended bool) error {
	cell, ok := xlsxCellName(targetColumn, rowIndex)
	if !ok || s.isCovered(rowIndex, targetColumn) {
		return nil
	}
	formula, err := workbook.GetCellFormula(s.name, cell)
	if err != nil {
		return fmt.Errorf("xlsx: read %s!%s: %w", s.name, cell, err)
	}
	if formula != "" {
		return nil
	}
	if err := workbook.SetCellStr(s.name, cell, value); err != nil {
		return fmt.Errorf("xlsx: write %s!%s: %w", s.name, cell, err)
	}
	if appended {
		return copyXLSXCellStyle(workbook, s.name, sourceColumn, targetColumn, rowIndex)
	}
	return nil
}

func (s xlsxSheet) marshalRows(workbook *excelize.File, values map[string]string, sourceColumn int, targetLocale string) error {
	targetColumn := s.columns.localeColumn(targetLocale, sourceColumn)
	appended := targetColumn < 0
	if appended {
		targetColumn = s.newTargetColumn(sourceColumn)
		if err := s.appendTargetColumn(workbook, sourceColumn, targetColumn, targetLocale); err != nil {
			return err
		}
	}

	for rowIndex := 1; rowIndex < len(s.rows); rowIndex++ {
		value, ok := values[s.rowKeys[rowIndex]]
		if !ok || value == "" {
			continue
		}
		if err := s.writeTargetCell(workbook, sourceColumn, targetColumn, rowIndex, value, appended); err != nil {
			return err
		}
	}
	return nil
}

func copyXLSXCellStyle(workbook *excelize.File, sheet string, fromColumn, toColumn, rowIndex int) error {
	from, okFrom := xlsxCellName(fromColumn, rowIndex)
	to, okTo := xlsxCellName(toColumn, rowIndex)
	if !okFrom || !okTo {
		return nil
	}
	style, err := workbook.GetCellStyle(sheet, from)
	if err != nil {
		return fmt.Errorf("xlsx: read style %s!%s: %w", sheet, from, err)
	}
	if style == 0 {
		return nil
	}
	if err := workbook.SetCellStyle(sheet, to, to, style); err != nil {
		return fmt.Errorf("xlsx: write style %s!%s: %w", sheet, to, err)
	}
	return nil
}

func copyXLSXColumnWidth(workbook *excelize.File, sheet string, fromColumn, toColumn int) error {
	from, err := excelize.ColumnNumberToName(fromColumn + 1)
	if err != nil {
		return nil //nolint:nilerr // a column Excel cannot name has no width to copy
	}
	to, err := excelize.ColumnNumberToName(toColumn + 1)
	if err != nil {
		return nil //nolint:nilerr // a column Excel cannot name has no width to copy
	}
	width, err := workbook.GetColWidth(sheet, from)
	if err != nil {
		return fmt.Errorf("xlsx: read width %s!%s: %w", sheet, from, err)
	}
	if err := workbook.SetColWidth(sheet, to, to, width); err != nil {
		return fmt.Errorf("xlsx: write width %s!%s: %w", sheet, to, err)
	}
	return nil
}

// isTranslatable reports whether a cell holds text to translate. Text a merged range hides
// counts when the range shows text, not a number or a formula.
func (s xlsxSheet) isTranslatable(workbook *excelize.File, rowIndex, columnIndex int) (bool, error) {
	if !xlsxHasLetter(xlsxRowValue(xlsxRowAt(s.rows, rowIndex), columnIndex)) {
		return false, nil
	}
	if anchor, covered := s.merged[xlsxCoord{row: rowIndex, column: columnIndex}]; covered {
		rowIndex, columnIndex = anchor.row, anchor.column
	}
	cell, ok := xlsxCellName(columnIndex, rowIndex)
	if !ok {
		return false, nil
	}
	cellType, err := workbook.GetCellType(s.name, cell)
	if err != nil {
		return false, fmt.Errorf("xlsx: read %s!%s: %w", s.name, cell, err)
	}
	// Excelize reports t="str" as a formula type, but writers such as SheetJS also use it
	// for plain strings without an <f> element; the formula check below separates the two.
	switch cellType {
	case excelize.CellTypeSharedString, excelize.CellTypeInlineString, excelize.CellTypeFormula:
	default:
		return false, nil
	}
	formula, err := workbook.GetCellFormula(s.name, cell)
	if err != nil {
		return false, fmt.Errorf("xlsx: read %s!%s: %w", s.name, cell, err)
	}
	return formula == "", nil
}

func xlsxHasLetter(text string) bool {
	for _, r := range text {
		if unicode.IsLetter(r) {
			return true
		}
	}
	return false
}

// uniqueXLSXRowKey returns the row-address key, suffixed with #2, #3, ... when an
// earlier row already uses it as a literal key.
func uniqueXLSXRowKey(seen map[string]struct{}, sheet string, rowIndex int) string {
	base := xlsxRowKey(sheet, rowIndex)
	key := base
	for suffix := 2; ; suffix++ {
		if _, taken := seen[key]; !taken {
			return key
		}
		key = base + "#" + strconv.Itoa(suffix)
	}
}

func xlsxRowKey(sheet string, rowIndex int) string {
	row := strconv.Itoa(rowIndex + 1)
	return sheet + xlsxSheetSeparator + row + ":" + row
}

func xlsxCellName(columnIndex, rowIndex int) (string, bool) {
	cell, err := excelize.CoordinatesToCellName(columnIndex+1, rowIndex+1)
	return cell, err == nil
}

func xlsxRowAt(rows [][]string, rowIndex int) []string {
	if rowIndex < 0 || rowIndex >= len(rows) {
		return nil
	}
	return rows[rowIndex]
}

func xlsxRowValue(row []string, columnIndex int) string {
	if columnIndex < 0 || columnIndex >= len(row) {
		return ""
	}
	return row[columnIndex]
}

func parseXLSXMaxLength(raw string) int {
	value, err := strconv.ParseFloat(strings.TrimSpace(raw), 64)
	if err != nil || value < 1 || value > math.MaxInt32 {
		return 0
	}
	return int(value)
}
