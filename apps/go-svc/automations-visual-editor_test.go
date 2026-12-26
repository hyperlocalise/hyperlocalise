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
