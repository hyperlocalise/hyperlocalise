package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func systemMapping(header, field string) issueImportMapping {
	return issueImportMapping{CSVHeader: header, Target: issueImportTarget{Kind: "system", Field: field}}
}

func requireIssueFailure(t *testing.T, err error, status int, code string) {
	t.Helper()
	var failure *issueSheetError
	require.ErrorAs(t, err, &failure)
	require.Equal(t, status, failure.status)
	require.Equal(t, code, failure.code)
}

func TestParseIssueImportCSV(t *testing.T) {
	for _, tc := range []struct {
		name, content string
		headers       []string
		rows          [][]string
	}{
		{"quotes, commas and line breaks", "Title,Notes\r\n\"A, \"\"b\"\"\",\"two\nlines\"\r\n", []string{"Title", "Notes"}, [][]string{{`A, "b"`, "two\nlines"}}},
		{"a byte order mark, spaces and blank rows", "\ufeffTitle , Status\n\n , \n x ,open", []string{"Title", "Status"}, [][]string{{"x", "open"}}},
		{"a quote inside a cell", "Title\n5\" nail\" x", []string{"Title"}, [][]string{{"5 nail x"}}},
		{"unnamed and short columns", "Title,,\na", []string{"Title", "Column 2", "Column 3"}, [][]string{{"a"}}},
		{"text that is not ASCII", "Titel\nGrüße, 世界", []string{"Titel"}, [][]string{{"Grüße", "世界"}}},
		{"only a header", "Title", []string{"Title"}, [][]string{}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			headers, rows, err := parseIssueImportCSV(tc.content)
			require.NoError(t, err)
			require.Equal(t, tc.headers, headers)
			cells := [][]string{}
			for _, row := range rows {
				cells = append(cells, row.cells)
			}
			require.Equal(t, tc.rows, cells)
		})
	}

	_, _, err := parseIssueImportCSV(" \n,,\n")
	requireIssueFailure(t, err, http.StatusBadRequest, "invalid_csv")
	_, _, err = parseIssueImportCSV("Title,Notes\nOne,\"never closed\nTwo,fine\n")
	requireIssueFailure(t, err, http.StatusBadRequest, "invalid_csv")
	_, _, err = parseIssueImportCSV("Title" + strings.Repeat("\nx", maxIssueImportRows+1))
	requireIssueFailure(t, err, http.StatusBadRequest, "invalid_csv")
}

func TestIssueImportBodyValidate(t *testing.T) {
	create := func(key string) issueImportMapping {
		return issueImportMapping{CSVHeader: "X", Target: issueImportTarget{Kind: "create", Key: key, Label: "X", Type: "text"}}
	}
	title := systemMapping("Title", "title")
	for _, tc := range []struct {
		name    string
		mapping []issueImportMapping
		code    string
	}{
		{"nothing mapped", nil, "invalid_issue_sheet_import_payload"},
		{"no title", []issueImportMapping{systemMapping("A", "description")}, "missing_required_mapping"},
		{"a field twice", []issueImportMapping{title, systemMapping("B", "title")}, "invalid_issue_sheet_import_payload"},
		{"an unknown field", []issueImportMapping{title, systemMapping("B", "priority_of_pat")}, "invalid_issue_sheet_import_payload"},
		{"a bad column key", []issueImportMapping{title, create("9 lives")}, "invalid_issue_sheet_import_payload"},
		{"a bad column ID", []issueImportMapping{title, {CSVHeader: "X", Target: issueImportTarget{Kind: "column", ColumnID: "nope"}}}, "invalid_issue_sheet_import_payload"},
		{"an unknown target", []issueImportMapping{title, {CSVHeader: "X", Target: issueImportTarget{Kind: "else"}}}, "invalid_issue_sheet_import_payload"},
	} {
		body := issueImportBody{Content: "Title\nx", Mapping: tc.mapping}
		err := body.validate()
		require.Error(t, err, tc.name)
		requireIssueFailure(t, err, http.StatusBadRequest, tc.code)
	}
	body := issueImportBody{Content: strings.Repeat("x", maxIssueImportBytes+1), Mapping: []issueImportMapping{title}}
	requireIssueFailure(t, body.validate(), http.StatusBadRequest, "invalid_csv")
	body = issueImportBody{Content: "Title\nx", Mapping: []issueImportMapping{title, create("team_note")}}
	require.NoError(t, body.validate())
}

func TestBindIssueImportHeadersTakesSameNamesInTurn(t *testing.T) {
	mapping := []issueImportMapping{{CSVHeader: "Note"}, {CSVHeader: "Title"}, {CSVHeader: "Note"}, {CSVHeader: "Note"}}
	bindIssueImportHeaders([]string{"Title", "Note", "Note"}, mapping)
	require.Equal(t, []int{1, 0, 2, -1}, []int{mapping[0].index, mapping[1].index, mapping[2].index, mapping[3].index})
}

func TestIssueImportNames(t *testing.T) {
	for raw, want := range map[string]string{"": "open", "In-Progress": "in_progress", "Won't fix": "wont_fix", "DONE": "resolved"} {
		status, ok := issueImportStatus(raw)
		require.True(t, ok, raw)
		require.Equal(t, want, status, raw)
	}
	_, ok := issueImportStatus("paused")
	require.False(t, ok)

	issueType, ok := issueImportType("Context Request")
	require.True(t, ok)
	require.Equal(t, "context_request", issueType)
	issueType, ok = issueImportType("typo")
	require.False(t, ok)
	require.Equal(t, "general_question", issueType)
}

func planBody(t *testing.T, content string, mapping ...issueImportMapping) (issueImportBody, []issueImportCSVRow) {
	t.Helper()
	headers, rows, err := parseIssueImportCSV(content)
	require.NoError(t, err)
	bindIssueImportHeaders(headers, mapping)
	return issueImportBody{Content: content, Mapping: mapping}, rows
}

func TestPlanIssueImport(t *testing.T) {
	board := func() issueImportBoard {
		severity := issueImportColumn{id: "col-1", key: "severity", label: "Severity", typ: "select", options: []issueImportOption{{ID: "hi", Label: "High"}}}
		return issueImportBoard{
			columns: map[string]issueImportColumn{"col-1": severity}, byKey: map[string]issueImportColumn{"severity": severity},
			refs: map[string]bool{"OLD": true}, members: map[string]string{"pat@example.com": "user-pat", "out@example.com": ""},
		}
	}
	mapping := func() []issueImportMapping {
		return []issueImportMapping{
			systemMapping("Title", "title"), systemMapping("Ref", "external_ref"), systemMapping("Status", "status"),
			systemMapping("Assignee", "assignee"),
			{CSVHeader: "Severity", Target: issueImportTarget{Kind: "column", ColumnID: "col-1"}},
		}
	}
	content := strings.Join([]string{
		"Title,Ref,Status,Assignee,Severity",
		"One,A,done,PAT@example.com,high",
		"Seen before,OLD,,,",
		"Same file again,A,,,",
		",B,,,",
		"Bad status,C,paused,,",
		"Warned,D,,out@example.com,Low",
	}, "\n")

	body, rows := planBody(t, content, mapping()...)
	result := &issueImportResult{}
	planned := planIssueImport(body, rows, board(), result)
	require.Len(t, planned, 2)
	require.Equal(t, 2, result.Created)
	require.Equal(t, 2, result.SkippedDuplicates)
	require.Equal(t, 2, result.SkippedInvalid)
	require.Equal(t, []issueImportNote{{5, "Title is required"}, {6, "Unknown status: paused"}}, result.Errors)
	require.Equal(t, "resolved", planned[0].Status)
	require.Equal(t, "user-pat", *planned[0].Assignee)
	require.Equal(t, map[string]string{"col-1": "hi"}, planned[0].values)
	require.Equal(t, []int{1, 2}, []int{planned[0].Offset, planned[1].Offset})
	require.Nil(t, planned[1].Assignee)
	require.Empty(t, planned[1].values)
	require.Len(t, result.Warnings, 2)

	stop := false
	body.Options.SkipInvalidRows = &stop
	result = &issueImportResult{}
	require.Empty(t, planIssueImport(body, rows, board(), result))
	require.Zero(t, result.Created)
	require.Len(t, result.Errors, 1)

	body, rows = planBody(t, "Title\nOne", systemMapping("Title", "title"))
	result = &issueImportResult{}
	planIssueImport(body, rows, board(), result)
	require.Len(t, result.Warnings, 1, "an import with no external ID says it may create duplicates")
}

func TestPlanIssueImportCountsBlankRows(t *testing.T) {
	content := "\nTitle,Status\n\nOne,open\n,\n\"Two\nlines\",paused\n,open\n"
	body, rows := planBody(t, content, systemMapping("Title", "title"), systemMapping("Status", "status"))
	result := &issueImportResult{}
	require.Len(t, planIssueImport(body, rows, issueImportBoard{refs: map[string]bool{}}, result), 1)
	require.Equal(t, []issueImportNote{{6, "Unknown status: paused"}, {7, "Title is required"}}, result.Errors)
}

func TestImportQueriesNeedsToAddQueries(t *testing.T) {
	for _, role := range []string{"admin", "localization_manager", "developer", "translator", "reviewer"} {
		req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{}`))
		_, _, err := (&issueSheetAPI{}).importQueriesHandler(req, issueSheetActor{role: role}, issueSheetProject{})
		// Past the role check, an empty import is refused for what it lacks.
		var failure *issueSheetError
		require.ErrorAs(t, err, &failure, role)
		require.NotEqual(t, http.StatusForbidden, failure.status, role)
	}
	req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{}`))
	_, _, err := (&issueSheetAPI{}).importQueriesHandler(req, issueSheetActor{role: "member"}, issueSheetProject{})
	requireIssueFailure(t, err, http.StatusForbidden, "forbidden")
}

func TestImportQueries(t *testing.T) {
	api, scope := issueSheetTestAPI(t, true)
	mustIssueSheetIssue(t, scope, 7, "Already here")
	_, err := scope.Pool.Exec(t.Context(), `update projects set issue_number_seq = 7 where id = $1`, scope.ProjectID)
	require.NoError(t, err)
	run := func(dryRun bool) (int, issueImportResult) {
		body, err := json.Marshal(map[string]any{
			"content": "Title,Ref,Area\nOne,A,Cart\nTwo,B,Help\n,C,Cart", "dryRun": dryRun,
			"mapping": []map[string]any{
				{"csvHeader": "Title", "target": map[string]any{"kind": "system", "field": "title"}},
				{"csvHeader": "Ref", "target": map[string]any{"kind": "system", "field": "external_ref"}},
				{"csvHeader": "Area", "target": map[string]any{"kind": "create", "key": "area", "label": "Area", "type": "select"}},
			},
		})
		require.NoError(t, err)
		rec := issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodPost, issueSheetPath(scope, "/import"), string(body)))
		var answer struct {
			Import issueImportResult `json:"import"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &answer), rec.Body.String())
		return rec.Code, answer.Import
	}
	count := func() (n int) {
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from issue_sheet_issues where project_id = $1`, scope.ProjectID).Scan(&n))
		return n
	}

	status, preview := run(true)
	require.Equal(t, http.StatusOK, status)
	require.Equal(t, 2, preview.Created)
	require.Equal(t, []issueImportColumnCreated{{"area", "Area"}}, preview.ColumnsCreated)
	require.Equal(t, 1, count())

	status, result := run(false)
	require.Equal(t, http.StatusCreated, status)
	require.Equal(t, 2, result.Created)
	require.Equal(t, 1, result.SkippedInvalid)
	require.Equal(t, 3, count())
	var numbers []int
	var identifiers int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select array_agg(number order by number), count(distinct identifier) from issue_sheet_issues where project_id = $1`,
		scope.ProjectID).Scan(&numbers, &identifiers))
	require.Equal(t, []int{7, 8, 9}, numbers)
	require.Equal(t, 3, identifiers)

	_, again := run(false)
	require.Zero(t, again.Created)
	require.Equal(t, 2, again.SkippedDuplicates)
	require.Empty(t, again.ColumnsCreated)
	require.Equal(t, 3, count())
}
