package main

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/workos/workos-go/v11"
)

func TestBracketedLocaleCopyName(t *testing.T) {
	for name, want := range map[string]bool{
		"Welcome [fr-FR]": true, "Welcome [fr-FR]  ": true, "[vi-VN]": true,
		"Welcome": false, "Welcome [fr-FR extra": false, "Welcome [fr-FR] extra": false, "[]": false, "": false,
		"Newsletter [March]": false, "Sale [VIP]": false, "Welcome [2027]": false,
	} {
		require.Equal(t, want, isBracketedLocaleCopyName(name), name)
	}
}

func TestGetHubspotLibrary(t *testing.T) {
	provider := marketingAnswers(map[string]string{
		"api.hubapi.com/marketing/v3/emails/?limit=100":                                   `{"results":[{"id":"email-1","name":"Welcome"},{"id":"email-2","name":"Welcome [fr-FR]"}],"paging":{"next":{"after":"a=b"}}}`,
		"api.hubapi.com/marketing/v3/emails/?after=a%3Db&limit=100":                       `{"results":[{"id":"email-3","name":" "}]}`,
		"api.hubapi.com/cms/v3/blogs/posts?limit=100":                                     `{"results":[{"id":"post-1","name":"Launch","translatedFromId":null},{"id":"post-2","name":"Launch","translatedFromId":"post-1"},{"name":"No id"}]}`,
		"api.hubapi.com/marketing/forms/2026-09-beta?formTypes=hubspot&limit=100":         `{"results":[{"id":"form-1","name":"Newsletter"},{"id":"form-2","name":"Newsletter [fr-FR]"}],"paging":{"next":{"after":"2"}}}`,
		"api.hubapi.com/marketing/forms/2026-09-beta?after=2&formTypes=hubspot&limit=100": `{}`,
	})
	api, accounts := marketingTestAPI(t, provider)
	value, status, err := api.getHubspotLibrary(marketingGet("/hubspot/library"), marketingActor)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, status)
	empty := []marketingItem{}
	require.Equal(t, map[string]any{"library": hubspotLibrary{
		Emails:       []marketingItem{{ID: "email-1", Name: "Welcome"}, {ID: "email-3", Name: "email-3"}},
		Forms:        []marketingItem{{ID: "form-1", Name: "Newsletter"}},
		BlogPosts:    []marketingItem{{ID: "post-1", Name: "Launch"}},
		LandingPages: empty, WebsitePages: empty, MessageTemplates: empty, Warnings: []string{},
	}}, value)
	require.Equal(t, "Bearer drive-token", provider.requests[0].Header.Get("Authorization"))
	require.Equal(t, "user_workos", accounts.tokenParams[0].UserID)
}

func TestGetHubspotLibraryStopsAtThePageCap(t *testing.T) {
	provider := &stubMarketingHTTP{answer: func(string) (int, string) {
		return http.StatusOK, `{"results":[{"id":"1","name":"One"}],"paging":{"next":{"after":"more"}}}`
	}}
	api, _ := marketingTestAPI(t, provider)
	items, err := listHubspotItems(t.Context(), api.bearerClient(hubspotBaseURL, "token"), hubspotBlogPostsPath, map[string][]string{})
	require.NoError(t, err)
	require.Len(t, items, hubspotMaxPages)
}

func TestGetHubspotLibraryFailures(t *testing.T) {
	api, accounts := marketingTestAPI(t, marketingStatus(http.StatusOK))
	accounts.accessTokenErr = &workos.APIError{StatusCode: http.StatusNotFound}
	_, _, err := api.getHubspotLibrary(marketingGet("/hubspot/library"), marketingActor)
	requirePipesFailure(t, err, http.StatusBadRequest, "hubspot_not_connected")

	accounts.accessTokenErr = &workos.APIError{StatusCode: http.StatusBadGateway}
	_, _, err = api.getHubspotLibrary(marketingGet("/hubspot/library"), marketingActor)
	requirePipesFailure(t, err, http.StatusServiceUnavailable, "hubspot_pipes_unavailable")

	for _, status := range []int{401, 403} {
		api, _ := marketingTestAPI(t, marketingStatus(status))
		_, _, err := api.getHubspotLibrary(marketingGet("/hubspot/library"), marketingActor)
		requireMarketingMessage(t, err, http.StatusBadRequest, "hubspot_pipes_needs_reauthorization", "Reconnect HubSpot in Integrations, then try again.")
	}
	for _, status := range []int{0, 429, 500} {
		api, _ := marketingTestAPI(t, marketingStatus(status))
		_, _, err := api.getHubspotLibrary(marketingGet("/hubspot/library"), marketingActor)
		requireMarketingMessage(t, err, http.StatusServiceUnavailable, "hubspot_pipes_unavailable", "HubSpot did not accept the request. Wait a moment and try again.")
	}
}
