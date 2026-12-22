package main

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func signDelegatedUserToken(t *testing.T, secret string, token delegatedUserToken) string {
	t.Helper()
	payload, err := json.Marshal(token)
	require.NoError(t, err)
	encoded := base64.RawURLEncoding.EncodeToString(payload)
	return delegatedUserTokenPrefix + encoded + "." +
		base64.RawURLEncoding.EncodeToString(delegatedUserTokenSignature(secret, encoded))
}

// delegatedUserRequest sends the token through the real middleware and route pattern. The WorkOS
// verifier always fails, so a request that gets through was let in by the delegated token.
func delegatedUserRequest(token, path string) (*httptest.ResponseRecorder, AuthClaims) {
	var claims AuthClaims
	handler := authMiddleware(stubSessionVerifier{err: errors.New("not a WorkOS token")})(
		http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims, _ = r.Context().Value(authContextKey{}).(AuthClaims)
			w.WriteHeader(http.StatusNoContent)
		}))
	mux := http.NewServeMux()
	mux.Handle("GET /v1/orgs/{organizationSlug}/projects", handler)
	mux.Handle("GET /v1/me", handler)
	req := httptest.NewRequest(http.MethodGet, path, nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec, claims
}

func TestDelegatedUserTokenActsAsItsUserInItsWorkspace(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", testCookiePassword)
	token := signDelegatedUserToken(t, testCookiePassword, delegatedUserToken{
		WorkOSUserID: "user_mcp", OrganizationSlug: "acme", ExpiresAt: time.Now().Add(time.Minute).Unix(),
	})

	rec, claims := delegatedUserRequest(token, "/v1/orgs/acme/projects")

	require.Equal(t, http.StatusNoContent, rec.Code)
	require.Equal(t, "user_mcp", claims.UserID)
}

// The web app's go-svc-delegated-user-token.test.ts expects the same token from the same input.
func TestDelegatedUserTokenMatchesTheWebApp(t *testing.T) {
	require.Equal(t,
		"hlu1.eyJzdWIiOiJ1c2VyX21jcCIsIm9yZyI6ImFjbWUiLCJleHAiOjE4MDAwMDAwMDB9.Imwhuu1R8ZjgpzPArU3YbJJv-ZlOnhXVEMzlBW43A5w",
		signDelegatedUserToken(t, testCookiePassword, delegatedUserToken{
			WorkOSUserID: "user_mcp", OrganizationSlug: "acme", ExpiresAt: 1800000000,
		}))
}

func TestDelegatedUserTokenRefusals(t *testing.T) {
	valid := delegatedUserToken{
		WorkOSUserID: "user_mcp", OrganizationSlug: "acme", ExpiresAt: time.Now().Add(time.Minute).Unix(),
	}
	with := func(change func(*delegatedUserToken)) delegatedUserToken {
		token := valid
		change(&token)
		return token
	}
	const projects = "/v1/orgs/acme/projects"
	tests := map[string]struct{ token, path string }{
		"another workspace": {signDelegatedUserToken(t, testCookiePassword, valid), "/v1/orgs/other/projects"},
		"a route without a workspace": {
			signDelegatedUserToken(t, testCookiePassword, valid), "/v1/me",
		},
		"another secret": {signDelegatedUserToken(t, "another-secret", valid), projects},
		"expired": {signDelegatedUserToken(t, testCookiePassword, with(func(token *delegatedUserToken) {
			token.ExpiresAt = time.Now().Add(-time.Second).Unix()
		})), projects},
		"lives too long": {signDelegatedUserToken(t, testCookiePassword, with(func(token *delegatedUserToken) {
			token.ExpiresAt = time.Now().Add(time.Hour).Unix()
		})), projects},
		"not a WorkOS user": {signDelegatedUserToken(t, testCookiePassword, with(func(token *delegatedUserToken) {
			token.WorkOSUserID = "invited_user_1"
		})), projects},
		"no workspace, on a route without one": {signDelegatedUserToken(t, testCookiePassword, with(func(token *delegatedUserToken) {
			token.OrganizationSlug = ""
		})), "/v1/me"},
		"changed after signing": {
			signDelegatedUserToken(t, testCookiePassword, valid)[:len(delegatedUserTokenPrefix)] + "e30" +
				signDelegatedUserToken(t, testCookiePassword, valid)[len(delegatedUserTokenPrefix)+3:], projects,
		},
		"no signature": {"hlu1.e30", projects},
	}
	for name, test := range tests {
		t.Run(name, func(t *testing.T) {
			t.Setenv("WORKOS_COOKIE_PASSWORD", testCookiePassword)
			rec, _ := delegatedUserRequest(test.token, test.path)
			require.Equal(t, http.StatusUnauthorized, rec.Code)
		})
	}

	t.Run("no secret configured", func(t *testing.T) {
		t.Setenv("WORKOS_COOKIE_PASSWORD", "")
		rec, _ := delegatedUserRequest(signDelegatedUserToken(t, "", valid), projects)
		require.Equal(t, http.StatusUnauthorized, rec.Code)
	})
}
