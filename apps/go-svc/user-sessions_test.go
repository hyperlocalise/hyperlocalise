package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

// sessionServer is WorkOS with the sessions of its people. It answers one session a page.
type sessionServer struct {
	mu       sync.Mutex
	sessions []map[string]any
	owners   map[string]string
	// down makes every request fail. refuse makes ending these sessions fail.
	down   bool
	refuse map[string]bool
}

func newSessionServer(t *testing.T) (*sessionServer, *liveMemberWorkos) {
	t.Helper()
	s := &sessionServer{owners: map[string]string{}, refuse: map[string]bool{}}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /user_management/users/{user}/sessions", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		if s.down {
			w.WriteHeader(http.StatusBadGateway)
			return
		}
		own := slices.DeleteFunc(slices.Clone(s.sessions), func(session map[string]any) bool {
			return s.owners[session["id"].(string)] != r.PathValue("user")
		})
		start := 0
		if after := r.URL.Query().Get("after"); after != "" {
			start = 1 + slices.IndexFunc(own, func(session map[string]any) bool { return session["id"] == after })
		}
		page, next := own[start:], any(nil)
		if len(page) > 1 {
			page = page[:1]
			next = page[0]["id"]
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"data": page, "list_metadata": map[string]any{"after": next}})
	})
	mux.HandleFunc("POST /user_management/sessions/revoke", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		var body map[string]string
		_ = json.NewDecoder(r.Body).Decode(&body)
		if s.down || s.refuse[body["session_id"]] {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		for _, session := range s.sessions {
			if session["id"] == body["session_id"] {
				session["status"] = "revoked"
			}
		}
		_, _ = w.Write([]byte(`{}`))
	})
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	return s, newLiveMemberWorkos("sk_test", server.URL)
}

func (s *sessionServer) signIn(owner apiKeyIdentity, userAgent string) string {
	s.mu.Lock()
	defer s.mu.Unlock()
	id := "session_" + uuid.NewString()
	s.owners[id] = owner.workosUserID
	s.sessions = append(s.sessions, map[string]any{
		"id": id, "status": "active", "user_agent": userAgent,
		"created_at": "2026-12-28T09:00:00.000Z", "expires_at": time.Now().Add(time.Hour).UTC().Format(time.RFC3339),
	})
	return id
}

func (s *sessionServer) set(id, field string, value any) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, session := range s.sessions {
		if session["id"] == id {
			session[field] = value
		}
	}
}

func (s *sessionServer) status(id string) any {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, session := range s.sessions {
		if session["id"] == id {
			return session["status"]
		}
	}
	return nil
}

type userSessionTestEnv struct {
	*apiKeyTestEnv
	server *sessionServer
	api    *userSessionAPI
}

func newUserSessionTestEnv(t *testing.T) *userSessionTestEnv {
	env := newAPIKeyTestEnv(t, "admin")
	server, client := newSessionServer(t)
	return &userSessionTestEnv{env, server, &userSessionAPI{pool: env.scope.Pool, workos: client}}
}

func (env *userSessionTestEnv) call(as apiKeyIdentity, sessionID, method, path, body string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	env.api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: as.workosUserID, SessionID: sessionID}})
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if sessionID != "" {
		req.Header.Set("Authorization", "Bearer token")
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func (env *userSessionTestEnv) list(t *testing.T, as apiKeyIdentity, sessionID string) []userSession {
	t.Helper()
	rec := env.call(as, sessionID, http.MethodGet, "/v1/me/sessions", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Sessions []userSession `json:"sessions"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.Sessions
}

// signInIris signs Iris in on a computer, and returns its session and erase key.
func (env *userSessionTestEnv) signInIris(t *testing.T, as apiKeyIdentity, name string) (string, string) {
	t.Helper()
	id := env.server.signIn(as, "Mozilla/5.0")
	key := uuid.NewString() + uuid.NewString()
	rec := env.call(as, id, http.MethodPut, "/v1/me/session-device",
		`{"name":"`+name+`","platform":"darwin","eraseKey":"`+key+`"}`)
	require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())
	return id, key
}

// mustErase says whether Iris is told to erase, and that it is told whose changes.
func (env *userSessionTestEnv) mustErase(t *testing.T, owner apiKeyIdentity, key string) bool {
	t.Helper()
	rec := env.call(apiKeyIdentity{}, "", http.MethodPost, "/v1/ended-sessions/erase-choice", `{"eraseKey":"`+key+`"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		EraseUserID *string `json:"eraseUserId"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	if body.EraseUserID != nil {
		require.Equal(t, owner.userID, *body.EraseUserID)
	}
	return body.EraseUserID != nil
}

func TestUserSessionsList(t *testing.T) {
	env := newUserSessionTestEnv(t)
	member := env.addMember(t, "member")
	iris, _ := env.signInIris(t, member, "Studio Mac")
	browser := env.server.signIn(member, "Firefox")
	env.server.set(env.server.signIn(member, "Ended"), "status", "revoked")
	env.server.set(env.server.signIn(member, "Ran out"), "expires_at", "2026-12-01T00:00:00.000Z")
	env.server.signIn(env.owner, "Someone else's")

	sessions := env.list(t, member, browser)
	require.Len(t, sessions, 2)
	require.Equal(t, browser, sessions[0].ID)
	require.True(t, sessions[0].IsCurrent)
	require.Equal(t, "Firefox", *sessions[0].UserAgent)
	require.Nil(t, sessions[0].Device)
	require.Equal(t, iris, sessions[1].ID)
	require.False(t, sessions[1].IsCurrent)
	require.Equal(t, userSessionDevice{Name: "Studio Mac", Platform: "darwin"}, *sessions[1].Device)
	require.Equal(t, "2026-12-28T09:00:00.000Z", sessions[1].SignedInAt)
}

func TestUserSessionsSignOutOne(t *testing.T) {
	env := newUserSessionTestEnv(t)
	member := env.addMember(t, "member")
	current := env.server.signIn(member, "Chrome")
	kept, keptKey := env.signInIris(t, member, "Kept")
	erased, erasedKey := env.signInIris(t, member, "Erased")
	plain, plainKey := env.signInIris(t, member, "Plain")
	signOut := func(as apiKeyIdentity, from, id, body string) int {
		return env.call(as, from, http.MethodPost, "/v1/me/sessions/"+id+"/sign-out", body).Code
	}

	require.Equal(t, http.StatusNotFound, signOut(env.owner, env.server.signIn(env.owner, "Chrome"), kept, `{}`))
	require.Equal(t, http.StatusConflict, signOut(member, current, current, `{}`))

	require.Equal(t, http.StatusNoContent, signOut(member, current, erased, `{"eraseUnsent":true}`))
	require.Equal(t, http.StatusNoContent, signOut(member, current, plain, `{"eraseUnsent":false}`))
	require.Equal(t, "revoked", env.server.status(erased))
	require.Equal(t, "revoked", env.server.status(plain))
	require.Equal(t, "active", env.server.status(kept))
	require.Equal(t, "active", env.server.status(current))
	require.True(t, env.mustErase(t, member, erasedKey))
	require.False(t, env.mustErase(t, member, plainKey))
	require.False(t, env.mustErase(t, member, keptKey))
	require.False(t, env.mustErase(t, member, strings.Repeat("x", minEraseKeyBytes)))
}

func TestUserSessionsSignOutOthers(t *testing.T) {
	env := newUserSessionTestEnv(t)
	member := env.addMember(t, "member")
	current := env.server.signIn(member, "Chrome")
	iris, key := env.signInIris(t, member, "Studio Mac")
	browser := env.server.signIn(member, "Firefox")
	foreign := env.server.signIn(env.owner, "Chrome")
	agent := env.seedAgent(t, member, seededAgent{name: new("Claude Code")})
	foreignAgent := env.seedAgent(t, env.owner, seededAgent{name: new("Claude Code")})

	rec := env.call(member, current, http.MethodPost, "/v1/me/sessions/sign-out-others", `{"eraseUnsent":true}`)
	require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())
	require.Equal(t, "revoked", env.server.status(iris))
	require.Equal(t, "revoked", env.server.status(browser))
	require.Equal(t, "active", env.server.status(current))
	require.Equal(t, "active", env.server.status(foreign))
	require.True(t, env.mustErase(t, member, key))
	require.NotNil(t, env.agentRevokedAt(t, agent))
	require.Nil(t, env.agentRevokedAt(t, foreignAgent))
}

// A failed sign-out must say so, and a later ordinary expiry must not erase anything.
func TestUserSessionsWorkosFails(t *testing.T) {
	env := newUserSessionTestEnv(t)
	member := env.addMember(t, "member")
	current := env.server.signIn(member, "Chrome")
	stuck, stuckKey := env.signInIris(t, member, "Stuck")
	other, otherKey := env.signInIris(t, member, "Other")
	env.server.refuse[stuck] = true

	one := env.call(member, current, http.MethodPost, "/v1/me/sessions/"+stuck+"/sign-out", `{"eraseUnsent":true}`)
	require.Equal(t, http.StatusBadGateway, one.Code)
	require.Contains(t, one.Body.String(), "sign_in_service_unavailable")
	require.False(t, env.mustErase(t, member, stuckKey))

	all := env.call(member, current, http.MethodPost, "/v1/me/sessions/sign-out-others", `{"eraseUnsent":true}`)
	require.Equal(t, http.StatusBadGateway, all.Code)
	require.Equal(t, "revoked", env.server.status(other))
	require.True(t, env.mustErase(t, member, otherKey))
	require.False(t, env.mustErase(t, member, stuckKey))

	env.server.mu.Lock()
	env.server.down = true
	env.server.mu.Unlock()
	require.Equal(t, http.StatusBadGateway, env.call(member, current, http.MethodGet, "/v1/me/sessions", "").Code)
}

func TestUserSessionDeviceRefusesBadInput(t *testing.T) {
	env := newUserSessionTestEnv(t)
	member := env.addMember(t, "member")
	key := strings.Repeat("k", minEraseKeyBytes)
	for _, body := range []string{
		`not json`,
		`{"name":" ","platform":"darwin","eraseKey":"` + key + `"}`,
		`{"name":"` + strings.Repeat("n", maxSessionDeviceNameRunes+1) + `","platform":"darwin","eraseKey":"` + key + `"}`,
		`{"name":"Mac","platform":"","eraseKey":"` + key + `"}`,
		`{"name":"Mac","platform":"darwin","eraseKey":"short"}`,
	} {
		rec := env.call(member, "session_1", http.MethodPut, "/v1/me/session-device", body)
		require.Equal(t, http.StatusBadRequest, rec.Code, body)
	}
	rec := env.call(apiKeyIdentity{}, "", http.MethodPost, "/v1/ended-sessions/erase-choice", `{"eraseKey":"short"}`)
	require.Equal(t, http.StatusBadRequest, rec.Code)
}
