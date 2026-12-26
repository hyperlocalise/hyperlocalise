package main

import (
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
)

// The limits and names below match issue-sheet-csv-import.ts in the web app, which suggests a
// mapping and previews the file before it is sent here.
const (
	maxIssueImportRows       = 2_000
	maxIssueImportBytes      = 2 << 20
	maxIssueImportMappings   = 200
	maxIssueImportNewColumns = 20
	maxIssueImportHeader     = 256
	maxIssueImportKey        = 64
	maxIssueImportLabel      = 120
	maxIssueImportOptions    = 25
)

var issueImportKeyPattern = regexp.MustCompile(`^[a-z][a-z0-9_]*$`)

var issueImportSystemFields = map[string]bool{
	"title": true, "description": true, "status": true, "issue_type": true, "target_locale": true,
	"source_path": true, "segment_id": true, "external_ref": true, "link_url": true, "assignee": true,
}

var issueImportStatuses = map[string]string{
	"open": "open", "new": "open", "todo": "open", "backlog": "open",
	"in progress": "in_progress", "doing": "in_progress", "active": "in_progress",
	"resolved": "resolved", "done": "resolved", "closed": "resolved", "fixed": "resolved",
	"complete": "resolved", "completed": "resolved",
	"won't fix": "wont_fix", "wontfix": "wont_fix", "wont fix": "wont_fix", "invalid": "wont_fix", "rejected": "wont_fix",
}

var issueImportTypes = map[string]string{
	"general_question": "general_question", "question": "general_question", "general": "general_question",
	"translation_mistake": "translation_mistake", "translation": "translation_mistake", "mistake": "translation_mistake",
	"context_request": "context_request", "context": "context_request",
	"source_mistake": "source_mistake", "source": "source_mistake",
	"glossary_violation": "glossary_violation", "glossary": "glossary_violation",
	"qa_failure": "qa_failure", "qa": "qa_failure", "lqa": "qa_failure",
}

// issueImportTarget says where one CSV column goes: a field of the query, a column of the board,
// a new column, or nowhere.
type issueImportTarget struct {
	Kind     string `json:"kind"`
	Field    string `json:"field"`
	ColumnID string `json:"columnId"`
	Key      string `json:"key"`
	Label    string `json:"label"`
	Type     string `json:"type"`
}

type issueImportMapping struct {
	CSVHeader string            `json:"csvHeader"`
	Target    issueImportTarget `json:"target"`
	// index is the CSV column the mapping reads, or -1 when the file has no such header.
	index int
}

type issueImportBody struct {
	Content string               `json:"content"`
	DryRun  bool                 `json:"dryRun"`
	Mapping []issueImportMapping `json:"mapping"`
	Options struct {
		SkipInvalidRows *bool `json:"skipInvalidRows"`
	} `json:"options"`
}

func invalidIssueImport(message string) error {
	return issueSheetFailure(http.StatusBadRequest, "invalid_issue_sheet_import_payload", message)
}

func invalidIssueImportCSV(message string) error {
	return issueSheetFailure(http.StatusBadRequest, "invalid_csv", message)
}

// validate checks the request and cleans its mapping in place.
func (b *issueImportBody) validate() error {
	if b.Content == "" || strings.ContainsRune(b.Content, 0) {
		return invalidIssueImport("Invalid import payload")
	}
	if len(b.Content) > maxIssueImportBytes {
		return invalidIssueImportCSV("CSV file is too large")
	}
	if len(b.Mapping) == 0 || len(b.Mapping) > maxIssueImportMappings {
		return invalidIssueImport("Invalid import payload")
	}
	fields := map[string]bool{}
	created := 0
	for i := range b.Mapping {
		entry := &b.Mapping[i]
		entry.CSVHeader = strings.TrimSpace(entry.CSVHeader)
		if entry.CSVHeader == "" || utf8.RuneCountInString(entry.CSVHeader) > maxIssueImportHeader {
			return invalidIssueImport("Invalid import payload")
		}
		target := &entry.Target
		switch target.Kind {
		case "system":
			if !issueImportSystemFields[target.Field] {
				return invalidIssueImport("Invalid import payload")
			}
			if fields[target.Field] {
				return invalidIssueImport(fmt.Sprintf("System field %q is mapped more than once", target.Field))
			}
			fields[target.Field] = true
		case "column":
			id, err := uuid.Parse(target.ColumnID)
			if err != nil {
				return invalidIssueImport("Invalid import payload")
			}
			target.ColumnID = id.String()
		case "create":
			target.Key, target.Label = strings.TrimSpace(target.Key), strings.TrimSpace(target.Label)
			if len(target.Key) > maxIssueImportKey || !issueImportKeyPattern.MatchString(target.Key) ||
				target.Label == "" || utf8.RuneCountInString(target.Label) > maxIssueImportLabel {
				return invalidIssueImport("Invalid import payload")
			}
			switch target.Type {
			case "text", "long_text", "select":
			default:
				return invalidIssueImport("Invalid import payload")
			}
			created++
		case "skip":
		default:
			return invalidIssueImport("Invalid import payload")
		}
	}
	if !fields["title"] {
		return issueSheetFailure(http.StatusBadRequest, "missing_required_mapping", "Map at least one column to Title")
	}
	if created > maxIssueImportNewColumns {
		return invalidIssueImport("Too many new columns requested")
	}
	return nil
}

// bindHeaders points each mapping at its CSV column. Columns with the same name bind left to
// right, one mapping each.
func bindIssueImportHeaders(headers []string, mapping []issueImportMapping) {
	used := make([]bool, len(headers))
	for i := range mapping {
		mapping[i].index = -1
		for index, header := range headers {
			if !used[index] && header == mapping[i].CSVHeader {
				mapping[i].index, used[index] = index, true
				break
			}
		}
	}
}

func issueImportCell(row []string, index int) string {
	if index < 0 || index >= len(row) {
		return ""
	}
	return row[index]
}

// issueImportCSVRow is a row that is not blank.
type issueImportCSVRow struct {
	// number is the row's place in the file as a spreadsheet shows it: the first row is 1 and blank
	// rows count.
	number int
	cells  []string
}

// parseIssueImportCSV reads the file the way the import dialog does (parse-csv-rows.ts), so both
// see the same rows: loose quotes are allowed, cells are trimmed and blank rows dropped.
// encoding/csv refuses files the dialog accepts. A quote that is never closed is refused: it would
// put every row after it in one cell.
func parseIssueImportCSV(content string) (headers []string, rows []issueImportCSVRow, err error) {
	var all []issueImportCSVRow
	var row []string
	number := 0
	var cell strings.Builder
	quoted := false
	endCell := func() {
		row = append(row, strings.TrimFunc(cell.String(), func(r rune) bool { return unicode.IsSpace(r) || r == 0xFEFF }))
		cell.Reset()
	}
	endRow := func() {
		endCell()
		number++
		for _, value := range row {
			if value != "" {
				all = append(all, issueImportCSVRow{number: number, cells: row})
				break
			}
		}
		row = nil
	}
	for i := 0; i < len(content); i++ {
		char := content[i]
		next := byte(0)
		if i+1 < len(content) {
			next = content[i+1]
		}
		switch {
		case char == '"' && quoted && next == '"':
			cell.WriteByte('"')
			i++
		case char == '"':
			quoted = !quoted
		case char == ',' && !quoted:
			endCell()
		case (char == '\n' || char == '\r') && !quoted:
			if char == '\r' && next == '\n' {
				i++
			}
			endRow()
		default:
			cell.WriteByte(char)
		}
	}
	if quoted {
		return nil, nil, invalidIssueImportCSV("CSV file has a quote that is never closed")
	}
	endRow()
	if len(all) == 0 {
		return nil, nil, invalidIssueImportCSV("CSV file is empty")
	}
	headers, rows = all[0].cells, all[1:]
	for i, header := range headers {
		if header == "" {
			headers[i] = fmt.Sprintf("Column %d", i+1)
		}
	}
	if len(rows) > maxIssueImportRows {
		return nil, nil, invalidIssueImportCSV("CSV has too many rows")
	}
	return headers, rows, nil
}

// issueImportStatus reads a status cell. A blank one means open; an unknown one is refused.
func issueImportStatus(raw string) (string, bool) {
	words := strings.FieldsFunc(strings.ToLower(raw), func(r rune) bool { return r == '_' || r == '-' })
	normalized := strings.TrimSpace(strings.Join(words, " "))
	if normalized == "" {
		return "open", true
	}
	status, ok := issueImportStatuses[normalized]
	return status, ok
}

// issueImportType reads a type cell. An unknown one becomes a general question.
func issueImportType(raw string) (string, bool) {
	words := strings.FieldsFunc(strings.ToLower(raw), func(r rune) bool { return unicode.IsSpace(r) || r == '-' })
	normalized := strings.Join(words, "_")
	if normalized == "" {
		return "general_question", true
	}
	if issueType, ok := issueImportTypes[normalized]; ok {
		return issueType, true
	}
	return "general_question", false
}
