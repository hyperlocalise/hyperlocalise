package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
)

// registerMarketing adds the content pickers for Braze, Customer.io, Iterable, Loops, HubSpot
// and Mailchimp. Their settings are under /pipes/{provider}/settings.
func (api *pipesAPI) registerMarketing(mux *http.ServeMux, verifier SessionVerifier) {
	route := func(path string, fn func(*http.Request, pipesActor) (any, int, error)) {
		registerAuthenticated(mux, verifier, "GET "+orgRoutePrefix+path, api.handle(fn))
	}
	route("/braze/library", api.getBrazeLibrary)
	route("/braze/campaigns", api.getBrazeCampaigns)
	route("/customer-io/broadcasts", api.getCustomerIoList("broadcasts", "/broadcasts?limit=100", "broadcasts"))
	route("/customer-io/campaigns", api.getCustomerIoList("campaigns", "/campaigns?limit=100", "campaigns"))
	route("/customer-io/newsletters", api.getCustomerIoList("newsletters", "/newsletters?limit=100", "newsletters"))
	route("/customer-io/transactional", api.getCustomerIoList("transactionalMessages", "/transactional?limit=100", "messages", "transactional"))
	route("/customer-io/actions", api.getCustomerIoActions)
	route("/iterable/library", api.getIterableLibrary)
	route("/loops/library", api.getLoopsLibrary)
	route("/hubspot/library", api.getHubspotLibrary)
	route("/mailchimp/library", api.getMailchimpLibrary)
}

// marketingProvider holds what differs between providers when a connection fails.
type marketingProvider struct {
	slug       string
	codePrefix string
	name       string
	// connectStatus answers a member who has no working connection.
	connectStatus int
}

var (
	brazeProvider      = marketingProvider{slug: "braze", codePrefix: "braze", name: "Braze", connectStatus: http.StatusNotFound}
	customerIoProvider = marketingProvider{slug: "customer-io", codePrefix: "customer_io", name: "Customer.io", connectStatus: http.StatusNotFound}
	iterableProvider   = marketingProvider{slug: "iterable", codePrefix: "iterable", name: "Iterable", connectStatus: http.StatusNotFound}
	loopsProvider      = marketingProvider{slug: "loops", codePrefix: "loops", name: "Loops", connectStatus: http.StatusNotFound}
	hubspotProvider    = marketingProvider{slug: "hubspot", codePrefix: "hubspot", name: "HubSpot", connectStatus: http.StatusBadRequest}
	mailchimpProvider  = marketingProvider{slug: "mailchimp", codePrefix: "mailchimp", name: "Mailchimp", connectStatus: http.StatusBadRequest}
)

func (p marketingProvider) failure(status int, code, message string) error {
	return pipesFailure(status, p.codePrefix+"_"+code, message)
}

// reconnect answers a member whose connection no longer works.
func (p marketingProvider) reconnect() error {
	return p.failure(p.connectStatus, "pipes_needs_reauthorization", "Reconnect "+p.name+" in Integrations, then try again.")
}

// connectionFailure names the provider in a failure to read the member's connection.
func (p marketingProvider) connectionFailure(err error) error {
	var failure *pipesError
	if !errors.As(err, &failure) {
		return err
	}
	switch failure.code {
	case "pipes_not_connected":
		return p.failure(p.connectStatus, "not_connected", "Connect "+p.name+" in Integrations before using it.")
	case "pipes_needs_reauthorization":
		return p.reconnect()
	case "pipes_unavailable":
		return p.failure(http.StatusServiceUnavailable, "pipes_unavailable", p.name+" isn't available right now. Contact support if this continues.")
	default:
		return err
	}
}

// listFailure logs why a picker's request to the provider failed and returns what the member sees.
func (p marketingProvider) listFailure(ctx context.Context, list string, err error) error {
	slog.WarnContext(ctx, "marketing_library_list_failed", "provider", p.slug, "list", list, "error", err)
	var rejected *marketingStatusError
	if errors.As(err, &rejected) && (rejected.status == http.StatusUnauthorized || rejected.status == http.StatusForbidden) {
		switch p.slug {
		case mailchimpProvider.slug:
			return mailchimpCredentialsInvalid()
		case brazeProvider.slug, iterableProvider.slug, loopsProvider.slug:
			return p.failure(http.StatusBadRequest, "credentials_invalid", p.name+" rejected the saved API key. Check the key and its permissions in Integrations.")
		case hubspotProvider.slug:
			return p.reconnect()
		}
	}
	code := "temporarily_unavailable"
	if p.slug == hubspotProvider.slug {
		code = "pipes_unavailable"
	}
	return p.failure(http.StatusServiceUnavailable, code, p.name+" did not accept the request. Wait a moment and try again.")
}

// marketingStatusError is an answer outside 2xx from a provider. It leaves out the body, which can
// hold customer content.
type marketingStatusError struct {
	status int
	path   string
}

func (e *marketingStatusError) Error() string {
	return fmt.Sprintf("request to %s failed with status %d", e.path, e.status)
}

// marketingClient reads one provider's API with the member's credential.
type marketingClient struct {
	api          *pipesAPI
	baseURL      string
	header       string
	credential   string
	maxBodyBytes int64
}

func (api *pipesAPI) bearerClient(baseURL, token string) marketingClient {
	return marketingClient{
		api: api, baseURL: baseURL, header: "Authorization",
		credential: "Bearer " + strings.TrimSpace(token), maxBodyBytes: integrationMaxBodyBytes,
	}
}

func (c marketingClient) get(ctx context.Context, path string) (int, []byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+path, nil)
	if err != nil {
		return 0, nil, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set(c.header, c.credential)
	status, _, body, err := c.api.sendIntegrationUpTo(req, c.maxBodyBytes)
	return status, body, err
}

// getOK returns the body of a 2xx answer.
func (c marketingClient) getOK(ctx context.Context, path string) ([]byte, error) {
	status, body, err := c.get(ctx, path)
	if err != nil {
		return nil, err
	}
	if status < 200 || status > 299 {
		return nil, &marketingStatusError{status: status, path: strings.SplitN(path, "?", 2)[0]}
	}
	return body, nil
}

func (c marketingClient) getJSON(ctx context.Context, path string, dest any) error {
	body, err := c.getOK(ctx, path)
	if err != nil {
		return err
	}
	if err := json.Unmarshal(body, dest); err != nil {
		return fmt.Errorf("read response from %s: %w", strings.SplitN(path, "?", 2)[0], err)
	}
	return nil
}

// marketingItem is one row of a picker.
type marketingItem struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// optionalQueryID reads an optional id query parameter. maxLength 0 means no limit.
func optionalQueryID(r *http.Request, name string, maxLength int) (string, error) {
	if !r.URL.Query().Has(name) {
		return "", nil
	}
	return requiredQueryID(r, name, maxLength)
}

func requiredQueryID(r *http.Request, name string, maxLength int) (string, error) {
	value := strings.TrimSpace(r.URL.Query().Get(name))
	if value == "" || (maxLength > 0 && utf16Length(value) > maxLength) {
		return "", invalidMarketingQuery()
	}
	return value, nil
}

func invalidMarketingQuery() error {
	return pipesFailure(http.StatusBadRequest, "invalid_query_params", "Query parameters are invalid.")
}
