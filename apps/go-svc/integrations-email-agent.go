package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"net/http"
	"regexp"
	"strings"
)

const (
	emailAgentInboundDomain = "inbox.hyperlocalise.com"
	emailAgentSlugMax       = 24
)

var (
	emailAgentSlugSeparators = regexp.MustCompile(`[^a-z0-9]+`)
	// A short suffix is guessable, so an address that still has one is replaced.
	weakEmailAgentAlias = regexp.MustCompile(`(?i)-[0-9a-f]{6}$`)
)

type emailAgentConnector struct {
	enabled bool
	alias   string
}

func (c emailAgentConnector) view() map[string]any {
	var address *string
	if c.enabled && c.alias != "" {
		value := c.alias + "@" + emailAgentInboundDomain
		address = &value
	}
	return map[string]any{"emailAgent": map[string]any{"enabled": c.enabled, "inboundEmailAddress": address}}
}

func newEmailAgentAlias(slug string) (string, error) {
	base := emailAgentSlugSeparators.ReplaceAllString(strings.ToLower(slug), "-")
	base = strings.TrimSuffix(strings.TrimPrefix(base, "-"), "-")
	if len(base) > emailAgentSlugMax {
		base = base[:emailAgentSlugMax]
	}
	if base == "" {
		base = "org"
	}
	suffix := make([]byte, 16)
	if _, err := rand.Read(suffix); err != nil {
		return "", fmt.Errorf("generate email alias: %w", err)
	}
	return base + "-" + hex.EncodeToString(suffix), nil
}

// emailAgent reads the workspace's email connector; one that does not exist is off with no address.
func (api *pipesAPI) emailAgent(ctx context.Context, actor pipesActor) (emailAgentConnector, error) {
	var connector emailAgentConnector
	err := api.pool.QueryRow(ctx, `select enabled, coalesce(config->>'inboundEmailAlias', '') from connectors
        where organization_id=$1 and kind='email'`, actor.organizationID).Scan(&connector.enabled, &connector.alias)
	if isNoRows(err) {
		return connector, nil
	}
	return connector, err
}

// ensureEmailAgentAlias gives the connector a strong address, keeping one it already has.
func (api *pipesAPI) ensureEmailAgentAlias(ctx context.Context, actor pipesActor, slug string, current emailAgentConnector) (emailAgentConnector, error) {
	if current.alias != "" && !weakEmailAgentAlias.MatchString(current.alias) {
		return current, nil
	}
	alias, err := newEmailAgentAlias(slug)
	if err != nil {
		return current, err
	}
	err = api.pool.QueryRow(ctx, `
        insert into connectors (organization_id, kind, enabled, config)
        values ($1, 'email', false, jsonb_build_object('inboundEmailAlias', $2::text))
        on conflict (organization_id, kind) do update set config=excluded.config, updated_at=now()
        returning enabled, config->>'inboundEmailAlias'`, actor.organizationID, alias).Scan(&current.enabled, &current.alias)
	return current, err
}

func (api *pipesAPI) getEmailAgent(r *http.Request, actor pipesActor) (any, int, error) {
	connector, err := api.emailAgent(r.Context(), actor)
	if err != nil {
		return nil, 0, err
	}
	if connector.enabled && weakEmailAgentAlias.MatchString(connector.alias) {
		if connector, err = api.ensureEmailAgentAlias(r.Context(), actor, r.PathValue("organizationSlug"), connector); err != nil {
			return nil, 0, err
		}
	}
	return connector.view(), http.StatusOK, nil
}

func (api *pipesAPI) updateEmailAgent(r *http.Request, actor pipesActor) (any, int, error) {
	ctx := r.Context()
	var body struct {
		Enabled *bool `json:"enabled"`
	}
	if !decodeDevToolsBody(r, &body) || body.Enabled == nil {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_email_agent_payload", "Email agent payload is invalid.")
	}
	connector, err := api.emailAgent(ctx, actor)
	if err != nil {
		return nil, 0, err
	}
	if *body.Enabled {
		if connector, err = api.ensureEmailAgentAlias(ctx, actor, r.PathValue("organizationSlug"), connector); err != nil {
			return nil, 0, err
		}
	}
	wasEnabled := connector.enabled
	err = api.pool.QueryRow(ctx, `update connectors set enabled=$2, updated_at=now()
        where organization_id=$1 and kind='email' returning enabled, coalesce(config->>'inboundEmailAlias', '')`,
		actor.organizationID, *body.Enabled).Scan(&connector.enabled, &connector.alias)
	if isNoRows(err) {
		return nil, 0, pipesFailure(http.StatusNotFound, "organization_not_found", "The email agent has not been set up.")
	}
	if err != nil {
		return nil, 0, err
	}
	if connector.enabled && !wasEnabled {
		api.trackIntegrationConnected(ctx, "email")
	}
	return connector.view(), http.StatusOK, nil
}
