package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

// mustFigmaConnection seeds a connection whose API key the scope's user created.
func mustFigmaConnection(t *testing.T, scope *testenv.Scope) (connectionID, token string) {
	t.Helper()
	token, hash, err := newFigmaConnectionToken()
	require.NoError(t, err)
	keyID := uuid.NewString()
	_, err = scope.Pool.Exec(t.Context(), `
        insert into organization_api_keys (id, organization_id, created_by_user_id, name, key_hash, key_prefix, permissions)
        values ($1, $2, $3, 'Figma', $4, 'hl_figma', $5)`,
		keyID, scope.OrganizationID, scope.UserID, uuid.NewString(), figmaAPIKeyPermissions)
	require.NoError(t, err)
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        insert into figma_connections (organization_id, api_key_id, display_name, connection_token_hash, connection_token_prefix)
        values ($1, $2, 'Figma', $3, 'hl_figma_abc') returning id::text`,
		scope.OrganizationID, keyID, hash).Scan(&connectionID))
	// Keys restrict the workspace's deletion through the connection.
	t.Cleanup(func() {
		_, _ = scope.Pool.Exec(context.Background(), `delete from figma_connections where id = $1`, connectionID)
	})
	return connectionID, token
}

// figmaTestTokenServer stands in for the web app's access token check.
func figmaTestTokenServer(t *testing.T, valid, connectionID, userID string) *int {
	t.Helper()
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.Header().Set("Content-Type", "application/json")
		if r.URL.Path != figmaAccessTokenCheckPath || r.Header.Get(serverCallTokenHeader) != serverCallToken() {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		var body struct {
			AccessToken string `json:"accessToken"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		if body.AccessToken != valid {
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte(`{"error":"figma_access_token_invalid"}`))
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"figmaAccessToken": map[string]string{"connectionId": connectionID, "userId": userID}})
	}))
	t.Cleanup(server.Close)
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie-password")
	t.Setenv("HYPERLOCALISE_WEB_INTERNAL_URL", server.URL)
	return &calls
}

func figmaTestRequest(api *editorCatAPI, projectID, query string, headers map[string]string, body string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	api.registerFigmaPlugin(mux)
	req := httptest.NewRequest(http.MethodPost, "/v1/figma/projects/"+projectID+"/visual-context/previews"+query, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/zip")
	req.Header.Set("Origin", "null")
	for name, value := range headers {
		req.Header.Set(name, value)
	}
	rec := httptest.NewRecorder()
	corsMiddleware(mux).ServeHTTP(rec, req)
	return rec
}

func requireFigmaTestError(t *testing.T, rec *httptest.ResponseRecorder, status int, code string) {
	t.Helper()
	require.Equal(t, status, rec.Code, rec.Body.String())
	var body struct {
		Error string `json:"error"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, code, body.Error)
	// The plugin can only read an error that carries CORS headers.
	require.Equal(t, "*", rec.Header().Get("Access-Control-Allow-Origin"))
}

func TestFigmaPluginCredentials(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.objects = visualContextObjectRegistry(t)
	connectionID, token := mustFigmaConnection(t, scope)
	const accessToken = figmaAccessTokenPrefix + "valid"
	calls := figmaTestTokenServer(t, accessToken, connectionID, scope.UserID)
	send := func(headers map[string]string) *httptest.ResponseRecorder {
		return figmaTestRequest(api, scope.ProjectID, "", headers, "not a zip")
	}
	byConnection := map[string]string{figmaConnectionTokenHeader: token}
	byAccess := map[string]string{figmaAccessTokenHeader: accessToken}
	// Both credentials get past the checks, to the bundle itself.
	accepted := func(t *testing.T, headers map[string]string) {
		t.Helper()
		requireFigmaTestError(t, send(headers), http.StatusUnprocessableEntity, "visual_context_bundle_invalid")
	}

	t.Run("connection token", func(t *testing.T) {
		accepted(t, byConnection)
		var used bool
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select last_used_at is not null from figma_connections where id=$1`, connectionID).Scan(&used))
		require.True(t, used)
		require.Zero(t, *calls)
	})
	t.Run("access token", func(t *testing.T) {
		accepted(t, byAccess)
		require.Equal(t, 1, *calls)
	})
	t.Run("access token acts for the person who signed in", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/", nil)
		req.Header.Set(figmaAccessTokenHeader, accessToken)
		_, err := scope.Pool.Exec(t.Context(), `update organization_api_keys set created_by_user_id=null where organization_id=$1`, scope.OrganizationID)
		require.NoError(t, err)
		t.Cleanup(func() {
			_, _ = scope.Pool.Exec(context.Background(), `update organization_api_keys set created_by_user_id=$2 where organization_id=$1`, scope.OrganizationID, scope.UserID)
		})
		actor, err := api.figmaPluginActor(req)
		require.NoError(t, err)
		require.Equal(t, scope.UserID, actor.userID)
		requireFigmaTestError(t, send(byConnection), http.StatusForbidden, "organization_access_denied")
	})
	t.Run("no credentials", func(t *testing.T) {
		requireFigmaTestError(t, send(nil), http.StatusUnauthorized, "figma_connection_token_required")
	})
	t.Run("session credentials are not plugin credentials", func(t *testing.T) {
		requireFigmaTestError(t, send(map[string]string{"Authorization": "Bearer session"}), http.StatusUnauthorized, "figma_connection_token_required")
	})
	t.Run("bad tokens", func(t *testing.T) {
		requireFigmaTestError(t, send(map[string]string{figmaConnectionTokenHeader: "hl_figma_wrong"}), http.StatusUnauthorized, "figma_connection_not_found")
		requireFigmaTestError(t, send(map[string]string{figmaAccessTokenHeader: figmaAccessTokenPrefix + "expired"}), http.StatusUnauthorized, "figma_access_token_invalid")
		before := *calls
		requireFigmaTestError(t, send(map[string]string{figmaAccessTokenHeader: "junk", figmaConnectionTokenHeader: token}), http.StatusUnauthorized, "figma_access_token_invalid")
		require.Equal(t, before, *calls, "junk must not reach the web app")
	})
	t.Run("web app unavailable is not an invalid token", func(t *testing.T) {
		old := httptest.NewServer(http.NotFoundHandler())
		defer old.Close()
		for _, base := range []string{"", old.URL, "http://127.0.0.1:9"} {
			t.Setenv("HYPERLOCALISE_WEB_INTERNAL_URL", base)
			t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "")
			requireFigmaTestError(t, send(byAccess), http.StatusServiceUnavailable, "figma_auth_unavailable")
		}
	})
	t.Run("disabled connection", func(t *testing.T) {
		set := func(enabled bool) {
			_, err := scope.Pool.Exec(context.Background(), `update figma_connections set enabled=$2 where id=$1`, connectionID, enabled)
			require.NoError(t, err)
		}
		set(false)
		defer set(true)
		requireFigmaTestError(t, send(byConnection), http.StatusForbidden, "figma_connection_disabled")
		requireFigmaTestError(t, send(byAccess), http.StatusForbidden, "figma_connection_disabled")
	})
	t.Run("unusable API key", func(t *testing.T) {
		exec := func(sql string, args ...any) {
			_, err := scope.Pool.Exec(context.Background(), sql, append([]any{scope.OrganizationID}, args...)...)
			require.NoError(t, err)
		}
		exec(`update organization_api_keys set permissions=$2 where organization_id=$1`, []string{"files:read"})
		requireFigmaTestError(t, send(byConnection), http.StatusForbidden, "figma_api_key_missing_permissions")
		exec(`update organization_api_keys set permissions=$2, revoked_at=now() where organization_id=$1`, figmaAPIKeyPermissions)
		requireFigmaTestError(t, send(byConnection), http.StatusUnauthorized, "figma_api_key_not_found")
		exec(`update organization_api_keys set revoked_at=null where organization_id=$1`)
	})
	t.Run("member who left", func(t *testing.T) {
		_, err := scope.Pool.Exec(t.Context(), `delete from organization_memberships where organization_id=$1 and user_id=$2`, scope.OrganizationID, scope.UserID)
		require.NoError(t, err)
		requireFigmaTestError(t, send(byConnection), http.StatusForbidden, "organization_access_denied")
		requireFigmaTestError(t, send(byAccess), http.StatusForbidden, "organization_access_denied")
	})
}

func TestFigmaPluginCORS(t *testing.T) {
	reached := false
	handler := corsMiddleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		reached = true
		w.WriteHeader(http.StatusTeapot)
	}))
	preflight := func(path, origin string) *httptest.ResponseRecorder {
		reached = false
		req := httptest.NewRequest(http.MethodOptions, "https://api.hyperlocalise.com"+path, nil)
		req.Header.Set("Origin", origin)
		req.Header.Set("Access-Control-Request-Method", http.MethodPost)
		req.Header.Set("Access-Control-Request-Headers", "content-type,x-hyperlocalise-access-token")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		return rec
	}
	const path = "/v1/figma/projects/p1/visual-context/previews"

	opaque := preflight(path, "null")
	require.Equal(t, http.StatusNoContent, opaque.Code)
	require.False(t, reached)
	require.Equal(t, "*", opaque.Header().Get("Access-Control-Allow-Origin"))
	require.Equal(t, "POST, OPTIONS", opaque.Header().Get("Access-Control-Allow-Methods"))
	require.Contains(t, opaque.Header().Get("Access-Control-Allow-Headers"), figmaAccessTokenHeader)
	require.Contains(t, opaque.Header().Get("Access-Control-Allow-Headers"), figmaConnectionTokenHeader)
	require.NotContains(t, opaque.Header().Get("Access-Control-Allow-Headers"), "Authorization")
	require.Empty(t, opaque.Header().Get("Access-Control-Allow-Credentials"))

	require.Equal(t, "https://www.figma.com", preflight(path, "https://www.figma.com").Header().Get("Access-Control-Allow-Origin"))

	// Only the plugin's origins, and only on the plugin's routes.
	require.Empty(t, preflight(path, "https://evil.example").Header().Get("Access-Control-Allow-Origin"))
	require.True(t, reached)
	for _, other := range []string{"/v1/orgs/acme/projects", "/v1/figmas", "/internal/figma/visual-context/sync"} {
		require.Empty(t, preflight(other, "null").Header().Get("Access-Control-Allow-Origin"), other)
		require.Empty(t, preflight(other, "https://www.figma.com").Header().Get("Access-Control-Allow-Origin"), other)
	}
}
