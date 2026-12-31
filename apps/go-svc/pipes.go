package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/browserorigin"
	"github.com/workos/workos-go/v11"
	"golang.org/x/sync/errgroup"
)

const (
	pipesBodyLimit      = 64 << 10
	pipesRequestTimeout = 30 * time.Second
)

// pipesProviderSlugs mirrors PIPES_PROVIDER_SLUGS in apps/hyperlocalise-web/src/lib/pipes/providers.ts.
var pipesProviderSlugs = []string{
	"ahrefs",
	"atlassian",
	"bitbucket",
	"braze",
	"customer-io",
	"gitlab",
	"google-drive",
	"google-search-console",
	"hubspot",
	"intercom",
	"iterable",
	"jira",
	"linear",
	lokalisePipesSlug,
	"loops",
	"mailchimp",
	"notion",
	phrasePipesSlug,
	phraseUSPipesSlug,
	"resend",
	"sanity",
	"sendgrid",
	"similarweb",
	smartlingPipesSlug,
	"storyblok",
	"webflow",
}

var pipesProviderSet = func() map[string]struct{} {
	set := make(map[string]struct{}, len(pipesProviderSlugs))
	for _, slug := range pipesProviderSlugs {
		set[slug] = struct{}{}
	}
	return set
}()

type pipesAPI struct {
	pool        dictionaryPool
	membership  organizationMembershipLookup
	accounts    pipesAccounts
	driveHTTP   googleDriveHTTP
	activityLog activityLogPublisher
	// providerHTTP calls the connected provider's own API. Nil uses a client with a timeout.
	providerHTTP integrationHTTP
	autumn       *autumn.Client
	analytics    memberProductUsageTracker
}

// publishIntegrationActivity records a Pipes provider connecting or disconnecting. The provider
// slug is the connection id: a workspace has one connection per Pipes provider.
func (api *pipesAPI) publishIntegrationActivity(ctx context.Context, actor pipesActor, eventType, provider string) {
	api.publishConnectionActivity(ctx, actor, eventType, provider, provider)
}

// publishConnectionActivity logs a change to one saved connection. A provider with a single
// connection per person or workspace uses its own name as the connection id.
func (api *pipesAPI) publishConnectionActivity(ctx context.Context, actor pipesActor, eventType, kind, connectionID string) {
	publishActivityEvent(ctx, api.activityLog, "pipes", activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      eventType,
		OrganizationID: actor.organizationID,
		Payload: map[string]any{
			"connectionId":    connectionID,
			"integrationKind": kind,
		},
		TargetID:   connectionID,
		TargetKind: "integration",
	})
}

type pipesActor struct {
	userID, organizationID, workosOrganizationID, role, workosUserID string
}

func (a pipesActor) canRead() bool {
	return authz.HasCapability(a.role, "integrations:read") || authz.HasCapability(a.role, "integrations:write")
}

func (a pipesActor) canWrite() bool {
	return authz.HasCapability(a.role, "integrations:write")
}

// canConnect reports whether the person may connect, check and disconnect their own account with
// provider. Issues in Linear and Jira are created as the person who sends the finding or query, so
// everyone who may send them needs an account of their own there. Everyone who works on jobs opens
// the workspace's TMS as themselves.
func (a pipesActor) canConnect(provider string) bool {
	switch {
	case a.canWrite():
		return true
	case provider == linearPipesSlug || provider == jiraPipesSlug:
		return authz.HasCapability(a.role, "reviews:approve")
	case isTMSPipesSlug(provider):
		return authz.HasCapability(a.role, "jobs:read")
	default:
		return false
	}
}

type pipesError struct {
	status        int
	code, message string
	details       any
}

func (e *pipesError) Error() string { return e.code }

func pipesFailure(status int, code, message string) error {
	return &pipesError{status: status, code: code, message: message}
}

type pipesAccounts interface {
	GetUserConnectedAccount(ctx context.Context, userID, slug string, params *workos.PipesGetUserConnectedAccountParams) (*workos.ConnectedAccount, error)
	DeleteUserConnectedAccount(ctx context.Context, userID, slug string, params *workos.PipesDeleteUserConnectedAccountParams) error
	AuthorizeDataIntegration(ctx context.Context, slug string, params *workos.PipesAuthorizeDataIntegrationParams) (*workos.DataIntegrationAuthorizeURLResponse, error)
	GetDataIntegration(ctx context.Context, slug string) (*workos.DataIntegration, error)
	ListUserDataProviders(ctx context.Context, userID string, params *workos.PipesListUserDataProvidersParams) (*workos.DataIntegrationsListResponse, error)
	UpdateDataIntegrationAPIKey(ctx context.Context, slug string, params *workos.PipesUpdateDataIntegrationAPIKeyParams) (*workos.ConnectedAccount, error)
	GetAccessToken(ctx context.Context, provider string, params *workos.PipesGetAccessTokenParams) (*workos.DataIntegrationAccessTokenResponse, error)
	CreateDataIntegrationCredential(ctx context.Context, slug string, params *workos.PipesCreateDataIntegrationCredentialParams) (*workos.DataIntegrationCredentialsResponse, error)
	GetOrganizationConnectedAccount(ctx context.Context, organizationID, slug string) (*workos.ConnectedAccount, error)
	DeleteOrganizationConnectedAccount(ctx context.Context, organizationID, slug string) error
}

type livePipesAccounts struct {
	client *workos.Client
}

func (a livePipesAccounts) GetUserConnectedAccount(ctx context.Context, userID, slug string, params *workos.PipesGetUserConnectedAccountParams) (*workos.ConnectedAccount, error) {
	return a.client.Pipes().GetUserConnectedAccount(ctx, userID, slug, params)
}

func (a livePipesAccounts) DeleteUserConnectedAccount(ctx context.Context, userID, slug string, params *workos.PipesDeleteUserConnectedAccountParams) error {
	return a.client.Pipes().DeleteUserConnectedAccount(ctx, userID, slug, params)
}

func (a livePipesAccounts) AuthorizeDataIntegration(ctx context.Context, slug string, params *workos.PipesAuthorizeDataIntegrationParams) (*workos.DataIntegrationAuthorizeURLResponse, error) {
	return a.client.Pipes().AuthorizeDataIntegration(ctx, slug, params)
}

func (a livePipesAccounts) GetDataIntegration(ctx context.Context, slug string) (*workos.DataIntegration, error) {
	return a.client.Pipes().GetDataIntegration(ctx, slug)
}

func (a livePipesAccounts) ListUserDataProviders(ctx context.Context, userID string, params *workos.PipesListUserDataProvidersParams) (*workos.DataIntegrationsListResponse, error) {
	return a.client.Pipes().ListUserDataProviders(ctx, userID, params)
}

func (a livePipesAccounts) UpdateDataIntegrationAPIKey(ctx context.Context, slug string, params *workos.PipesUpdateDataIntegrationAPIKeyParams) (*workos.ConnectedAccount, error) {
	return a.client.Pipes().UpdateDataIntegrationAPIKey(ctx, slug, params)
}

func (a livePipesAccounts) GetAccessToken(ctx context.Context, provider string, params *workos.PipesGetAccessTokenParams) (*workos.DataIntegrationAccessTokenResponse, error) {
	return a.client.Pipes().GetAccessToken(ctx, provider, params)
}

func (a livePipesAccounts) CreateDataIntegrationCredential(ctx context.Context, slug string, params *workos.PipesCreateDataIntegrationCredentialParams) (*workos.DataIntegrationCredentialsResponse, error) {
	return a.client.Pipes().CreateDataIntegrationCredential(ctx, slug, params)
}

func (a livePipesAccounts) GetOrganizationConnectedAccount(ctx context.Context, organizationID, slug string) (*workos.ConnectedAccount, error) {
	return a.client.Pipes().GetOrganizationConnectedAccount(ctx, organizationID, slug, &workos.PipesGetOrganizationConnectedAccountParams{})
}

func (a livePipesAccounts) DeleteOrganizationConnectedAccount(ctx context.Context, organizationID, slug string) error {
	return a.client.Pipes().DeleteOrganizationConnectedAccount(ctx, organizationID, slug, &workos.PipesDeleteOrganizationConnectedAccountParams{})
}

type pipesStatus struct {
	Provider             string  `json:"provider"`
	Connected            bool    `json:"connected"`
	NeedsReauthorization bool    `json:"needsReauthorization"`
	APIKeyLast4          *string `json:"apiKeyLast4"`
}

type pipesAvailability struct {
	WorkosConfigured     bool     `json:"workosConfigured"`
	ProviderConfigured   bool     `json:"providerConfigured"`
	ProviderEnabled      bool     `json:"providerEnabled"`
	SupportedAuthMethods []string `json:"supportedAuthMethods"`
}

func pipesJSON(ctx context.Context, w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if value == nil {
		return
	}
	if err := json.NewEncoder(w).Encode(value); err != nil {
		slog.WarnContext(ctx, "pipes_response_write_failed")
	}
}

func writePipesError(w http.ResponseWriter, r *http.Request, phase string, err error) {
	var failure *pipesError
	if !errors.As(err, &failure) {
		logRequestFailure(r, "pipes_request_failed", phase, err)
		failure = &pipesError{status: http.StatusInternalServerError, code: "internal_error", message: "Internal server error"}
	} else {
		logRequestFailure(r, "pipes_request_failed", phase, err, "status", failure.status, "code", failure.code)
	}
	body := map[string]any{"error": failure.code, "message": failure.message}
	if failure.details != nil {
		body["details"] = failure.details
	}
	pipesJSON(r.Context(), w, failure.status, body)
}

func isPipesProviderSlug(value string) bool {
	_, ok := pipesProviderSet[value]
	return ok
}

func (api *pipesAPI) register(mux *http.ServeMux, verifier SessionVerifier) {
	base := orgRoutePrefix + "/pipes"
	route := func(pattern string, fn func(*http.Request, pipesActor) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.handle(fn))
	}
	route("GET "+base, api.listPipes)
	route("GET "+base+"/{provider}", api.getPipe)
	route("GET "+base+"/{provider}/availability", api.getAvailability)
	route("GET "+base+"/{provider}/authorize-url", api.getAuthorizeURL)
	route("PUT "+base+"/{provider}", api.putAPIKey)
	route("DELETE "+base+"/{provider}", api.deletePipe)
	route("GET "+base+"/{provider}/settings", api.getSettings)
	route("PUT "+base+"/{provider}/settings", api.putSettings)
	api.registerGoogleDrive(mux, verifier)
	api.registerNotion(mux, verifier)
	api.registerMarketing(mux, verifier)
	api.registerCMS(mux, verifier)
	api.registerDevTools(mux, verifier)
}

// handle asks for integrations:write on a write and integrations:read on a read. A route for one
// provider also allows everyone who may connect it.
func (api *pipesAPI) handle(fn func(*http.Request, pipesActor) (any, int, error)) http.Handler {
	return api.handleCapability("", fn)
}

// handleCapability is for a route that needs a capability other than the one handle picks.
func (api *pipesAPI) handleCapability(capability string, fn func(*http.Request, pipesActor) (any, int, error)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if denyBrowserMutation(r) {
			writePipesError(w, r, "origin_guard", pipesFailure(http.StatusForbidden, "forbidden", "Cross-origin request denied"))
			return
		}
		if api.pool == nil {
			writePipesError(w, r, "availability", pipesFailure(http.StatusServiceUnavailable, "pipes_unavailable", "Pipes service unavailable"))
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), pipesRequestTimeout)
		defer cancel()
		r = r.WithContext(ctx)
		claims, ok := ctx.Value(authContextKey{}).(AuthClaims)
		if !ok {
			writePipesError(w, r, "auth", pipesFailure(http.StatusUnauthorized, "unauthorized", "Authentication required"))
			return
		}
		actor, err := api.actor(ctx, claims, r.PathValue("organizationSlug"))
		if err != nil {
			writePipesError(w, r, "resolve_actor", err)
			return
		}
		write := r.Method != http.MethodGet && r.Method != http.MethodHead
		allowed := actor.canRead()
		switch {
		case capability != "":
			allowed = authz.HasCapability(actor.role, capability)
		case write:
			allowed = actor.canWrite()
		}
		if capability == "" && !allowed {
			allowed = actor.canConnect(r.PathValue("provider"))
		}
		if !allowed {
			writePipesError(w, r, "authorize", pipesFailure(http.StatusForbidden, "forbidden", "Insufficient permissions"))
			return
		}
		if write && r.Body != nil {
			r.Body = http.MaxBytesReader(w, r.Body, pipesBodyLimit)
		}
		value, status, err := fn(r, actor)
		if err != nil {
			writePipesError(w, r, "handle", err)
			return
		}
		if status == http.StatusNoContent {
			w.WriteHeader(status)
			return
		}
		pipesJSON(ctx, w, status, value)
	})
}

func (api *pipesAPI) actor(ctx context.Context, claims AuthClaims, slug string) (pipesActor, error) {
	resolved, err := resolveOrganizationActor(ctx, api.pool, api.membership, claims, slug)
	if err != nil {
		return pipesActor{}, mapOrganizationAccessError(err, pipesFailure)
	}
	var workosOrg string
	err = api.pool.QueryRow(ctx, `select workos_organization_id from organizations where id=$1`, resolved.OrganizationID).Scan(&workosOrg)
	if err != nil {
		return pipesActor{}, err
	}
	return pipesActor{
		userID:               resolved.UserID,
		organizationID:       resolved.OrganizationID,
		workosOrganizationID: workosOrg,
		role:                 resolved.Role,
		workosUserID:         claims.UserID,
	}, nil
}

func (api *pipesAPI) listPipes(r *http.Request, actor pipesActor) (any, int, error) {
	statuses := make([]pipesStatus, len(pipesProviderSlugs))
	group, ctx := errgroup.WithContext(r.Context())
	var mu sync.Mutex
	for i, slug := range pipesProviderSlugs {
		group.Go(func() error {
			status, err := api.connectionStatus(ctx, actor, slug)
			if err != nil {
				return err
			}
			mu.Lock()
			statuses[i] = status
			mu.Unlock()
			return nil
		})
	}
	if err := group.Wait(); err != nil {
		return nil, 0, err
	}
	return map[string]any{
		"pipes":     statuses,
		"canManage": actor.canWrite(),
	}, http.StatusOK, nil
}

func (api *pipesAPI) getPipe(r *http.Request, actor pipesActor) (any, int, error) {
	provider := r.PathValue("provider")
	if !isPipesProviderSlug(provider) {
		return nil, 0, pipesFailure(http.StatusNotFound, "unknown_pipes_provider", "Unknown Pipes provider")
	}
	status, err := api.connectionStatus(r.Context(), actor, provider)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"pipe": status}, http.StatusOK, nil
}

func (api *pipesAPI) getAvailability(r *http.Request, actor pipesActor) (any, int, error) {
	provider := r.PathValue("provider")
	if !isPipesProviderSlug(provider) {
		return nil, 0, pipesFailure(http.StatusNotFound, "unknown_pipes_provider", "Unknown Pipes provider")
	}
	availability, err := api.providerAvailability(r.Context(), actor, provider)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"availability": availability}, http.StatusOK, nil
}

func (api *pipesAPI) getAuthorizeURL(r *http.Request, actor pipesActor) (any, int, error) {
	provider := r.PathValue("provider")
	if !actor.canConnect(provider) {
		return nil, 0, pipesFailure(http.StatusForbidden, "forbidden", "Insufficient permissions")
	}
	if !isPipesProviderSlug(provider) {
		return nil, 0, pipesFailure(http.StatusNotFound, "unknown_pipes_provider", "Unknown Pipes provider")
	}
	availability, err := api.providerAvailability(r.Context(), actor, provider)
	if err != nil {
		return nil, 0, err
	}
	if !pipesSupportsOAuth(availability) {
		return nil, 0, pipesFailure(http.StatusServiceUnavailable, "pipes_oauth_unavailable", "This integration connects with an API key, not by signing in.")
	}
	if api.accounts == nil {
		return nil, 0, pipesFailure(http.StatusServiceUnavailable, "pipes_unavailable", pipesUnavailableMessage)
	}
	orgID := actor.workosOrganizationID
	returnTo := pipesReturnTo(r, actor, provider)
	params := &workos.PipesAuthorizeDataIntegrationParams{
		UserID:         actor.workosUserID,
		OrganizationID: &orgID,
	}
	if returnTo != "" {
		params.ReturnTo = &returnTo
	}
	result, err := api.accounts.AuthorizeDataIntegration(r.Context(), provider, params)
	if err != nil {
		return nil, 0, mapPipesWorkosError(err, "pipes_unavailable", pipesUnavailableMessage)
	}
	url := ""
	if result != nil {
		url = strings.TrimSpace(result.URL)
	}
	if url == "" {
		return nil, 0, pipesFailure(http.StatusServiceUnavailable, "pipes_unavailable", pipesUnavailableMessage)
	}
	return map[string]any{"url": url}, http.StatusOK, nil
}

func (api *pipesAPI) putAPIKey(r *http.Request, actor pipesActor) (any, int, error) {
	provider := r.PathValue("provider")
	if !isPipesProviderSlug(provider) {
		return nil, 0, pipesFailure(http.StatusNotFound, "unknown_pipes_provider", "Unknown Pipes provider")
	}
	var body struct {
		Secret string `json:"secret"`
	}
	if err := readPipesJSON(r, &body); err != nil {
		return nil, 0, err
	}
	if provider == smartlingPipesSlug {
		if err := api.checkSmartlingKey(r.Context(), actor, body.Secret); err != nil {
			return nil, 0, err
		}
	}
	status, err := api.upsertAPIKey(r.Context(), actor, provider, body.Secret)
	if err != nil {
		return nil, 0, err
	}
	// A TMS is connected when an admin turns it on for the workspace, not by each member's account.
	if !isTMSPipesSlug(provider) {
		api.publishIntegrationActivity(r.Context(), actor, "integration_connected", provider)
	}
	return map[string]any{"pipe": status}, http.StatusOK, nil
}

func (api *pipesAPI) deletePipe(r *http.Request, actor pipesActor) (any, int, error) {
	provider := r.PathValue("provider")
	if !isPipesProviderSlug(provider) {
		return nil, 0, pipesFailure(http.StatusNotFound, "unknown_pipes_provider", "Unknown Pipes provider")
	}
	if api.accounts == nil {
		return nil, 0, pipesFailure(http.StatusServiceUnavailable, "pipes_unavailable", pipesUnavailableMessage)
	}
	orgID := actor.workosOrganizationID
	err := api.accounts.DeleteUserConnectedAccount(r.Context(), actor.workosUserID, provider, &workos.PipesDeleteUserConnectedAccountParams{
		OrganizationID: &orgID,
	})
	if err != nil {
		return nil, 0, mapPipesWorkosError(err, "pipes_unavailable", pipesUnavailableMessage)
	}
	if err := api.clearProviderSettings(r.Context(), actor, provider); err != nil {
		return nil, 0, err
	}
	if !isTMSPipesSlug(provider) {
		api.publishIntegrationActivity(r.Context(), actor, "integration_disconnected", provider)
	}
	return nil, http.StatusNoContent, nil
}

func (api *pipesAPI) connectionStatus(ctx context.Context, actor pipesActor, provider string) (pipesStatus, error) {
	status := pipesStatus{Provider: provider, APIKeyLast4: nil}
	if api.accounts == nil {
		return status, pipesFailure(http.StatusServiceUnavailable, "pipes_unavailable", pipesUnavailableMessage)
	}
	orgID := actor.workosOrganizationID
	account, err := api.accounts.GetUserConnectedAccount(ctx, actor.workosUserID, provider, &workos.PipesGetUserConnectedAccountParams{
		OrganizationID: &orgID,
	})
	if err != nil {
		var apiErr *workos.APIError
		if errors.As(err, &apiErr) && apiErr.StatusCode == http.StatusNotFound {
			return status, nil
		}
		return status, pipesFailure(http.StatusServiceUnavailable, "pipes_unavailable", pipesUnavailableMessage)
	}
	if account == nil {
		return status, nil
	}
	if account.APIKeyLast4 != nil && strings.TrimSpace(*account.APIKeyLast4) != "" {
		last4 := strings.TrimSpace(*account.APIKeyLast4)
		status.APIKeyLast4 = &last4
	}
	switch account.State {
	case workos.ConnectedAccountStateNeedsReauthorization:
		status.NeedsReauthorization = true
	case workos.ConnectedAccountStateConnected:
		status.Connected = true
	}
	return status, nil
}

func (api *pipesAPI) providerAvailability(ctx context.Context, actor pipesActor, provider string) (pipesAvailability, error) {
	unavailable := pipesAvailability{SupportedAuthMethods: []string{}}
	if api.accounts == nil {
		return unavailable, nil
	}
	methods := []string{"oauth", "api_key"}
	orgID := actor.workosOrganizationID
	list, err := api.accounts.ListUserDataProviders(ctx, actor.workosUserID, &workos.PipesListUserDataProvidersParams{
		OrganizationID: &orgID,
	})
	if err == nil && list != nil {
		for _, entry := range list.Data {
			if entry == nil || entry.Slug != provider {
				continue
			}
			methods = normalizePipesAuthMethods(entry.AuthMethods)
			break
		}
	}
	integration, err := api.accounts.GetDataIntegration(ctx, provider)
	if err != nil {
		return pipesAvailability{ //nolint:nilerr // connecting is offered as not configured while WorkOS cannot answer
			WorkosConfigured:     true,
			SupportedAuthMethods: methods,
		}, nil
	}
	enabled := false
	if integration != nil {
		enabled = integration.Enabled
	}
	return pipesAvailability{
		WorkosConfigured:     true,
		ProviderConfigured:   integration != nil,
		ProviderEnabled:      enabled,
		SupportedAuthMethods: methods,
	}, nil
}

func (api *pipesAPI) upsertAPIKey(ctx context.Context, actor pipesActor, provider, secret string) (pipesStatus, error) {
	secret = strings.TrimSpace(secret)
	if secret == "" {
		return pipesStatus{}, pipesFailure(http.StatusBadRequest, "pipes_not_connected", "Paste an API key to connect.")
	}
	if api.accounts == nil {
		return pipesStatus{}, pipesFailure(http.StatusServiceUnavailable, "pipes_unavailable", pipesUnavailableMessage)
	}
	orgID := actor.workosOrganizationID
	account, err := api.accounts.UpdateDataIntegrationAPIKey(ctx, provider, &workos.PipesUpdateDataIntegrationAPIKeyParams{
		UserID:         actor.workosUserID,
		OrganizationID: &orgID,
		Secret:         secret,
	})
	if err != nil {
		return pipesStatus{}, mapPipesWorkosError(err, "pipes_unavailable", pipesUnavailableMessage)
	}
	status := pipesStatus{Provider: provider}
	if account != nil {
		if account.APIKeyLast4 != nil && strings.TrimSpace(*account.APIKeyLast4) != "" {
			last4 := strings.TrimSpace(*account.APIKeyLast4)
			status.APIKeyLast4 = &last4
		}
		switch account.State {
		case workos.ConnectedAccountStateNeedsReauthorization:
			return status, pipesFailure(http.StatusUnauthorized, "pipes_needs_reauthorization", "Reconnect this provider in Integrations, then try again.")
		case workos.ConnectedAccountStateConnected:
			status.Connected = true
		default:
			return status, pipesFailure(http.StatusNotFound, "pipes_not_connected", "Connect this provider in Integrations before using it.")
		}
	}
	if !status.Connected {
		return status, pipesFailure(http.StatusNotFound, "pipes_not_connected", "Connect this provider in Integrations before using it.")
	}
	return status, nil
}

func normalizePipesAuthMethods[T ~string](methods []T) []string {
	out := make([]string, 0, len(methods))
	seen := map[string]struct{}{}
	for _, method := range methods {
		value := string(method)
		if value != "oauth" && value != "api_key" {
			continue
		}
		if _, ok := seen[value]; ok {
			continue
		}
		seen[value] = struct{}{}
		out = append(out, value)
	}
	if len(out) == 0 {
		return []string{"oauth", "api_key"}
	}
	return out
}

func pipesSupportsOAuth(availability pipesAvailability) bool {
	return slices.Contains(availability.SupportedAuthMethods, "oauth")
}

// pipesReturnTo is where the provider's sign-in page sends the person back to. Like the web
// app did, it prefers the page they started from (an allowed browser origin, so previews and
// local dev return to themselves), then falls back to HYPERLOCALISE_PUBLIC_APP_URL.
func pipesReturnTo(r *http.Request, actor pipesActor, provider string) string {
	_ = actor
	slug := r.PathValue("organizationSlug")
	if slug == "" {
		return ""
	}
	base := pipesReturnOrigin(r)
	if base == "" {
		return ""
	}
	return base + "/org/" + url.PathEscape(slug) + "/integrations?pipesCallback=" + url.QueryEscape(provider)
}

func pipesReturnOrigin(r *http.Request) string {
	origin := strings.TrimSpace(r.Header.Get("Origin"))
	if parsed, ok := browserorigin.Parse(origin); ok && !strings.EqualFold(parsed.Host, r.Host) && browserorigin.Allowed(origin, r.Host) {
		return browserorigin.Canonical(parsed)
	}
	return strings.TrimRight(strings.TrimSpace(os.Getenv("HYPERLOCALISE_PUBLIC_APP_URL")), "/")
}

// pipesUnavailableMessage is shown to people, so it does not name the vendor behind connections.
const pipesUnavailableMessage = "Connections to this provider are not available right now."

func mapPipesWorkosError(err error, fallbackCode, fallbackMessage string) error {
	var apiErr *workos.APIError
	if errors.As(err, &apiErr) && apiErr.StatusCode == http.StatusNotFound {
		return pipesFailure(http.StatusNotFound, "pipes_not_connected", "Connect this provider in Integrations before using it.")
	}
	return pipesFailure(http.StatusServiceUnavailable, fallbackCode, fallbackMessage)
}

func readPipesJSON(r *http.Request, dest any) error {
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(dest); err != nil {
		if errors.Is(err, io.EOF) {
			return pipesFailure(http.StatusBadRequest, "invalid_pipes_payload", "Request body is required")
		}
		return pipesFailure(http.StatusBadRequest, "invalid_pipes_payload", "Request body is invalid")
	}
	return nil
}
