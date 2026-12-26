package main

import (
	"context"
	"net/http"
	"net/url"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/workos/workos-go/v11"
)

// Company sign-in: an admin of an Enterprise workspace verifies the company's domain, connects its
// identity provider for single sign-on, and connects its directory (SCIM), which adds and removes
// people. The setup itself is WorkOS's Admin Portal. These routes say how far it is and open it.
const (
	signInCapability = "workspace:manage"
	invalidSignIn    = "invalid_sign_in_payload"
)

// signInStatus is how far one domain, connection or directory is, whatever WorkOS calls it.
type signInStatus string

const (
	signInActive  signInStatus = "active"
	signInPending signInStatus = "pending"
	signInProblem signInStatus = "problem"
)

type signInItem struct {
	ID     string       `json:"id"`
	Name   string       `json:"name"`
	Status signInStatus `json:"status"`
}

type signInSetup struct {
	Domains      []signInItem `json:"domains"`
	SingleSignOn []signInItem `json:"singleSignOn"`
	UserSync     []signInItem `json:"userSync"`
}

func (s signInSetup) started() bool { return len(s.SingleSignOn)+len(s.UserSync) > 0 }

type signInView struct {
	// Available is whether the workspace may set these up: it is on Enterprise, or it already has them.
	Available bool `json:"available"`
	signInSetup
}

// signInPortalIntents are the steps of the page and the WorkOS setup page of each.
var signInPortalIntents = map[string]workos.GenerateLinkIntent{
	"domains":        workos.GenerateLinkIntentDomainVerification,
	"single_sign_on": workos.GenerateLinkIntentSSO,
	"user_sync":      workos.GenerateLinkIntentDsync,
}

type signInProvider interface {
	Setup(ctx context.Context, workosOrganizationID string) (signInSetup, error)
	PortalLink(ctx context.Context, workosOrganizationID, userID, returnURL string, intent workos.GenerateLinkIntent) (string, error)
}

func (api *settingsAPI) registerSignIn(route func(string, string, settingsHandler)) {
	path := orgRoutePrefix + "/sign-in"
	route("GET "+path, signInCapability, api.getSignIn)
	route("POST "+path+"/portal-link", signInCapability, api.createSignInPortalLink)
}

func (api *settingsAPI) getSignIn(r *http.Request, actor organizationActor) (any, int, error) {
	_, view, err := api.loadSignIn(r.Context(), actor)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"signIn": view}, http.StatusOK, nil
}

func (api *settingsAPI) createSignInPortalLink(r *http.Request, actor organizationActor) (any, int, error) {
	var body struct {
		Step string `json:"step"`
	}
	if err := decodeSettingsBody(r, &body, invalidSignIn); err != nil {
		return nil, 0, err
	}
	intent, ok := signInPortalIntents[body.Step]
	if !ok {
		return nil, 0, settingsBadRequest(invalidSignIn, "step must be domains, single_sign_on or user_sync")
	}
	workosOrganizationID, view, err := api.loadSignIn(r.Context(), actor)
	if err != nil {
		return nil, 0, err
	}
	if !view.Available {
		return nil, 0, settingsFailure(http.StatusForbidden, "enterprise_plan_required", "Single sign-on and user sync need the Enterprise plan.")
	}
	returnURL := pipesReturnOrigin(r) + "/org/" + url.PathEscape(r.PathValue("organizationSlug")) + "/settings/sign-in"
	link, err := api.signIn.PortalLink(r.Context(), workosOrganizationID, actor.UserID, returnURL, intent)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"url": link}, http.StatusCreated, nil
}

func (api *settingsAPI) loadSignIn(ctx context.Context, actor organizationActor) (string, signInView, error) {
	if api.signIn == nil {
		return "", signInView{}, settingsFailure(http.StatusServiceUnavailable, "sign_in_unavailable", "Sign-in settings are not available on this server.")
	}
	var workosOrganizationID string
	if err := api.pool.QueryRow(ctx, `select workos_organization_id from organizations where id = $1`,
		actor.OrganizationID).Scan(&workosOrganizationID); err != nil {
		return "", signInView{}, err
	}
	setup, err := api.signIn.Setup(ctx, workosOrganizationID)
	if err != nil {
		return "", signInView{}, err
	}
	view := signInView{Available: setup.started(), signInSetup: setup}
	if !view.Available {
		if view.Available, err = api.onEnterprise(ctx, actor.OrganizationID); err != nil {
			return "", signInView{}, err
		}
	}
	return workosOrganizationID, view, nil
}

// onEnterprise reports whether the workspace's plan is Enterprise. A server without billing has no
// plans, so nothing is held back there.
func (api *settingsAPI) onEnterprise(ctx context.Context, organizationID string) (bool, error) {
	if api.autumn == nil || !api.autumn.HasSecretKey() {
		return true, nil
	}
	customer, err := api.autumn.GetCustomer(ctx, organizationID, "subscriptions.plan")
	if autumn.IsNotFound(err) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return billingSnapshotFromCustomer(customer).PlanID == autumn.PlanEnterprise, nil
}

type workosSignIn struct {
	client *workos.Client
}

func (s workosSignIn) Setup(ctx context.Context, workosOrganizationID string) (signInSetup, error) {
	setup := signInSetup{Domains: []signInItem{}, SingleSignOn: []signInItem{}, UserSync: []signInItem{}}
	organization, err := s.client.Organizations().Get(ctx, workosOrganizationID)
	if err != nil {
		return signInSetup{}, err
	}
	for _, domain := range organization.Domains {
		if domain == nil {
			continue
		}
		setup.Domains = append(setup.Domains, signInItem{ID: domain.ID, Name: domain.Domain, Status: domainStatus(domain.State)})
	}
	connections := s.client.SSO().ListConnections(ctx, &workos.SSOListConnectionsParams{OrganizationID: &workosOrganizationID})
	for connections.Next() {
		connection := connections.Current()
		if connection == nil || connection.State == workos.ConnectionStateDeleting {
			continue
		}
		setup.SingleSignOn = append(setup.SingleSignOn, signInItem{ID: connection.ID, Name: connection.Name, Status: connectionStatus(connection.State)})
	}
	if err := connections.Err(); err != nil {
		return signInSetup{}, err
	}
	directories := s.client.DirectorySync().List(ctx, &workos.DirectorySyncListParams{OrganizationID: &workosOrganizationID})
	for directories.Next() {
		directory := directories.Current()
		if directory == nil || directory.State == workos.DirectoryStateDeleting {
			continue
		}
		setup.UserSync = append(setup.UserSync, signInItem{ID: directory.ID, Name: directory.Name, Status: directoryStatus(directory.State)})
	}
	return setup, directories.Err()
}

func domainStatus(state *workos.OrganizationDomainState) signInStatus {
	if state == nil {
		return signInPending
	}
	switch *state {
	case workos.OrganizationCreatedDataDomainStateVerified, workos.OrganizationCreatedDataDomainStateLegacyVerified:
		return signInActive
	case workos.OrganizationCreatedDataDomainStateFailed:
		return signInProblem
	default:
		return signInPending
	}
}

func connectionStatus(state workos.ConnectionState) signInStatus {
	switch state {
	case workos.ConnectionStateActive:
		return signInActive
	case workos.ConnectionStateInactive:
		return signInProblem
	default:
		return signInPending
	}
}

func directoryStatus(state workos.DirectoryState) signInStatus {
	switch state {
	case workos.DirectoryStateLinked:
		return signInActive
	case workos.DirectoryStateInvalidCredentials:
		return signInProblem
	default:
		return signInPending
	}
}

func (s workosSignIn) PortalLink(ctx context.Context, workosOrganizationID, userID, returnURL string, intent workos.GenerateLinkIntent) (string, error) {
	link, err := s.client.AdminPortal().GenerateLink(ctx, &workos.AdminPortalGenerateLinkParams{
		Organization:   workosOrganizationID,
		Intent:         &intent,
		ReturnURL:      &returnURL,
		SuccessURL:     &returnURL,
		ExternalUserID: &userID,
	})
	if err != nil {
		return "", err
	}
	return link.Link, nil
}
