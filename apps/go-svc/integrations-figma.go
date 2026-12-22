package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	figmaTokenPrefix       = "hl_figma_"
	figmaTokenPrefixLength = 12
	figmaDisplayNameMax    = 256
	figmaIntegrationKind   = "figma"
	figmaConnectionColumns = `id, organization_id, api_key_id, display_name, connection_token_prefix, enabled, last_used_at, created_at, updated_at`
)

// figmaAPIKeyPermissions mirrors REQUIRED_API_KEY_PERMISSIONS in the web app's lib/figma/connections.ts.
var figmaAPIKeyPermissions = []string{"files:read", "files:write", "jobs:read", "jobs:write"}

type figmaConnection struct {
	ID                    string  `json:"id"`
	OrganizationID        string  `json:"organizationId"`
	APIKeyID              string  `json:"apiKeyId"`
	DisplayName           string  `json:"displayName"`
	ConnectionTokenPrefix string  `json:"connectionTokenPrefix"`
	Enabled               bool    `json:"enabled"`
	LastUsedAt            *string `json:"lastUsedAt"`
	CreatedAt             string  `json:"createdAt"`
	UpdatedAt             string  `json:"updatedAt"`
}

type figmaConnectionBody struct {
	DisplayName *string `json:"displayName"`
	APIKeyID    *string `json:"apiKeyId"`
	Enabled     *bool   `json:"enabled"`
}

// read decodes the payload; create needs a name and a key, an update takes any part.
func (b *figmaConnectionBody) read(r *http.Request, create bool) error {
	valid := decodeDevToolsBody(r, b)
	if create && (b.DisplayName == nil || b.APIKeyID == nil) {
		valid = false
	}
	if b.DisplayName != nil {
		name := strings.TrimSpace(*b.DisplayName)
		b.DisplayName = &name
		valid = valid && name != "" && utf16Length(name) <= figmaDisplayNameMax
	}
	if b.APIKeyID != nil {
		valid = valid && isUUID36(*b.APIKeyID)
	}
	if !valid {
		return pipesFailure(http.StatusBadRequest, "invalid_figma_connection_payload", "Figma connection payload is invalid.")
	}
	return nil
}

func figmaConnectionNotFound() error {
	return pipesFailure(http.StatusNotFound, "figma_connection_not_found", "Figma connection was not found.")
}

func scanFigmaConnection(row pgx.Row) (figmaConnection, error) {
	var c figmaConnection
	var lastUsed *time.Time
	var created, updated time.Time
	err := row.Scan(&c.ID, &c.OrganizationID, &c.APIKeyID, &c.DisplayName, &c.ConnectionTokenPrefix, &c.Enabled, &lastUsed, &created, &updated)
	if isNoRows(err) {
		return c, figmaConnectionNotFound()
	}
	if err != nil {
		return c, err
	}
	if lastUsed != nil {
		value := lastUsed.UTC().Format(automationTimeLayout)
		c.LastUsedAt = &value
	}
	c.CreatedAt = created.UTC().Format(automationTimeLayout)
	c.UpdatedAt = updated.UTC().Format(automationTimeLayout)
	return c, nil
}

func newFigmaConnectionToken() (token, hash string, err error) {
	secret := make([]byte, 32)
	if _, err := rand.Read(secret); err != nil {
		return "", "", fmt.Errorf("generate figma connection token: %w", err)
	}
	token = figmaTokenPrefix + base64.RawURLEncoding.EncodeToString(secret)
	return token, hashFigmaConnectionToken(token), nil
}

// hashFigmaConnectionToken is how a connection token is stored, as in the web app's
// lib/figma/connection-token.ts.
func hashFigmaConnectionToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func figmaConnectionID(r *http.Request) (string, error) {
	id := r.PathValue("connectionId")
	if !isUUID36(id) {
		return "", figmaConnectionNotFound()
	}
	return id, nil
}

func (api *pipesAPI) requireFigmaAPIKey(ctx context.Context, actor pipesActor, apiKeyID string) error {
	var permissions []string
	err := api.pool.QueryRow(ctx, `
        select permissions
        from organization_api_keys where id=$1 and organization_id=$2 and revoked_at is null`,
		apiKeyID, actor.organizationID).Scan(&permissions)
	if isNoRows(err) {
		return pipesFailure(http.StatusNotFound, "figma_api_key_not_found", "API key was not found for this workspace.")
	}
	if err != nil {
		return err
	}
	for _, permission := range figmaAPIKeyPermissions {
		if !slices.Contains(permissions, permission) {
			return pipesFailure(http.StatusBadRequest, "figma_api_key_missing_permissions",
				"API key must include files:read, files:write, jobs:read, and jobs:write permissions.")
		}
	}
	return nil
}

func (api *pipesAPI) listFigmaConnections(r *http.Request, actor pipesActor) (any, int, error) {
	rows, err := api.pool.Query(r.Context(), `select `+figmaConnectionColumns+` from figma_connections
        where organization_id=$1 order by created_at desc`, actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	connections := []figmaConnection{}
	for rows.Next() {
		connection, err := scanFigmaConnection(rows)
		if err != nil {
			return nil, 0, err
		}
		connections = append(connections, connection)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return map[string]any{"figmaConnections": connections}, http.StatusOK, nil
}

func (api *pipesAPI) getFigmaConnection(r *http.Request, actor pipesActor) (any, int, error) {
	id, err := figmaConnectionID(r)
	if err != nil {
		return nil, 0, err
	}
	connection, err := scanFigmaConnection(api.pool.QueryRow(r.Context(),
		`select `+figmaConnectionColumns+` from figma_connections where organization_id=$1 and id=$2`, actor.organizationID, id))
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"figmaConnection": connection}, http.StatusOK, nil
}

func (api *pipesAPI) createFigmaConnection(r *http.Request, actor pipesActor) (any, int, error) {
	ctx := r.Context()
	var body figmaConnectionBody
	if err := body.read(r, true); err != nil {
		return nil, 0, err
	}
	if err := api.requireFigmaAPIKey(ctx, actor, *body.APIKeyID); err != nil {
		return nil, 0, err
	}
	token, hash, err := newFigmaConnectionToken()
	if err != nil {
		return nil, 0, err
	}
	enabled := body.Enabled == nil || *body.Enabled
	connection, err := scanFigmaConnection(api.pool.QueryRow(ctx, `
        insert into figma_connections (organization_id, api_key_id, created_by_user_id, updated_by_user_id,
            display_name, enabled, connection_token_hash, connection_token_prefix)
        values ($1,$2,$3,$3,$4,$5,$6,$7) returning `+figmaConnectionColumns,
		actor.organizationID, *body.APIKeyID, actor.userID, *body.DisplayName, enabled, hash, token[:figmaTokenPrefixLength]))
	if err != nil {
		return nil, 0, err
	}
	api.trackIntegrationConnected(ctx, figmaIntegrationKind)
	api.publishConnectionActivity(ctx, actor, "integration_connected", figmaIntegrationKind, connection.ID)
	return map[string]any{"figmaConnection": connection, "connectionToken": token}, http.StatusCreated, nil
}

func (api *pipesAPI) updateFigmaConnection(r *http.Request, actor pipesActor) (any, int, error) {
	ctx := r.Context()
	id, err := figmaConnectionID(r)
	if err != nil {
		return nil, 0, err
	}
	var body figmaConnectionBody
	if err := body.read(r, false); err != nil {
		return nil, 0, err
	}
	// A connection that is gone is reported before a problem with the key.
	if _, _, err := api.getFigmaConnection(r, actor); err != nil {
		return nil, 0, err
	}
	if body.APIKeyID != nil {
		if err := api.requireFigmaAPIKey(ctx, actor, *body.APIKeyID); err != nil {
			return nil, 0, err
		}
	}
	connection, err := scanFigmaConnection(api.pool.QueryRow(ctx, `
        update figma_connections set display_name=coalesce($3, display_name), api_key_id=coalesce($4::uuid, api_key_id),
            enabled=coalesce($5, enabled), updated_by_user_id=$6, updated_at=now()
        where organization_id=$1 and id=$2 returning `+figmaConnectionColumns,
		actor.organizationID, id, body.DisplayName, body.APIKeyID, body.Enabled, actor.userID))
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"figmaConnection": connection}, http.StatusOK, nil
}

func (api *pipesAPI) deleteFigmaConnection(r *http.Request, actor pipesActor) (any, int, error) {
	ctx := r.Context()
	id, err := figmaConnectionID(r)
	if err != nil {
		return nil, 0, err
	}
	tag, err := api.pool.Exec(ctx, `delete from figma_connections where organization_id=$1 and id=$2`, actor.organizationID, id)
	if err != nil {
		return nil, 0, err
	}
	if tag.RowsAffected() == 0 {
		return nil, 0, figmaConnectionNotFound()
	}
	api.publishConnectionActivity(ctx, actor, "integration_disconnected", figmaIntegrationKind, id)
	return nil, http.StatusNoContent, nil
}

func (api *pipesAPI) regenerateFigmaConnectionToken(r *http.Request, actor pipesActor) (any, int, error) {
	ctx := r.Context()
	id, err := figmaConnectionID(r)
	if err != nil {
		return nil, 0, err
	}
	token, hash, err := newFigmaConnectionToken()
	if err != nil {
		return nil, 0, err
	}
	connection, err := scanFigmaConnection(api.pool.QueryRow(ctx, `
        update figma_connections set connection_token_hash=$3, connection_token_prefix=$4, updated_by_user_id=$5, updated_at=now()
        where organization_id=$1 and id=$2 returning `+figmaConnectionColumns,
		actor.organizationID, id, hash, token[:figmaTokenPrefixLength], actor.userID))
	if err != nil {
		return nil, 0, err
	}
	api.publishConnectionActivity(ctx, actor, "integration_credential_rotated", figmaIntegrationKind, id)
	return map[string]any{"figmaConnection": connection, "connectionToken": token}, http.StatusOK, nil
}
