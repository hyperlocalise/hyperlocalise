package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
	"github.com/workos/workos-go/v11"
)

const (
	noWorkosItems = `{"object":"list","data":[],"list_metadata":{"before":null,"after":null}}`
	connectionsOK = `{"object":"list","data":[
		{"object":"connection","id":"conn_1","name":"Acme Okta","state":"active","domains":[]},
		{"object":"connection","id":"conn_2","name":"Old Okta","state":"inactive","domains":[]},
		{"object":"connection","id":"conn_3","name":"Leaving","state":"deleting","domains":[]}
	],"list_metadata":{"before":null,"after":null}}`
	directoriesOK = `{"object":"list","data":[
		{"object":"directory","id":"dir_1","name":"Acme people","state":"linked"},
		{"object":"directory","id":"dir_2","name":"Broken","state":"invalid_credentials"},
		{"object":"directory","id":"dir_3","name":"New","state":"validating"}
	],"list_metadata":{"before":null,"after":null}}`
)

type workosSignInServer struct {
	connections, directories string
	fail                     bool
	portalRequest            map[string]any
}

func (s *workosSignInServer) provider(t *testing.T, workosOrganizationID string) signInProvider {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if s.fail {
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`{"message":"refused"}`))
			return
		}
		switch r.URL.Path {
		case "/organizations/" + workosOrganizationID:
			_, _ = w.Write([]byte(`{"object":"organization","id":"` + workosOrganizationID + `","name":"Acme","domains":[
				{"object":"organization_domain","id":"dom_1","domain":"acme.com","state":"verified"},
				{"object":"organization_domain","id":"dom_2","domain":"acme.dev","state":"pending"}]}`))
		case "/connections":
			if r.URL.Query().Get("organization_id") != workosOrganizationID {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			_, _ = w.Write([]byte(s.connections))
		case "/directories":
			if r.URL.Query().Get("organization_id") != workosOrganizationID {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			_, _ = w.Write([]byte(s.directories))
		case "/portal/generate_link":
			raw, _ := io.ReadAll(r.Body)
			_ = json.Unmarshal(raw, &s.portalRequest)
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write([]byte(`{"link":"https://setup.workos.test/portal?token=abc"}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	t.Cleanup(server.Close)
	return workosSignIn{client: workos.NewClient("sk_test", workos.WithBaseURL(server.URL), workos.WithMaxRetries(0))}
}

func autumnOnPlan(t *testing.T, planID string) *autumn.Client {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"id":"cus_1","subscriptions":[{"plan_id":"` + planID + `","status":"active"}]}`))
	}))
	t.Cleanup(server.Close)
	client, err := autumn.NewClient(autumn.Config{SecretKey: "k", BaseURL: server.URL, HTTPClient: server.Client()})
	require.NoError(t, err)
	return client
}

func TestSignInShowsHowFarTheSetupIs(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api, _ := newSettingsTestAPI(scope, "admin")
	server := &workosSignInServer{connections: connectionsOK, directories: directoriesOK}
	api.signIn = server.provider(t, scope.WorkOSOrganizationID)
	// A workspace that already has a connection keeps its setup, whatever its plan is now.
	api.autumn = autumnOnPlan(t, autumn.PlanGrowth)

	rec := settingsRequest(api, scope, http.MethodGet, scope.OrgPath("/sign-in"), nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"signIn":{"available":true,
		"domains":[{"id":"dom_1","name":"acme.com","status":"active"},{"id":"dom_2","name":"acme.dev","status":"pending"}],
		"singleSignOn":[{"id":"conn_1","name":"Acme Okta","status":"active"},{"id":"conn_2","name":"Old Okta","status":"problem"}],
		"userSync":[{"id":"dir_1","name":"Acme people","status":"active"},{"id":"dir_2","name":"Broken","status":"problem"},{"id":"dir_3","name":"New","status":"pending"}]
	}}`, rec.Body.String())
}

func TestSignInPortalLink(t *testing.T) {
	testenv.Require(t)
	t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "https://www.hyperlocalise.test/")
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api, _ := newSettingsTestAPI(scope, "admin")
	server := &workosSignInServer{connections: noWorkosItems, directories: noWorkosItems}
	api.signIn = server.provider(t, scope.WorkOSOrganizationID)
	path := scope.OrgPath("/sign-in/portal-link")

	api.autumn = autumnOnPlan(t, autumn.PlanGrowth)
	rec := settingsRequest(api, scope, http.MethodPost, path, map[string]any{"step": "user_sync"})
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
	require.Equal(t, "enterprise_plan_required", settingsBody(t, rec)["error"])
	require.Nil(t, server.portalRequest)

	api.autumn = autumnOnPlan(t, autumn.PlanEnterprise)
	for step, intent := range map[string]string{"domains": "domain_verification", "single_sign_on": "sso", "user_sync": "dsync"} {
		rec = settingsRequest(api, scope, http.MethodPost, path, map[string]any{"step": step})
		require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
		require.Equal(t, "https://setup.workos.test/portal?token=abc", settingsBody(t, rec)["url"])
		require.Equal(t, intent, server.portalRequest["intent"])
		require.Equal(t, scope.WorkOSOrganizationID, server.portalRequest["organization"])
		require.Equal(t, scope.UserID, server.portalRequest["external_user_id"])
		require.Equal(t, "https://www.hyperlocalise.test/org/"+scope.Slug+"/settings/sign-in", server.portalRequest["return_url"])
	}

	rec = settingsRequest(api, scope, http.MethodPost, path, map[string]any{"step": "audit_logs"})
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
}

func TestSignInIsForAdmins(t *testing.T) {
	testenv.Require(t)
	for _, role := range []string{"localization_manager", "developer", "member"} {
		scope := testenv.Seed(t, testenv.Options{Role: role})
		api, _ := newSettingsTestAPI(scope, role)
		server := &workosSignInServer{connections: noWorkosItems, directories: noWorkosItems}
		api.signIn = server.provider(t, scope.WorkOSOrganizationID)
		rec := settingsRequest(api, scope, http.MethodGet, scope.OrgPath("/sign-in"), nil)
		require.Equal(t, http.StatusForbidden, rec.Code, role)
		rec = settingsRequest(api, scope, http.MethodPost, scope.OrgPath("/sign-in/portal-link"), map[string]any{"step": "user_sync"})
		require.Equal(t, http.StatusForbidden, rec.Code, role)
	}
}

func TestSignInWithoutWorkos(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api, _ := newSettingsTestAPI(scope, "admin")
	rec := settingsRequest(api, scope, http.MethodGet, scope.OrgPath("/sign-in"), nil)
	require.Equal(t, http.StatusServiceUnavailable, rec.Code, rec.Body.String())

	// A refused read is an error, never "nothing is set up".
	api.signIn = (&workosSignInServer{fail: true}).provider(t, scope.WorkOSOrganizationID)
	rec = settingsRequest(api, scope, http.MethodGet, scope.OrgPath("/sign-in"), nil)
	require.Equal(t, http.StatusInternalServerError, rec.Code, rec.Body.String())
}
