package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/tmsauth"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/jackc/pgx/v5"
)

// The Figma plugin calls these routes from its window with the credentials it already uses on
// the web app: an OAuth access token, or a connection token on localhost. Both name a Figma
// connection of one workspace. The error codes are the web app's (src/api/auth/figma-connection.ts),
// because the plugin decides from them whether to refresh its token or sign in again.

const (
	figmaPluginRoutePrefix     = "/v1/figma/"
	figmaAccessTokenHeader     = "X-Hyperlocalise-Access-Token"
	figmaConnectionTokenHeader = "X-Hyperlocalise-Connection-Token"
	figmaAccessTokenPrefix     = "hl_figma_at_"
	figmaPluginTokenMaxLen     = 512
	figmaPluginAuthTimeout     = 20 * time.Second

	figmaAccessTokenCheckPath = "/api/internal/figma/access-token"
)

// figmaPluginCredential is the connection a request names. userID is the person who signed in
// with OAuth; it is empty for a connection token, which belongs to no one person.
type figmaPluginCredential struct {
	connectionID, userID string
}

// figmaPluginActor resolves the request's credentials to the member it acts for. An access
// token acts for the person who signed in. A connection token acts for the person who created
// the API key behind the connection, as in the web app. Someone who left the workspace, or was
// moved to a vendor team, is refused with 403.
func (api *editorCatAPI) figmaPluginActor(r *http.Request) (editorCatActor, error) {
	ctx := r.Context()
	credential, err := api.figmaPluginCredential(r)
	if err != nil {
		return editorCatActor{}, err
	}
	var organizationID string
	var enabled, keyRevoked bool
	var keyPermissions []string
	var keyCreator *string
	err = api.Pool.QueryRow(ctx, `
        select c.organization_id::text, c.enabled, k.revoked_at is not null, k.permissions, k.created_by_user_id::text
        from figma_connections c
        join organization_api_keys k on k.id = c.api_key_id and k.organization_id = c.organization_id
        where c.id = $1`, credential.connectionID,
	).Scan(&organizationID, &enabled, &keyRevoked, &keyPermissions, &keyCreator)
	if errors.Is(err, pgx.ErrNoRows) {
		return editorCatActor{}, figmaPluginConnectionNotFound()
	}
	if err != nil {
		return editorCatActor{}, err
	}
	if !enabled {
		return editorCatActor{}, editorCatFailure(http.StatusForbidden, "figma_connection_disabled", "This Figma connection is disabled.")
	}
	if keyRevoked {
		return editorCatActor{}, editorCatFailure(http.StatusUnauthorized, "figma_api_key_not_found", "The API key backing this Figma connection is no longer valid.")
	}
	for _, permission := range figmaAPIKeyPermissions {
		if !slices.Contains(keyPermissions, permission) {
			return editorCatActor{}, editorCatFailure(http.StatusForbidden, "figma_api_key_missing_permissions", "The API key backing this Figma connection is missing required permissions.")
		}
	}

	userID := credential.userID
	if userID == "" && keyCreator != nil {
		userID = *keyCreator
	}
	if userID == "" {
		return editorCatActor{}, mapOrganizationAccessError(publicauth.AccessDenied(), editorCatFailure)
	}
	member, err := resolveOrganizationActorByID(ctx, api.Pool, api.membership, userID, organizationID)
	if err != nil {
		return editorCatActor{}, mapOrganizationAccessError(err, editorCatFailure)
	}
	if _, err := api.Pool.Exec(ctx, `update figma_connections set last_used_at = now() where id = $1`, credential.connectionID); err != nil {
		slog.WarnContext(ctx, "figma_connection_touch_failed", "connection_id", credential.connectionID, "error", err)
	}
	return editorCatActor{UserID: member.UserID, OrganizationID: member.OrganizationID, Role: member.Role}, nil
}

func figmaPluginConnectionNotFound() error {
	return editorCatFailure(http.StatusUnauthorized, "figma_connection_not_found", "Figma connection token is invalid.")
}

func figmaAccessTokenInvalid() error {
	return editorCatFailure(http.StatusUnauthorized, "figma_access_token_invalid", "Hyperlocalise access token is invalid or expired.")
}

// figmaPluginCredential checks the token itself. The access token wins when both are sent.
func (api *editorCatAPI) figmaPluginCredential(r *http.Request) (figmaPluginCredential, error) {
	accessToken := strings.TrimSpace(r.Header.Get(figmaAccessTokenHeader))
	if accessToken != "" {
		// Checking a token costs the web app a key derivation, so junk stops here.
		if !strings.HasPrefix(accessToken, figmaAccessTokenPrefix) || len(accessToken) > figmaPluginTokenMaxLen {
			return figmaPluginCredential{}, figmaAccessTokenInvalid()
		}
		return checkFigmaAccessToken(r.Context(), accessToken)
	}
	connectionToken := strings.TrimSpace(r.Header.Get(figmaConnectionTokenHeader))
	if connectionToken == "" {
		return figmaPluginCredential{}, editorCatFailure(http.StatusUnauthorized, "figma_connection_token_required", "A Hyperlocalise access token or Figma connection token is required.")
	}
	var credential figmaPluginCredential
	err := api.Pool.QueryRow(r.Context(), `select id::text from figma_connections where connection_token_hash = $1`,
		hashFigmaConnectionToken(connectionToken)).Scan(&credential.connectionID)
	if errors.Is(err, pgx.ErrNoRows) {
		return figmaPluginCredential{}, figmaPluginConnectionNotFound()
	}
	return credential, err
}

// checkFigmaAccessToken asks the web app who an OAuth access token belongs to. The stored
// digests are keyed by PROVIDER_CREDENTIALS_MASTER_KEY, which stays out of go-svc. When the web
// app does not answer, the token is not called invalid: the plugin would sign the person out.
func checkFigmaAccessToken(ctx context.Context, accessToken string) (figmaPluginCredential, error) {
	unavailable := editorCatFailure(http.StatusServiceUnavailable, "figma_auth_unavailable", "Your Hyperlocalise sign-in could not be checked. Try again.")
	baseURL := strings.TrimRight(tmsauth.BaseURLFromEnv(), "/")
	if baseURL == "" || strings.TrimSpace(os.Getenv("WORKOS_COOKIE_PASSWORD")) == "" {
		slog.ErrorContext(ctx, "figma_access_token_check_unconfigured")
		return figmaPluginCredential{}, unavailable
	}
	body, err := json.Marshal(map[string]string{"accessToken": accessToken})
	if err != nil {
		return figmaPluginCredential{}, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL+figmaAccessTokenCheckPath, bytes.NewReader(body))
	if err != nil {
		return figmaPluginCredential{}, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set(serverCallTokenHeader, serverCallToken())
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Do(req)
	if err != nil {
		slog.ErrorContext(ctx, "figma_access_token_check_failed", "error", err)
		return figmaPluginCredential{}, unavailable
	}
	defer func() { _ = resp.Body.Close() }()
	var decoded struct {
		Error            string `json:"error"`
		FigmaAccessToken struct {
			ConnectionID string `json:"connectionId"`
			UserID       string `json:"userId"`
		} `json:"figmaAccessToken"`
	}
	decodeErr := json.NewDecoder(io.LimitReader(resp.Body, 64<<10)).Decode(&decoded)
	// A web app without the route also answers 404, so the code decides.
	if resp.StatusCode == http.StatusNotFound && decoded.Error == "figma_access_token_invalid" {
		return figmaPluginCredential{}, figmaAccessTokenInvalid()
	}
	credential := figmaPluginCredential{connectionID: decoded.FigmaAccessToken.ConnectionID, userID: decoded.FigmaAccessToken.UserID}
	if resp.StatusCode != http.StatusOK || decodeErr != nil || uuid.Validate(credential.connectionID) != nil || uuid.Validate(credential.userID) != nil {
		slog.ErrorContext(ctx, "figma_access_token_check_failed", "status", resp.StatusCode)
		return figmaPluginCredential{}, unavailable
	}
	return credential, nil
}
