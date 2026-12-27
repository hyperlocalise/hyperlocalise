package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"sync"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func glossaryImportTestAPI(t *testing.T, role string) (*glossaryAPI, *testenv.Scope, *recordingGlossaryInterchangePublisher) {
	t.Helper()
	api, scope := glossaryTestAPI(t, role)
	publisher := &recordingGlossaryInterchangePublisher{}
	api.objects, api.interchange = memoryObjectRegistry(t), publisher
	return api, scope, publisher
}

// uploadGlossaryImport creates an import run through the API and stores its file.
func uploadGlossaryImport(t *testing.T, api *glossaryAPI, scope *testenv.Scope, glossaryID, format, body string) string {
	t.Helper()
	payload, err := json.Marshal(map[string]any{"format": format, "sourceFilename": "terms." + format, "byteSize": len(body)})
	require.NoError(t, err)
	rec := glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+glossaryID+"/concepts/import/uploads"), string(payload))
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var upload struct{ ReportID string }
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &upload))
	_, _, err = api.objects.Put(t.Context(), objectstore.PutInput{
		Key:  "glossary-interchange/" + scope.OrganizationID + "/" + glossaryID + "/import/" + upload.ReportID + "." + format,
		Body: strings.NewReader(body), Size: int64(len(body)), ContentType: "text/plain",
	})
	require.NoError(t, err)
	return upload.ReportID
}

func insertGlossaryPreview(t *testing.T, scope *testenv.Scope, glossaryID, status, key, options, preview string) string {
	t.Helper()
	id := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `insert into glossary_import_runs (id, organization_id, glossary_id, created_by_user_id, operation, format, mode, status, source_filename, source_object_location, source_object_key, options, preview, completed_at)
		values ($1,$2,$3,$4,'import','csv','preview',$5,'terms.csv','r2-primary',$6,$7::jsonb,$8::jsonb,now())`,
		id, scope.OrganizationID, glossaryID, scope.UserID, status, key, options, preview)
	require.NoError(t, err)
	return id
}

func TestInspectGlossaryImport(t *testing.T) {
	api, scope, publisher := glossaryImportTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	projectID := scope.MustProject(t, "", "Web")
	_, err := scope.Pool.Exec(t.Context(), `update projects set source_locale='en-US', target_locales='["de-DE","fr-FR"]'::jsonb where id=$1`, projectID)
	require.NoError(t, err)

	reportID := uploadGlossaryImport(t, api, scope, id, "csv", "en_us,de_DE,Notes,Brand\ncart,Warenkorb,A basket,x\n")
	path := scope.OrgPath("/glossaries/" + id + "/import-reports/" + reportID + "/inspect")
	rec := glossaryRequest(api, scope, "POST", path, "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.JSONEq(t, `{
		"layout": "wide",
		"columns": [
			{"header": "en_us", "sample": ["cart"], "suggestion": {"kind": "locale", "value": "en-US"}, "exact": true},
			{"header": "de_DE", "sample": ["Warenkorb"], "suggestion": {"kind": "locale", "value": "de-DE"}, "exact": true},
			{"header": "Notes", "sample": ["A basket"], "suggestion": {"kind": "field", "value": "note"}, "exact": true},
			{"header": "Brand", "sample": ["x"], "suggestion": null, "exact": false}
		],
		"locales": ["en-US", "de-DE"],
		"sourceLocale": "en-US",
		"availableLocales": ["en-US", "de-DE", "fr-FR"]
	}`, rec.Body.String())
	require.Empty(t, publisher.messages)

	for name, tc := range map[string]struct {
		format, body, code string
		status             int
	}{
		"latin-1":     {"csv", "en-US\ncaf\xe9\n", "glossary_import_file_not_utf8", 422},
		"no rows":     {"csv", "\n\n", "glossary_import_file_empty", 422},
		"not a sheet": {"xlsx", "plain text", "glossary_import_file_unreadable", 422},
	} {
		t.Run(name, func(t *testing.T) {
			reportID := uploadGlossaryImport(t, api, scope, id, tc.format, tc.body)
			rec := glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+id+"/import-reports/"+reportID+"/inspect"), "")
			require.Equal(t, tc.status, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), tc.code)
		})
	}

	_, err = scope.Pool.Exec(t.Context(), `update glossary_import_runs set status='queued' where id=$1`, reportID)
	require.NoError(t, err)
	require.Equal(t, http.StatusConflict, glossaryRequest(api, scope, "POST", path, "").Code)
	require.Equal(t, http.StatusNotFound, glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+id+"/import-reports/"+uuid.NewString()+"/inspect"), "").Code)
	_, err = scope.Pool.Exec(t.Context(), `update glossary_import_runs set source_object_key='missing', status='upload_pending' where id=$1`, reportID)
	require.NoError(t, err)
	require.Contains(t, glossaryRequest(api, scope, "POST", path, "").Body.String(), "glossary_import_upload_missing")
}

func TestInspectAndCommitGlossaryImportNeedConceptWrite(t *testing.T) {
	api, scope, _ := glossaryImportTestAPI(t, "translator")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	previewID := insertGlossaryPreview(t, scope, id, "completed", "terms.csv", `{}`, `{}`)
	for _, action := range []string{"inspect", "commit"} {
		rec := glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+id+"/import-reports/"+previewID+"/"+action), "")
		require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
	}
}

func TestFinalizeGlossaryImportColumnMapping(t *testing.T) {
	api, scope, publisher := glossaryImportTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	finalize := func(reportID, extra string) (int, string) {
		rec := glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+id+"/concepts/import"), `{"reportId":"`+reportID+`"`+extra+`}`)
		return rec.Code, rec.Body.String()
	}
	reportID := uploadGlossaryImport(t, api, scope, id, "csv", "en,fr\ncart,panier\n")
	for code, mapping := range map[string]string{
		"glossary_import_source_column_required": `{"fr":{"kind":"locale","value":"fr-FR"}}`,
		"glossary_import_duplicate_column":       `{"en":{"kind":"locale","value":"en-US"},"fr":{"kind":"locale","value":"en-US"}}`,
		"invalid_glossary_import_columns":        `{"en":{"kind":"locale","value":"en-US"},"fr":{"kind":"field","value":"password"}}`,
	} {
		status, body := finalize(reportID, `,"columnMapping":`+mapping)
		require.Equal(t, http.StatusBadRequest, status, body)
		require.Contains(t, body, code)
	}
	require.Empty(t, publisher.messages)

	status, body := finalize(reportID, `,"mode":"preview","previewForMode":"update","columnMapping":{"en":{"kind":"locale","value":"en_us"},"fr":{"kind":"ignore"}}`)
	require.Equal(t, http.StatusAccepted, status, body)
	require.Len(t, publisher.messages, 1)
	var options string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select options::text from glossary_import_runs where id=$1 and mode='preview' and status='queued'`, reportID).Scan(&options))
	require.JSONEq(t, `{"mode":"preview","previewForMode":"update","strictLocale":null,"localeMapping":null,"deduplicate":true,"contributor":false,
		"columnMapping":{"en":{"kind":"locale","value":"en-US"},"fr":{"kind":"ignore"}}}`, options)

	tbx := uploadGlossaryImport(t, api, scope, id, "tbx", "<tbx/>")
	status, body = finalize(tbx, `,"columnMapping":{"en":{"kind":"locale","value":"en-US"}}`)
	require.Equal(t, http.StatusBadRequest, status, body)
	// A payload from an older client still works.
	status, body = finalize(tbx, `,"mode":"merge","previewForMode":"merge","strictLocale":true,"localeMapping":{},"deduplicate":true`)
	require.Equal(t, http.StatusAccepted, status, body)
	require.JSONEq(t, `{"reportId":"`+tbx+`","operation":"import","status":"queued"}`, body)
}

// The operations sweep sends every queued run, so a refused request may not leave one behind.
func TestGlossaryInterchangeUnavailableQueuesNothing(t *testing.T) {
	api, scope, publisher := glossaryImportTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	reportID := uploadGlossaryImport(t, api, scope, id, "csv", "en\ncart\n")
	importTerms := func() (int, string) {
		rec := glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+id+"/concepts/import"), `{"reportId":"`+reportID+`","mode":"merge"}`)
		return rec.Code, rec.Body.String()
	}
	export := func() (int, string) {
		rec := glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+id+"/export?format=tbx"), "")
		return rec.Code, rec.Body.String()
	}

	api.interchange = nil
	for _, request := range []func() (int, string){importTerms, export} {
		status, body := request()
		require.Equal(t, http.StatusServiceUnavailable, status, body)
		require.Contains(t, body, "glossary_interchange_unavailable")
	}
	var total, waiting int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*), count(*) filter (where status='upload_pending' and send_after is null) from glossary_import_runs where glossary_id=$1`, id).Scan(&total, &waiting))
	require.Equal(t, 1, total, "the refused export must not be saved")
	require.Equal(t, 1, waiting, "the refused import must still wait for its upload")

	// The same upload can be imported once the queue is back.
	api.interchange = publisher
	for _, request := range []func() (int, string){importTerms, export} {
		status, body := request()
		require.Equal(t, http.StatusAccepted, status, body)
	}
	require.Len(t, publisher.messages, 2)
}

func TestCommitGlossaryImportPreviewOnce(t *testing.T) {
	api, scope, publisher := glossaryImportTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	upload := uploadGlossaryImport(t, api, scope, id, "csv", "en\ncart\n")
	key := "glossary-interchange/" + scope.OrganizationID + "/" + id + "/import/" + upload + ".csv"
	previewID := insertGlossaryPreview(t, scope, id, "completed", key, `{"mode":"preview","previewForMode":"update","deduplicate":false,"contributor":true}`, `{"rows":[],"skipped":[],"truncated":false}`)
	commit := func(reportID string) (int, string, string) {
		rec := glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+id+"/import-reports/"+reportID+"/commit"), "")
		var response struct{ ReportID string }
		_ = json.Unmarshal(rec.Body.Bytes(), &response)
		return rec.Code, response.ReportID, rec.Body.String()
	}

	// The queue refuses the first try, so its run fails and the preview can be tried again.
	publisher.err = errors.New("sqs denied")
	status, _, _ := commit(previewID)
	require.Equal(t, http.StatusInternalServerError, status)
	publisher.err = nil
	report := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+id+"/import-reports/"+previewID), "")
	require.Contains(t, report.Body.String(), `"committedRunId":null`)

	var wait sync.WaitGroup
	results := make([]string, 4)
	for i := range results {
		wait.Go(func() { _, results[i], _ = commit(previewID) })
	}
	wait.Wait()
	runID := results[0]
	require.NotEmpty(t, runID)
	require.NotEqual(t, previewID, runID)
	for _, result := range results {
		require.Equal(t, runID, result)
	}
	require.Equal(t, []glossaryInterchangeMessage{{SchemaVersion: 1, RunID: runID, Operation: "import"}}, publisher.messages)

	var mode, runStatus, filename, sourceKey, options string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select mode, status, source_filename, source_object_key, options::text from glossary_import_runs where id=$1`, runID).Scan(&mode, &runStatus, &filename, &sourceKey, &options))
	require.Equal(t, []string{"update", "queued", "terms.csv", key}, []string{mode, runStatus, filename, sourceKey})
	require.JSONEq(t, `{"mode":"update","deduplicate":false,"contributor":false}`, options)

	rec := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+id+"/import-reports/"+previewID), "")
	require.Contains(t, rec.Body.String(), `"committedRunId":"`+runID+`"`)
	require.Contains(t, rec.Body.String(), `"preview":{`)
}

func TestCommitGlossaryImportRefusals(t *testing.T) {
	api, scope, publisher := glossaryImportTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	expect := func(reportID string, status int, code string) {
		t.Helper()
		rec := glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+id+"/import-reports/"+reportID+"/commit"), "")
		require.Equal(t, status, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), code)
	}
	expect(uuid.NewString(), 404, "glossary_import_not_found")
	expect(uploadGlossaryImport(t, api, scope, id, "csv", "en\ncart\n"), 409, "glossary_import_not_preview")
	expect(insertGlossaryPreview(t, scope, id, "running", "x", `{}`, `{}`), 409, "glossary_import_preview_not_ready")
	expect(insertGlossaryPreview(t, scope, id, "completed", "gone.csv", `{}`, `{}`), 410, "glossary_import_source_expired")
	expect(insertGlossaryPreview(t, scope, id, "completed", "gone.csv", `{"previewForMode":"replace"}`, `{"replaceBlocked":true}`), 409, "replace_requires_valid_input")
	require.Empty(t, publisher.messages)
}

func TestGlossaryImportsNeedProposalsForContributors(t *testing.T) {
	api, scope, publisher := glossaryImportTestAPI(t, "translator")
	id := scope.MustGlossary(t, "", "Team terms", "en-US")
	teamID := scope.MustTeam(t, "team-"+uuid.NewString()[:8], "Team", "member")
	_, err := scope.Pool.Exec(t.Context(), `update glossaries set control_level='team', team_id=$2, allow_proposals=false where id=$1`, id, teamID)
	require.NoError(t, err)
	base := scope.OrgPath("/glossaries/" + id)
	reportID := uploadGlossaryImport(t, api, scope, id, "csv", "en\ncart\n")
	previewID := insertGlossaryPreview(t, scope, id, "completed", "terms.csv", `{}`, `{}`)
	for path, body := range map[string]string{
		"/concepts/import":                         `{"reportId":"` + reportID + `","columnMapping":{"en":{"kind":"locale","value":"en-US"}}}`,
		"/import-reports/" + previewID + "/commit": "",
		"/concepts/import/from-tms":                `{"credentialId":"` + uuid.NewString() + `","externalId":"7"}`,
	} {
		rec := glossaryRequest(api, scope, "POST", base+path, body)
		require.Equal(t, http.StatusForbidden, rec.Code, path+rec.Body.String())
		require.Contains(t, rec.Body.String(), "glossary_proposals_disabled", path)
	}
	require.Empty(t, publisher.messages)
}
