package translationfileparser

import (
	"archive/zip"
	"bytes"
	"cmp"
	"errors"
	"fmt"
	"io"
	"reflect"
	"slices"
	"strings"

	"github.com/xuri/excelize/v2"
)

// Excelize looks through all merged ranges of a sheet for every cell it reads or writes, and
// compares each range with all the others when it lists or saves them. A sheet with 20,000
// merged ranges took 15 seconds to read and more to write. So the ranges are taken out of each
// sheet once it is loaded, looked up here, and put back into the XML of the saved sheet.

// errXLSXMergedRanges means that excelize no longer keeps a sheet's merged ranges where
// takeXLSXMergedRanges looks for them.
var errXLSXMergedRanges = errors.New("unexpected worksheet type in excelize")

// xlsxRange is a merged range: its zero-based first and last rows and columns, inclusive.
type xlsxRange struct{ startColumn, startRow, endColumn, endRow int }

func (r xlsxRange) ref() string {
	start, _ := xlsxCellName(r.startColumn, r.startRow)
	end, _ := xlsxCellName(r.endColumn, r.endRow)
	return start + ":" + end
}

// xlsxMergedRanges are the merged ranges taken out of a sheet.
type xlsxMergedRanges struct {
	ranges []xlsxRange
	// path is the sheet's file in the workbook.
	path string
	// field is the MergeCells field of excelize's worksheet, and list the value it had.
	field, list reflect.Value
}

// takeXLSXMergedRanges removes the merged ranges from a sheet and returns them. Excelize then
// treats every cell as its own. writeXLSX puts them back.
func takeXLSXMergedRanges(workbook *excelize.File, sheet string) (xlsxMergedRanges, error) {
	// Any getter loads the sheet. This one does not look at its merged ranges.
	if _, err := workbook.GetSheetProps(sheet); err != nil {
		return xlsxMergedRanges{}, err
	}
	merges, err := findXLSXMergedRanges(workbook)
	if err != nil || !merges.list.IsValid() {
		return xlsxMergedRanges{}, err
	}
	ranges, ok := parseXLSXRanges(merges.refs())
	if !ok || xlsxRangesOverlap(ranges) {
		// Excelize joins overlapping ranges, or refuses the sheet when it can't read one. Excel
		// writes neither, so this may be slow.
		if _, err := workbook.GetMergeCells(sheet, true); err != nil {
			return xlsxMergedRanges{}, err
		}
		if ranges, ok = parseXLSXRanges(merges.refs()); !ok {
			return xlsxMergedRanges{}, excelize.ErrParameterInvalid
		}
	}
	merges.ranges = ranges
	merges.field.SetZero()
	return merges, nil
}

// findXLSXMergedRanges finds the loaded sheet that has merged ranges. Sheets are loaded one by
// one and their ranges are taken out right away, so there is at most one. Excelize exports the
// sheets and their fields but not their type, which is why this needs reflection.
func findXLSXMergedRanges(workbook *excelize.File) (xlsxMergedRanges, error) {
	var found xlsxMergedRanges
	var err error
	workbook.Sheet.Range(func(path, sheet any) bool {
		worksheet := reflect.ValueOf(sheet)
		if worksheet.Kind() != reflect.Pointer || worksheet.Elem().Kind() != reflect.Struct {
			err = errXLSXMergedRanges
			return false
		}
		field := worksheet.Elem().FieldByName("MergeCells")
		if !field.IsValid() || !field.CanSet() || !isXLSXMergeList(field.Type()) {
			err = errXLSXMergedRanges
			return false
		}
		if field.IsNil() || field.Elem().FieldByName("Cells").Len() == 0 {
			return true
		}
		// The field is cleared later, so keep a copy of the pointer it holds.
		found = xlsxMergedRanges{path: path.(string), field: field, list: reflect.ValueOf(field.Interface())}
		return false
	})
	return found, err
}

// isXLSXMergeList reports whether t is a pointer to a struct whose Cells are pointers to structs
// with a Ref, as the code here expects of excelize.
func isXLSXMergeList(t reflect.Type) bool {
	if t.Kind() != reflect.Pointer || t.Elem().Kind() != reflect.Struct {
		return false
	}
	cells, ok := t.Elem().FieldByName("Cells")
	if !ok || cells.Type.Kind() != reflect.Slice {
		return false
	}
	cell := cells.Type.Elem()
	if cell.Kind() != reflect.Pointer || cell.Elem().Kind() != reflect.Struct {
		return false
	}
	ref, ok := cell.Elem().FieldByName("Ref")
	return ok && ref.Type.Kind() == reflect.String
}

func (m xlsxMergedRanges) refs() []string {
	cells := m.list.Elem().FieldByName("Cells")
	refs := make([]string, cells.Len())
	for i := range refs {
		refs[i] = cells.Index(i).Elem().FieldByName("Ref").String()
	}
	return refs
}

func parseXLSXRanges(refs []string) ([]xlsxRange, bool) {
	ranges := make([]xlsxRange, len(refs))
	for i, ref := range refs {
		start, end, isRange := strings.Cut(strings.ReplaceAll(ref, "$", ""), ":")
		if !isRange {
			end = start
		}
		startColumn, startRow, err := excelize.CellNameToCoordinates(start)
		if err != nil {
			return nil, false
		}
		endColumn, endRow, err := excelize.CellNameToCoordinates(end)
		if err != nil {
			return nil, false
		}
		ranges[i] = xlsxRange{startColumn: startColumn - 1, startRow: startRow - 1, endColumn: endColumn - 1, endRow: endRow - 1}
	}
	return ranges, true
}

// xlsxRangesOverlap reports whether any two ranges share a cell. It goes down the sheet and
// remembers the last row that is taken in each column. A range written from its end to its start
// also counts, because excelize has its own idea of what that overlaps.
func xlsxRangesOverlap(ranges []xlsxRange) bool {
	byRow := slices.Clone(ranges)
	slices.SortFunc(byRow, func(a, b xlsxRange) int { return cmp.Compare(a.startRow, b.startRow) })
	freeFrom := make([]int, excelize.MaxColumns)
	for _, r := range byRow {
		if r.endRow < r.startRow || r.endColumn < r.startColumn {
			return true
		}
		for column := r.startColumn; column <= r.endColumn; column++ {
			if r.startRow < freeFrom[column] {
				return true
			}
			freeFrom[column] = r.endRow + 1
		}
	}
	return false
}

// anchors maps every cell a range covers, other than its top-left cell, to that top-left cell.
// Ranges are clipped to the sheet's used rows and columns, so a merge over a whole column costs
// no more than the rows the sheet has.
func (m xlsxMergedRanges) anchors(rows, columns int) map[xlsxCoord]xlsxCoord {
	if len(m.ranges) == 0 {
		return nil
	}
	anchors := map[xlsxCoord]xlsxCoord{}
	for _, r := range m.ranges {
		anchor := xlsxCoord{row: r.startRow, column: r.startColumn}
		for row := r.startRow; row <= min(r.endRow, rows-1); row++ {
			for column := r.startColumn; column <= min(r.endColumn, columns-1); column++ {
				cell := xlsxCoord{row: row, column: column}
				if _, covered := anchors[cell]; !covered && cell != anchor {
					anchors[cell] = anchor
				}
			}
		}
	}
	return anchors
}

// hiddenRows are the first rows of the sheet whose cell in column a range hides.
func (m xlsxMergedRanges) hiddenRows(rows, column int) map[int]struct{} {
	hidden := map[int]struct{}{}
	for _, r := range m.ranges {
		if column < r.startColumn || column > r.endColumn {
			continue
		}
		for row := r.startRow; row <= min(r.endRow, rows-1); row++ {
			if row != r.startRow || column != r.startColumn {
				hidden[row] = struct{}{}
			}
		}
	}
	return hidden
}

// freeColumn is the first column from column on that no range covers in the rows for which
// written is true. A range is passed only when the column after it fits, so one that spans the
// whole sheet does not move the column.
func (m xlsxMergedRanges) freeColumn(column, rows int, written func(row int) bool, fits func(column int) bool) int {
	byColumn := slices.Clone(m.ranges)
	slices.SortFunc(byColumn, func(a, b xlsxRange) int { return cmp.Compare(a.startColumn, b.startColumn) })
	for _, r := range byColumn {
		if r.startColumn > column || column > r.endColumn || !fits(r.endColumn+1) {
			continue
		}
		for row := r.startRow; row <= min(r.endRow, rows-1); row++ {
			if written(row) {
				column = r.endColumn + 1
				break
			}
		}
	}
	return column
}

// writeXLSX saves the workbook with the merged ranges its sheets had.
func writeXLSX(workbook *excelize.File, sheets []xlsxSheet) ([]byte, error) {
	merged := map[string][]xlsxRange{}
	for _, sheet := range sheets {
		if merges := sheet.merges; len(merges.ranges) > 0 {
			// Excelize writes the first range, and the others are added to it in the XML.
			cells := merges.list.Elem().FieldByName("Cells")
			cells.Set(cells.Slice(0, 1))
			merges.field.Set(merges.list)
			merged[merges.path] = merges.ranges
		}
	}
	var writer *xlsxMergedRangesWriter
	workbook.SetZipWriter(func(w io.Writer) excelize.ZipWriter {
		writer = &xlsxMergedRangesWriter{ZipWriter: zip.NewWriter(w), merged: merged}
		return writer
	})
	buffer, err := workbook.WriteToBuffer()
	if err != nil {
		return nil, err
	}
	// Excelize does not return the errors of the files it writes.
	if writer.err != nil {
		return nil, writer.err
	}
	return buffer.Bytes(), nil
}

// xlsxMergedRangesWriter writes a workbook's files and completes the merged ranges of its sheets.
type xlsxMergedRangesWriter struct {
	excelize.ZipWriter
	merged map[string][]xlsxRange
	err    error
}

func (w *xlsxMergedRangesWriter) Create(path string) (io.Writer, error) {
	file, err := w.ZipWriter.Create(path)
	if ranges := w.merged[path]; err == nil && len(ranges) > 1 {
		return xlsxSheetWriter{file: file, path: path, ranges: ranges, err: &w.err}, nil
	}
	return file, err
}

// xlsxSheetWriter receives the whole XML of a sheet in one call, as excelize writes it.
type xlsxSheetWriter struct {
	file   io.Writer
	path   string
	ranges []xlsxRange
	err    *error
}

func (w xlsxSheetWriter) Write(content []byte) (int, error) {
	before, after, found := bytes.Cut(content, xlsxMergeCellsXML(w.ranges[:1]))
	if !found {
		*w.err = fmt.Errorf("no merged ranges in %s", w.path)
		return 0, *w.err
	}
	for _, part := range [][]byte{before, xlsxMergeCellsXML(w.ranges), after} {
		if _, err := w.file.Write(part); err != nil {
			*w.err = err
			return 0, err
		}
	}
	return len(content), nil
}

// xlsxMergeCellsXML is the list of merged ranges as excelize writes it.
func xlsxMergeCellsXML(ranges []xlsxRange) []byte {
	var b bytes.Buffer
	fmt.Fprintf(&b, `<mergeCells count="%d">`, len(ranges))
	for _, r := range ranges {
		b.WriteString(`<mergeCell ref="` + r.ref() + `"></mergeCell>`)
	}
	b.WriteString(`</mergeCells>`)
	return b.Bytes()
}
