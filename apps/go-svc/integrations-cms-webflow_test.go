package main

import (
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

const (
	webflowTestSite = `{"id":"s1","displayName":"Shop","lastPublished":"2026-01-01","locales":{
        "primary":{"id":"l1","tag":"en","enabled":true},
        "secondary":[{"id":"l2","cmsLocaleId":"c2","tag":"fr","enabled":false,"subdirectory":"fr"}]}}`
	webflowTestPayload = `{"displayName":" Shop ","siteId":"s1","collectionIds":["c1"],"siteToken":" tok "}`
)

func webflowTestProvider() *cmsProvider {
	return &cmsProvider{answers: map[string][]cmsAnswer{
		"api.webflow.com/v2/sites":                cmsOK(`{"sites":[{"id":"s1","shortName":"shop"},{"id":"s2"}]}`),
		"api.webflow.com/v2/sites/s1":             cmsOK(webflowTestSite),
		"api.webflow.com/v2/sites/s1/collections": cmsOK(`{"collections":[{"id":"c1","displayName":"Posts","slug":"posts"}]}`),
		"api.webflow.com/v2/collections/c1":       cmsOK(`{"id":"c1"}`),
	}}
}

func webflowTestRow(enabled bool) []any {
	validated := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	suffix := "…1111"
	return []any{
		cmsTestConnectionID, cmsTestActor.organizationID, "Old", "s1", `["c1"]`, "user_owner",
		enabled, cmsValid, (*string)(nil), &validated, &suffix,
	}
}

func TestDiscoverWebflow(t *testing.T) {
	provider := webflowTestProvider()
	api := &pipesAPI{providerHTTP: provider}
	status, body, err := callCMS(t, api.discoverWebflowConnection, "/", `{"siteToken":" tok "}`)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, status)
	discovery := body["webflowDiscovery"].(map[string]any)
	require.Equal(t, []any{
		map[string]any{"id": "s1", "displayName": "shop", "lastPublished": nil, "lastUpdated": nil},
		map[string]any{"id": "s2", "displayName": "Site", "lastPublished": nil, "lastUpdated": nil},
	}, discovery["sites"])
	locales := map[string]any{
		"primary": map[string]any{"id": "l1", "cmsLocaleId": "l1", "tag": "en", "enabled": true, "subdirectory": nil},
		"secondary": []any{
			map[string]any{"id": "l2", "cmsLocaleId": "c2", "tag": "fr", "enabled": false, "subdirectory": "fr"},
		},
	}
	require.Equal(t, map[string]any{
		"id": "s1", "displayName": "Shop", "lastPublished": "2026-01-01", "lastUpdated": nil, "locales": locales,
	}, discovery["site"])
	require.Equal(t, locales, discovery["locales"])
	require.Equal(t, []any{map[string]any{"id": "c1", "displayName": "Posts", "slug": "posts", "lastUpdated": nil}}, discovery["collections"])
	require.Equal(t, map[string]any{"sitesRead": true, "cmsRead": true, "cmsWrite": false, "componentsRead": false}, discovery["scopes"])
	require.Equal(t, "Bearer tok", provider.requests[0].Header.Get("Authorization"))
	require.Len(t, provider.requests, 4)
}

func TestDiscoverWebflowRejectedTokenIsEmpty(t *testing.T) {
	for name, test := range map[string]struct {
		answer    []cmsAnswer
		sitesRead bool
	}{
		"unauthorized": {cmsStatus(http.StatusUnauthorized, `{}`), false},
		"server error": {cmsStatus(http.StatusBadGateway, `oops`), true},
		"unreachable":  {[]cmsAnswer{{err: io.ErrUnexpectedEOF}}, true},
	} {
		t.Run(name, func(t *testing.T) {
			api := &pipesAPI{providerHTTP: &cmsProvider{answers: map[string][]cmsAnswer{"api.webflow.com/v2/sites": test.answer}}}
			_, body, err := callCMS(t, api.discoverWebflowConnection, "/", `{"siteToken":"tok"}`)
			require.NoError(t, err)
			require.Equal(t, map[string]any{
				"sites": []any{}, "site": nil, "collections": []any{}, "locales": nil,
				"scopes": map[string]any{"sitesRead": test.sitesRead, "cmsRead": false, "cmsWrite": false, "componentsRead": false},
			}, body["webflowDiscovery"])
		})
	}
}

func TestDiscoverWebflowWithSavedToken(t *testing.T) {
	body := `{"connectionId":"` + cmsTestConnectionID + `"}`
	accounts := cmsAccountsWith("saved")
	provider := webflowTestProvider()
	api := &pipesAPI{pool: &cmsRowPool{row: webflowTestRow(true)}, accounts: accounts, providerHTTP: provider}
	_, found, err := callCMS(t, api.discoverWebflowConnection, "/", body)
	require.NoError(t, err)
	require.NotNil(t, found["webflowDiscovery"].(map[string]any)["site"])
	require.Equal(t, "Bearer saved", provider.requests[0].Header.Get("Authorization"))
	require.Equal(t, []string{"user_owner"}, accounts.vendedFor)

	for name, api := range map[string]*pipesAPI{
		"unknown connection": {pool: &cmsRowPool{err: pgx.ErrNoRows}, accounts: accounts},
		"lost token":         {pool: &cmsRowPool{row: webflowTestRow(true)}, accounts: &stubPipesAccounts{}},
	} {
		t.Run(name, func(t *testing.T) {
			_, found, err := callCMS(t, api.discoverWebflowConnection, "/", body)
			require.NoError(t, err)
			require.Empty(t, found["webflowDiscovery"].(map[string]any)["sites"])
		})
	}
	_, _, err = callCMS(t, (&pipesAPI{pool: &cmsRowPool{err: io.ErrUnexpectedEOF}}).discoverWebflowConnection, "/", body)
	require.ErrorIs(t, err, io.ErrUnexpectedEOF)
}

func TestWebflowPayloadValidation(t *testing.T) {
	api := &pipesAPI{}
	for _, body := range []string{
		``, `{}`, `{"siteId":"s1"}`, `{"siteToken":null}`, `{"connectionId":"x"}`,
		`{"siteToken":"` + strings.Repeat("x", cmsMaxSecret+1) + `"}`,
	} {
		_, _, err := callCMS(t, api.discoverWebflowConnection, "/", body)
		requirePipesFailure(t, err, http.StatusBadRequest, "invalid_webflow_discover_payload")
	}
	for _, body := range []string{
		`{}`,
		`{"displayName":"a","siteId":"s"}`,
		`{"displayName":"a","siteId":"s","siteToken":"t","enabled":null}`,
		`{"displayName":"a","siteId":"s","siteToken":"t","collectionIds":null}`,
		`{"displayName":"` + strings.Repeat("a", cmsMaxDisplayName+1) + `","siteId":"s","siteToken":"t"}`,
	} {
		_, _, err := callCMS(t, api.createWebflowConnection, "/", body)
		requirePipesFailure(t, err, http.StatusBadRequest, "invalid_webflow_connection_payload")
	}
	_, _, err := callCMS(t, api.updateWebflowConnection, "/", `{"siteToken":""}`, "connectionId", cmsTestConnectionID)
	requirePipesFailure(t, err, http.StatusBadRequest, "invalid_webflow_connection_payload")
	for _, fn := range []cmsHandlerFunc{
		api.getWebflowConnection, api.updateWebflowConnection, api.deleteWebflowConnection, api.validateWebflowConnection,
	} {
		_, _, err := callCMS(t, fn, "/", `{}`, "connectionId", "nope")
		requirePipesFailure(t, err, http.StatusBadRequest, "invalid_webflow_connection_id")
	}
}

func TestWebflowConnectionNotFound(t *testing.T) {
	api := &pipesAPI{pool: &cmsRowPool{err: pgx.ErrNoRows}}
	for _, fn := range []cmsHandlerFunc{api.getWebflowConnection, api.updateWebflowConnection, api.validateWebflowConnection} {
		_, _, err := callCMS(t, fn, "/", `{}`, "connectionId", cmsTestConnectionID)
		requirePipesFailure(t, err, http.StatusNotFound, "webflow_connection_not_found")
	}
	_, _, err := callCMS(t, (&pipesAPI{pool: &cmsRowPool{affected: "DELETE 0"}}).deleteWebflowConnection, "/", "", "connectionId", cmsTestConnectionID)
	requirePipesFailure(t, err, http.StatusNotFound, "webflow_connection_not_found")
}

func TestWebflowValidation(t *testing.T) {
	with := func(path string, answer []cmsAnswer) *pipesAPI {
		provider := webflowTestProvider()
		provider.answers["api.webflow.com/v2"+path] = answer
		return &pipesAPI{providerHTTP: provider}
	}
	for name, test := range map[string]struct {
		path    string
		answer  []cmsAnswer
		message string
	}{
		"rejected token":    {"/sites", cmsStatus(401, `{"message":"no"}`), "Invalid or expired Webflow site token."},
		"provider message":  {"/sites/s1", cmsStatus(404, `{"code":"missing","message":"Gone"}`), "Gone"},
		"provider code":     {"/sites/s1", cmsStatus(404, `{"code":"missing"}`), "missing"},
		"status text":       {"/sites/s1", cmsStatus(404, `<html>`), "Not Found"},
		"no locales":        {"/sites/s1", cmsOK(`{"id":"s1"}`), "Site response missing locales"},
		"rate limited":      {"/sites", []cmsAnswer{{status: 429, header: map[string]string{"Retry-After": "7"}}}, "Rate limited. Retry after 7s."},
		"rate limited, now": {"/sites", cmsStatus(429, ``), "Rate limited by Webflow API."},
		"not JSON":          {"/sites", cmsOK(`<html>`), "Invalid JSON response from Webflow"},
		"unreachable":       {"/sites", []cmsAnswer{{err: io.ErrUnexpectedEOF}}, cmsNetworkErrorMessage},
		"no cms access":     {"/collections/c1", cmsStatus(403, `{}`), "Missing cms:read scope. Add CMS read access to the site token."},
	} {
		t.Run(name, func(t *testing.T) {
			status, message, err := with(test.path, test.answer).webflowValidation(t.Context(), "tok", "s1")
			require.NoError(t, err)
			require.Equal(t, cmsInvalid, status)
			require.Equal(t, test.message, *message)
		})
	}

	// Access is probed on the token's first site, whichever one was chosen.
	provider := webflowTestProvider()
	provider.answers["api.webflow.com/v2/sites/s2"] = cmsOK(strings.ReplaceAll(webflowTestSite, "s1", "s2"))
	provider.answers["api.webflow.com/v2/sites/s2/collections"] = cmsOK(`{"collections":[]}`)
	status, message, err := (&pipesAPI{providerHTTP: provider}).webflowValidation(t.Context(), "tok", "s2")
	require.NoError(t, err)
	require.Equal(t, cmsValid, status)
	require.Nil(t, message)
	require.Equal(t, 1, provider.count("api.webflow.com/v2/collections/c1"))
}

func TestUpdateWebflowConnection(t *testing.T) {
	t.Run("keeps the token owner without a new token", func(t *testing.T) {
		pool := &cmsRowPool{row: webflowTestRow(true)}
		activity := &recordingActivityLogPublisher{}
		api := &pipesAPI{pool: pool, activityLog: activity}
		status, _, err := callCMS(t, api.updateWebflowConnection, "/", `{"displayName":"New","enabled":true}`, "connectionId", cmsTestConnectionID)
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, status)
		args := pool.lastArgs()
		require.Equal(t, "New", *args[3].(*string))
		require.Nil(t, args[4])
		require.Nil(t, args[5])
		require.Equal(t, cmsValid, args[7])
		require.Equal(t, "user_owner", args[11])
		require.Empty(t, activity.recorded())
	})
	t.Run("moves to the member who saves a new token", func(t *testing.T) {
		pool := &cmsRowPool{row: webflowTestRow(false)}
		accounts := cmsAccountsWith("key")
		activity := &recordingActivityLogPublisher{}
		api := &pipesAPI{pool: pool, accounts: accounts, providerHTTP: webflowTestProvider(), activityLog: activity}
		_, _, err := callCMS(t, api.updateWebflowConnection, "/", `{"siteToken":"new","collectionIds":[]}`, "connectionId", cmsTestConnectionID)
		require.NoError(t, err)
		args := pool.lastArgs()
		require.Equal(t, "[]", *args[5].(*string))
		require.Equal(t, "…4242", *args[10].(*string))
		require.Equal(t, cmsTestActor.workosUserID, args[11])
		require.Equal(t, []string{webflowPipesSlug}, accounts.updated)
		require.Equal(t, integrationCredentialRotatedEvent, activity.recorded()[0].EventType)
		require.Equal(t, cmsTestConnectionID, activity.recorded()[0].TargetID)
	})
	t.Run("keeps the saved token when Webflow rejects the new one", func(t *testing.T) {
		accounts := cmsAccountsWith("key")
		provider := &cmsProvider{answers: map[string][]cmsAnswer{"api.webflow.com/v2/sites": cmsStatus(401, ``)}}
		api := &pipesAPI{pool: &cmsRowPool{row: webflowTestRow(true)}, accounts: accounts, providerHTTP: provider}
		_, _, err := callCMS(t, api.updateWebflowConnection, "/", `{"siteToken":"wrong"}`, "connectionId", cmsTestConnectionID)
		requirePipesFailure(t, err, http.StatusBadRequest, "webflow_validation_failed")
		require.Empty(t, accounts.updated)
	})
	t.Run("reports a token that was not saved", func(t *testing.T) {
		api := &pipesAPI{pool: &cmsRowPool{row: webflowTestRow(true)}, accounts: cmsReauthorizeAccounts(), providerHTTP: webflowTestProvider()}
		_, _, err := callCMS(t, api.updateWebflowConnection, "/", `{"siteToken":"new"}`, "connectionId", cmsTestConnectionID)
		requirePipesFailure(t, err, http.StatusBadRequest, "webflow_pipes_needs_reauthorization")
	})
}

func TestCreateWebflowConnectionTokenNotSaved(t *testing.T) {
	_, _, err := callCMS(t, (&pipesAPI{providerHTTP: webflowTestProvider()}).createWebflowConnection, "/", strings.Replace(webflowTestPayload, "{", `{"enabled":false,`, 1))
	requirePipesFailure(t, err, http.StatusBadRequest, "webflow_pipes_unavailable")
}

func TestCreateWebflowConnectionRejectedToken(t *testing.T) {
	accounts := cmsAccountsWith("key")
	provider := &cmsProvider{answers: map[string][]cmsAnswer{"api.webflow.com/v2/sites": cmsStatus(401, ``)}}
	api := &pipesAPI{accounts: accounts, providerHTTP: provider}
	_, _, err := callCMS(t, api.createWebflowConnection, "/", strings.Replace(webflowTestPayload, "{", `{"enabled":false,`, 1))
	requirePipesFailure(t, err, http.StatusBadRequest, "webflow_validation_failed")
	var failure *pipesError
	require.ErrorAs(t, err, &failure)
	require.Equal(t, "Invalid or expired Webflow site token.", failure.message)
	require.Empty(t, accounts.updated)
}

func TestValidateWebflowConnection(t *testing.T) {
	for name, test := range map[string]struct {
		accounts *stubPipesAccounts
		provider *cmsProvider
		status   string
		message  string
	}{
		"valid":      {cmsAccountsWith("key"), webflowTestProvider(), cmsValid, ""},
		"invalid":    {cmsAccountsWith("key"), &cmsProvider{answers: map[string][]cmsAnswer{"api.webflow.com/v2/sites": cmsStatus(401, ``)}}, cmsInvalid, "Invalid or expired Webflow site token."},
		"lost token": {&stubPipesAccounts{}, nil, cmsNeedsReauthorization, "Reconnect Webflow with a valid site token."},
	} {
		t.Run(name, func(t *testing.T) {
			pool := &cmsRowPool{row: webflowTestRow(true)}
			api := &pipesAPI{pool: pool, accounts: test.accounts, providerHTTP: test.provider}
			_, _, err := callCMS(t, api.validateWebflowConnection, "/", "", "connectionId", cmsTestConnectionID)
			require.NoError(t, err)
			require.Equal(t, test.status, pool.lastArgs()[2])
			require.Equal(t, test.message, cmsDeref(pool.lastArgs()[3].(*string)))
		})
	}
}

func TestWebflowConnectionLifecycle(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	accounts := cmsAccountsWith("key")
	h, activity := cmsHandler(scope, accounts, webflowTestProvider())
	base := scope.OrgPath("/webflow-connections")

	rec := pipesRequest(t, h, scope, http.MethodPost, base, webflowTestPayload)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	created := decodeCMSConnection(t, rec.Body.Bytes(), "webflowConnection")
	id := created["id"].(string)
	require.Equal(t, "Shop", created["displayName"])
	require.Equal(t, []any{"c1"}, created["collectionIds"])
	require.Equal(t, scope.WorkOSUserID, created["pipesWorkosUserId"])
	require.Equal(t, true, created["enabled"])
	require.Equal(t, cmsValid, created["validationStatus"])
	require.Equal(t, "…4242", created["maskedTokenSuffix"])
	require.NotNil(t, created["lastValidatedAt"])
	require.NotContains(t, rec.Body.String(), "tok\"")

	rec = pipesRequest(t, h, scope, http.MethodGet, base, "")
	require.Equal(t, http.StatusOK, rec.Code)
	require.Contains(t, rec.Body.String(), id)
	rec = pipesRequest(t, h, scope, http.MethodGet, base+"/"+id, "")
	require.Equal(t, created, decodeCMSConnection(t, rec.Body.Bytes(), "webflowConnection"))

	rec = pipesRequest(t, h, scope, http.MethodPatch, base+"/"+id, `{"displayName":"Renamed","enabled":false}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	updated := decodeCMSConnection(t, rec.Body.Bytes(), "webflowConnection")
	require.Equal(t, "Renamed", updated["displayName"])
	require.Equal(t, []any{"c1"}, updated["collectionIds"])
	require.Equal(t, false, updated["enabled"])
	rec = pipesRequest(t, h, scope, http.MethodPatch, base+"/"+id, `{"enabled":true,"collectionIds":[]}`)
	updated = decodeCMSConnection(t, rec.Body.Bytes(), "webflowConnection")
	require.Equal(t, true, updated["enabled"])
	require.Equal(t, []any{}, updated["collectionIds"])

	delete(accounts.apiKeys, webflowPipesSlug)
	rec = pipesRequest(t, h, scope, http.MethodPost, base+"/"+id+"/validate", "")
	require.Equal(t, cmsNeedsReauthorization, decodeCMSConnection(t, rec.Body.Bytes(), "webflowConnection")["validationStatus"])

	// Another workspace sees none of it.
	other := testenv.Seed(t, testenv.Options{Role: "admin"})
	otherHandler, _ := cmsHandler(other, accounts, webflowTestProvider())
	rec = pipesRequest(t, otherHandler, other, http.MethodDelete, other.OrgPath("/webflow-connections/"+id), "")
	requirePipesError(t, rec, http.StatusNotFound, "webflow_connection_not_found")

	rec = pipesRequest(t, h, scope, http.MethodDelete, base+"/"+id, "")
	require.Equal(t, http.StatusNoContent, rec.Code)
	requireCMSEvents(t, activity, webflowPipesSlug, id, integrationConnectedEvent, integrationDisconnectedEvent)
}

func TestWebflowConnectionLimit(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	provider := webflowTestProvider()
	accounts := cmsAccountsWith("key")
	h, _ := cmsHandler(scope, accounts, provider)
	base := scope.OrgPath("/webflow-connections")
	for _, site := range []string{"a", "b"} {
		provider.answers["api.webflow.com/v2/sites/"+site] = cmsOK(webflowTestSite)
		provider.answers["api.webflow.com/v2/sites/"+site+"/collections"] = cmsOK(`{"collections":[]}`)
		rec := pipesRequest(t, h, scope, http.MethodPost, base, strings.Replace(webflowTestPayload, `"s1"`, `"`+site+`"`, 1))
		require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	}
	accounts.updated = nil
	rec := pipesRequest(t, h, scope, http.MethodPost, base, webflowTestPayload)
	requirePipesError(t, rec, http.StatusConflict, workspaceResourceLimitReachedCode)
	require.Empty(t, accounts.updated)

	// A disabled connection takes up no place until it is turned on.
	rec = pipesRequest(t, h, scope, http.MethodPost, base, strings.Replace(webflowTestPayload, "{", `{"enabled":false,`, 1))
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	id := decodeCMSConnection(t, rec.Body.Bytes(), "webflowConnection")["id"].(string)
	rec = pipesRequest(t, h, scope, http.MethodPatch, base+"/"+id, `{"enabled":true}`)
	requirePipesError(t, rec, http.StatusConflict, workspaceResourceLimitReachedCode)
}
