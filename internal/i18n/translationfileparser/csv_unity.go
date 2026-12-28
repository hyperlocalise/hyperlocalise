package translationfileparser

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"regexp"
	"slices"
	"strings"
)

// Unity's Localization package exports a String Table Collection as a CSV with the columns
// Key, Id, and one per language named "English(en)" or "French (Canada)(fr-CA)". With comments
// it adds "Shared Comments" and "English(en) Comments".

// unityLocaleHeader matches a language column, lowercased, and captures its code.
var unityLocaleHeader = regexp.MustCompile(`^.*[^\s(]\(([a-z]{2,3}(?:[-_][a-z0-9]{1,8})*)\)$`)

const (
	unityCommentsSuffix = " comments"
	unitySharedComments = "shared comments"
)

type unityLocaleColumn struct {
	header string
	// code is the language in the header, with dashes.
	code string
}

type unityTable struct {
	headers []string
	columns []unityLocaleColumn
}

// unityLocaleColumns returns the language columns of a Unity table, or nil when the headers
// are not Unity's. Both Key and Id must be there, so that a column such as "Notes (old)" in
// someone's own spreadsheet is not taken for a language.
func unityLocaleColumns(headers []string) []unityLocaleColumn {
	if !slices.Contains(headers, "key") || !slices.Contains(headers, "id") {
		return nil
	}
	var columns []unityLocaleColumn
	for _, header := range headers {
		if match := unityLocaleHeader.FindStringSubmatch(header); match != nil {
			columns = append(columns, unityLocaleColumn{header: header, code: strings.ReplaceAll(match[1], "_", "-")})
		}
	}
	return columns
}

// readUnityTable reads the header row, and returns nil when the file is not a Unity table.
func readUnityTable(content []byte, delimiter rune) (*unityTable, error) {
	first, err := newCSVReader(bytes.NewReader(content), delimiter).Read()
	if err != nil {
		if errors.Is(err, io.EOF) {
			return nil, nil
		}
		return nil, fmt.Errorf("csv decode: %w", err)
	}
	headers := normalizeCSVHeaders(first)
	columns := unityLocaleColumns(headers)
	if len(columns) == 0 {
		return nil, nil
	}
	return &unityTable{headers: headers, columns: columns}, nil
}

// column is the header for locale, or "" when the table lacks the language. The exact language
// wins, then the language without its region, then the only region the table has of it.
func (t *unityTable) column(locale string) string {
	want := strings.ToLower(strings.ReplaceAll(strings.TrimSpace(locale), "_", "-"))
	language, region, _ := strings.Cut(want, "-")
	var bare string
	var regional []string
	for _, column := range t.columns {
		if column.code == want {
			return column.header
		}
		if column.code == language {
			bare = column.header
		} else if strings.HasPrefix(column.code, language+"-") {
			regional = append(regional, column.header)
		}
	}
	if bare != "" {
		return bare
	}
	if region == "" && len(regional) == 1 {
		return regional[0]
	}
	return ""
}

// withUnityColumn adds a column for locale to the header row of template and returns its
// name, as normalizeCSVHeaders spells it. MarshalCSV lengthens the rows that get a value.
func withUnityColumn(template []byte, locale string, delimiter rune) ([]byte, string) {
	reader := newCSVReader(bytes.NewReader(template), delimiter)
	if _, err := reader.Read(); err != nil {
		return template, ""
	}
	if delimiter == 0 {
		delimiter = ','
	}
	name := fmt.Sprintf("%s(%s)", locale, locale)
	header := template[:min(int(reader.InputOffset()), len(template))]
	end := len(bytes.TrimRight(header, "\r\n"))
	return slices.Concat(template[:end], []byte(string(delimiter)+name), template[end:]), strings.ToLower(name)
}

// unityContext returns the comments of a Unity table by key: the shared one and the
// language's own. It fails when source text is read and the table lacks the language, because
// an import with no strings would look like an empty table.
func unityContext(content []byte, delimiter rune, locale string, readsSource bool) (map[string]string, error) {
	table, err := readUnityTable(content, delimiter)
	if err != nil || table == nil {
		return nil, err
	}
	column := table.column(locale)
	if column == "" && readsSource {
		names := make([]string, len(table.columns))
		for i, column := range table.columns {
			names[i] = column.code
		}
		return nil, fmt.Errorf("csv has no column for the source language %q, only for %s", locale, strings.Join(names, ", "))
	}
	keyIdx := slices.Index(table.headers, "key")
	var comments []int
	for i, header := range table.headers {
		if header == unitySharedComments || (column != "" && header == column+unityCommentsSuffix) {
			comments = append(comments, i)
		}
	}
	if len(comments) == 0 {
		return nil, nil
	}

	reader := newCSVReader(bytes.NewReader(content), delimiter)
	if _, err := reader.Read(); err != nil {
		return nil, fmt.Errorf("csv decode: %w", err)
	}
	out := map[string]string{}
	for {
		row, err := reader.Read()
		if errors.Is(err, io.EOF) {
			return out, nil
		}
		if err != nil {
			return nil, fmt.Errorf("csv decode: %w", err)
		}
		if keyIdx >= len(row) {
			continue
		}
		key := strings.TrimSpace(row[keyIdx])
		if key == "" {
			continue
		}
		var parts []string
		for _, i := range comments {
			if i < len(row) {
				parts = append(parts, strings.TrimSpace(row[i]))
			}
		}
		if context := joinParserContext(parts...); context != "" {
			out[key] = context
		}
	}
}
