package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strings"

	"github.com/workos/workos-go/v11"
)

const (
	bitbucketPipesSlug          = "bitbucket"
	bitbucketAPIOrigin          = "https://api.bitbucket.org"
	bitbucketRepositoryPages    = 3
	bitbucketUnavailableCode    = "bitbucket_unavailable"
	bitbucketUnavailableMessage = "Bitbucket isn't available right now. Contact support if this continues."
	// pipesEstablisherLeft is WorkOS's reason when the member who set up a shared connection left.
	pipesEstablisherLeft = "establishing_member_membership_ended"
)

// bitbucketConnection is the workspace's one shared Bitbucket connection, as Integrations shows it.
type bitbucketConnection struct {
	Connected bool `json:"connected"`
	// NeedsReconnect is set when the sign-in lapsed, or the admin who connected it left.
	NeedsReconnect bool    `json:"needsReconnect"`
	ConnectorLeft  bool    `json:"connectorLeft"`
	AccountName    *string `json:"accountName"`

	establishedBy string
}

type bitbucketRepository struct {
	UUID       string  `json:"uuid"`
	FullName   string  `json:"fullName"`
	MainBranch *string `json:"mainBranch"`
}

func bitbucketUnavailable() error {
	return pipesFailure(http.StatusServiceUnavailable, bitbucketUnavailableCode, bitbucketUnavailableMessage)
}

func isWorkOSNotFound(err error) bool {
	var apiErr *workos.APIError
	return errors.As(err, &apiErr) && apiErr.StatusCode == http.StatusNotFound
}

func (api *pipesAPI) bitbucketStatus(ctx context.Context, actor pipesActor) (bitbucketConnection, error) {
	if api.accounts == nil {
		return bitbucketConnection{}, bitbucketUnavailable()
	}
	account, err := api.accounts.GetOrganizationConnectedAccount(ctx, actor.workosOrganizationID, bitbucketPipesSlug)
	if isWorkOSNotFound(err) {
		return bitbucketConnection{}, nil
	}
	if err != nil || account == nil {
		return bitbucketConnection{}, bitbucketUnavailable()
	}
	var status bitbucketConnection
	if account.EstablishedByUserID != nil {
		status.establishedBy = *account.EstablishedByUserID
	}
	status.ConnectorLeft = account.StateReason != nil && *account.StateReason == pipesEstablisherLeft
	status.Connected = account.State == workos.ConnectedAccountStateConnected && status.establishedBy != ""
	status.NeedsReconnect = account.State == workos.ConnectedAccountStateNeedsReauthorization || status.ConnectorLeft
	if account.AccountDisplayName != nil {
		if name := strings.TrimSpace(*account.AccountDisplayName); name != "" {
			status.AccountName = &name
		}
	}
	return status, nil
}

func (api *pipesAPI) getBitbucketConnection(r *http.Request, actor pipesActor) (any, int, error) {
	status, err := api.bitbucketStatus(r.Context(), actor)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"bitbucketConnection": status}, http.StatusOK, nil
}

// getBitbucketAuthorizeURL is where an admin signs in to connect Bitbucket for the whole workspace.
func (api *pipesAPI) getBitbucketAuthorizeURL(r *http.Request, actor pipesActor) (any, int, error) {
	if api.accounts == nil {
		return nil, 0, bitbucketUnavailable()
	}
	owner := workos.CreateDataIntegrationOwnershipOrganization
	params := &workos.PipesAuthorizeDataIntegrationParams{
		UserID:          actor.workosUserID,
		OrganizationID:  &actor.workosOrganizationID,
		ConnectionOwner: &owner,
	}
	if returnTo := pipesReturnTo(r, actor, bitbucketPipesSlug); returnTo != "" {
		params.ReturnTo = &returnTo
	}
	result, err := api.accounts.AuthorizeDataIntegration(r.Context(), bitbucketPipesSlug, params)
	if err != nil || result == nil || strings.TrimSpace(result.URL) == "" {
		return nil, 0, bitbucketUnavailable()
	}
	return map[string]any{"url": strings.TrimSpace(result.URL)}, http.StatusOK, nil
}

// deleteBitbucketConnection removes the shared connection; already gone counts as done.
func (api *pipesAPI) deleteBitbucketConnection(r *http.Request, actor pipesActor) (any, int, error) {
	if api.accounts == nil {
		return nil, 0, bitbucketUnavailable()
	}
	err := api.accounts.DeleteOrganizationConnectedAccount(r.Context(), actor.workosOrganizationID, bitbucketPipesSlug)
	if err != nil && !isWorkOSNotFound(err) {
		return nil, 0, bitbucketUnavailable()
	}
	api.publishIntegrationActivity(r.Context(), actor, "integration_disconnected", bitbucketPipesSlug)
	return nil, http.StatusNoContent, nil
}

// listBitbucketRepositories lists what the shared connection can read, the most recently updated
// first. It is empty with connected false when Bitbucket has to be connected first.
func (api *pipesAPI) listBitbucketRepositories(r *http.Request, actor pipesActor) (any, int, error) {
	ctx := r.Context()
	disconnected := map[string]any{"connected": false, "repositories": []bitbucketRepository{}}
	status, err := api.bitbucketStatus(ctx, actor)
	if err != nil {
		return nil, 0, err
	}
	if !status.Connected || status.NeedsReconnect {
		return disconnected, http.StatusOK, nil
	}
	token, err := api.accessTokenFor(ctx, pipesAccountRef{
		workosOrganizationID: actor.workosOrganizationID,
		workosUserID:         status.establishedBy,
		organizationOwned:    true,
	}, bitbucketPipesSlug)
	if err != nil {
		var failure *pipesError
		if errors.As(err, &failure) && failure.status != http.StatusServiceUnavailable {
			return disconnected, http.StatusOK, nil
		}
		return nil, 0, bitbucketUnavailable()
	}
	repositories, err := api.fetchBitbucketRepositories(ctx, token)
	if err != nil {
		return nil, 0, pipesFailure(http.StatusServiceUnavailable, bitbucketUnavailableCode, "Bitbucket couldn't be reached. Try again shortly.")
	}
	return map[string]any{"connected": true, "repositories": repositories}, http.StatusOK, nil
}

func (api *pipesAPI) fetchBitbucketRepositories(ctx context.Context, token string) ([]bitbucketRepository, error) {
	query := url.Values{
		"role":    {"member"},
		"pagelen": {"100"},
		"sort":    {"-updated_on"},
		"fields":  {"next,values.uuid,values.full_name,values.name,values.mainbranch.name"},
	}
	next := bitbucketAPIOrigin + "/2.0/repositories?" + query.Encode()
	repositories := []bitbucketRepository{}
	for page := 0; next != "" && page < bitbucketRepositoryPages; page++ {
		target, err := url.Parse(next)
		// The next link is followed only on the API's own origin, so the token never goes elsewhere.
		if err != nil || target.Scheme+"://"+target.Host != bitbucketAPIOrigin {
			return nil, errors.New("bitbucket gave a link to another host")
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, target.String(), nil)
		if err != nil {
			return nil, err
		}
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("Accept", "application/json")
		status, _, body, err := api.sendIntegration(req)
		if err != nil {
			return nil, err
		}
		if status < 200 || status >= 300 {
			return nil, errors.New("bitbucket refused the repository list")
		}
		var result struct {
			Next   string `json:"next"`
			Values []struct {
				UUID       string `json:"uuid"`
				FullName   string `json:"full_name"`
				MainBranch *struct {
					Name string `json:"name"`
				} `json:"mainbranch"`
			} `json:"values"`
		}
		if err := json.Unmarshal(body, &result); err != nil {
			return nil, err
		}
		for _, value := range result.Values {
			repository := bitbucketRepository{UUID: strings.TrimSpace(value.UUID), FullName: strings.TrimSpace(value.FullName)}
			if repository.UUID == "" || repository.FullName == "" {
				continue
			}
			if value.MainBranch != nil {
				if name := strings.TrimSpace(value.MainBranch.Name); name != "" {
					repository.MainBranch = &name
				}
			}
			repositories = append(repositories, repository)
		}
		next = strings.TrimSpace(result.Next)
	}
	return repositories, nil
}
