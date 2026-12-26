package memoryinterchange

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	editor_export "github.com/hyperlocalise/hyperlocalise/internal/i18n/editor-export"
)

// Columns of the Hyperlocalise CSV and XLSX row layout.
const (
	columnSourceLocale = "source_locale"
	columnTargetLocale = "target_locale"
	columnSourceText   = "source_text"
	columnTargetText   = "target_text"
	columnMatchScore   = "match_score"
	columnReviewStatus = "review_status"
	columnExternalKey  = "external_key"
	columnStringKey    = "string_key"
	columnContext      = "context"
	columnProject      = "project"
	columnCreatedBy    = "created_by"
	columnModifiedBy   = "modified_by"
	columnCreatedAt    = "created_at"
	columnModifiedAt   = "modified_at"
)

var requiredTableColumns = []string{columnSourceLocale, columnTargetLocale, columnSourceText, columnTargetText}

var knownTableColumns = map[string]bool{
	columnSourceLocale: true, columnTargetLocale: true, columnSourceText: true, columnTargetText: true,
	columnMatchScore: true, columnReviewStatus: true, columnExternalKey: true, columnStringKey: true,
	columnContext: true, columnProject: true, columnCreatedBy: true, columnModifiedBy: true,
	columnCreatedAt: true, columnModifiedAt: true,
}

// tableColumns returns the columns an export with this metadata has, in order.
func tableColumns(metadata ExportMetadata) []string {
	columns := append([]string{}, requiredTableColumns...)
	columns = append(columns, columnMatchScore, columnReviewStatus)
	if metadata.Keys {
		columns = append(columns, columnStringKey, columnExternalKey)
	}
	if metadata.Context {
		columns = append(columns, columnContext)
	}
	if metadata.Project {
		columns = append(columns, columnProject)
	}
	if metadata.Author {
		columns = append(columns, columnCreatedBy, columnModifiedBy)
	}
	if metadata.Dates {
		columns = append(columns, columnCreatedAt, columnModifiedAt)
	}
	return columns
}

func formatTableDate(value *time.Time) string {
	if value == nil || value.IsZero() {
		return ""
	}
	return value.UTC().Format(time.RFC3339)
}

// tableCell returns a candidate's value for a column.
func tableCell(row Candidate, column string) string {
	switch column {
	case columnSourceLocale:
		return row.SourceLocale
	case columnTargetLocale:
		return row.TargetLocale
	case columnSourceText:
		return editor_export.ReadablePlaceholders(row.SourceText)
	case columnTargetText:
		return editor_export.ReadablePlaceholders(row.TargetText)
	case columnMatchScore:
		return strconv.Itoa(row.MatchScore)
	case columnReviewStatus:
		return row.ReviewStatus
	case columnExternalKey:
		if row.ExternalKey != nil {
			return *row.ExternalKey
		}
	case columnStringKey:
		return row.SegmentKey
	case columnContext:
		return row.Context
	case columnProject:
		return row.Project
	case columnCreatedBy:
		return row.CreatedBy
	case columnModifiedBy:
		return row.ChangedBy
	case columnCreatedAt:
		return formatTableDate(row.CreatedAt)
	case columnModifiedAt:
		return formatTableDate(row.ChangedAt)
	}
	return ""
}

func normalizeColumnName(name string) string {
	name = strings.ToLower(strings.TrimSpace(strings.TrimPrefix(name, "\ufeff")))
	return strings.NewReplacer(" ", "_", "-", "_").Replace(name)
}

// namedTableColumns maps column names to positions when the header has every required column.
func namedTableColumns(header []string) (map[string]int, bool) {
	index := make(map[string]int, len(header))
	for i, name := range header {
		normalized := normalizeColumnName(name)
		if _, exists := index[normalized]; normalized != "" && !exists {
			index[normalized] = i
		}
	}
	for _, column := range requiredTableColumns {
		if _, ok := index[column]; !ok {
			return nil, false
		}
	}
	return index, true
}

func missingColumnsIssue() Issue {
	return Issue{
		Severity: "error",
		Code:     "missing_columns",
		Message:  "The first row must name the columns " + strings.Join(requiredTableColumns, ", ") + ", or hold two locale codes.",
	}
}

// isIncompleteTableHeader reports whether a row that namedTableColumns refused names some of the
// required columns, so that reading its file by position could take another column for the
// translation. Another tool's header, such as "Source language, Target language, Source text,
// Target text", still reads by position when its first four columns are in the required order.
func isIncompleteTableHeader(header []string) bool {
	if startsWithLocalePair(header) {
		return false
	}
	named := false
	inOrder := len(header) >= len(requiredTableColumns)
	for i, name := range header {
		if position := slices.Index(requiredTableColumns, normalizeColumnName(name)); position >= 0 {
			named = true
			inOrder = inOrder && position == i
		}
	}
	if !named {
		return false
	}
	return !inOrder ||
		!strings.HasPrefix(normalizeColumnName(header[2]), "source") ||
		!strings.HasPrefix(normalizeColumnName(header[3]), "target")
}

func isBlankRow(row []string) bool {
	for _, cell := range row {
		if strings.TrimSpace(cell) != "" {
			return false
		}
	}
	return true
}

// parseNamedTable reads rows whose header has the Hyperlocalise columns, in any order. decode
// undoes the escaping the file format adds to a cell.
func parseNamedTable(rows [][]string, index map[string]int, decode func(string) string) ([]Candidate, []Issue) {
	issues := issueList{}
	for _, name := range rows[0] {
		if normalized := normalizeColumnName(name); normalized != "" && !knownTableColumns[normalized] {
			issues.add("warning", "unsupported_column", fmt.Sprintf("Column %q is not supported, so its values were not imported.", strings.TrimSpace(name)), 1)
		}
	}
	candidates := make([]Candidate, 0, len(rows)-1)
	externalKeys := map[string]struct{}{}
	for i := 1; i < len(rows); i++ {
		row := rows[i]
		if isBlankRow(row) {
			continue
		}
		rowNum := i + 1
		cell := func(column string) string {
			position, ok := index[column]
			if !ok || position >= len(row) {
				return ""
			}
			return decode(row[position])
		}
		sourceLocale, ok := parseCanonicalMemoryLocale(cell(columnSourceLocale))
		if !ok {
			issues.addIssue(csvInvalidLocaleIssue(rowNum, "source", cell(columnSourceLocale)))
			continue
		}
		targetLocale, ok := parseCanonicalMemoryLocale(cell(columnTargetLocale))
		if !ok {
			issues.addIssue(csvInvalidLocaleIssue(rowNum, "target", cell(columnTargetLocale)))
			continue
		}
		candidate := Candidate{
			SourceLocale: sourceLocale, TargetLocale: targetLocale,
			SourceText: editor_export.RestorePlaceholders(cell(columnSourceText)),
			TargetText: editor_export.RestorePlaceholders(cell(columnTargetText)),
			MatchScore: 100, UnitIndex: rowNum,
			ReviewStatus: ParseTMXReviewStatus(cell(columnReviewStatus)),
			SegmentKey:   strings.TrimSpace(cell(columnStringKey)),
			Context:      strings.TrimSpace(cell(columnContext)),
			Project:      strings.TrimSpace(cell(columnProject)),
			CreatedBy:    strings.TrimSpace(cell(columnCreatedBy)),
			ChangedBy:    strings.TrimSpace(cell(columnModifiedBy)),
		}
		if strings.TrimSpace(candidate.SourceText) == "" || strings.TrimSpace(candidate.TargetText) == "" {
			issues.add("warning", "missing_text", fmt.Sprintf("Skipping row %d: the source or target text is empty.", rowNum), rowNum)
			continue
		}
		if score, err := strconv.Atoi(strings.TrimSpace(cell(columnMatchScore))); err == nil && score >= 0 && score <= 100 {
			candidate.MatchScore = score
		}
		for column, date := range map[string]**time.Time{columnCreatedAt: &candidate.CreatedAt, columnModifiedAt: &candidate.ChangedAt} {
			if value := strings.TrimSpace(cell(column)); value != "" {
				if *date = parseTMXDate(value); *date == nil {
					issues.add("warning", "invalid_date", fmt.Sprintf("Row %d: %s %q is not a date like 2026-01-31T09:00:00Z, so it was left out.", rowNum, column, value), rowNum)
				}
			}
		}
		// The key is kept exactly as written, so an exported entry finds itself again.
		if key := cell(columnExternalKey); strings.TrimSpace(key) != "" {
			if _, taken := externalKeys[key]; taken {
				issues.add("warning", "duplicate_external_key", fmt.Sprintf("Row %d repeats external key %q, so it was imported without the key.", rowNum, key), rowNum)
			} else {
				externalKeys[key] = struct{}{}
				candidate.ExternalKey = &key
			}
		}
		candidates = append(candidates, candidate)
	}
	return candidates, issues.result()
}

func serializeCSVTable(rows []Candidate, metadata ExportMetadata) ([]byte, error) {
	records, err := csvTableRecords(rows, metadata)
	return append(csvTableHeader(metadata), records...), err
}

// csvTableHeader is the byte order mark and the column names. The names need no quotes.
func csvTableHeader(metadata ExportMetadata) []byte {
	return []byte("\ufeff" + strings.Join(tableColumns(metadata), ",") + "\r\n")
}

func csvTableRecords(rows []Candidate, metadata ExportMetadata) ([]byte, error) {
	var buffer bytes.Buffer
	writer := csv.NewWriter(&buffer)
	writer.UseCRLF = true
	columns := tableColumns(metadata)
	cells := make([]string, len(columns))
	for _, row := range rows {
		for i, column := range columns {
			cells[i] = escapeFormula(tableCell(row, column))
		}
		if err := writer.Write(cells); err != nil {
			return nil, err
		}
	}
	writer.Flush()
	return buffer.Bytes(), writer.Error()
}
