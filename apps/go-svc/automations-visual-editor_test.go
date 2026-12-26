package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestWorkflowEditorRoutesAskTheWebApp(t *testing.T) {
	testenv.Require(t)
	f := newAutomationFixture(t, "admin")
	groupID := uuid.NewString()
	cases := []struct {
		method, path, body, action, answer string
		webStatus, status                  int
		payload                            map[string]any
	}{
		{http.MethodGet, "/visual-workflows/credentials", "", "visual_workflow_credentials", `{"credentials":[]}`, 200, 200, nil},
		{
			http.MethodPost, "/visual-workflows/credentials", `{"name":"API","value":"secret"}`, "visual_workflow_credential_create", `{"credential":{"id":"1","name":"API"}}`, 201, 201,
			map[string]any{"body": map[string]any{"name": "API", "value": "secret"}},
		},
		{http.MethodGet, "/visual-workflow-batches?projectId=p1", "", "visual_workflow_batches", `{"batches":[]}`, 200, 200, map[string]any{"projectId": "p1"}},
		{
			http.MethodGet, "/visual-workflow-batches/sync%2F1/trigger-data?projectId=p1&workflowId=w1", "", "visual_workflow_batch_trigger_data", `{"triggerData":{}}`, 200, 200,
			map[string]any{"projectId": "p1", "batchId": "sync/1", "workflowId": "w1"},
		},
		{
			http.MethodPost, "/visual-workflow-scope/preview", `{"projectId":"p1"}`, "visual_workflow_scope_preview", `{"preview":{}}`, 200, 200,
			map[string]any{"body": map[string]any{"projectId": "p1"}},
		},
		{http.MethodGet, "/language-groups", "", "language_groups", `{"languageGroups":[]}`, 200, 200, nil},
		{
			http.MethodPost, "/language-groups", `{"name":"CJK"}`, "language_group_create", `{"languageGroup":{}}`, 201, 201,
			map[string]any{"body": map[string]any{"name": "CJK"}},
		},
		{
			http.MethodPatch, "/language-groups/" + groupID, `{"name":"CJK"}`, "language_group_update", `{"languageGroup":{}}`, 200, 200,
			map[string]any{"groupId": groupID, "body": map[string]any{"name": "CJK"}},
		},
		{http.MethodDelete, "/language-groups/" + groupID, "", "language_group_delete", `{"deleted":true}`, 200, 204, map[string]any{"groupId": groupID}},
	}
	for _, tc := range cases {
		t.Run(tc.action, func(t *testing.T) {
			web := newAutomationWebApp(t, map[string]automationWebAnswer{
				tc.action: {tc.webStatus, `{"result":` + tc.answer + `}`},
			})
			got := f.request(tc.method, f.scope.OrgPath(tc.path), tc.body)
			require.Equal(t, tc.status, got.Code, got.Body.String())
			if tc.status != http.StatusNoContent {
				require.JSONEq(t, tc.answer, got.Body.String())
			}
			require.Equal(t, []string{tc.action}, web.actions())
			want := map[string]any{
				"organizationId": f.scope.OrganizationID, "userId": f.scope.UserID,
				"workosUserId": web.calls[0]["payload"].(map[string]any)["workosUserId"],
			}
			for key, value := range tc.payload {
				want[key] = value
			}
			require.Equal(t, want, web.calls[0]["payload"])
		})
	}
}

func TestWorkflowEditorRoutesPassOnRefusals(t *testing.T) {
	testenv.Require(t)
	f := newAutomationFixture(t, "admin")
	newAutomationWebApp(t, map[string]automationWebAnswer{
		"language_group_create": {409, `{"error":"language_group_name_taken","message":"A language group with this name already exists."}`},
		"language_group_delete": {404, `{"error":"language_group_not_found","message":"Language group not found"}`},
	})
	taken := f.request(http.MethodPost, f.scope.OrgPath("/language-groups"), `{"name":"CJK","locales":["ja"]}`)
	require.Equal(t, http.StatusConflict, taken.Code, taken.Body.String())
	require.Contains(t, taken.Body.String(), "language_group_name_taken")
	missing := f.request(http.MethodDelete, f.scope.OrgPath("/language-groups/"+uuid.NewString()), "")
	require.Equal(t, http.StatusNotFound, missing.Code, missing.Body.String())
}

func TestWorkflowEditorRoutesRefuseATranslator(t *testing.T) {
	testenv.Require(t)
	f := newAutomationFixture(t, "translator")
	web := newAutomationWebApp(t, nil)
	for _, path := range []string{"/visual-workflows/credentials", "/language-groups", "/visual-workflow-batches?projectId=p1"} {
		got := f.request(http.MethodGet, f.scope.OrgPath(path), "")
		require.Equal(t, http.StatusForbidden, got.Code, got.Body.String())
	}
	require.Empty(t, web.calls)
}

func TestCancelAndRetryVisualWorkflowRun(t *testing.T) {
	testenv.Require(t)
	f := newAutomationFixture(t, "admin")
	path := f.scope.OrgPath("/visual-workflows")
	create := f.request(http.MethodPost, path, `{"name":"Stop me"}`)
	require.Equal(t, http.StatusCreated, create.Code, create.Body.String())
	var created struct {
		VisualWorkflow visualWorkflowRecord `json:"visualWorkflow"`
	}
	require.NoError(t, json.Unmarshal(create.Body.Bytes(), &created))
	runID := uuid.NewString()
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into visual_workflow_runs (id, organization_id, visual_workflow_id, trigger_source, mode, status)
        values ($1, $2, $3, 'manual', 'live', 'failed')`,
		runID, f.scope.OrganizationID, created.VisualWorkflow.ID)
	require.NoError(t, err)
	web := newAutomationWebApp(t, map[string]automationWebAnswer{
		"visual_workflow_run_cancel": {202, `{"result":{"run":{}}}`},
		"visual_workflow_run_retry":  {202, `{"result":{"run":{}}}`},
	})

	runs := path + "/" + created.VisualWorkflow.ID + "/runs/"
	for _, step := range []struct{ name, body string }{{"cancel", ""}, {"retry", `{"acknowledgePossibleDuplication":true}`}} {
		got := f.request(http.MethodPost, runs+runID+"/"+step.name, step.body)
		require.Equal(t, http.StatusAccepted, got.Code, got.Body.String())
		var answer struct {
			Run visualWorkflowRunRecord `json:"run"`
		}
		require.NoError(t, json.Unmarshal(got.Body.Bytes(), &answer))
		require.Equal(t, runID, answer.Run.ID)
	}
	retry := web.calls[1]["payload"].(map[string]any)
	require.Equal(t, runID, retry["runId"])
	require.Equal(t, map[string]any{"acknowledgePossibleDuplication": true}, retry["body"])

	missing := f.request(http.MethodPost, runs+uuid.NewString()+"/cancel", "")
	require.Equal(t, http.StatusNotFound, missing.Code, missing.Body.String())
	require.Len(t, web.calls, 2, "a run that isn't there is not passed on")
}

func TestVisualWorkflowTestSetup(t *testing.T) {
	testenv.Require(t)
	f := newAutomationFixture(t, "admin")
	path := f.scope.OrgPath("/visual-workflows")
	create := f.request(http.MethodPost, path, `{"name":"Test me"}`)
	require.Equal(t, http.StatusCreated, create.Code, create.Body.String())
	var created struct {
		VisualWorkflow visualWorkflowRecord `json:"visualWorkflow"`
	}
	require.NoError(t, json.Unmarshal(create.Body.Bytes(), &created))
	path += "/" + created.VisualWorkflow.ID
	stored := func() (setup *string, revision int) {
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
			`select encrypted_test_setup::text, revision from visual_workflows where id=$1`, created.VisualWorkflow.ID).Scan(&setup, &revision))
		return setup, revision
	}
	const definition = `{"schemaVersion":3,"name":"Test me","nodes":[{"id":"trigger","type":"trigger.manual","config":{"kind":"trigger.manual"}}],"edges":[],"editor":{"positions":{}}}`
	const setup = `{"data":{"trigger":{"id":12345678901234567}},"realNodeIds":[],"failures":{}}`

	web := newAutomationWebApp(t, map[string]automationWebAnswer{
		"visual_workflow_test_setup_encrypt": {200, `{"result":{"encryptedTestSetup":{"ciphertext":"abc"}}}`},
		"visual_workflow_test_setup":         {200, `{"result":{"testSetup":{"data":{}}}}`},
	})
	saved := f.request(http.MethodPatch, path, `{"expectedRevision":1,"definition":`+definition+`,"testSetup":`+setup+`}`)
	require.Equal(t, http.StatusOK, saved.Code, saved.Body.String())
	require.NotContains(t, saved.Body.String(), "abc")
	require.Equal(t, []string{"visual_workflow_test_setup_encrypt"}, web.actions())
	payload := web.calls[0]["payload"].(map[string]any)
	require.Equal(t, []any{"trigger"}, payload["nodeIds"])
	require.Contains(t, payload["testSetup"].(map[string]any)["data"], "trigger")
	got, revision := stored()
	require.JSONEq(t, `{"ciphertext":"abc"}`, *got)
	require.Equal(t, 2, revision)

	// A save without a test setup keeps the stored one, and asks the web app for nothing.
	renamed := f.request(http.MethodPatch, path, `{"expectedRevision":2,"name":"Renamed"}`)
	require.Equal(t, http.StatusOK, renamed.Code, renamed.Body.String())
	require.Len(t, web.calls, 1)
	got, _ = stored()
	require.JSONEq(t, `{"ciphertext":"abc"}`, *got)

	// A stale save stops before the web app is asked.
	stale := f.request(http.MethodPatch, path, `{"expectedRevision":1,"testSetup":`+setup+`}`)
	require.Equal(t, http.StatusConflict, stale.Code, stale.Body.String())
	require.Len(t, web.calls, 1)

	read := f.request(http.MethodGet, path+"/test-setup", "")
	require.Equal(t, http.StatusOK, read.Code, read.Body.String())
	require.JSONEq(t, `{"testSetup":{"data":{}}}`, read.Body.String())
	require.Equal(t, created.VisualWorkflow.ID, web.calls[1]["payload"].(map[string]any)["visualWorkflowId"])
	missing := f.request(http.MethodGet, f.scope.OrgPath("/visual-workflows/"+uuid.NewString()+"/test-setup"), "")
	require.Equal(t, http.StatusNotFound, missing.Code, missing.Body.String())
	require.Len(t, web.calls, 2)

	// What the web app refuses changes nothing.
	newAutomationWebApp(t, map[string]automationWebAnswer{
		"visual_workflow_test_setup_encrypt": {400, `{"error":"invalid_test_setup","message":"Test data is too large to save."}`},
	})
	refused := f.request(http.MethodPatch, path, `{"expectedRevision":3,"name":"Not saved","testSetup":`+setup+`}`)
	require.Equal(t, http.StatusBadRequest, refused.Code, refused.Body.String())
	require.Contains(t, refused.Body.String(), "Test data is too large to save.")
	_, revision = stored()
	require.Equal(t, 3, revision)
}
