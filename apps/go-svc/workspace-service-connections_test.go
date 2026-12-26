package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestServiceConnections(t *testing.T) {
	testenv.Require(t)
	f := newWorkspaceIntegrationsFixture(t, "admin")
	path := f.scope.OrgPath("/service-connections")

	empty := f.request(path)
	require.Equal(t, http.StatusOK, empty.Code, empty.Body.String())
	require.JSONEq(t, `{"contentfulConnections":[],"zendeskConnections":[],"mcpServerConnections":[],"semrushConnections":[],"zernioConnections":[]}`, empty.Body.String())

	const secret = "'aes-256-gcm','SECRET','SECRET','SECRET'"
	for _, insert := range []string{
		`insert into contentful_connections (organization_id, display_name, space_id, content_type_ids, encryption_algorithm, ciphertext, iv, auth_tag, masked_token_suffix)
        values ($1, 'Site', 'space', '["post"]', ` + secret + `, 'SECRET')`,
		`insert into zendesk_connections (organization_id, display_name, subdomain, help_center_subdomain, client_id, encryption_algorithm, ciphertext, iv, auth_tag, masked_secret_suffix, key_version)
        values ($1, 'Help', 'acme', 'acme', 'client', ` + secret + `, 'SECRET', 1)`,
		`insert into mcp_server_connections (organization_id, display_name, server_url, allowed_tools, enabled, encryption_algorithm, ciphertext, iv, auth_tag, masked_token_suffix)
        values ($1, 'Docs', 'https://mcp.example.com', '["search"]', false, ` + secret + `, 'SECRET')`,
		`insert into semrush_connections (organization_id, display_name, encryption_algorithm, ciphertext, iv, auth_tag, masked_api_key_suffix, created_at)
        values ($1, 'Old', ` + secret + `, 'SECRET', now() - interval '1 day')`,
		`insert into semrush_connections (organization_id, display_name, encryption_algorithm, ciphertext, iv, auth_tag, masked_api_key_suffix)
        values ($1, 'New', ` + secret + `, 'SECRET')`,
	} {
		_, err := f.scope.Pool.Exec(t.Context(), insert, f.scope.OrganizationID)
		require.NoError(t, err)
	}

	rec := f.request(path)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NotContains(t, rec.Body.String(), "SECRET")
	type connection struct {
		ID             string   `json:"id"`
		DisplayName    string   `json:"displayName"`
		Enabled        bool     `json:"enabled"`
		SpaceID        string   `json:"spaceId"`
		ContentTypeIDs []string `json:"contentTypeIds"`
		AllowedTools   []string `json:"allowedTools"`
	}
	var found map[string][]connection
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &found))
	require.Equal(t, []string{"post"}, found["contentfulConnections"][0].ContentTypeIDs)
	require.Equal(t, "space", found["contentfulConnections"][0].SpaceID)
	require.True(t, found["contentfulConnections"][0].Enabled)
	require.Equal(t, "Help", found["zendeskConnections"][0].DisplayName)
	require.NotEmpty(t, found["zendeskConnections"][0].ID)
	require.Equal(t, []string{"search"}, found["mcpServerConnections"][0].AllowedTools)
	require.False(t, found["mcpServerConnections"][0].Enabled)
	require.Equal(t, "New", found["semrushConnections"][0].DisplayName)
	require.Len(t, found["semrushConnections"], 2)
	require.Empty(t, found["zernioConnections"])
}

func TestServiceConnectionsNeedPermission(t *testing.T) {
	testenv.Require(t)
	f := newWorkspaceIntegrationsFixture(t, "translator")
	require.Equal(t, http.StatusForbidden, f.request(f.scope.OrgPath("/service-connections")).Code)
}
