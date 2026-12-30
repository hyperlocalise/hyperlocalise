package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

type seededAgent struct {
	name, host, clientID *string
	lastUsedAt           *time.Time
	// ago is how long before now it was connected.
	ago time.Duration
	// refreshEndsIn is negative for an agent whose sign-in ran out.
	refreshEndsIn time.Duration
}

func (env *apiKeyTestEnv) seedAgent(t *testing.T, owner apiKeyIdentity, agent seededAgent) string {
	t.Helper()
	if agent.refreshEndsIn == 0 {
		agent.refreshEndsIn = time.Hour
	}
	var id string
	require.NoError(t, env.scope.Pool.QueryRow(t.Context(), `
        insert into mcp_sessions (user_id, organization_id, client_id, client_name, client_host, last_used_at,
            access_token_hash, refresh_token_hash, expires_at, refresh_expires_at, created_at)
        values ($1, $2, $3, $4, $5, $6, $7, $8, now(), $9, $10)
        returning id::text`,
		owner.userID, env.scope.OrganizationID, agent.clientID, agent.name, agent.host, agent.lastUsedAt,
		uuid.NewString(), uuid.NewString(), time.Now().Add(agent.refreshEndsIn), time.Now().Add(-agent.ago)).Scan(&id))
	t.Cleanup(func() {
		_, _ = env.scope.Pool.Exec(context.Background(), `delete from mcp_sessions where id = $1`, id)
	})
	return id
}

func (env *apiKeyTestEnv) agentRequest(as apiKeyIdentity, method, orgPath string, headers ...string) *httptest.ResponseRecorder {
	api := &connectedAgentAPI{pool: env.scope.Pool, membership: env.lookup}
	mux := http.NewServeMux()
	api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: as.workosUserID}})
	req := httptest.NewRequest(method, orgPath, nil)
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	for i := 0; i+1 < len(headers); i += 2 {
		req.Header.Set(headers[i], headers[i+1])
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func (env *apiKeyTestEnv) listAgents(t *testing.T, as apiKeyIdentity) []connectedAgent {
	t.Helper()
	rec := env.agentRequest(as, http.MethodGet, env.scope.OrgPath("/connected-agents"))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ConnectedAgents []connectedAgent `json:"connectedAgents"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.NotNil(t, body.ConnectedAgents)
	return body.ConnectedAgents
}

func (env *apiKeyTestEnv) agentRevokedAt(t *testing.T, id string) *time.Time {
	t.Helper()
	var revokedAt *time.Time
	require.NoError(t, env.scope.Pool.QueryRow(t.Context(),
		`select revoked_at from mcp_sessions where id = $1`, id).Scan(&revokedAt))
	return revokedAt
}

func TestConnectedAgentsList(t *testing.T) {
	env := newAPIKeyTestEnv(t, "admin")
	member := env.addMember(t, "member")
	require.Empty(t, env.listAgents(t, member))

	usedAt := time.Now().Add(-time.Minute)
	named := env.seedAgent(t, member, seededAgent{
		name: new("Claude Code"), host: new("claude.ai"), lastUsedAt: &usedAt, ago: 2 * time.Hour,
	})
	// From before the name and host were stored.
	older := env.seedAgent(t, member, seededAgent{clientID: new("https://cursor.example/oauth/client.json"), ago: 3 * time.Hour})
	unknown := env.seedAgent(t, member, seededAgent{clientID: new("mcp_123"), ago: 4 * time.Hour})
	registeredID := "mcp_" + uuid.NewString()
	_, err := env.scope.Pool.Exec(t.Context(), `
        insert into mcp_oauth_clients (client_id, client_name, redirect_uris)
        values ($1, ' Cursor ', '["http://localhost/callback"]')`, registeredID)
	require.NoError(t, err)
	t.Cleanup(func() {
		_, _ = env.scope.Pool.Exec(context.Background(), `delete from mcp_oauth_clients where client_id = $1`, registeredID)
	})
	registered := env.seedAgent(t, member, seededAgent{clientID: &registeredID, ago: 5 * time.Hour})
	env.seedAgent(t, member, seededAgent{name: new("Ran out"), refreshEndsIn: -time.Minute})
	env.seedAgent(t, env.owner, seededAgent{name: new("The admin's")})

	agents := env.listAgents(t, member)
	require.Len(t, agents, 4)
	require.Equal(t, []string{named, older, unknown, registered},
		[]string{agents[0].ID, agents[1].ID, agents[2].ID, agents[3].ID})
	require.Equal(t, "Claude Code", *agents[0].Name)
	require.Equal(t, "claude.ai", *agents[0].Host)
	require.Equal(t, formatMemberTime(usedAt), *agents[0].LastUsedAt)
	require.Nil(t, agents[1].Name)
	require.Equal(t, "cursor.example", *agents[1].Host)
	require.Nil(t, agents[1].LastUsedAt)
	require.Nil(t, agents[2].Name)
	require.Nil(t, agents[2].Host)
	require.Equal(t, "Cursor", *agents[3].Name)
}

func TestConnectedAgentsDisconnect(t *testing.T) {
	env := newAPIKeyTestEnv(t, "admin")
	member := env.addMember(t, "member")
	lost := env.seedAgent(t, member, seededAgent{name: new("Lost laptop")})
	kept := env.seedAgent(t, member, seededAgent{name: new("Desk")})
	path := func(id string) string { return env.scope.OrgPath("/connected-agents/" + id) }

	// Not even an admin can disconnect someone else's, and it looks like one that is not there.
	unknown := env.agentRequest(env.owner, http.MethodDelete, path(uuid.NewString()))
	require.Equal(t, http.StatusNotFound, unknown.Code)
	foreign := env.agentRequest(env.owner, http.MethodDelete, path(lost))
	require.Equal(t, http.StatusNotFound, foreign.Code)
	require.JSONEq(t, unknown.Body.String(), foreign.Body.String())
	require.Equal(t, http.StatusNotFound, env.agentRequest(member, http.MethodDelete, path("not-an-id")).Code)
	require.Equal(t, http.StatusForbidden,
		env.agentRequest(member, http.MethodDelete, path(lost), "Origin", "https://attacker.example").Code)
	require.Nil(t, env.agentRevokedAt(t, lost))

	rec := env.agentRequest(member, http.MethodDelete, path(lost))
	require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())
	first := env.agentRevokedAt(t, lost)
	require.NotNil(t, first)
	require.Nil(t, env.agentRevokedAt(t, kept))
	agents := env.listAgents(t, member)
	require.Len(t, agents, 1)
	require.Equal(t, kept, agents[0].ID)

	require.Equal(t, http.StatusNoContent, env.agentRequest(member, http.MethodDelete, path(lost)).Code)
	require.Equal(t, *first, *env.agentRevokedAt(t, lost))
}

// An agent belongs to one workspace, and is not shown or disconnected from another.
func TestConnectedAgentsOtherWorkspace(t *testing.T) {
	env := newAPIKeyTestEnv(t, "admin")
	other := newAPIKeyTestEnv(t, "admin")
	id := env.seedAgent(t, env.owner, seededAgent{name: new("Agent")})

	rec := other.agentRequest(other.owner, http.MethodDelete, other.scope.OrgPath("/connected-agents/"+id))
	require.Equal(t, http.StatusNotFound, rec.Code)
	require.Equal(t, http.StatusForbidden,
		env.agentRequest(other.owner, http.MethodGet, env.scope.OrgPath("/connected-agents")).Code)
	require.Nil(t, env.agentRevokedAt(t, id))
}
