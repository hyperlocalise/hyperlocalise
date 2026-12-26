package main

import (
	"io"
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

const (
	intercomTestHost        = "api.eu.intercom.io"
	intercomTestHelpCenters = intercomTestHost + "/help_center/help_centers"
	intercomTestCollections = intercomTestHost + "/help_center/collections"
)

// intercomTestAPI is a workspace in Europe: the US host rejects the token.
func intercomTestAPI(answers map[string][]cmsAnswer) (*pipesAPI, *cmsProvider) {
	provider := &cmsProvider{answers: map[string][]cmsAnswer{
		"api.intercom.io/me":     cmsStatus(http.StatusUnauthorized, `{}`),
		intercomTestHost + "/me": cmsOK(`{"app":{"name":"Acme"}}`),
	}}
	for path, answer := range answers {
		provider.answers[path] = answer
	}
	return &pipesAPI{accounts: cmsAccountsWith("tok"), providerHTTP: provider}, provider
}

func TestListIntercomHelpCenters(t *testing.T) {
	api, provider := intercomTestAPI(map[string][]cmsAnswer{intercomTestHelpCenters: cmsOK(`{"data":[
        {"id":12,"display_name":" Docs ","default_locale":"en","locales":["en"," ","fr"]},
        {"id":"13","identifier":"old","translated_content":{"type":"group","zz":{"name":"x"},"aa":null}},
        {"id":14},
        {"display_name":"no id"},
        {"id":"12","display_name":"repeat"}]}`)})
	_, body, err := callCMS(t, api.listIntercomHelpCenters, "/", "")
	require.NoError(t, err)
	require.Equal(t, map[string]any{"restEndpoint": "eu", "helpCenters": []any{
		map[string]any{"id": "12", "displayName": "Docs", "defaultLocale": "en", "locales": []any{"en", "fr"}},
		map[string]any{"id": "13", "displayName": "old", "defaultLocale": "zz", "locales": []any{"zz", "aa"}},
		map[string]any{"id": "14", "displayName": "Help Center 14", "defaultLocale": nil, "locales": []any{}},
	}}, body)
	last := provider.requests[len(provider.requests)-1]
	require.Equal(t, "Bearer tok", last.Header.Get("Authorization"))
	require.Equal(t, intercomAPIVersion, last.Header.Get("Intercom-Version"))
	require.Zero(t, provider.count("api.au.intercom.io/me"))
}

func TestListIntercomCollections(t *testing.T) {
	api, provider := intercomTestAPI(map[string][]cmsAnswer{intercomTestCollections: {
		{body: `{"data":[{"id":"1","name":" Start ","help_center_id":12,"default_locale":"en","translated_content":{"type":"x","en":{},"fr":{}}},
            {"id":"2","help_center_id":99}],"pages":{"next":{"page":2}}}`},
		{body: `{"data":[{"id":"1"},{"id":"3"}],"pages":{"next":""}}`},
	}})
	_, body, err := callCMS(t, api.listIntercomCollections, "/", "", "helpCenterId", "12")
	require.NoError(t, err)
	require.Equal(t, []any{
		map[string]any{"id": "1", "name": "Start", "helpCenterId": "12", "locales": []any{"en", "fr"}},
		map[string]any{"id": "3", "name": "Collection 3", "helpCenterId": nil, "locales": []any{}},
	}, body["collections"])
	require.Equal(t, "2", provider.requests[len(provider.requests)-1].URL.Query().Get("page"))

	for _, id := range []string{" ", strings.Repeat("1", intercomMaxHelpCenterID+1)} {
		_, _, err = callCMS(t, api.listIntercomCollections, "/", "", "helpCenterId", id)
		requirePipesFailure(t, err, http.StatusBadRequest, "invalid_help_center_id")
	}
}

func TestIntercomStopsAtThePageCap(t *testing.T) {
	api, provider := intercomTestAPI(map[string][]cmsAnswer{intercomTestCollections: cmsOK(`{"data":[{"id":"1"}],"pages":{"next":"https://x"}}`)})
	_, _, err := callCMS(t, api.listIntercomCollections, "/", "", "helpCenterId", "12")
	require.NoError(t, err)
	require.Equal(t, intercomPageCap, provider.count(intercomTestCollections))
}

func TestIntercomErrors(t *testing.T) {
	for name, fn := range map[string]func(*pipesAPI) cmsHandlerFunc{
		"help centers": func(api *pipesAPI) cmsHandlerFunc { return api.listIntercomHelpCenters },
		"collections":  func(api *pipesAPI) cmsHandlerFunc { return api.listIntercomCollections },
	} {
		t.Run(name, func(t *testing.T) {
			call := func(api *pipesAPI) error {
				_, _, err := callCMS(t, fn(api), "/", "", "helpCenterId", "12")
				return err
			}
			requirePipesFailure(t, call(&pipesAPI{}), http.StatusServiceUnavailable, "intercom_pipes_unavailable")
			requirePipesFailure(t, call(&pipesAPI{accounts: &stubPipesAccounts{}}), http.StatusServiceUnavailable, "intercom_not_connected")

			api, provider := intercomTestAPI(map[string][]cmsAnswer{intercomTestHost + "/me": {{err: io.ErrUnexpectedEOF}}})
			requirePipesFailure(t, call(api), http.StatusBadRequest, "intercom_region_unresolved")
			require.Equal(t, 1, provider.count("api.au.intercom.io/me"))

			rejected := cmsStatus(http.StatusForbidden, `{}`)
			api, _ = intercomTestAPI(map[string][]cmsAnswer{intercomTestHost + "/me": rejected, "api.au.intercom.io/me": rejected})
			requirePipesFailure(t, call(api), http.StatusUnauthorized, "intercom_unauthorized")

			api, _ = intercomTestAPI(map[string][]cmsAnswer{intercomTestHelpCenters: rejected, intercomTestCollections: rejected})
			requirePipesFailure(t, call(api), http.StatusUnauthorized, "intercom_unauthorized")

			notFound, _ := intercomTestAPI(nil)
			var failure *pipesError
			err := call(notFound)
			require.Error(t, err)
			require.NotErrorAs(t, err, &failure)
		})
	}
}

func TestIntercomRetryDelay(t *testing.T) {
	require.Equal(t, 2*time.Second, intercomRetryDelay(1, http.Header{}))
	require.Equal(t, 3*time.Second, intercomRetryDelay(0, http.Header{"Retry-After": {"3"}}))
	require.Equal(t, time.Minute, intercomRetryDelay(0, http.Header{"Retry-After": {"600"}}))
	reset := http.Header{}
	reset.Set("X-RateLimit-Reset", strconv.FormatInt(time.Now().Add(time.Hour).Unix(), 10))
	require.Equal(t, time.Minute, intercomRetryDelay(0, reset))
}

func TestIntercomRoutes(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	_, provider := intercomTestAPI(map[string][]cmsAnswer{intercomTestHelpCenters: cmsOK(`{"data":[]}`), intercomTestCollections: cmsOK(`{"data":[]}`)})
	h, _ := cmsHandler(scope, cmsAccountsWith("tok"), provider)
	rec := pipesRequest(t, h, scope, http.MethodGet, scope.OrgPath("/intercom/help-centers"), "")
	require.JSONEq(t, `{"restEndpoint":"eu","helpCenters":[]}`, rec.Body.String())
	rec = pipesRequest(t, h, scope, http.MethodGet, scope.OrgPath("/intercom/help-centers/12/collections"), "")
	require.JSONEq(t, `{"collections":[]}`, rec.Body.String())
}
