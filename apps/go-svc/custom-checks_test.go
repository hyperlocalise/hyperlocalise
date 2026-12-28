package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/stretchr/testify/require"
)

const noCheapRule = `{"id":"cheap","name":"No cheap","kind":"forbidden","pattern":"pas cher","locales":["fr"]}`

func TestRunCustomChecksAnswersPerSegment(t *testing.T) {
	h := &handler{}
	run := func(body string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		h.runCustomChecks(rec, httptest.NewRequest(http.MethodPost, "/internal/qa/custom-checks", strings.NewReader(body)))
		return rec
	}

	rec := run(`{"checks":[` + noCheapRule + `],"segments":[
		{"sourceText":"Cheap","targetText":"Abordable","targetLocale":"fr"},
		{"sourceText":"Cheap","targetText":"Pas cher","targetLocale":"fr"},
		{"sourceText":"Cheap","targetText":"Pas cher","targetLocale":"de"}]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var answer struct {
		Results [][]segmentvalidate.Check `json:"results"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &answer))
	require.Len(t, answer.Results, 3)
	require.Empty(t, answer.Results[0])
	require.NotNil(t, answer.Results[0], "a segment with no findings answers an empty list, not null")
	require.Len(t, answer.Results[1], 1)
	require.Equal(t, "qa-custom-check:cheap", answer.Results[1][0].ID)
	require.Empty(t, answer.Results[2])

	require.Equal(t, http.StatusBadRequest, run(`{`).Code)
	require.Equal(t, http.StatusBadRequest,
		run(`{"checks":[],"segments":[`+strings.TrimSuffix(strings.Repeat(`{},`, maxCustomChecksSegments+1), ",")+`]}`).Code)
}

func TestPatchProjectQaSettingsKeepsCustomChecks(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	path := scope.OrgPath("/projects/" + scope.ProjectID + "/qa-reports/settings")
	patch := func(mutate func(map[string]any)) int {
		checks := map[string]any{}
		for check := range qaPolicyCheckTypes {
			checks[check] = map[string]any{"enabled": true, "severity": "warning"}
		}
		mutate(checks)
		body, err := json.Marshal(map[string]any{"checks": checks})
		require.NoError(t, err)
		return qaReportRequest(api, scope, http.MethodPatch, path, string(body)).Code
	}
	stored := func() qaCheckSetting {
		var policy []byte
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select qa_check_policy from projects where id=$1`, scope.ProjectID).Scan(&policy))
		return qaChecksFromPolicy(policy)["custom_check"]
	}
	custom := func(rules string) func(map[string]any) {
		return func(checks map[string]any) {
			checks["custom_check"] = json.RawMessage(fmt.Sprintf(`{"enabled":true,"severity":"error","rules":%s}`, rules))
		}
	}

	require.Equal(t, http.StatusOK, patch(custom(`[`+noCheapRule+`]`)))
	require.Len(t, stored().Rules, 1)
	require.Equal(t, "error", stored().Severity)

	// Apps from before custom checks leave the check, or only its rules, out.
	require.Equal(t, http.StatusOK, patch(func(checks map[string]any) { delete(checks, "custom_check") }))
	require.Len(t, stored().Rules, 1)
	require.Equal(t, "error", stored().Severity)
	require.Equal(t, http.StatusOK, patch(func(map[string]any) {}))
	require.Len(t, stored().Rules, 1)
	require.Equal(t, "warning", stored().Severity)

	require.Equal(t, http.StatusBadRequest, patch(custom(`[{"id":"a","name":"Broken","kind":"forbidden","pattern":"(","regex":true}]`)))
	require.Len(t, stored().Rules, 1)

	require.Equal(t, http.StatusOK, patch(custom(`[]`)))
	require.Empty(t, stored().Rules)
}

func TestPatchProjectQaSettingsKeepsAISpelling(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	path := scope.OrgPath("/projects/" + scope.ProjectID + "/qa-reports/settings")
	patch := func(check, ai string) int {
		checks := map[string]any{}
		for name := range qaPolicyCheckTypes {
			checks[name] = map[string]any{"enabled": true, "severity": "warning"}
		}
		if ai != "" {
			checks[check] = json.RawMessage(fmt.Sprintf(`{"enabled":true,"severity":"warning","ai":%s}`, ai))
		}
		body, err := json.Marshal(map[string]any{"checks": checks})
		require.NoError(t, err)
		return qaReportRequest(api, scope, http.MethodPatch, path, string(body)).Code
	}
	stored := func() *bool {
		var policy []byte
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select qa_check_policy from projects where id=$1`, scope.ProjectID).Scan(&policy))
		return qaChecksFromPolicy(policy)["spelling"].AI
	}

	require.Equal(t, http.StatusOK, patch("spelling", ""))
	require.Nil(t, stored())
	require.Equal(t, http.StatusOK, patch("spelling", "true"))
	require.True(t, *stored())
	// Apps from before the choice existed leave it out.
	require.Equal(t, http.StatusOK, patch("spelling", ""))
	require.True(t, *stored())
	require.Equal(t, http.StatusOK, patch("spelling", "false"))
	require.False(t, *stored())
	require.Equal(t, http.StatusBadRequest, patch("format", "true"), "only spelling has the choice")
}
