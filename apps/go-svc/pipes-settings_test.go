package main

import (
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
	"github.com/workos/workos-go/v10"
)

func pipesSettingsRequest(method, provider, body string) *http.Request {
	req := httptest.NewRequest(method, "/pipes/"+provider+"/settings", strings.NewReader(body))
	req.SetPathValue("provider", provider)
	return req
}

var marketingSettingsCases = []struct {
	provider, body, field, value       string
	invalidCode, invalidMessage        string
	keyRequiredCode, keyRequiredReason string
	table                              string
}{
	{
		"braze", `"restEndpoint":"iad-03"`, "restEndpoint", "iad-03",
		"invalid_braze_endpoint", "Choose a Braze REST cluster from the allowlisted instances.",
		"braze_api_key_required", "Paste a Braze REST API key to connect.", "braze_connection_settings",
	},
	{
		"customer-io", `"region":"eu"`, "region", "eu",
		"invalid_customer_io_region", "Choose a Customer.io region (US or EU).",
		"customer_io_api_key_required", "Paste a Customer.io App API key to connect.", "customer_io_connection_settings",
	},
	{
		"iterable", `"region":"us"`, "region", "us",
		"invalid_iterable_region", "Choose an Iterable data center (US or EU).",
		"iterable_api_key_required", "Paste an Iterable server-side API key to connect.", "iterable_connection_settings",
	},
	{
		"loops", `"region":""`, "", "", "", "",
		"loops_api_key_required", "Paste a Loops API key to connect.", "",
	},
}

func TestPutSettings(t *testing.T) {
	for _, tc := range marketingSettingsCases {
		saves := []dbStep{}
		if tc.field != "" {
			saves = append(saves, dbStep{op: opExec})
		}
		wantSettings := func(last4 string) map[string]any {
			if tc.field == "" {
				return map[string]any{"connected": true, "apiKeyLast4": &last4}
			}
			return map[string]any{tc.field: tc.value, "apiKeyLast4": &last4}
		}
		put := func(api *pipesAPI, body string) (any, error) {
			value, _, err := api.putSettings(pipesSettingsRequest(http.MethodPut, tc.provider, body), marketingActor)
			return value, err
		}

		t.Run(tc.provider+" connects with a new key", func(t *testing.T) {
			provider := marketingStatus(http.StatusOK)
			api, accounts := marketingTestAPI(t, provider, saves...)
			delete(accounts.accounts, tc.provider)
			log := &recordingActivityLogPublisher{}
			api.activityLog = log
			value, err := put(api, `{"secret":" new-key ",`+tc.body+`}`)
			require.NoError(t, err)
			require.Equal(t, wantSettings("4242"), value.(map[string]any)["settings"])
			require.Equal(t, []string{tc.provider}, accounts.updated)
			require.Empty(t, accounts.vendedFor, "the stored key is not read")
			require.Contains(t, provider.requests[0].Header.Get("Authorization")+provider.requests[0].Header.Get("Api-Key"), "new-key")
			require.Len(t, log.recorded(), 1)
			require.Equal(t, "integration_connected", log.recorded()[0].EventType)
			require.Equal(t, tc.provider, log.recorded()[0].TargetID)
			require.Equal(t, "user-1", log.recorded()[0].ActorUserID)
		})
		t.Run(tc.provider+" rotates the key", func(t *testing.T) {
			api, _ := marketingTestAPI(t, marketingStatus(http.StatusOK), saves...)
			log := &recordingActivityLogPublisher{}
			api.activityLog = log
			_, err := put(api, `{"secret":"new-key",`+tc.body+`}`)
			require.NoError(t, err)
			require.Len(t, log.recorded(), 1)
			require.Equal(t, "integration_credential_rotated", log.recorded()[0].EventType)
		})
		t.Run(tc.provider+" keeps the stored key", func(t *testing.T) {
			provider := marketingStatus(http.StatusOK)
			api, accounts := marketingTestAPI(t, provider, saves...)
			log := &recordingActivityLogPublisher{}
			api.activityLog = log
			value, err := put(api, `{`+tc.body+`}`)
			require.NoError(t, err)
			require.Equal(t, wantSettings("9999"), value.(map[string]any)["settings"])
			require.Empty(t, accounts.updated)
			require.Empty(t, log.recorded())
			require.Contains(t, provider.requests[0].Header.Get("Authorization")+provider.requests[0].Header.Get("Api-Key"), "stored-key")
		})
		t.Run(tc.provider+" saves nothing when the provider rejects the key", func(t *testing.T) {
			api, accounts := marketingTestAPI(t, marketingStatus(http.StatusUnauthorized))
			log := &recordingActivityLogPublisher{}
			api.activityLog = log
			_, err := put(api, `{"secret":"bad",`+tc.body+`}`)
			requirePipesFailure(t, err, http.StatusBadRequest, strings.ReplaceAll(tc.provider, "-", "_")+"_credentials_invalid")
			require.Empty(t, accounts.updated)
			require.Empty(t, log.recorded())
		})
		t.Run(tc.provider+" needs a key", func(t *testing.T) {
			provider := marketingStatus(http.StatusOK)
			api, accounts := marketingTestAPI(t, provider)
			delete(accounts.accounts, tc.provider)
			_, err := put(api, `{"secret":"  ",`+tc.body+`}`)
			requireMarketingMessage(t, err, http.StatusBadRequest, tc.keyRequiredCode, tc.keyRequiredReason)
			require.Empty(t, provider.urls)
		})
		if tc.field != "" {
			t.Run(tc.provider+" validates before anything else", func(t *testing.T) {
				provider := marketingStatus(http.StatusOK)
				api, accounts := marketingTestAPI(t, provider)
				for _, body := range []string{`{"secret":"key"}`, fmt.Sprintf(`{"secret":"key",%q:"mars"}`, tc.field)} {
					_, err := put(api, body)
					requireMarketingMessage(t, err, http.StatusBadRequest, tc.invalidCode, tc.invalidMessage)
				}
				require.Empty(t, provider.urls)
				require.Empty(t, accounts.updated)
			})
		}
	}
}

func TestPutSettingsFailures(t *testing.T) {
	put := func(api *pipesAPI, provider, body string) error {
		_, _, err := api.putSettings(pipesSettingsRequest(http.MethodPut, provider, body), marketingActor)
		return err
	}
	api, _ := marketingTestAPI(t, marketingStatus(http.StatusOK))
	requirePipesFailure(t, put(api, "resend", `{}`), http.StatusNotFound, "unknown_pipes_settings")
	requirePipesFailure(t, put(api, "braze", `{"apiKey":"x"}`), http.StatusBadRequest, "invalid_pipes_payload")

	api.accounts = nil
	requirePipesFailure(t, put(api, "braze", `{"restEndpoint":"iad-01"}`), http.StatusServiceUnavailable, "braze_pipes_unavailable")

	// Connected, but the stored key is gone.
	api, accounts := marketingTestAPI(t, marketingStatus(http.StatusOK))
	delete(accounts.apiKeys, "iterable")
	requirePipesFailure(t, put(api, "iterable", `{"region":"us"}`), http.StatusNotFound, "iterable_not_connected")

	// WorkOS does not keep the account connected after a good key.
	for provider, want := range map[string]struct {
		body, code string
		status     int
	}{
		"braze":       {`"restEndpoint":"iad-01"`, "braze_not_connected", http.StatusNotFound},
		"customer-io": {`"region":"us"`, "customer_io_pipes_provider_missing", http.StatusServiceUnavailable},
		"iterable":    {`"region":"us"`, "iterable_pipes_provider_missing", http.StatusServiceUnavailable},
		"loops":       {`"region":""`, "loops_pipes_provider_missing", http.StatusServiceUnavailable},
	} {
		api, accounts := marketingTestAPI(t, marketingStatus(http.StatusOK))
		accounts.updateState = "disconnected"
		requirePipesFailure(t, put(api, provider, `{"secret":"key",`+want.body+`}`), want.status, want.code)
	}

	down := errors.New("database down")
	api, _ = marketingTestAPI(t, marketingStatus(http.StatusOK), dbStep{op: opExec, err: down})
	log := &recordingActivityLogPublisher{}
	api.activityLog = log
	require.ErrorIs(t, put(api, "braze", `{"secret":"key","restEndpoint":"iad-01"}`), down)
	require.Empty(t, log.recorded())
}

func TestGetSettings(t *testing.T) {
	get := func(api *pipesAPI, provider string) (map[string]any, error) {
		value, _, err := api.getSettings(pipesSettingsRequest(http.MethodGet, provider, ""), marketingActor)
		settings, _ := value.(map[string]any)
		return settings, err
	}
	last4 := "9999"
	api, _ := marketingTestAPI(t, nil, savedSetting("iad-03"))
	value, err := get(api, "braze")
	require.NoError(t, err)
	require.Equal(t, map[string]any{"restEndpoint": "iad-03", "apiKeyLast4": &last4}, value["settings"])
	require.True(t, value["pipe"].(pipesStatus).Connected)

	for name, step := range map[string]dbStep{"nothing saved": noSavedSetting(), "a region we no longer allow": savedSetting("mars")} {
		api, _ = marketingTestAPI(t, nil, step)
		value, err = get(api, "customer-io")
		require.NoError(t, err)
		require.Empty(t, value["settings"], name)
	}

	api, _ = marketingTestAPI(t, nil)
	value, err = get(api, "loops")
	require.NoError(t, err)
	require.Equal(t, map[string]any{"connected": true, "apiKeyLast4": &last4}, value["settings"])

	// A member who is no longer connected loses the saved region.
	api, accounts := marketingTestAPI(t, nil, dbStep{op: opExec})
	accounts.accounts["iterable"] = &workos.ConnectedAccount{State: workos.ConnectedAccountStateNeedsReauthorization}
	value, err = get(api, "iterable")
	require.NoError(t, err)
	require.Nil(t, value["settings"])
	require.True(t, value["pipe"].(pipesStatus).NeedsReauthorization)

	_, err = get(api, "resend")
	requirePipesFailure(t, err, http.StatusNotFound, "unknown_pipes_settings")
	api.accounts = nil
	_, err = get(api, "iterable")
	requirePipesFailure(t, err, http.StatusServiceUnavailable, "iterable_pipes_unavailable")
}

// TestPipesSettingsRoundTrip runs the queries each provider's settings use.
func TestPipesSettingsRoundTrip(t *testing.T) {
	for _, tc := range marketingSettingsCases {
		t.Run(tc.provider, func(t *testing.T) {
			scope := testenv.Seed(t, testenv.Options{Role: "admin"})
			h := pipesHandler(scope, "admin", &stubPipesAccounts{accounts: map[string]*workos.ConnectedAccount{}})
			provider := marketingStatus(http.StatusOK)
			h.pipes.providerHTTP = provider
			path := scope.OrgPath("/pipes/" + tc.provider + "/settings")

			rec := pipesRequest(t, h, scope, http.MethodPut, path, `{"secret":"key",`+tc.body+`}`)
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			saved := rec.Body.String()
			rec = pipesRequest(t, h, scope, http.MethodGet, path, "")
			require.Equal(t, http.StatusOK, rec.Code)
			require.JSONEq(t, saved, rec.Body.String())

			rec = pipesRequest(t, h, scope, http.MethodDelete, scope.OrgPath("/pipes/"+tc.provider), "")
			require.Equal(t, http.StatusNoContent, rec.Code)
			rec = pipesRequest(t, h, scope, http.MethodGet, path, "")
			require.Contains(t, rec.Body.String(), `"settings":null`)

			// A rejected key leaves nothing behind.
			provider.answer = func(string) (int, string) { return http.StatusUnauthorized, "{}" }
			rec = pipesRequest(t, h, scope, http.MethodPut, path, `{"secret":"bad",`+tc.body+`}`)
			require.Equal(t, http.StatusBadRequest, rec.Code)
			if tc.table != "" {
				var count int
				require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from `+tc.table+` where organization_id=$1`, scope.OrganizationID).Scan(&count))
				require.Zero(t, count)
			}
		})
	}
}

func TestPipesSettingsPermissions(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "developer"})
	h := pipesHandler(scope, "developer", &stubPipesAccounts{accounts: map[string]*workos.ConnectedAccount{}})
	path := scope.OrgPath("/pipes/loops/settings")
	require.Equal(t, http.StatusOK, pipesRequest(t, h, scope, http.MethodGet, path, "").Code)
	requirePipesError(t, pipesRequest(t, h, scope, http.MethodPut, path, `{"secret":"key"}`), http.StatusForbidden, "forbidden")

	member := testenv.Seed(t, testenv.Options{Role: "member"})
	h = pipesHandler(member, "member", &stubPipesAccounts{accounts: map[string]*workos.ConnectedAccount{}})
	requirePipesError(t, pipesRequest(t, h, member, http.MethodGet, member.OrgPath("/pipes/loops/settings"), ""), http.StatusForbidden, "forbidden")
}
