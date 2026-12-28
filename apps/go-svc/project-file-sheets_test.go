package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/url"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/xuri/excelize/v2"
)

func workbookWithSheets(t *testing.T, names ...string) string {
	t.Helper()
	workbook := excelize.NewFile()
	defer func() { _ = workbook.Close() }()
	require.NoError(t, workbook.SetSheetName("Sheet1", names[0]))
	for _, name := range names[1:] {
		_, err := workbook.NewSheet(name)
		require.NoError(t, err)
	}
	var out bytes.Buffer
	require.NoError(t, workbook.Write(&out))
	return out.String()
}

func TestProjectFileSheets(t *testing.T) {
	const workbookPath = "content/book.xlsx"
	f := newTaskFixture(t, "admin")
	service, store, _ := newStoredFileTestService(t, f.scope.Pool)
	f.jobs.storedFiles = service
	useStore := func(storedFileID, content string) {
		t.Helper()
		_, err := f.scope.Pool.Exec(t.Context(), `update stored_files set storage_provider = 'primary' where id = $1`, storedFileID)
		require.NoError(t, err)
		if content != "" {
			putStoredFileTestObject(t, store, storedFileID, content)
		}
	}
	sheets := func(sourcePath, branch string) (int, map[string]any) {
		t.Helper()
		rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath("/projects/"+f.scope.ProjectID+"/files/sheets?sourcePath="+url.QueryEscape(sourcePath)+"&branch="+branch))
		var body map[string]any
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return rec.Code, body
	}

	first, _ := f.mustFile(t, workbookPath, "App!A1", "Hello")
	useStore(first, workbookWithSheets(t, "App", "Notes"))
	status, body := sheets(workbookPath, "")
	require.Equal(t, http.StatusOK, status, body)
	require.Equal(t, []any{"App", "Notes"}, body["sheets"])

	// The newest version counts, also while its strings are not read yet.
	var fileID string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select id::text from repository_source_files where project_id = $1 and source_path = $2`, f.scope.ProjectID, workbookPath).Scan(&fileID))
	_, err := f.scope.Pool.Exec(t.Context(), `update repository_source_file_versions set created_at = now() - interval '1 hour' where stored_file_id = $1`, first)
	require.NoError(t, err)
	second := first + "_2"
	f.mustStoredFile(t, second, workbookPath)
	f.mustVersion(t, fileID, workbookPath, second)
	useStore(second, workbookWithSheets(t, "App", "Prices"))
	_, body = sheets(workbookPath, "")
	require.Equal(t, []any{"App", "Prices"}, body["sheets"])

	broken, _ := f.mustFile(t, "content/broken.xlsx", "x", "Hello")
	useStore(broken, "not a workbook")
	missing, _ := f.mustFile(t, "content/missing.xlsx", "x", "Hello")
	useStore(missing, "")
	for _, refused := range []struct {
		sourcePath, branch string
		status             int
		code               string
	}{
		{f.path, "", http.StatusBadRequest, "unsupported_format"},
		{"content/other.xlsx", "", http.StatusNotFound, "source_file_not_found"},
		{workbookPath, "feature", http.StatusNotFound, "source_file_not_found"},
		{"content/broken.xlsx", "", http.StatusUnprocessableEntity, "extract_failed"},
		{"content/missing.xlsx", "", http.StatusNotFound, "file_not_found"},
	} {
		status, body := sheets(refused.sourcePath, refused.branch)
		require.Equal(t, refused.status, status, body)
		require.Equal(t, refused.code, body["error"], refused.sourcePath)
	}
}
