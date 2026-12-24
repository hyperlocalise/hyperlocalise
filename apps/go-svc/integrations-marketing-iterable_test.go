package main

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestPingIterable(t *testing.T) {
	for _, tc := range []struct {
		answer int
		status int
		code   string
	}{
		{answer: 200},
		{answer: 401, status: 400, code: "iterable_credentials_invalid"},
		{answer: 403, status: 400, code: "iterable_credentials_invalid"},
		{answer: 429, status: 503, code: "iterable_temporarily_unavailable"},
		{answer: 500, status: 503, code: "iterable_temporarily_unavailable"},
		{answer: 404, status: 400, code: "iterable_region_unreachable"},
		{answer: 0, status: 400, code: "iterable_region_unreachable"},
	} {
		t.Run(fmt.Sprint(tc.answer), func(t *testing.T) {
			provider := marketingStatus(tc.answer)
			api, _ := marketingTestAPI(t, provider)
			err := api.pingIterable(t.Context(), " it-key ", "eu")
			require.Equal(t, []string{"api.eu.iterable.com/api/templates?page=1&pageSize=1"}, provider.urls)
			require.Equal(t, "it-key", provider.requests[0].Header.Get("Api-Key"))
			require.Empty(t, provider.requests[0].Header.Get("Authorization"))
			if tc.code == "" {
				require.NoError(t, err)
				return
			}
			requirePipesFailure(t, err, tc.status, tc.code)
		})
	}
}

func TestGetIterableLibrary(t *testing.T) {
	provider := marketingAnswers(map[string]string{
		"api.iterable.com/api/templates?messageMedium=Email&page=1&pageSize=1000": `{"templates":[{"templateId":1,"name":"Welcome"}],"nextPageUrl":"/api/templates?page=2"}`,
		"api.iterable.com/api/templates?messageMedium=Email&page=2&pageSize=1000": `{"templates":[{"templateId":12345678,"name":"Bye"}],"nextPageUrl":null}`,
		"api.iterable.com/api/templates?messageMedium=InApp&page=1&pageSize=1000": `{"templates":[],"nextPageUrl":"/again"}`,
		"api.iterable.com/api/templates?messageMedium=Push&page=1&pageSize=1000":  `{"templates":[{"templateId":3,"name":"Ping"},{"templateId":5,"name":"HL Ping (localized in-app 3)"}]}`,
		"api.iterable.com/api/templates?messageMedium=SMS&page=1&pageSize=1000":   `{"templates":[{"templateId":4,"name":"Text"}]}`,
		"api.iterable.com/api/snippets":                                           `{"snippets":[{"id":9,"name":"Footer"},{"id":10,"name":"Footer_fr-FR"}]}`,
	})
	api, accounts := marketingTestAPI(t, provider, savedSetting("us"))
	value, status, err := api.getIterableLibrary(marketingGet("/iterable/library?projectId=p1"), marketingActor)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, status)
	require.Equal(t, iterableLibrary{
		Templates: []marketingItem{{ID: "1", Name: "Welcome"}, {ID: "12345678", Name: "Bye"}, {ID: "3", Name: "Ping"}, {ID: "4", Name: "Text"}},
		// The picker has always shown snippet copies; only the import leaves them out.
		Snippets: []marketingItem{{ID: "Footer", Name: "Footer"}, {ID: "Footer_fr-FR", Name: "Footer_fr-FR"}},
	}, value)
	require.Equal(t, []string{"user_workos"}, accounts.vendedFor)
}

func TestGetIterableLibraryFailures(t *testing.T) {
	get := func(api *pipesAPI, query string) error {
		_, _, err := api.getIterableLibrary(marketingGet("/iterable/library"+query), marketingActor)
		return err
	}
	api, _ := marketingTestAPI(t, marketingStatus(http.StatusOK))
	requirePipesFailure(t, get(api, "?projectId="), http.StatusBadRequest, "invalid_query_params")

	api, accounts := marketingTestAPI(t, marketingStatus(http.StatusOK))
	delete(accounts.apiKeys, "iterable")
	requirePipesFailure(t, get(api, ""), http.StatusNotFound, "iterable_not_connected")

	api, _ = marketingTestAPI(t, marketingStatus(http.StatusOK), noSavedSetting())
	requireMarketingMessage(t, get(api, ""), http.StatusBadRequest, "iterable_region_missing", "Save an Iterable data center in Integrations before using it.")

	for answer, want := range map[int]string{401: "iterable_credentials_invalid", 500: "iterable_temporarily_unavailable", 0: "iterable_temporarily_unavailable"} {
		status := http.StatusServiceUnavailable
		if answer == 401 {
			status = http.StatusBadRequest
		}
		api, _ = marketingTestAPI(t, marketingStatus(answer), savedSetting("us"))
		requirePipesFailure(t, get(api, ""), status, want)
	}
}
