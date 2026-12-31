package main

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

type existsBoolPool struct{ exists bool }

func (p existsBoolPool) Query(context.Context, string, ...any) (pgx.Rows, error) {
	return nil, errors.New("unexpected query")
}

func (p existsBoolPool) QueryRow(context.Context, string, ...any) pgx.Row {
	return existsBoolRow(p)
}

func (p existsBoolPool) Exec(context.Context, string, ...any) (pgconn.CommandTag, error) {
	return pgconn.CommandTag{}, errors.New("unexpected exec")
}

func (p existsBoolPool) Begin(context.Context) (pgx.Tx, error) {
	return nil, errors.New("unexpected begin")
}

func (p existsBoolPool) SendBatch(_ context.Context, batch *pgx.Batch) pgx.BatchResults {
	return pgx.FailedBatchResults(batch, errors.New("unexpected batch"))
}

type existsBoolRow struct{ exists bool }

func (r existsBoolRow) Scan(dest ...any) error {
	*dest[0].(*bool) = r.exists
	return nil
}

type noRowsPool struct{}

func (noRowsPool) Query(context.Context, string, ...any) (pgx.Rows, error) {
	return nil, errors.New("unexpected query")
}
func (noRowsPool) QueryRow(context.Context, string, ...any) pgx.Row { return noRowsRow{} }
func (noRowsPool) Exec(context.Context, string, ...any) (pgconn.CommandTag, error) {
	return pgconn.CommandTag{}, errors.New("unexpected exec")
}

func (noRowsPool) Begin(context.Context) (pgx.Tx, error) {
	return nil, errors.New("unexpected begin")
}

func (noRowsPool) SendBatch(_ context.Context, batch *pgx.Batch) pgx.BatchResults {
	return pgx.FailedBatchResults(batch, errors.New("unexpected batch"))
}

type noRowsRow struct{}

func (noRowsRow) Scan(...any) error { return pgx.ErrNoRows }

func TestDecodeUpdateProjectRequestActive(t *testing.T) {
	req := httptest.NewRequest(http.MethodPatch, "/", strings.NewReader(`{"active":false}`))
	decoded, changed, err := decodeUpdateProjectRequest(req)
	if err != nil {
		t.Fatal(err)
	}
	if decoded.active == nil || *decoded.active {
		t.Fatalf("active = %v", decoded.active)
	}
	if len(changed) != 1 || changed[0] != "active" {
		t.Fatalf("changed = %v", changed)
	}
}

func TestCallProjectWorkflowForwardsTheServiceToken(t *testing.T) {
	var gotToken, gotAction, gotPath string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		gotToken = r.Header.Get(serverCallTokenHeader)
		body, _ := io.ReadAll(r.Body)
		if !strings.Contains(string(body), `"translate_file"`) {
			t.Errorf("body = %s", body)
		}
		gotAction = "translate_file"
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"result":{"run":{"id":"run-1","status":"queued"}}}`))
	}))
	defer server.Close()
	t.Setenv("HYPERLOCALISE_WEB_INTERNAL_URL", server.URL)
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie")
	t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "")

	result, status, err := callProjectWorkflow(context.Background(), "translate_file", map[string]any{
		"organizationId": "org",
		"userId":         "user",
		"projectId":      "project",
	})
	if err != nil {
		t.Fatal(err)
	}
	if status != http.StatusOK || gotAction != "translate_file" || gotToken == "" || gotPath != projectWorkflowPath {
		t.Fatalf("status %d action %q token %q path %q result %#v", status, gotAction, gotToken, gotPath, result)
	}
	run, ok := result.(map[string]any)
	require.True(t, ok)
	require.Equal(t, "run-1", run["run"].(map[string]any)["id"])
}

func TestCallProjectWorkflowUnconfigured(t *testing.T) {
	t.Setenv("HYPERLOCALISE_WEB_INTERNAL_URL", "")
	t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "")
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie")

	_, _, err := callProjectWorkflow(context.Background(), "translate_file", map[string]any{})
	requireWorkflowFailure(t, err, http.StatusServiceUnavailable, "project_workflow_unconfigured")

	t.Setenv("HYPERLOCALISE_WEB_INTERNAL_URL", "http://127.0.0.1:9")
	t.Setenv("WORKOS_COOKIE_PASSWORD", "")
	_, _, err = callProjectWorkflow(context.Background(), "translate_file", map[string]any{})
	requireWorkflowFailure(t, err, http.StatusServiceUnavailable, "project_workflow_unconfigured")
}

func TestCallProjectWorkflowMapsRejectedActions(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusConflict)
		_, _ = w.Write([]byte(`{"error":"scan_in_progress","message":"A scan is already running"}`))
	}))
	defer server.Close()
	t.Setenv("HYPERLOCALISE_WEB_INTERNAL_URL", server.URL)
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie")
	t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "")

	_, _, err := callProjectWorkflow(context.Background(), "translate_file", map[string]any{
		"organizationId": "org",
		"userId":         "user",
		"projectId":      "project",
	})
	requireWorkflowFailure(t, err, http.StatusConflict, "scan_in_progress")
}

func TestCallProjectWorkflowUnavailableOnTransportError(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	server.Close()
	t.Setenv("HYPERLOCALISE_WEB_INTERNAL_URL", server.URL)
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie")
	t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "")

	_, _, err := callProjectWorkflow(context.Background(), "translate_file", map[string]any{})
	requireWorkflowFailure(t, err, http.StatusBadGateway, "project_workflow_unavailable")
}

func TestWorkflowPayloadKeepsTheSignedInActor(t *testing.T) {
	payload := workflowPayload(
		projectActor{userID: "user-real", organizationID: "org-real"},
		"project-path",
		map[string]any{
			"organizationId": "org-spoofed",
			"userId":         "user-spoofed",
			"projectId":      "project-spoofed",
			"sourcePath":     "app.json",
		},
	)
	require.Equal(t, "org-real", payload["organizationId"])
	require.Equal(t, "user-real", payload["userId"])
	require.Equal(t, "project-path", payload["projectId"])
	require.Equal(t, "app.json", payload["sourcePath"])
}

func TestNativeProjectWorkflowActionsForbidMembers(t *testing.T) {
	api := &projectAPI{}
	member := projectActor{role: "member", userID: "user-1", organizationID: "org-1"}
	req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"sourcePath":"app.json"}`))

	for _, fn := range []func(*http.Request, projectActor) (any, int, error){
		api.uploadFileHandler,
		api.importTranslationsHandler,
		api.fileSettingsPatchHandler,
		api.useTranslationAsSourceHandler,
		api.translateFileHandler,
		api.nativeJobCreate,
		api.nativeJobActionHandler,
	} {
		_, _, err := fn(req, member)
		requireForbidden(t, err)
	}
}

func TestNativeProjectWorkflowActionsAllowTranslatorsToCreateJobs(t *testing.T) {
	translator := projectActor{role: "translator", userID: "user-1", organizationID: "org-1"}
	req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"sourcePath":"app.json"}`))
	req.SetPathValue("projectId", "proj-1")
	api := &projectAPI{pool: existsBoolPool{exists: true}}

	_, _, err := api.uploadFileHandler(req, translator)
	requireForbidden(t, err)

	for _, fn := range []func(*http.Request, projectActor) (any, int, error){
		api.translateFileHandler,
		api.nativeJobCreate,
	} {
		_, _, err = fn(req, translator)
		require.Error(t, err)
		if failure, ok := errors.AsType[*projectError](err); ok {
			require.NotEqual(t, http.StatusForbidden, failure.status)
		}
	}
}

func TestNativeProjectWorkflowRequiresTeamAccess(t *testing.T) {
	api := &projectAPI{pool: existsBoolPool{exists: false}}
	developer := projectActor{role: "developer", userID: "user-1", organizationID: "org-1"}
	req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"sourcePath":"app.json","action":"mark_done"}`))
	req.SetPathValue("projectId", "other-team-project")
	req.SetPathValue("jobId", "job-1")

	for _, fn := range []func(*http.Request, projectActor) (any, int, error){
		api.downloadFileHandler,
		api.uploadFileHandler,
		api.fileSettingsGetHandler,
		api.fileSheetsHandler,
		api.nativeJobActionHandler,
		api.translateFileHandler,
	} {
		_, _, err := fn(req, developer)
		requireWorkflowFailure(t, err, http.StatusNotFound, "project_not_found")
	}
}

func TestProjectQaScanForbidsMembers(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/", nil)
	_, _, err := (&qaReportAPI{}).startProjectQaScanHandler(req, qaReportActor{role: "member"})
	var failure *qaReportError
	require.True(t, errors.As(err, &failure))
	require.Equal(t, http.StatusForbidden, failure.status)
	require.Equal(t, "forbidden", failure.code)
}

func TestStartProjectQaScanHidesOtherTeamProjects(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/v1/orgs/acme/projects/other/qa-reports", nil)
	req.SetPathValue("projectId", "other")
	_, _, err := (&qaReportAPI{pool: noRowsPool{}}).startProjectQaScanHandler(req, qaReportActor{
		role:           "developer",
		userID:         "user-1",
		organizationID: "org-1",
	})
	var failure *qaReportError
	require.True(t, errors.As(err, &failure))
	require.Equal(t, http.StatusNotFound, failure.status)
	require.Equal(t, "project_not_found", failure.code)
}

func requireWorkflowFailure(t *testing.T, err error, status int, code string) {
	t.Helper()
	require.Error(t, err)
	var failure *projectError
	require.True(t, errors.As(err, &failure), "%v", err)
	require.Equal(t, status, failure.status)
	require.Equal(t, code, failure.code)
}

func requireForbidden(t *testing.T, err error) {
	t.Helper()
	requireWorkflowFailure(t, err, http.StatusForbidden, "forbidden")
}

// projectFileCall is what a handler sent the web app, and what it answered.
func projectFileCall(
	t *testing.T,
	fn func(*projectAPI, *http.Request, projectActor) (any, int, error),
	method, target, body string,
	actor projectActor,
) (*[]map[string]any, error) {
	t.Helper()
	calls := projectFileWorkflow(t, http.StatusOK, `{"result":{"done":true}}`)
	r := httptest.NewRequest(method, target, strings.NewReader(body))
	r.SetPathValue("projectId", "proj_1")
	r.SetPathValue("buildId", "build_1")
	_, _, err := fn(&projectAPI{pool: existsBoolPool{exists: true}}, r, actor)
	return calls, err
}

func TestProjectFileActionsForwardWhatPeopleChose(t *testing.T) {
	admin := projectActor{userID: "user_1", organizationID: "org_1", role: "admin"}
	for _, tc := range []struct {
		name, method, target, body, action string
		fn                                 func(*projectAPI, *http.Request, projectActor) (any, int, error)
		sent                               map[string]any
	}{
		{
			"a download names its branch and options", http.MethodGet,
			"/?sourcePath=en.json&locale=fr&branch=feature&approvedOnly=true&skipUntranslatedFiles=true", "",
			"download_file", (*projectAPI).downloadFileHandler,
			map[string]any{
				"sourcePath": "en.json", "locale": "fr", "branch": "feature", "pseudo": false,
				"approvedOnly": true, "skipUntranslatedStrings": false, "skipUntranslatedFiles": true,
			},
		},
		{
			"a zip", http.MethodPost, "/", `{"sourcePaths":["en.json"],"locales":["fr"],"userId":"someone_else"}`,
			"translation_build_create", (*projectAPI).createTranslationBuildHandler,
			map[string]any{"sourcePaths": []any{"en.json"}, "locales": []any{"fr"}},
		},
		{
			"where a zip stands", http.MethodGet, "/", "", "translation_build_get", (*projectAPI).translationBuildHandler,
			map[string]any{"buildId": "build_1"},
		},
		{
			"a delete on a branch", http.MethodDelete, "/?sourcePath=en.json&branch=feature", "", "delete_file",
			(*projectAPI).deleteFileHandler,
			map[string]any{"sourcePath": "en.json", "branch": "feature"},
		},
		{
			"a delete on the default branch", http.MethodDelete, "/?sourcePath=en.json", "", "delete_file",
			(*projectAPI).deleteFileHandler,
			map[string]any{"sourcePath": "en.json"},
		},
		{
			"a move", http.MethodPost, "/", `{"sourcePath":"en.json","newSourcePath":"app/en.json"}`, "move_file",
			(*projectAPI).moveFileHandler,
			map[string]any{"sourcePath": "en.json", "newSourcePath": "app/en.json"},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls, err := projectFileCall(t, tc.fn, tc.method, tc.target, tc.body, admin)
			require.NoError(t, err)
			require.Len(t, *calls, 1)
			require.Equal(t, tc.action, (*calls)[0]["action"])
			tc.sent["organizationId"], tc.sent["userId"], tc.sent["projectId"] = "org_1", "user_1", "proj_1"
			require.Equal(t, tc.sent, (*calls)[0]["payload"])
		})
	}
}

func TestDeletingAndMovingFilesNeedsProjectRights(t *testing.T) {
	translator := projectActor{userID: "user_1", organizationID: "org_1", role: "translator"}
	for _, fn := range []func(*projectAPI, *http.Request, projectActor) (any, int, error){
		(*projectAPI).deleteFileHandler, (*projectAPI).moveFileHandler,
	} {
		calls, err := projectFileCall(t, fn, http.MethodPost, "/", `{}`, translator)
		requireForbidden(t, err)
		require.Empty(t, *calls)
	}
}

func TestTranslationBuildDownloadAnswersWithALink(t *testing.T) {
	admin := projectActor{userID: "user_1", organizationID: "org_1", role: "admin"}
	access := dbStep{op: opQueryRow, scan: []any{true}}
	call := func(status int, answer string, steps ...dbStep) (any, error) {
		calls := projectFileWorkflow(t, status, answer)
		pool := &scriptPool{steps: steps}
		service, _, _ := newStoredFileTestService(t, pool)
		r := projectFileRequest("")
		r.SetPathValue("buildId", "build_1")
		result, _, err := (&projectAPI{pool: pool, storedFiles: service}).translationBuildDownloadHandler(r, admin)
		require.NoError(t, pool.failed)
		require.Equal(t, len(steps), pool.n)
		require.Equal(t, "translation_build_archive", (*calls)[0]["action"])
		return result, err
	}

	link, err := call(http.StatusOK, `{"result":{"storedFileId":"file_1"}}`, access, storedFileRow("proj_1", nil, "primary", "zip-key"))
	require.NoError(t, err)
	require.Equal(t, "https://s3.example/get/zip-key", link.(storedFileDownload).URL)

	_, err = call(http.StatusConflict, `{"error":"build_not_finished"}`, access)
	requireProjectFailure(t, err, http.StatusConflict, "build_not_finished")
	_, err = call(http.StatusOK, `{"result":{"storedFileId":"file_1"}}`, access, dbStep{op: opQueryRow, err: pgx.ErrNoRows})
	requireProjectFailure(t, err, http.StatusNotFound, "file_not_found")

	_, _, err = (&projectAPI{}).translationBuildDownloadHandler(projectFileRequest(""), admin)
	requireProjectFailure(t, err, http.StatusServiceUnavailable, "object_storage_unavailable")
}
