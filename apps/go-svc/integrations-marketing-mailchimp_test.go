package main

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/workos/workos-go/v11"
)

const mailchimpMetadataURL = "login.mailchimp.com/oauth2/metadata"

func TestMailchimpMarketingBaseURL(t *testing.T) {
	for endpoint, want := range map[string]string{
		"https://us1.api.mailchimp.com":      "https://us1.api.mailchimp.com/3.0",
		" https://us1.api.mailchimp.com// ":  "https://us1.api.mailchimp.com/3.0",
		"https://us1.api.mailchimp.com/3.0/": "https://us1.api.mailchimp.com/3.0",
		"  ":                                 "",
	} {
		require.Equal(t, want, mailchimpMarketingBaseURL(endpoint))
	}
}

func TestGetMailchimpLibrary(t *testing.T) {
	provider := marketingAnswers(map[string]string{
		mailchimpMetadataURL: `{"dc":"us1","api_endpoint":"https://us1.api.mailchimp.com"}`,
		"us1.api.mailchimp.com/3.0/campaigns?type=regular&count=100&offset=0": `{"campaigns":[
            {"id":"campaign-1","settings":{"title":"Welcome","subject_line":"Hello"}},
            {"id":"campaign-2","settings":{"title":"Welcome [fr-FR]"}},
            {"id":"campaign-3","settings":{"subject_line":"Untitled subject"}},
            {"id":"  ","settings":{"title":"Missing id"}}]}`,
		"us1.api.mailchimp.com/3.0/templates?type=user&count=100&offset=0": `{"templates":[
            {"id":11,"name":"Promo","type":"user","content_type":"html"},
            {"id":12,"name":"Promo [vi-VN]","type":"user","content_type":"html"},
            {"id":13,"name":"  ","type":"user","content_type":"html"},
            {"id":14,"name":"The Care Guide","type":"user","content_type":"template","drag_and_drop":true},
            {"id":15,"name":"Care [ja-JP]","type":"user","content_type":"template","drag_and_drop":true}]}`,
	})
	api, accounts := marketingTestAPI(t, provider)
	value, status, err := api.getMailchimpLibrary(marketingGet("/mailchimp/library"), marketingActor)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, status)
	require.Equal(t, map[string]any{"library": mailchimpLibrary{
		Campaigns: []marketingItem{{ID: "campaign-1", Name: "Welcome"}, {ID: "campaign-3", Name: "Untitled subject"}},
		Templates: []marketingItem{{ID: "11", Name: "Promo"}, {ID: "13", Name: "13"}},
		UnsupportedTemplates: []mailchimpUnsupportedItem{{
			marketingItem: marketingItem{ID: "14", Name: "The Care Guide"},
			Reason:        "drag-and-drop (import campaigns or HTML templates instead)",
		}},
		Warnings: []string{"The Care Guide is drag-and-drop — import the campaign instead."},
	}}, value)
	require.Equal(t, "user_workos", accounts.tokenParams[0].UserID)
	require.Equal(t, "Bearer drive-token", provider.requests[0].Header.Get("Authorization"))
}

func TestListMailchimpLibraryPagesAndCountsWarnings(t *testing.T) {
	row := func(id int) string {
		return fmt.Sprintf(`{"id":%d,"name":"T%d","type":"user","content_type":"multichannel"}`, id, id)
	}
	full := make([]string, mailchimpPageSize)
	for i := range full {
		full[i] = row(i + 1)
	}
	api, _ := marketingTestAPI(t, marketingAnswers(map[string]string{
		"us1.test/campaigns?type=regular&count=100&offset=0": `{}`,
		"us1.test/templates?type=user&count=100&offset=0":    `{"templates":[` + strings.Join(full, ",") + `]}`,
		"us1.test/templates?type=user&count=100&offset=100":  `{"templates":[` + row(101) + `]}`,
	}))
	library, err := listMailchimpLibrary(t.Context(), api.bearerClient("https://us1.test", "token"))
	require.NoError(t, err)
	require.Len(t, library.UnsupportedTemplates, 101)
	require.Equal(t, []string{"101 drag-and-drop templates can't be imported — use campaigns or code-your-own HTML templates."}, library.Warnings)
}

func TestMailchimpTemplateSkipReason(t *testing.T) {
	inactive, active := false, true
	const dragAndDrop = "drag-and-drop (import campaigns or HTML templates instead)"
	for _, tc := range []struct {
		template mailchimpTemplate
		want     string
	}{
		{mailchimpTemplate{Type: "user", ContentType: "html", Active: &active}, ""},
		{mailchimpTemplate{Type: "user"}, ""},
		{mailchimpTemplate{Type: "user", ContentType: "html", DragAndDrop: true}, ""},
		{mailchimpTemplate{Type: "gallery"}, "Mailchimp gallery template"},
		{mailchimpTemplate{Type: "user", Active: &inactive}, "inactive in Mailchimp"},
		{mailchimpTemplate{Type: "user", ContentType: "multichannel"}, dragAndDrop},
		{mailchimpTemplate{Type: "user", ContentType: "template"}, dragAndDrop},
		{mailchimpTemplate{Type: "user", DragAndDrop: true}, dragAndDrop},
	} {
		require.Equal(t, tc.want, tc.template.skipReason())
	}
}

func TestGetMailchimpLibraryFailures(t *testing.T) {
	get := func(api *pipesAPI) error {
		_, _, err := api.getMailchimpLibrary(marketingGet("/mailchimp/library"), marketingActor)
		return err
	}
	api, accounts := marketingTestAPI(t, marketingStatus(http.StatusOK))
	accounts.accessTokenErr = &workos.APIError{StatusCode: http.StatusNotFound}
	requirePipesFailure(t, get(api), http.StatusBadRequest, "mailchimp_not_connected")

	// No data center in the metadata.
	api, _ = marketingTestAPI(t, marketingStatus(http.StatusOK))
	requirePipesFailure(t, get(api), http.StatusBadRequest, "mailchimp_credentials_invalid")

	for answer, want := range map[int]struct {
		status        int
		code, message string
	}{
		0:   {503, "mailchimp_temporarily_unavailable", "Mailchimp did not accept the request. Wait a moment and try again."},
		401: {400, "mailchimp_credentials_invalid", "Mailchimp rejected this connection. Reconnect in Integrations and try again."},
		403: {400, "mailchimp_credentials_invalid", "Mailchimp rejected this connection. Reconnect in Integrations and try again."},
		500: {503, "mailchimp_temporarily_unavailable", "Mailchimp did not accept the request. Wait a moment and try again."},
	} {
		api, _ = marketingTestAPI(t, marketingStatus(answer))
		requireMarketingMessage(t, get(api), want.status, want.code, want.message)

		api, _ = marketingTestAPI(t, &stubMarketingHTTP{answer: func(url string) (int, string) {
			if url == mailchimpMetadataURL {
				return http.StatusOK, `{"api_endpoint":"https://us1.api.mailchimp.com"}`
			}
			return answer, `{}`
		}})
		requireMarketingMessage(t, get(api), want.status, want.code, want.message)
	}
}
