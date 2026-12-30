package main

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/jackc/pgx/v5"
)

// The agents a person connected to a workspace through the hosted MCP server. The web app signs
// them in and checks their tokens (src/api/routes/mcp/mcp.route.ts, src/api/auth/mcp.ts) and
// refuses a session with revoked_at, so setting it here disconnects the agent at once. See
// docs/adr/2026-12-30-disconnect-mcp-agents-design.md.

const connectedAgentRequestTimeout = 30 * time.Second

type connectedAgentAPI struct {
	pool       dictionaryPool
	membership organizationMembershipLookup
}

type connectedAgent struct {
	ID string `json:"id"`
	// Name is what the agent calls itself. Nobody has checked it. Null when it gave none.
	Name *string `json:"name"`
	// Host is where the agent signed in from. Null when it was not stored and cannot be told.
	Host        *string `json:"host"`
	ConnectedAt string  `json:"connectedAt"`
	// LastUsedAt is when the agent last refreshed its sign-in. Null until it first does.
	LastUsedAt *string `json:"lastUsedAt"`
}

func (api *connectedAgentAPI) register(mux *http.ServeMux, verifier SessionVerifier) {
	base := orgRoutePrefix + "/connected-agents"
	registerAuthenticated(mux, verifier, "GET "+base, api.handle(api.list))
	registerAuthenticated(mux, verifier, "DELETE "+base+"/{agentId}", api.handle(api.disconnect))
}

func (api *connectedAgentAPI) handle(fn func(http.ResponseWriter, *http.Request, organizationActor)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if denyBrowserMutation(r) {
			writeConnectedAgentError(w, http.StatusForbidden, "forbidden", "Insufficient permissions")
			return
		}
		if api.pool == nil {
			writeConnectedAgentError(w, http.StatusServiceUnavailable, "connected_agents_unavailable", "Connected agents are unavailable")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), connectedAgentRequestTimeout)
		defer cancel()
		r = r.WithContext(ctx)
		claims, ok := ctx.Value(authContextKey{}).(AuthClaims)
		if !ok {
			writeConnectedAgentError(w, http.StatusUnauthorized, "unauthorized", "Unauthorized")
			return
		}
		actor, err := resolveOrganizationActor(ctx, api.pool, api.membership, claims, r.PathValue("organizationSlug"))
		if access, ok := errors.AsType[*publicauth.AccessError](err); ok {
			writeConnectedAgentError(w, access.Status, access.Code, organizationAccessMessage(access.Code))
			return
		}
		if err != nil {
			writeConnectedAgentFailure(w, r, "resolve_actor", err)
			return
		}
		fn(w, r, actor)
	})
}

// list returns the person's own agents that can still work or sign in again, newest first. An agent
// from before the name was stored has it in mcp_oauth_clients, if it registered there.
func (api *connectedAgentAPI) list(w http.ResponseWriter, r *http.Request, actor organizationActor) {
	agents, err := api.load(r.Context(), actor)
	if err != nil {
		writeConnectedAgentFailure(w, r, "list", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"connectedAgents": agents})
}

func (api *connectedAgentAPI) load(ctx context.Context, actor organizationActor) ([]connectedAgent, error) {
	rows, err := api.pool.Query(ctx, `
        select s.id::text, coalesce(s.client_name, nullif(btrim(c.client_name), '')), s.client_host,
          s.client_id, s.created_at, s.last_used_at
        from mcp_sessions s
        left join mcp_oauth_clients c on c.client_id = s.client_id
        where s.user_id = $1 and s.organization_id = $2
          and s.revoked_at is null and s.refresh_expires_at > now()
        order by s.created_at desc, s.id`, actor.UserID, actor.OrganizationID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	agents := make([]connectedAgent, 0)
	for rows.Next() {
		var (
			agent       connectedAgent
			clientID    *string
			connectedAt time.Time
			lastUsedAt  *time.Time
		)
		if err := rows.Scan(&agent.ID, &agent.Name, &agent.Host, &clientID, &connectedAt, &lastUsedAt); err != nil {
			return nil, err
		}
		if agent.Host == nil && clientID != nil {
			agent.Host = httpsClientHost(*clientID)
		}
		agent.ConnectedAt = formatMemberTime(connectedAt)
		if lastUsedAt != nil {
			agent.LastUsedAt = new(formatMemberTime(*lastUsedAt))
		}
		agents = append(agents, agent)
	}
	return agents, rows.Err()
}

// httpsClientHost is the host of a client named by an HTTPS document. Sessions from before the
// host was stored have only this.
func httpsClientHost(clientID string) *string {
	parsed, err := url.Parse(clientID)
	if err != nil || parsed.Scheme != "https" || parsed.Hostname() == "" {
		return nil
	}
	return new(parsed.Hostname())
}

// disconnect ends one of the person's own agents. Someone else's looks like one that is not there.
// Disconnecting twice keeps the first time.
func (api *connectedAgentAPI) disconnect(w http.ResponseWriter, r *http.Request, actor organizationActor) {
	var id string
	err := api.pool.QueryRow(r.Context(), `
        update mcp_sessions
        set revoked_at = coalesce(revoked_at, now()), updated_at = now()
        where id::text = $1 and user_id = $2 and organization_id = $3
        returning id::text`, r.PathValue("agentId"), actor.UserID, actor.OrganizationID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		writeConnectedAgentError(w, http.StatusNotFound, "connected_agent_not_found", "Connected agent not found")
		return
	}
	if err != nil {
		writeConnectedAgentFailure(w, r, "disconnect", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func writeConnectedAgentError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]string{"error": code, "message": message})
}

func writeConnectedAgentFailure(w http.ResponseWriter, r *http.Request, phase string, err error) {
	logRequestFailure(r, "connected_agent_request_failed", phase, err)
	writeConnectedAgentError(w, http.StatusInternalServerError, "internal_error", "Internal server error")
}
