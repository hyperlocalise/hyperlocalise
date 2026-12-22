package main

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

// delegatedAccessRequest sends a hosted MCP call as the scope's user. The WorkOS verifier always
// fails, so only the delegated token can let the request in.
func delegatedAccessRequest(t *testing.T, api *editorCatAPI, scope *testenv.Scope, method, path, body string) *httptest.ResponseRecorder {
	t.Helper()
	t.Setenv("WORKOS_COOKIE_PASSWORD", testCookiePassword)
	mux := http.NewServeMux()
	verifier := stubSessionVerifier{err: errors.New("not a WorkOS token")}
	api.register(mux, verifier)
	(&projectAPI{pool: scope.Pool, membership: api.membership}).register(mux, verifier)
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+signDelegatedUserToken(t, testCookiePassword, delegatedUserToken{
		WorkOSUserID: scope.WorkOSUserID, OrganizationSlug: scope.Slug, ExpiresAt: time.Now().Add(time.Minute).Unix(),
	}))
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func delegatedAccessQueue(t *testing.T, api *editorCatAPI, scope *testenv.Scope, locale string) *httptest.ResponseRecorder {
	t.Helper()
	return delegatedAccessRequest(t, api, scope, http.MethodGet,
		editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=a.json&targetLocale="+locale), "")
}

func TestDelegatedUserKeepsTheirRole(t *testing.T) {
	for _, tc := range []struct {
		role   string
		status int
	}{{"admin", http.StatusCreated}, {"member", http.StatusForbidden}, {"translator", http.StatusForbidden}} {
		t.Run(tc.role, func(t *testing.T) {
			api, scope := editorCatTestAPI(t, tc.role)
			rec := delegatedAccessRequest(t, api, scope, http.MethodPost, editorCatPathFor(scope, "/branches"), `{"name":"feature"}`)
			require.Equal(t, tc.status, rec.Code, rec.Body.String())
		})
	}
}

func TestDelegatedUserKeepsTheirTeamAndLocales(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	mustEditorCatKey(t, scope, fileID, "hello", "Hello")

	theirs := scope.MustTeam(t, "theirs", "Theirs", "")
	_, err := scope.Pool.Exec(t.Context(), `update projects set team_id=$2 where id=$1`, scope.ProjectID, theirs)
	require.NoError(t, err)
	rec := delegatedAccessQueue(t, api, scope, "fr")
	requireEditorCatError(t, rec, http.StatusNotFound, "project_not_found")

	_, err = scope.Pool.Exec(t.Context(), `
        insert into project_access_grants (organization_id, project_id, user_id, role, locales)
        values ($1, $2, $3, 'translator', '{fr}')`, scope.OrganizationID, scope.ProjectID, scope.UserID)
	require.NoError(t, err)
	rec = delegatedAccessQueue(t, api, scope, "fr")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	rec = delegatedAccessQueue(t, api, scope, "de")
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
}
