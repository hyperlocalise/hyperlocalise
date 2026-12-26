package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func releasesScope(t *testing.T, role string) *testenv.Scope {
	t.Helper()
	testenv.Require(t)
	return testenv.Seed(t, testenv.Options{Role: role, WithProject: true})
}

// releasesRequest sends a request through the registered routes, as the scope's person.
func releasesRequest(t *testing.T, scope *testenv.Scope, method, path, body string) *httptest.ResponseRecorder {
	t.Helper()
	mux := http.NewServeMux()
	(&projectAPI{pool: scope.Pool, membership: scope.Membership(scope.Role)}).register(mux, stubSessionVerifier{claims: AuthClaims{UserID: scope.WorkOSUserID}})
	r := httptest.NewRequest(method, scope.OrgPath("/projects/"+scope.ProjectID+"/ota-distributions"+path), strings.NewReader(body))
	r.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, r)
	return w
}

func TestReleasesPassRequestsOnForThePerson(t *testing.T) {
	scope := releasesScope(t, "admin")
	var got []string
	assistantWebApp(t, func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, serverCallToken(), r.Header.Get(serverCallTokenHeader))
		require.Equal(t, scope.OrganizationID, r.Header.Get(automationAssistantOrgHeader))
		require.Equal(t, scope.UserID, r.Header.Get(automationAssistantUserHeader))
		body, _ := io.ReadAll(r.Body)
		_, rest, found := strings.Cut(r.URL.RequestURI(), "/projects/"+scope.ProjectID+"/ota-distributions")
		require.True(t, found)
		got = append(got, r.Method+" "+rest+" "+string(body))
		w.WriteHeader(http.StatusConflict)
		_, _ = w.Write([]byte(`{"error":"preview_stale","message":"Review again","locales":["fr"]}`))
	})
	id := "/" + uuid.NewString()

	refused := releasesRequest(t, scope, http.MethodPost, id+"/release", `{"previewId":"p1"}`)
	require.Equal(t, http.StatusConflict, refused.Code)
	// Everything the web app says reaches Iris, also what is beside the message.
	require.JSONEq(t, `{"error":"preview_stale","message":"Review again","locales":["fr"]}`, refused.Body.String())
	releasesRequest(t, scope, http.MethodGet, "", "")
	releasesRequest(t, scope, http.MethodGet, "/activity?limit=25&category=releases", "")
	releasesRequest(t, scope, http.MethodDelete, id+"/language-mapping/zh%20TW%3F", "")
	require.Equal(t, []string{
		"POST " + id + `/release {"previewId":"p1"}`,
		"GET  ",
		"GET /activity?category=releases&limit=25 ",
		"DELETE " + id + "/language-mapping/zh%20TW%3F ",
	}, got)
	require.Equal(t, http.StatusNotFound, releasesRequest(t, scope, http.MethodGet, id+"/compare/a%2Fb", "").Code)
	require.Len(t, got, 4)
}

func TestEveryReleasesRouteReachesTheWebApp(t *testing.T) {
	scope := releasesScope(t, "admin")
	reached := 0
	assistantWebApp(t, func(w http.ResponseWriter, _ *http.Request) {
		reached++
		_, _ = w.Write([]byte(`{}`))
	})
	for _, pattern := range projectReleaseRoutes {
		method, path, _ := strings.Cut(pattern, " ")
		path = strings.NewReplacer("{", "", "}", "").Replace(path)
		require.Equal(t, http.StatusOK, releasesRequest(t, scope, method, path, "").Code, pattern)
	}
	require.Equal(t, len(projectReleaseRoutes), reached)
}

func TestReleasesRefusals(t *testing.T) {
	scope := releasesScope(t, "translator")
	reached := false
	answer := http.StatusOK
	assistantWebApp(t, func(w http.ResponseWriter, _ *http.Request) {
		reached = true
		w.WriteHeader(answer)
		_, _ = w.Write([]byte(`{"error":"unauthorized"}`))
	})
	require.Equal(t, http.StatusForbidden, releasesRequest(t, scope, http.MethodPost, "", `{}`).Code)
	require.False(t, reached)

	// The web app refusing this server must not sign the person out.
	answer = http.StatusUnauthorized
	admin := releasesScope(t, "admin")
	refused := releasesRequest(t, admin, http.MethodGet, "", "")
	require.True(t, reached)
	require.Equal(t, http.StatusBadGateway, refused.Code)
	var body struct{ Error string }
	require.NoError(t, json.Unmarshal(refused.Body.Bytes(), &body))
	require.Equal(t, "project_workflow_failed", body.Error)
}
