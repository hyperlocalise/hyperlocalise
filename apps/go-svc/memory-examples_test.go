package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func postMemoryExamples(api *editorCatAPI, body, token string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	api.registerInternalMemoryExamples(mux)
	req := httptest.NewRequest(http.MethodPost, "/internal/memory/examples", strings.NewReader(body))
	if token != "" {
		req.Header.Set(serverCallTokenHeader, token)
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func TestInternalMemoryExamplesRefusesBadRequests(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie-password-at-least-32-characters")
	const job = `"organizationId":"00000000-0000-4000-8000-000000000000","projectId":"p","sourceLocale":"en-US","targetLocale":"fr-FR"`
	for name, tt := range map[string]struct {
		body, token string
		status      int
	}{
		"no token":       {`{` + job + `,"texts":[]}`, "", http.StatusUnauthorized},
		"not JSON":       {`{`, serverCallToken(), http.StatusBadRequest},
		"no project":     {`{"texts":["Open"]}`, serverCallToken(), http.StatusBadRequest},
		"too many texts": {`{` + job + `,"texts":["x"` + strings.Repeat(`,"x"`, maxMemoryExampleTexts) + `]}`, serverCallToken(), http.StatusBadRequest},
		"no database":    {`{` + job + `,"texts":["Open"]}`, serverCallToken(), http.StatusServiceUnavailable},
	} {
		t.Run(name, func(t *testing.T) {
			rec := postMemoryExamples(&editorCatAPI{}, tt.body, tt.token)
			require.Equal(t, tt.status, rec.Code, rec.Body.String())
		})
	}
}

func TestInternalMemoryExamplesAnswersPerText(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie-password-at-least-32-characters")
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	mustMemoryEntry(t, scope, memoryID, "en-US", "fr-FR", "Open the file", "Ouvrir le fichier")
	api := &editorCatAPI{Pool: scope.Pool}
	request := func(organizationID string) *httptest.ResponseRecorder {
		body, err := json.Marshal(map[string]any{
			"organizationId": organizationID, "projectId": scope.ProjectID,
			"sourceLocale": "en-US", "targetLocale": "fr-FR", "texts": []string{"Unlike", "Open the files"},
		})
		require.NoError(t, err)
		return postMemoryExamples(api, string(body), serverCallToken())
	}
	rec := request(scope.OrganizationID)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"examples":[[],[{"source":"Open the file","target":"Ouvrir le fichier"}]]}`, rec.Body.String())
	require.Equal(t, http.StatusNotFound, request("00000000-0000-4000-8000-000000000000").Code, "another workspace's project")
}
