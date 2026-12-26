package main

import (
	"encoding/json"
	"net/http"
)

// serviceConnections are the services with credentials of their own that an automation can use.
// Only what names a connection is read, never its key or the last characters of it.
type serviceConnections struct {
	Contentful json.RawMessage `json:"contentfulConnections"`
	Zendesk    json.RawMessage `json:"zendeskConnections"`
	McpServer  json.RawMessage `json:"mcpServerConnections"`
	Semrush    json.RawMessage `json:"semrushConnections"`
	Zernio     json.RawMessage `json:"zernioConnections"`
}

// The newest connection comes first, as in the web app, which picks it for a new automation.
const serviceConnectionsSQL = `
    select
      (select coalesce(json_agg(json_build_object(
                'id', id, 'displayName', display_name, 'enabled', enabled,
                'spaceId', space_id,
                'contentTypeIds', content_type_ids, 'validationStatus', validation_status
              ) order by created_at desc), '[]')
         from contentful_connections where organization_id=$1),
      (select coalesce(json_agg(json_build_object(
                'id', id, 'displayName', display_name
              ) order by created_at desc), '[]')
         from zendesk_connections where organization_id=$1),
      (select coalesce(json_agg(json_build_object(
                'id', id, 'displayName', display_name, 'enabled', enabled,
                'serverUrl', server_url, 'allowedTools', allowed_tools, 'validationStatus', validation_status
              ) order by created_at desc), '[]')
         from mcp_server_connections where organization_id=$1),
      (select coalesce(json_agg(json_build_object(
                'id', id, 'displayName', display_name, 'enabled', enabled, 'validationStatus', validation_status
              ) order by created_at desc), '[]')
         from semrush_connections where organization_id=$1),
      (select coalesce(json_agg(json_build_object(
                'id', id, 'displayName', display_name, 'enabled', enabled, 'validationStatus', validation_status
              ) order by created_at desc), '[]')
         from zernio_connections where organization_id=$1)`

func (api *workspaceIntegrationsAPI) listServiceConnections(r *http.Request, actor workspaceIntegrationsActor) (any, int, error) {
	var found serviceConnections
	if err := api.pool.QueryRow(r.Context(), serviceConnectionsSQL, actor.organizationID).Scan(
		&found.Contentful, &found.Zendesk, &found.McpServer, &found.Semrush, &found.Zernio,
	); err != nil {
		return nil, 0, err
	}
	return found, http.StatusOK, nil
}
