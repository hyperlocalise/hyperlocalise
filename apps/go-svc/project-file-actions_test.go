package main

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

var (
	fileTestAdmin    = projectActor{userID: "user_1", organizationID: "org_1", role: "admin"}
	fileTestInserted = dbStep{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 1")}
	fileTestDeleted  = dbStep{op: opExec, tag: pgconn.NewCommandTag("DELETE 1")}
	fileTestUpdated  = dbStep{op: opExec, tag: pgconn.NewCommandTag("UPDATE 1")}
)

func fileTestBody(t *testing.T, fields map[string]any) string {
	t.Helper()
	body := map[string]any{
		"contentBase64": base64.StdEncoding.EncodeToString([]byte("data")),
		"sourcePath":    "locales/en.json", "filename": "fr.json", "locale": "fr",
	}
	for key, value := range fields {
		body[key] = value
	}
	encoded, err := json.Marshal(body)
	require.NoError(t, err)
	return string(encoded)
}

func joinSteps(groups ...[]dbStep) []dbStep {
	var steps []dbStep
	for _, group := range groups {
		steps = append(steps, group...)
	}
	return steps
}

// sourceVersionSteps are the transaction that records a version, up to its two inserts.
func sourceVersionSteps(protected bool, check ...dbStep) []dbStep {
	steps := append([]dbStep{{op: opBegin}, {op: opQueryRow, scan: []any{false}}, writableBranchSteps(protected)[2]}, check...)
	if protected {
		return steps
	}
	return append(steps,
		dbStep{op: opQueryRow, scan: []any{"source_file_1"}},
		dbStep{op: opQueryRow, scan: []any{"version_1"}})
}

func TestUploadFileSavesTheVersionThenStartsItsRead(t *testing.T) {
	for _, tc := range []struct {
		name   string
		status int
		answer string
	}{
		{"started", 200, `{"result":{"started":true}}`},
		{"a read that did not start leaves the upload saved", 503, `{"error":"workflow_queue_unavailable"}`},
		{"a lost answer leaves the upload saved", 502, `bad gateway`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := projectFileWorkflow(t, tc.status, tc.answer)
			activity := &recordingActivityLogPublisher{}
			pool := &scriptPool{steps: joinSteps(sourceUploadSteps(false, false), []dbStep{fileTestInserted}, sourceVersionSteps(false))}
			service, s3, _ := newStoredFileTestService(t, pool)
			api := &projectAPI{pool: pool, storedFiles: service, activityLog: activity}

			result, status, err := api.uploadFileHandler(projectFileRequest(fileTestBody(t, nil)), fileTestAdmin)
			require.NoError(t, err)
			require.NoError(t, pool.failed)
			require.Equal(t, len(pool.steps), pool.n)
			require.Equal(t, http.StatusCreated, status)
			file := result.(map[string]any)["file"].(map[string]any)
			require.Equal(t, "version_1", file["sourceFileVersionId"])

			require.Len(t, *calls, 1)
			require.Equal(t, "source_ingest_start", (*calls)[0]["action"])
			require.Equal(t, map[string]any{
				"organizationId": "org_1", "userId": "user_1", "projectId": "proj_1",
				"sourceFileVersionId": "version_1", "uploaded": true,
			}, (*calls)[0]["payload"], "the web app only gets IDs")
			events := activity.recorded()
			require.Len(t, events, 1)
			require.Equal(t, "file_uploaded", events[0].EventType)
			keys, err := s3.List(t.Context(), "organizations/")
			require.NoError(t, err)
			require.Len(t, keys, 1)
		})
	}
}

func TestUploadFileRefusals(t *testing.T) {
	calls := projectFileWorkflow(t, 200, `{"result":{"started":true}}`)
	call := func(body string, actor projectActor, steps ...dbStep) error {
		pool := &scriptPool{steps: steps}
		service, s3, _ := newStoredFileTestService(t, pool)
		_, _, err := (&projectAPI{pool: pool, storedFiles: service}).uploadFileHandler(projectFileRequest(body), actor)
		require.NoError(t, pool.failed)
		require.Equal(t, len(steps), pool.n)
		keys, listErr := s3.List(t.Context(), "organizations/")
		require.NoError(t, listErr)
		require.Empty(t, keys)
		return err
	}
	access := dbStep{op: opQueryRow, scan: []any{true}}

	requireForbidden(t, call(`{}`, projectActor{role: "translator"}))
	requireProjectFailure(t, call(`{}`, fileTestAdmin, dbStep{op: opQueryRow, scan: []any{false}}), http.StatusNotFound, "project_not_found")
	requireProjectFailure(t, call(`{`, fileTestAdmin, access), http.StatusBadRequest, "invalid_project_payload")
	requireProjectFailure(t, call(`{"contentBase64":"YQ=="}`, fileTestAdmin, access), http.StatusBadRequest, "invalid_request_body")
	requireProjectFailure(t, call(`{"sourcePath":"notes.exe"}`, fileTestAdmin, access), http.StatusBadRequest, "unsupported_translation_source_file")
	requireProjectFailure(t, call(`{"sourcePath":"en.json"}`, fileTestAdmin, sourceUploadSteps(false, true)...), http.StatusConflict, "protected_branch")
	requireProjectFailure(t, call(fileTestBody(t, nil), fileTestAdmin, sourceUploadSteps(true, false)...), http.StatusConflict, "project_archived")
	requireProjectFailure(t, call(`{"sourcePath":"en.json","uploadId":"forged"}`, fileTestAdmin, sourceUploadSteps(false, false)...), http.StatusBadRequest, "invalid_upload")
	// Protected while the file was being stored: the stored file goes again.
	requireProjectFailure(t, call(fileTestBody(t, nil), fileTestAdmin,
		joinSteps(sourceUploadSteps(false, false), []dbStep{fileTestInserted}, sourceVersionSteps(true), []dbStep{fileTestDeleted})...),
		http.StatusConflict, "protected_branch")
	require.Empty(t, *calls)
}

func TestImportTranslationsStoresTheImportThenStartsIt(t *testing.T) {
	target := dbStep{op: opQueryRow, scan: []any{true, true}}
	for _, tc := range []struct {
		name   string
		status int
		answer string
		after  []dbStep
		kept   bool
		fails  bool
	}{
		{"started", 200, `{"result":{"started":true}}`, nil, true, false},
		{"one that did not start is removed", 503, `{"error":"workflow_queue_unavailable"}`, []dbStep{fileTestDeleted}, false, true},
		{"after a lost answer it may be running", 502, `bad gateway`, nil, true, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := projectFileWorkflow(t, tc.status, tc.answer)
			pool := &scriptPool{steps: joinSteps(writableBranchSteps(false), []dbStep{target, fileTestInserted}, tc.after)}
			service, s3, _ := newStoredFileTestService(t, pool)
			result, _, err := (&projectAPI{pool: pool, storedFiles: service}).importTranslationsHandler(
				projectFileRequest(fileTestBody(t, map[string]any{"status": "approved"})), fileTestAdmin)
			require.NoError(t, pool.failed)
			require.Equal(t, len(pool.steps), pool.n)
			if tc.fails {
				requireProjectFailure(t, err, http.StatusServiceUnavailable, "translation_import_queue_unavailable")
			} else {
				require.NoError(t, err)
				require.Equal(t, "queued", result.(map[string]any)["import"].(map[string]any)["status"])
			}
			require.Len(t, *calls, 1)
			require.Equal(t, "translation_import_start", (*calls)[0]["action"])
			payload := (*calls)[0]["payload"].(map[string]any)
			require.Contains(t, payload["storedFileId"], "file_")
			require.NotContains(t, payload, "sourcePath")
			keys, err := s3.List(t.Context(), "organizations/")
			require.NoError(t, err)
			require.Equal(t, tc.kept, len(keys) == 1)
		})
	}
}

func TestImportTranslationsRefusals(t *testing.T) {
	calls := projectFileWorkflow(t, 200, `{"result":{"started":true}}`)
	call := func(fields map[string]any, steps ...dbStep) error {
		pool := &scriptPool{steps: steps}
		service, _, _ := newStoredFileTestService(t, pool)
		_, _, err := (&projectAPI{pool: pool, storedFiles: service}).importTranslationsHandler(projectFileRequest(fileTestBody(t, fields)), fileTestAdmin)
		require.NoError(t, pool.failed)
		require.Equal(t, len(steps), pool.n)
		return err
	}
	access := dbStep{op: opQueryRow, scan: []any{true}}
	checked := func(isTarget, hasSource bool, after ...dbStep) []dbStep {
		return joinSteps(writableBranchSteps(false), []dbStep{{op: opQueryRow, scan: []any{isTarget, hasSource}}}, after)
	}

	requireProjectFailure(t, call(map[string]any{"locale": " "}, access), http.StatusBadRequest, "invalid_request_body")
	requireProjectFailure(t, call(map[string]any{"status": "done"}, access), http.StatusBadRequest, "invalid_request_body")
	requireProjectFailure(t, call(map[string]any{"sourcePath": "a.exe"}, access), http.StatusBadRequest, "unsupported_translation_source_file")
	requireProjectFailure(t, call(nil, writableBranchSteps(true)...), http.StatusConflict, "protected_branch")
	requireProjectFailure(t, call(nil, checked(false, true)...), http.StatusBadRequest, "invalid_target_locale")
	requireProjectFailure(t, call(nil, checked(true, false)...), http.StatusNotFound, "source_file_not_found")
	requireProjectFailure(t, call(map[string]any{"filename": "fr.csv"}, checked(true, true, fileTestInserted, fileTestDeleted)...),
		http.StatusBadRequest, "translation_file_format_mismatch")
	require.Empty(t, *calls)
}

func TestTranslationImportStatusOf(t *testing.T) {
	approver, translator := projectActor{role: "admin"}, projectActor{role: "translator"}
	for _, tc := range []struct {
		name  string
		body  map[string]any
		actor projectActor
		want  string
	}{
		{"none asked for", map[string]any{}, approver, "needs_review"},
		{"approved by an approver", map[string]any{"status": "approved"}, approver, "approved"},
		{"approved by someone who may not", map[string]any{"status": "approved"}, translator, "needs_review"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			status, err := translationImportStatusOf(tc.body, tc.actor, nil, "fr")
			require.NoError(t, err)
			require.Equal(t, tc.want, status)
		})
	}
}

func TestTranslationFileFits(t *testing.T) {
	for _, tc := range []struct {
		filename, sourcePath string
		want                 bool
	}{
		{"fr.json", "en.json", true},
		{"fr.yml", "en.yaml", true},
		{"fr.XLF", "en.docx", true},
		{"fr.csv", "en.json", false},
		{"menu.mqxlz", "menu.mqxliff", true},
		{"menu.sdlxliff", "menu.sdlxliff", true},
		{"menu.sdlxliff", "menu.docx", false},
	} {
		require.Equal(t, tc.want, translationFileFits(tc.filename, tc.sourcePath), tc.filename)
	}
}

func TestTranslateFileRefusals(t *testing.T) {
	calls := projectFileWorkflow(t, 200, `{}`)
	source := "en"
	project := dbStep{op: opQueryRow, scan: []any{"native", &source, []string{"fr"}}}
	call := func(body string, actor projectActor, steps ...dbStep) error {
		pool := &scriptPool{steps: steps}
		_, _, err := (&projectAPI{pool: pool}).translateFileHandler(projectFileRequest(body), actor)
		require.NoError(t, pool.failed)
		require.Equal(t, len(steps), pool.n)
		return err
	}

	requireForbidden(t, call(`{}`, projectActor{role: "member"}))
	requireProjectFailure(t, call(`{"sourcePath":"en.json"}`, fileTestAdmin, dbStep{op: opQueryRow, scan: []any{true}}), http.StatusBadRequest, "invalid_request_body")
	body := `{"sourcePath":"en.json","locales":["fr"]}`
	requireProjectFailure(t, call(body, fileTestAdmin, sourceUploadSteps(true, false)...), http.StatusConflict, "project_archived")
	requireProjectFailure(t, call(body, fileTestAdmin, sourceUploadSteps(false, true)...), http.StatusConflict, "protected_branch")
	requireProjectFailure(t, call(body, fileTestAdmin,
		joinSteps(sourceUploadSteps(false, false), []dbStep{project, {op: opQueryRow, err: pgx.ErrNoRows}})...), http.StatusNotFound, "source_file_not_found")
	require.Empty(t, *calls)
}

func TestFileSettingsSaveThenReadTheFileAgain(t *testing.T) {
	version := dbStep{op: opQueryRow, scan: []any{"version_1", "ingested", nil, nil, time.Now(), nil}}
	noVersion := dbStep{op: opQueryRow, err: pgx.ErrNoRows}
	saved := dbStep{op: opQueryRow, scan: []any{"source_file_1", "version_1"}}
	body := `{"sourcePath":"en.md","kind":"segmentation","settings":{"enabled":true,"template":"markdown"}}`
	for _, tc := range []struct {
		name   string
		status int
		answer string
		steps  []dbStep
		calls  int
		fails  bool
	}{
		{"started", 200, `{"result":{"started":true}}`, []dbStep{saved, version, fileTestUpdated}, 1, false},
		{
			"a read that did not start puts the version back", 503, `{"error":"workflow_queue_unavailable"}`,
			[]dbStep{saved, version, fileTestUpdated, fileTestUpdated},
			1, true,
		},
		{"after a lost answer the read may be running", 502, ``, []dbStep{saved, version, fileTestUpdated}, 1, false},
		{"a file with no version has nothing to read", 200, `{}`, []dbStep{saved, noVersion}, 0, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := projectFileWorkflow(t, tc.status, tc.answer)
			branch := writableBranchSteps(false)
			pool := &scriptPool{steps: joinSteps(branch[:1], []dbStep{branch[1], {op: opQueryRow, scan: []any{false}}}, branch[1:], []dbStep{{op: opBegin}}, tc.steps)}
			_, _, err := (&projectAPI{pool: pool}).fileSettingsPatchHandler(projectFileRequest(body), fileTestAdmin)
			require.NoError(t, pool.failed)
			require.Equal(t, len(pool.steps), pool.n)
			if tc.fails {
				requireProjectFailure(t, err, http.StatusServiceUnavailable, "source_ingest_queue_unavailable")
			} else {
				require.NoError(t, err)
			}
			require.Len(t, *calls, tc.calls)
			if tc.calls > 0 {
				require.Equal(t, "source_ingest_start", (*calls)[0]["action"])
				require.Equal(t, false, (*calls)[0]["payload"].(map[string]any)["uploaded"])
			}
		})
	}
}

func TestParseFileSettings(t *testing.T) {
	settings, err := parseSegmentation([]byte(`{"enabled":true,"template":"custom","customSrxXml":" <srx/> "}`))
	require.NoError(t, err)
	require.Equal(t, "<srx/>", *settings.CustomSRXXML)
	settings, err = parseSegmentation([]byte(`{"enabled":true,"template":"html","customSrxXml":"<srx/>"}`))
	require.NoError(t, err)
	require.Nil(t, settings.CustomSRXXML, "only a custom template keeps its rules")
	for _, raw := range []string{``, `{}`, `{"enabled":true,"template":"x"}`, `{"enabled":true,"template":"custom","customSrxXml":"srx"}`} {
		_, err := parseSegmentation([]byte(raw))
		require.ErrorIs(t, err, errFileSettings, raw)
	}
	require.Equal(t, segmentationSettings{Template: "default"}, storedSegmentation(nil))
	require.True(t, pathTakesSegmentation("docs/en.md"))
	require.False(t, pathTakesSegmentation("en.xliff"))
	require.Equal(t, []string{"a", "b"}, storedPlaceholderPatterns([]byte(`["a"," ",1,"a","b"]`)))
}

func TestUseTranslationAsSource(t *testing.T) {
	const body = `{"sourcePath":"en.json","locale":"fr","destinationProjectId":"proj_2"}`
	projectID := "proj_2"
	built := storedFileRow(projectID, nil, "primary", "built-key")
	destination := writableBranchSteps(false)
	locked := dbStep{op: opExec, tag: pgconn.NewCommandTag("SELECT 1")}
	start := joinSteps([]dbStep{{op: opQueryRow, scan: []any{true}}}, sourceUploadSteps(false, false), []dbStep{built})
	for _, tc := range []struct {
		name  string
		steps []dbStep
		fails string
		kept  bool
	}{
		{"a new destination file", sourceVersionSteps(false, locked, dbStep{op: opQueryRow, err: pgx.ErrNoRows}), "", true},
		{"a file this one sent before", sourceVersionSteps(false, locked, dbStep{op: opQueryRow, scan: []any{"version_0", true}}), "", true},
		{"a file that came from elsewhere", []dbStep{{op: opBegin}, {op: opQueryRow, scan: []any{false}}, destination[2], locked, {op: opQueryRow, scan: []any{"version_0", false}}, fileTestDeleted}, "destination_file_replaced", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := projectFileWorkflow(t, 200, `{"result":{"storedFileId":"file_1","repositorySourceFileId":"source_0","destinationPath":"en.json","importSettings":null}}`)
			pool := &scriptPool{steps: joinSteps(start, tc.steps)}
			service, s3, _ := newStoredFileTestService(t, pool)
			putStoredFileTestObject(t, s3, "built-key", "{}")
			_, _, err := (&projectAPI{pool: pool, storedFiles: service}).useTranslationAsSourceHandler(projectFileRequest(body), fileTestAdmin)
			require.NoError(t, pool.failed)
			require.Equal(t, len(pool.steps), pool.n)
			require.Equal(t, "translation_as_source_build", (*calls)[0]["action"])
			if tc.fails != "" {
				requireProjectFailure(t, err, http.StatusBadRequest, tc.fails)
				require.Len(t, *calls, 1, "a refused file is never read")
			} else {
				require.NoError(t, err)
				require.Len(t, *calls, 2)
				require.Equal(t, "source_ingest_start", (*calls)[1]["action"])
				require.Equal(t, "proj_2", (*calls)[1]["payload"].(map[string]any)["projectId"])
			}
			_, statErr := s3.Stat(t.Context(), "built-key")
			require.Equal(t, tc.kept, statErr == nil)
		})
	}
}

func TestUseTranslationAsSourceRefusals(t *testing.T) {
	calls := projectFileWorkflow(t, 400, `{"error":"missing_translations"}`)
	call := func(body string, steps ...dbStep) error {
		pool := &scriptPool{steps: steps}
		service, _, _ := newStoredFileTestService(t, pool)
		_, _, err := (&projectAPI{pool: pool, storedFiles: service}).useTranslationAsSourceHandler(projectFileRequest(body), fileTestAdmin)
		require.NoError(t, pool.failed)
		require.Equal(t, len(steps), pool.n)
		return err
	}
	access := dbStep{op: opQueryRow, scan: []any{true}}
	const body = `{"sourcePath":"en.json","locale":"fr","destinationProjectId":"proj_2"}`
	requireProjectFailure(t, call(`{"destinationProjectId":"proj_1"}`, access), http.StatusBadRequest, "same_project")
	requireProjectFailure(t, call(body, access, dbStep{op: opQueryRow, scan: []any{false}}), http.StatusNotFound, "project_not_found")
	requireProjectFailure(t, call(body, joinSteps([]dbStep{access}, sourceUploadSteps(true, false))...), http.StatusConflict, "project_archived")
	requireProjectFailure(t, call(body, joinSteps([]dbStep{access}, sourceUploadSteps(false, true))...), http.StatusConflict, "protected_branch")
	require.Empty(t, *calls)
	requireProjectFailure(t, call(body, joinSteps([]dbStep{access}, sourceUploadSteps(false, false))...), http.StatusBadRequest, "missing_translations")
	down := errors.New("database down")
	require.ErrorIs(t, call(body, access, dbStep{op: opQueryRow, err: down}), down)
}

func TestCheckOverwriteApproved(t *testing.T) {
	approveIn := func(locales ...string) *projectGrantScope {
		scope := projectGrantActionScope{Locales: map[string]struct{}{}}
		for _, locale := range locales {
			scope.Locales[locale] = struct{}{}
		}
		return &projectGrantScope{Actions: map[projectGrantAction]projectGrantActionScope{projectGrantApprove: scope}}
	}
	editOnly := &projectGrantScope{Actions: map[projectGrantAction]projectGrantActionScope{
		projectGrantEdit: {AllLocales: true},
	}}
	asked := map[string]any{"overwriteApproved": true}
	for _, tc := range []struct {
		name    string
		body    map[string]any
		role    string
		grants  *projectGrantScope
		refused bool
	}{
		{"an admin", asked, "admin", nil, false},
		{"a localization manager", asked, "localization_manager", nil, false},
		{"a reviewer", asked, "reviewer", nil, false},
		{"a reviewer who may approve in the language", asked, "reviewer", approveIn("fr"), false},
		{"a reviewer who may approve in another language only", asked, "reviewer", approveIn("de"), true},
		{"a reviewer who may only edit", asked, "reviewer", editOnly, true},
		{"a translator", asked, "translator", nil, true},
		{"a developer", asked, "developer", nil, true},
		{"a translator who did not ask", map[string]any{}, "translator", nil, false},
		{"a translator who asked not to", map[string]any{"overwriteApproved": false}, "translator", nil, false},
		// Only a JSON true asks; the dialogs and Iris send booleans.
		{"a translator who sent a string", map[string]any{"overwriteApproved": "true"}, "translator", nil, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			err := checkOverwriteApproved(tc.body, projectActor{role: tc.role}, tc.grants, "fr")
			if tc.refused {
				requireProjectFailure(t, err, http.StatusForbidden, "overwrite_approved_forbidden")
			} else {
				require.NoError(t, err)
			}
		})
	}
}

func TestImportsRefuseToReplaceApprovedTextForSomeoneWhoMayNotApprove(t *testing.T) {
	calls := projectFileWorkflow(t, 200, `{"result":{"started":true}}`)
	developer := projectActor{role: "developer", userID: "user_1", organizationID: "org_1"}
	// The project is readable, and the developer is in its owning team for every language.
	steps := func() []dbStep {
		return []dbStep{{op: opQueryRow, scan: []any{true}}, {op: opQueryRow, scan: []any{true, []string(nil)}}}
	}
	for name, handler := range map[string]func(*projectAPI) func(*http.Request, projectActor) (any, int, error){
		"translation file": func(api *projectAPI) func(*http.Request, projectActor) (any, int, error) {
			return api.importTranslationsHandler
		},
		"bilingual file": func(api *projectAPI) func(*http.Request, projectActor) (any, int, error) {
			return api.bilingualImportHandler
		},
	} {
		t.Run(name, func(t *testing.T) {
			pool := &scriptPool{steps: steps()}
			service, s3, _ := newStoredFileTestService(t, pool)
			api := &projectAPI{pool: pool, storedFiles: service}
			_, _, err := handler(api)(projectFileRequest(fileTestBody(t, map[string]any{
				"overwriteApproved": true, "status": "approved",
			})), developer)
			requireProjectFailure(t, err, http.StatusForbidden, "overwrite_approved_forbidden")
			require.NoError(t, pool.failed)
			require.Equal(t, len(pool.steps), pool.n)
			keys, err := s3.List(t.Context(), "organizations/")
			require.NoError(t, err)
			require.Empty(t, keys, "the refused file is not stored")
		})
	}
	require.Empty(t, *calls)
}
