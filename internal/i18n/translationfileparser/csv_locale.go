package translationfileparser

import (
	"bytes"
	"encoding/csv"
	"errors"
	"io"
	"strings"
)

// ParseCSVLocale extracts entries from a multi-column CSV when the header row
// contains a column matching the requested locale.
func ParseCSVLocale(content []byte, locale string) (map[string]string, error) {
	return parseDelimitedLocale(content, locale, 0)
}

// ParseTSVLocale extracts entries from a tab-separated catalog, including
// locale-column layouts.
func ParseTSVLocale(content []byte, locale string) (map[string]string, error) {
	return parseDelimitedLocale(content, locale, '\t')
}

func parseDelimitedLocale(content []byte, locale string, delimiter rune) (map[string]string, error) {
	locale = strings.TrimSpace(locale)
	parser := CSVParser{Delimiter: delimiter}
	if locale != "" {
		hasColumn, err := delimitedHasLocaleColumn(content, locale, delimiter)
		if err != nil {
			return nil, err
		}
		if hasColumn {
			parser.ValueColumn = locale
			return parser.Parse(content)
		}
	}
	return parser.Parse(content)
}

// CSVHasLocaleColumn reports whether the CSV header row contains a column
// matching locale (case-insensitive, BOM-safe).
func CSVHasLocaleColumn(content []byte, column string) (bool, error) {
	return delimitedHasLocaleColumn(content, column, 0)
}

// TSVHasLocaleColumn reports whether the TSV header row contains a column
// matching locale (case-insensitive, BOM-safe).
func TSVHasLocaleColumn(content []byte, column string) (bool, error) {
	return delimitedHasLocaleColumn(content, column, '\t')
}

func delimitedHasLocaleColumn(content []byte, column string, delimiter rune) (bool, error) {
	normalizedColumn := strings.ToLower(strings.TrimSpace(column))
	if normalizedColumn == "" {
		return false, nil
	}

	reader := csv.NewReader(bytes.NewReader(content))
	if delimiter != 0 {
		reader.Comma = delimiter
	}
	reader.FieldsPerRecord = -1
	reader.LazyQuotes = true
	headers, err := reader.Read()
	if err != nil {
		if errors.Is(err, io.EOF) {
			return false, nil
		}
		return false, err
	}
	for _, header := range headers {
		normalizedHeader := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(header), "\ufeff"))
		if normalizedHeader == normalizedColumn {
			return true, nil
		}
	}
	return false, nil
}

// MarshalCSVForLocale writes values into a CSV (delimiter 0) or TSV ('\t') template for a
// target locale. A multi-language file with a column for the locale (fr-FR or fr_FR, or fr when
// no column names the region, without case) gets the values in that column; any other file is written as MarshalCSV writes it, into
// the column ingest reads.
func MarshalCSVForLocale(template []byte, values map[string]string, targetLocale string, delimiter rune) ([]byte, error) {
	parser := CSVParser{Delimiter: delimiter}
	column, err := delimitedLocaleColumn(template, targetLocale, delimiter)
	if err != nil {
		return nil, err
	}
	parser.ValueColumn = column
	return MarshalCSV(template, values, parser)
}

// delimitedLocaleColumn is the header naming locale, as the file spells it, or "" when none
// does. An exact match wins over one that differs only by _ or -, and that over a column named
// for the locale's language alone.
func delimitedLocaleColumn(content []byte, locale string, delimiter rune) (string, error) {
	normalize := func(value string) string {
		return strings.ToLower(strings.TrimPrefix(strings.TrimSpace(value), "\ufeff"))
	}
	want := normalize(locale)
	if want == "" {
		return "", nil
	}
	reader := csv.NewReader(bytes.NewReader(content))
	if delimiter != 0 {
		reader.Comma = delimiter
	}
	reader.FieldsPerRecord = -1
	reader.LazyQuotes = true
	headers, err := reader.Read()
	if err != nil {
		if errors.Is(err, io.EOF) {
			return "", nil
		}
		return "", err
	}
	wantDashed := strings.ReplaceAll(want, "_", "-")
	language, _, _ := strings.Cut(wantDashed, "-")
	loose, languageOnly := "", ""
	for _, header := range headers {
		got := normalize(header)
		if got == want {
			return got, nil
		}
		if loose == "" && strings.ReplaceAll(got, "_", "-") == wantDashed {
			loose = got
		}
		if languageOnly == "" && got == language {
			languageOnly = got
		}
	}
	if loose != "" {
		return loose, nil
	}
	return languageOnly, nil
}
