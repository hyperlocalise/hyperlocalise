package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
	"github.com/jackc/pgx/v5"
)

// Every member connects an account of their own with these. Which TMS the workspace uses is a row
// in organization_external_tms_provider_credentials, which the web app writes; it holds no secret.
const (
	lokalisePipesSlug = "lokalise"
	phrasePipesSlug   = "phrase"
	// Phrase signs people in at a different address in its US data center, and a Pipes provider
	// has one address.
	phraseUSPipesSlug  = "phrase-us"
	smartlingPipesSlug = "smartling"
)

func isTMSPipesSlug(provider string) bool {
	switch provider {
	case lokalisePipesSlug, phrasePipesSlug, phraseUSPipesSlug, smartlingPipesSlug:
		return true
	default:
		return false
	}
}

// smartlingKey is what a member saves as their Smartling API key. The web app reads it back in
// parseSmartlingCredentials.
type smartlingKey struct {
	UserIdentifier string `json:"userIdentifier"`
	UserSecret     string `json:"userSecret"`
	// AccountUID lists the account's projects before the workspace has any.
	AccountUID string `json:"accountUid,omitempty"`
}

// checkSmartlingKey signs in to Smartling with a member's key before it is saved.
func (api *pipesAPI) checkSmartlingKey(ctx context.Context, actor pipesActor, secret string) error {
	var key smartlingKey
	if err := json.Unmarshal([]byte(secret), &key); err != nil || strings.TrimSpace(key.UserIdentifier) == "" || strings.TrimSpace(key.UserSecret) == "" {
		return pipesFailure(http.StatusBadRequest, "smartling_credentials_invalid", "Enter your Smartling user identifier and user secret.")
	}
	baseURL, err := api.smartlingBaseURL(ctx, actor.organizationID)
	if err != nil {
		return err
	}
	client := tmsapi.NewSmartling(tmsapi.Config{BaseURL: baseURL, HTTP: api.integrationClient(), MaxJSONBytes: integrationMaxBodyBytes})
	var tokens struct {
		AccessToken string `json:"accessToken"`
	}
	err = client.Data(ctx, tmsapi.Request{
		Method:   http.MethodPost,
		Path:     string(tmsapi.SmartlingAuth) + "/authenticate",
		JSON:     map[string]string{"userIdentifier": key.UserIdentifier, "userSecret": key.UserSecret},
		Unsigned: true,
	}, &tokens)
	if refusal, ok := errors.AsType[*tmsapi.Error](err); ok && refusal.Status >= 400 && refusal.Status < 500 && refusal.Status != http.StatusTooManyRequests {
		return pipesFailure(http.StatusBadRequest, "smartling_credentials_invalid", "Smartling refused this user identifier and secret. Check them, then try again.")
	}
	if err != nil || strings.TrimSpace(tokens.AccessToken) == "" {
		return pipesFailure(http.StatusBadGateway, "smartling_unavailable", "Smartling could not check your key. Try again in a moment.")
	}
	return nil
}

// smartlingBaseURL is the API address saved for the workspace. Members' keys only go to Smartling,
// so any other host is refused.
func (api *pipesAPI) smartlingBaseURL(ctx context.Context, organizationID string) (string, error) {
	var saved string
	err := api.pool.QueryRow(ctx, `select coalesce(base_url, '') from organization_external_tms_provider_credentials where organization_id=$1 and provider_kind='smartling'`, organizationID).Scan(&saved)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return "", fmt.Errorf("load smartling base url: %w", err)
	}
	if saved == "" {
		return "", nil
	}
	parsed, err := url.Parse(saved)
	if err != nil || parsed.Scheme != "https" || !strings.HasSuffix(strings.ToLower(parsed.Hostname()), ".smartling.com") {
		return "", pipesFailure(http.StatusBadRequest, "provider_base_url_invalid", "The Smartling address saved for this workspace is not valid. Ask an admin to change it in Integrations.")
	}
	return strings.TrimSuffix(strings.TrimRight(saved, "/"), string(tmsapi.SmartlingAuth)), nil
}
