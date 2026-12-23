package csvsafe

import (
	"bufio"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"strings"
)

// UnescapeFormula reverses EscapeFormula: it drops the leading apostrophe only when it
// protects a character EscapeFormula would have escaped.
func UnescapeFormula(value string) string {
	if rest, ok := strings.CutPrefix(value, "'"); ok && EscapeFormula(rest) != rest {
		return rest
	}
	return value
}

// Table is a CSV file with a header row. Header names are trimmed and lowercased.
type Table struct {
	Header []string
	Rows   [][]string
	index  map[string]int
}

// Has reports whether the header contains the column.
func (t Table) Has(column string) bool {
	_, ok := t.index[strings.ToLower(column)]
	return ok
}

// Text returns the cell for a column exactly as written, or "" when the column is absent.
func (t Table) Text(row []string, column string) string {
	idx, ok := t.index[strings.ToLower(column)]
	if !ok || idx >= len(row) {
		return ""
	}
	return row[idx]
}

// Value returns the trimmed cell for a column. Use it for flags and identifiers, and Text for
// content.
func (t Table) Value(row []string, column string) string {
	return strings.TrimSpace(t.Text(row, column))
}

// ReadTable reads a comma- or semicolon-separated CSV with a header row. It accepts a UTF-8
// byte order mark and reverses the formula escaping that EscapeRow applies.
func ReadTable(r io.Reader) (Table, error) {
	buffered := bufio.NewReader(r)
	if mark, err := buffered.Peek(3); err == nil && string(mark) == "\uFEFF" {
		_, _ = buffered.Discard(3)
	}
	firstLine, err := buffered.ReadString('\n')
	if err != nil && !errors.Is(err, io.EOF) {
		return Table{}, fmt.Errorf("read csv header: %w", err)
	}
	if strings.TrimSpace(firstLine) == "" {
		return Table{}, fmt.Errorf("csv has no header row")
	}

	reader := csv.NewReader(io.MultiReader(strings.NewReader(firstLine), buffered))
	if strings.Count(firstLine, ";") > strings.Count(firstLine, ",") {
		reader.Comma = ';'
	}
	records, err := reader.ReadAll()
	if err != nil {
		return Table{}, fmt.Errorf("read csv: %w", err)
	}

	table := Table{Header: make([]string, 0, len(records[0])), index: make(map[string]int, len(records[0]))}
	for idx, name := range records[0] {
		name = strings.ToLower(strings.TrimSpace(name))
		if _, exists := table.index[name]; exists {
			return Table{}, fmt.Errorf("csv column %q appears more than once", name)
		}
		table.index[name] = idx
		table.Header = append(table.Header, name)
	}
	table.Rows = records[1:]
	for _, row := range table.Rows {
		for idx := range row {
			row[idx] = UnescapeFormula(row[idx])
		}
	}
	return table, nil
}
