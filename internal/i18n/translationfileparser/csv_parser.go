package translationfileparser

import (
	"bytes"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"slices"
	"strings"
)

// CSVParser parses CSV translation files.
type CSVParser struct {
	KeyColumn   string
	ValueColumn string
	Delimiter   rune
}

func (p CSVParser) Parse(content []byte) (map[string]string, error) {
	r := newCSVReader(bytes.NewReader(content), p.Delimiter)

	// BOLT OPTIMIZATION: Use streaming reader instead of loading all records into memory.
	first, err := r.Read()
	if err != nil {
		if errors.Is(err, io.EOF) {
			return map[string]string{}, nil
		}
		return nil, fmt.Errorf("csv decode: %w", err)
	}

	headers := normalizeCSVHeaders(first)
	keyIdx, valueIdx, err := resolveCSVColumns(headers, p.KeyColumn, p.ValueColumn)
	if err != nil {
		return nil, err
	}

	// BOLT OPTIMIZATION: Use capacity hint for the output map to reduce re-allocations.
	out := make(map[string]string, len(content)/64)
	rowIdx := 2
	for {
		row, err := r.Read()
		if err != nil {
			if err == io.EOF {
				break
			}
			return nil, fmt.Errorf("csv decode: %w", err)
		}

		if keyIdx >= len(row) {
			rowIdx++
			continue
		}
		key := strings.TrimSpace(row[keyIdx])
		if key == "" {
			rowIdx++
			continue
		}
		if valueIdx >= len(row) {
			return nil, fmt.Errorf("csv row %d missing value column", rowIdx)
		}
		out[key] = row[valueIdx]
		rowIdx++
	}
	return out, nil
}

// MarshalCSV writes values into a CSV template. Rows end as the template's header row does. In a
// file with Windows line endings, line breaks inside cells stay \n, as Excel writes them, unless
// every line break of the template is \r\n.
func MarshalCSV(template []byte, values map[string]string, parser CSVParser) ([]byte, error) {
	// BOLT OPTIMIZATION: Use streaming reader and writer instead of loading all records into memory.
	r := newCSVReader(bytes.NewReader(template), parser.Delimiter)

	var buf bytes.Buffer
	// BOLT OPTIMIZATION: Pre-allocate buffer capacity to minimize heap re-allocations.
	buf.Grow(len(template))
	w := csv.NewWriter(&buf)
	if parser.Delimiter != 0 {
		w.Comma = parser.Delimiter
	}

	first, err := r.Read()
	if err != nil {
		if errors.Is(err, io.EOF) {
			keyHeader := strings.TrimSpace(parser.KeyColumn)
			if keyHeader == "" {
				keyHeader = "key"
			}
			valueHeader := strings.TrimSpace(parser.ValueColumn)
			if valueHeader == "" {
				valueHeader = "value"
			}
			first = []string{keyHeader, valueHeader}
		} else {
			return nil, fmt.Errorf("csv decode: %w", err)
		}
	}

	headers := normalizeCSVHeaders(first)
	keyIdx, valueIdx, err := resolveCSVColumns(headers, parser.KeyColumn, parser.ValueColumn)
	if err != nil {
		return nil, err
	}

	writeRow := w.Write
	header := template[:min(int(r.InputOffset()), len(template))]
	if bytes.HasSuffix(header, []byte("\r\n")) {
		if bytes.Count(template, []byte("\r\n")) == bytes.Count(template, []byte("\n")) {
			w.UseCRLF = true
		} else {
			writeRow = func(row []string) error {
				if err := w.Write(row); err != nil {
					return err
				}
				w.Flush()
				if err := w.Error(); err != nil {
					return err
				}
				buf.Truncate(buf.Len() - 1)
				buf.WriteString("\r\n")
				return nil
			}
		}
	}
	if err := writeRow(first); err != nil {
		return nil, fmt.Errorf("csv write header: %w", err)
	}

	// BOLT OPTIMIZATION: Only track keys that were actually found and updated
	// in the template to reduce memory pressure during rendering.
	seen := make(map[string]struct{}, len(values))
	for {
		row, err := r.Read()
		if err != nil {
			if err == io.EOF {
				break
			}
			return nil, fmt.Errorf("csv decode: %w", err)
		}

		if keyIdx < len(row) {
			key := strings.TrimSpace(row[keyIdx])
			if key != "" {
				if value, ok := values[key]; ok {
					row = ensureCSVLen(row, valueIdx+1)
					row[valueIdx] = value
					seen[key] = struct{}{}
				}
			}
		}

		if err := writeRow(row); err != nil {
			return nil, fmt.Errorf("csv write row: %w", err)
		}
	}

	// BOLT OPTIMIZATION: Pre-allocate capacity for un-matched keys.
	// Only allocate and sort keys if at least one key in values was not present in the template.
	var keys []string
	for key := range values {
		if _, ok := seen[key]; ok {
			continue
		}
		if keys == nil {
			capHint := len(values) - len(seen)
			if capHint < 1 {
				capHint = 1
			}
			keys = make([]string, 0, capHint)
		}
		keys = append(keys, key)
	}
	if len(keys) > 0 {
		slices.Sort(keys)
		extraRow := make([]string, max(keyIdx, valueIdx)+1)
		for _, key := range keys {
			extraRow[keyIdx] = key
			extraRow[valueIdx] = values[key]
			if err := writeRow(extraRow); err != nil {
				return nil, fmt.Errorf("csv write extra: %w", err)
			}
		}
	}

	w.Flush()
	if err := w.Error(); err != nil {
		return nil, fmt.Errorf("csv flush: %w", err)
	}
	return buf.Bytes(), nil
}

func newCSVReader(r io.Reader, delimiter rune) *csv.Reader {
	cr := csv.NewReader(r)
	if delimiter != 0 {
		cr.Comma = delimiter
	}
	cr.FieldsPerRecord = -1
	cr.LazyQuotes = true
	// BOLT OPTIMIZATION: Reuse record slice to reduce allocations.
	cr.ReuseRecord = true
	return cr
}

func normalizeCSVHeaders(headers []string) []string {
	normalized := make([]string, len(headers))
	for i, header := range headers {
		clean := strings.TrimSpace(header)
		clean = strings.TrimPrefix(clean, "\ufeff")
		normalized[i] = strings.ToLower(clean)
	}
	return normalized
}

func resolveCSVColumns(headers []string, keyColumn, valueColumn string) (int, int, error) {
	keyIdx := resolveCSVColumn(headers, keyColumn, []string{"key", "id"})
	if keyIdx < 0 {
		return -1, -1, fmt.Errorf("csv key column not found")
	}

	valueFallback := []string{"target", "value", "source"}
	if columns := unityLocaleColumns(headers); len(columns) > 0 {
		// "Id" is a number and "Shared Comments" a note, so the text starts at the languages.
		valueFallback = append(valueFallback, columns[0].header)
	}
	if strings.TrimSpace(valueColumn) == "" {
		for i := range headers {
			if i == keyIdx {
				continue
			}
			valueFallback = append(valueFallback, headers[i])
		}
	}
	valueIdx := resolveCSVColumn(headers, valueColumn, valueFallback)
	if valueIdx < 0 || valueIdx == keyIdx {
		for i := range headers {
			if i != keyIdx {
				valueIdx = i
				break
			}
		}
	}
	if valueIdx < 0 || valueIdx == keyIdx {
		return -1, -1, fmt.Errorf("csv value column not found")
	}

	return keyIdx, valueIdx, nil
}

func resolveCSVColumn(headers []string, preferred string, fallbacks []string) int {
	name := strings.ToLower(strings.TrimSpace(preferred))
	if name != "" {
		for i, header := range headers {
			if header == name {
				return i
			}
		}
		return -1
	}

	for _, candidate := range fallbacks {
		want := strings.ToLower(strings.TrimSpace(candidate))
		if want == "" {
			continue
		}
		for i, header := range headers {
			if header == want {
				return i
			}
		}
	}
	return -1
}

func ensureCSVLen(row []string, n int) []string {
	if len(row) >= n {
		return row
	}
	grown := make([]string, n)
	copy(grown, row)
	return grown
}
