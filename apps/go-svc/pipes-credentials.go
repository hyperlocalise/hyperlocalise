package main

import (
	"context"
	"net/http"
	"strings"

	"github.com/workos/workos-go/v11"
)

// pipesAccountRef names whose connected account a credential comes from. A saved connection can
// belong to a member other than the one making the request, so this is not always the actor.
type pipesAccountRef struct {
	workosOrganizationID string
	workosUserID         string
	// organizationOwned reads the workspace's shared account; workosUserID is then the member the
	// token is issued on behalf of, who must still belong to the workspace.
	organizationOwned bool
}

func (a pipesActor) accountRef() pipesAccountRef {
	return pipesAccountRef{workosOrganizationID: a.workosOrganizationID, workosUserID: a.workosUserID}
}

func pipesNeedsReauthorization() error {
	return pipesFailure(http.StatusUnauthorized, "pipes_needs_reauthorization", "Reconnect this provider in Integrations, then try again.")
}

func pipesNotConnected() error {
	return pipesFailure(http.StatusNotFound, "pipes_not_connected", "Connect this provider in Integrations before using it.")
}

func pipesUnavailable() error {
	return pipesFailure(http.StatusServiceUnavailable, "pipes_unavailable", pipesUnavailableMessage)
}

// pipeAccessToken is the signed-in member's own OAuth token for a provider.
func (api *pipesAPI) pipeAccessToken(ctx context.Context, actor pipesActor, provider string) (string, error) {
	return api.accessTokenFor(ctx, actor.accountRef(), provider)
}

// accessTokenFor returns the OAuth token of the account ref names. Its failures are
// pipes_unavailable, pipes_not_connected and pipes_needs_reauthorization.
func (api *pipesAPI) accessTokenFor(ctx context.Context, ref pipesAccountRef, provider string) (string, error) {
	if api.accounts == nil {
		return "", pipesUnavailable()
	}
	params := &workos.PipesGetAccessTokenParams{UserID: ref.workosUserID, OrganizationID: &ref.workosOrganizationID}
	if ref.organizationOwned {
		owner := workos.CreateDataIntegrationOwnershipOrganization
		params.ConnectionOwner = &owner
	}
	result, err := api.accounts.GetAccessToken(ctx, provider, params)
	if err != nil {
		return "", mapPipesWorkosError(err, "pipes_unavailable", pipesUnavailableMessage)
	}
	if result == nil || result.Active == nil || !*result.Active || result.AccessToken == nil || strings.TrimSpace(result.AccessToken.AccessToken) == "" {
		if result != nil && result.Error != nil && *result.Error == workos.DataIntegrationAccessTokenResponseErrorNeedsReauthorization {
			return "", pipesNeedsReauthorization()
		}
		return "", pipesNotConnected()
	}
	return strings.TrimSpace(result.AccessToken.AccessToken), nil
}

// apiKeyFor returns the API key a member saved for a provider that takes one, with the same
// failures as accessTokenFor. Never log it or send it to the browser.
func (api *pipesAPI) apiKeyFor(ctx context.Context, ref pipesAccountRef, provider string) (string, error) {
	if api.accounts == nil {
		return "", pipesUnavailable()
	}
	result, err := api.accounts.CreateDataIntegrationCredential(ctx, provider, &workos.PipesCreateDataIntegrationCredentialParams{
		UserID:         ref.workosUserID,
		OrganizationID: &ref.workosOrganizationID,
	})
	if err != nil {
		return "", mapPipesWorkosError(err, "pipes_unavailable", pipesUnavailableMessage)
	}
	if result != nil && result.Error != nil && *result.Error == workos.DataIntegrationAccessTokenResponseErrorNeedsReauthorization {
		return "", pipesNeedsReauthorization()
	}
	if result == nil || result.Error != nil || result.Credential == nil || strings.TrimSpace(result.Credential.Value) == "" {
		return "", pipesNotConnected()
	}
	return strings.TrimSpace(result.Credential.Value), nil
}
