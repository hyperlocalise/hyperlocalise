package main

import (
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"github.com/workos/workos-go/v10"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
)

func TestPingBraze(t *testing.T) {
	// statuses follow the order of brazePermissionPings; 0 is a connection failure.
	for _, tc := range []struct {
		name     string
		statuses [4]int
		status   int
		code     string
	}{
		{name: "all permissions", statuses: [4]int{200, 200, 200, 200}},
		{name: "unauthorized", statuses: [4]int{401, 401, 401, 401}, status: 400, code: "braze_credentials_invalid"},
		{name: "some permissions missing", statuses: [4]int{200, 403, 200, 403}, status: 400, code: "braze_permission_missing"},
		{name: "unreachable", statuses: [4]int{0, 0, 0, 0}, status: 400, code: "braze_cluster_unreachable"},
		{name: "rate limited", statuses: [4]int{429, 429, 429, 429}, status: 503, code: "braze_temporarily_unavailable"},
		{name: "partly rate limited", statuses: [4]int{200, 200, 500, 200}, status: 503, code: "braze_temporarily_unavailable"},
		{name: "denied and failing", statuses: [4]int{401, 500, 401, 401}, status: 503, code: "braze_temporarily_unavailable"},
		{name: "failing and unreachable", statuses: [4]int{500, 0, 500, 500}, status: 400, code: "braze_cluster_unreachable"},
		{name: "denied, failing and unreachable", statuses: [4]int{401, 0, 500, 500}, status: 503, code: "braze_temporarily_unavailable"},
		{name: "denied and unreachable", statuses: [4]int{401, 0, 401, 401}, status: 400, code: "braze_cluster_unreachable"},
		{name: "not a Braze API", statuses: [4]int{404, 404, 404, 404}, status: 400, code: "braze_cluster_unreachable"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			provider := &stubMarketingHTTP{answer: func(url string) (int, string) {
				for i, check := range brazePermissionPings {
					if url == "rest.iad-03.braze.com"+check.path {
						return tc.statuses[i], `{}`
					}
				}
				return http.StatusTeapot, ""
			}}
			api, _ := marketingTestAPI(t, provider)
			err := api.pingBraze(t.Context(), " braze-key ", "iad-03")
			require.Len(t, provider.urls, 4)
			require.Equal(t, "Bearer braze-key", provider.requests[0].Header.Get("Authorization"))
			if tc.code == "" {
				require.NoError(t, err)
				return
			}
			requirePipesFailure(t, err, tc.status, tc.code)
		})
	}
}

func TestPingBrazeNamesMissingPermissions(t *testing.T) {
	api, _ := marketingTestAPI(t, &stubMarketingHTTP{answer: func(url string) (int, string) {
		if strings.Contains(url, "/templates/") || strings.Contains(url, "/campaigns/") {
			return http.StatusOK, `{}`
		}
		return http.StatusForbidden, `{}`
	}})
	requireMarketingMessage(t, api.pingBraze(t.Context(), "key", "iad-03"), http.StatusBadRequest, "braze_permission_missing",
		"This API key is missing Braze permissions: content_blocks.list, canvas.list. Add them in Settings → APIs and Identifiers, then save again.")
}

func TestBrazeLocaleCopyName(t *testing.T) {
	for _, tc := range []struct {
		name     string
		suffixes []string
		want     bool
	}{
		{"Welcome_fr-FR", []string{"fr-FR"}, true},
		{"Welcome", []string{"fr-FR"}, false},
		{"Welcome_de-DE", []string{"fr-FR"}, true},
		{"Welcome_Email", []string{"fr-FR"}, false},
		{"Hero_Promo", []string{"fr-FR"}, false},
		{"Welcome_zh-Hant-TW", nil, true},
		{"Welcome_es-419", nil, true},
		{"Welcome_fr  ", nil, true},
		{"Welcome_CA-ES-Valencia", []string{"ca-ES-valencia"}, true},
		{"Welcome_ca-ES-valencia", nil, false},
		{"  ", []string{"fr-FR"}, false},
		{"Welcome", []string{" "}, false},
	} {
		require.Equal(t, tc.want, isBrazeLocaleCopyName(tc.name, tc.suffixes), tc.name)
	}
}

func TestBrazeLocaleSuffixes(t *testing.T) {
	require.Equal(t, []string{"fr-FR", "pt-BR"}, brazeLocaleSuffixes("en", []string{"fr-FR", "pt-BR", "en"}))
	require.Equal(t, []string{"fr-FR"}, brazeLocaleSuffixes(" ", []string{"fr_fr", "fr-FR", " ", "EN"}))
	require.Equal(t, []string{"en-GB"}, brazeLocaleSuffixes("en-US", []string{"en-US", "en-GB"}))
	require.Equal(t, []string{"not a locale"}, brazeLocaleSuffixes("en", []string{"not a locale"}))
}

func TestGetBrazeLibrary(t *testing.T) {
	full := make([]string, brazeListLimit)
	for i := range full {
		full[i] = fmt.Sprintf(`{"email_template_id":"t%d","template_name":"Template %d"}`, i, i)
	}
	provider := marketingAnswers(map[string]string{
		"rest.fra-01.braze.eu/templates/email/list?limit=100&offset=0":   `{"count":101,"templates":[` + strings.Join(full, ",") + `]}`,
		"rest.fra-01.braze.eu/templates/email/list?limit=100&offset=100": `{"templates":[{"email_template_id":"last","template_name":"Last"},{"email_template_id":"copy-1","template_name":"Renamed copy"},{"email_template_id":"c","template_name":"Last_fr-FR"}]}`,
		"rest.fra-01.braze.eu/content_blocks/list?limit=100&offset=0":    `{"content_blocks":[{"content_block_id":"b1","name":"Footer"},{"content_block_id":"b2","name":"Footer_ca-ES-valencia"}]}`,
	})
	api, accounts := marketingTestAPI(t, provider,
		savedSetting("fra-01"),
		dbStep{op: opQuery, table: [][]any{{"copy-1"}, {" "}}},
		dbStep{op: opQueryRow, scan: []any{"en", []byte(`["ca-ES-valencia", 3]`)}},
	)
	value, status, err := api.getBrazeLibrary(marketingGet("/braze/library?projectId=p1"), marketingActor)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, status)
	library := value.(brazeLibrary)
	require.Len(t, library.Templates, 101)
	require.Equal(t, marketingItem{ID: "t0", Name: "Template 0"}, library.Templates[0])
	require.Equal(t, marketingItem{ID: "last", Name: "Last"}, library.Templates[100])
	require.Equal(t, []marketingItem{{ID: "b1", Name: "Footer"}}, library.ContentBlocks)
	require.Equal(t, []string{"user_workos"}, accounts.vendedFor)
}

func TestGetBrazeLibraryEmptyIsNotNull(t *testing.T) {
	api, _ := marketingTestAPI(t, marketingStatus(http.StatusOK), savedSetting("iad-01"), dbStep{op: opQuery})
	value, _, err := api.getBrazeLibrary(marketingGet("/braze/library"), marketingActor)
	require.NoError(t, err)
	require.Equal(t, brazeLibrary{Templates: []marketingItem{}, ContentBlocks: []marketingItem{}}, value)
}

func TestGetBrazeLibraryUnknownProjectHasNoSuffixes(t *testing.T) {
	api, _ := marketingTestAPI(t, marketingStatus(http.StatusOK), savedSetting("iad-01"), dbStep{op: opQuery}, noSavedSetting())
	_, _, err := api.getBrazeLibrary(marketingGet("/braze/library?projectId=gone"), marketingActor)
	require.NoError(t, err)
}

func TestGetBrazeLibraryFailures(t *testing.T) {
	t.Run("invalid project id", func(t *testing.T) {
		api, _ := marketingTestAPI(t, marketingStatus(http.StatusOK))
		_, _, err := api.getBrazeLibrary(marketingGet("/braze/library?projectId="), marketingActor)
		requirePipesFailure(t, err, http.StatusBadRequest, "invalid_query_params")
	})
	t.Run("no key", func(t *testing.T) {
		api, accounts := marketingTestAPI(t, marketingStatus(http.StatusOK))
		delete(accounts.apiKeys, "braze")
		_, _, err := api.getBrazeLibrary(marketingGet("/braze/library"), marketingActor)
		requirePipesFailure(t, err, http.StatusNotFound, "braze_not_connected")
	})
	for name, step := range map[string]dbStep{"no cluster": noSavedSetting(), "retired cluster": savedSetting("iad-99")} {
		t.Run(name, func(t *testing.T) {
			api, _ := marketingTestAPI(t, marketingStatus(http.StatusOK), step)
			_, _, err := api.getBrazeLibrary(marketingGet("/braze/library"), marketingActor)
			requireMarketingMessage(t, err, http.StatusBadRequest, "braze_endpoint_missing", "Save a Braze REST cluster in Integrations before using it.")
		})
	}
	t.Run("database", func(t *testing.T) {
		down := errors.New("database down")
		api, _ := marketingTestAPI(t, marketingStatus(http.StatusOK), savedSetting("iad-01"), dbStep{op: opQuery, err: down})
		_, _, err := api.getBrazeLibrary(marketingGet("/braze/library"), marketingActor)
		require.ErrorIs(t, err, down)
	})
	for providerStatus, want := range map[int]struct {
		status int
		code   string
	}{
		0:   {http.StatusServiceUnavailable, "braze_temporarily_unavailable"},
		401: {http.StatusBadRequest, "braze_credentials_invalid"},
		403: {http.StatusBadRequest, "braze_credentials_invalid"},
		429: {http.StatusServiceUnavailable, "braze_temporarily_unavailable"},
		500: {http.StatusServiceUnavailable, "braze_temporarily_unavailable"},
	} {
		t.Run(fmt.Sprintf("Braze answers %d", providerStatus), func(t *testing.T) {
			api, _ := marketingTestAPI(t, marketingStatus(providerStatus), savedSetting("iad-01"), dbStep{op: opQuery})
			_, _, err := api.getBrazeLibrary(marketingGet("/braze/library"), marketingActor)
			requirePipesFailure(t, err, want.status, want.code)
		})
	}
}

func TestGetBrazeCampaigns(t *testing.T) {
	provider := marketingAnswers(map[string]string{
		"rest.iad-01.braze.com/campaigns/list?page=0": `{"campaigns":[{"id":"c1","name":"Launch"},{"id":" ","name":"No id"},{"id":"c2","name":""}]}`,
		"rest.iad-01.braze.com/campaigns/list?page=1": `{"campaigns":[{"id":"c3","name":"Second page_fr-FR"}]}`,
		"rest.iad-01.braze.com/campaigns/list?page=2": `{"campaigns":[]}`,
		"rest.iad-01.braze.com/canvas/list?page=0":    `{"message":"success"}`,
	})
	api, _ := marketingTestAPI(t, provider, savedSetting("iad-01"))
	value, status, err := api.getBrazeCampaigns(marketingGet("/braze/campaigns"), marketingActor)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, status)
	require.Equal(t, brazeCampaigns{
		Campaigns: []marketingItem{{ID: "c1", Name: "Launch"}, {ID: "c2", Name: "c2"}, {ID: "c3", Name: "Second page_fr-FR"}},
		Canvases:  []marketingItem{},
	}, value)
}

func TestGetBrazeCampaignsStopsAtThePageCap(t *testing.T) {
	provider := &stubMarketingHTTP{answer: func(url string) (int, string) {
		if strings.Contains(url, "/canvas/") {
			return http.StatusOK, `{}`
		}
		return http.StatusOK, `{"campaigns":[{"id":"c","name":"Again"}]}`
	}}
	api, _ := marketingTestAPI(t, provider, savedSetting("iad-01"))
	value, _, err := api.getBrazeCampaigns(marketingGet("/braze/campaigns"), marketingActor)
	require.NoError(t, err)
	require.Len(t, value.(brazeCampaigns).Campaigns, brazeMaxPages)
	require.True(t, slices.Contains(provider.urls, "rest.iad-01.braze.com/campaigns/list?page=100"))
}

func TestGetBrazeCampaignsFailures(t *testing.T) {
	api, accounts := marketingTestAPI(t, marketingStatus(http.StatusOK))
	delete(accounts.apiKeys, "braze")
	_, _, err := api.getBrazeCampaigns(marketingGet("/braze/campaigns"), marketingActor)
	requirePipesFailure(t, err, http.StatusNotFound, "braze_not_connected")

	api, _ = marketingTestAPI(t, marketingStatus(http.StatusBadGateway), savedSetting("iad-01"))
	_, _, err = api.getBrazeCampaigns(marketingGet("/braze/campaigns"), marketingActor)
	requirePipesFailure(t, err, http.StatusServiceUnavailable, "braze_temporarily_unavailable")
}

// TestBrazeLibraryFromDatabase runs the queries that find translated copies.
func TestBrazeLibraryFromDatabase(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	projectID := scope.MustProject(t, "project_"+uuid.NewString(), "Braze")
	_, err := scope.Pool.Exec(t.Context(), `update projects set source_locale='en', target_locales='["ca-ES-valencia"]'::jsonb where id=$1`, projectID)
	require.NoError(t, err)
	automationID := uuid.NewString()
	_, err = scope.Pool.Exec(t.Context(), `
        insert into workspace_automations (id, organization_id, name, instructions)
        values ($1, $2, 'Braze copies', 'sync')`, automationID, scope.OrganizationID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into braze_template_sync_states
            (organization_id, automation_id, project_id, resource_kind, source_id, source_name, source_path, source_locale, source_content_hash, locale_copy_ids)
        values ($1, $2, $3, 'email_template', 'source', 'Welcome', 'braze/welcome.html', 'en', 'hash', '{"fr-FR":"copy-1"}'::jsonb)`,
		scope.OrganizationID, automationID, projectID)
	require.NoError(t, err)

	h := pipesHandler(scope, "admin", &stubPipesAccounts{
		accounts: map[string]*workos.ConnectedAccount{"braze": connectedAccount()},
		apiKeys:  map[string]string{"braze": "stored-key"},
	})
	h.pipes.providerHTTP = &stubMarketingHTTP{answer: func(url string) (int, string) {
		if strings.Contains(url, "/templates/") {
			return http.StatusOK, `{"templates":[{"email_template_id":"source","template_name":"Welcome"},{"email_template_id":"copy-1","template_name":"Renamed"},{"email_template_id":"x","template_name":"Welcome_ca-ES-valencia"}]}`
		}
		return http.StatusOK, `{}`
	}}
	rec := pipesRequest(t, h, scope, http.MethodPut, scope.OrgPath("/pipes/braze/settings"), `{"restEndpoint":"iad-03"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	rec = pipesRequest(t, h, scope, http.MethodGet, scope.OrgPath("/braze/library?projectId="+projectID), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"templates":[{"id":"source","name":"Welcome"}],"contentBlocks":[]}`, rec.Body.String())
}
