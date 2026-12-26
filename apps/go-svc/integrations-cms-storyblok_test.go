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

const storyblokTestPayload = `{"displayName":"Blog","spaceId":"42","region":"us","folderSlugs":["/news/","news"," blog/en "],"accessToken":" pat "}`

func storyblokTestProvider(host string) *cmsProvider {
	return &cmsProvider{answers: map[string][]cmsAnswer{
		host + "/v1/spaces":            cmsOK(`{"spaces":[{"id":42,"name":"Blog","region":"us"},{"id":"43","name":" "}]}`),
		host + "/v1/spaces/42":         cmsOK(`{"space":{"id":42,"name":"Blog","options":{"languages":[{"code":" fr ","name":"French"},{"code":""}]}}}`),
		host + "/v1/spaces/42/stories": cmsOK(`{"stories":[{"id":900719925474099312,"name":"News","slug":"news","full_slug":"","is_folder":true,"updated_at":"2026-01-01"}]}`),
		host + "/v1/spaces/42/stories/900719925474099312/export.json": cmsOK(`{"title":"Hi"}`),
	}}
}

const storyblokTestExport = "/v1/spaces/42/stories/900719925474099312/export.json"

func storyblokTestRow(enabled bool) []any {
	validated := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	suffix := "…1111"
	return []any{
		cmsTestConnectionID, cmsTestActor.organizationID, "Old", "42", "us", `["news"]`, "user_owner",
		enabled, cmsValid, (*string)(nil), &validated, &suffix,
	}
}

func TestDiscoverStoryblok(t *testing.T) {
	provider := storyblokTestProvider("mapi.storyblok.com")
	_, body, err := callCMS(t, (&pipesAPI{providerHTTP: provider}).discoverStoryblokConnection, "/", `{"accessToken":" pat "}`)
	require.NoError(t, err)
	require.Equal(t, map[string]any{
		"spaces": []any{
			map[string]any{"id": "42", "name": "Blog", "region": "us"},
			map[string]any{"id": "43", "name": "Space", "region": nil},
		},
		"space": map[string]any{
			"id": "42", "name": "Blog", "region": nil,
			"languages": []any{map[string]any{"code": "fr", "name": "French"}},
		},
		"folders": []any{map[string]any{
			"id": "900719925474099312", "name": "News", "slug": "news", "fullSlug": "news", "isFolder": true, "updatedAt": "2026-01-01",
		}},
		"translationExportAvailable": true,
	}, body["storyblokDiscovery"])
	require.Equal(t, "pat", provider.requests[0].Header.Get("Authorization"))
	require.Equal(t, "true", provider.requests[2].URL.Query().Get("folder_only"))
	require.Equal(t, "true", provider.requests[3].URL.Query().Get("story_only"))
	require.Equal(t, "2", provider.requests[4].URL.Query().Get("version"))
}

func TestDiscoverStoryblokEmpty(t *testing.T) {
	provider := &cmsProvider{answers: map[string][]cmsAnswer{"api-ca.storyblok.com/v1/spaces": cmsOK(`{"spaces":[]}`)}}
	_, body, err := callCMS(t, (&pipesAPI{providerHTTP: provider}).discoverStoryblokConnection, "/", `{"accessToken":"pat","region":"ca"}`)
	require.NoError(t, err)
	require.Equal(t, map[string]any{"spaces": []any{}, "space": nil, "folders": []any{}, "translationExportAvailable": false}, body["storyblokDiscovery"])

	// A space without stories cannot be probed, so it counts as able to export.
	provider = storyblokTestProvider("mapi.storyblok.com")
	provider.answers["mapi.storyblok.com/v1/spaces/42/stories"] = cmsOK(`{"stories":[]}`)
	_, body, err = callCMS(t, (&pipesAPI{providerHTTP: provider}).discoverStoryblokConnection, "/", `{"accessToken":"pat","spaceId":"42"}`)
	require.NoError(t, err)
	require.Equal(t, true, body["storyblokDiscovery"].(map[string]any)["translationExportAvailable"])
}

func TestDiscoverStoryblokReadsEveryFolder(t *testing.T) {
	const path = "mapi.storyblok.com/v1/spaces/42/stories"
	page := func(count int) cmsAnswer {
		folder := `{"id":900719925474099312,"name":"News","slug":"news","is_folder":true}`
		return cmsAnswer{body: `{"stories":[` + strings.TrimSuffix(strings.Repeat(folder+",", count), ",") + `]}`}
	}
	provider := storyblokTestProvider("mapi.storyblok.com")
	provider.answers[path] = []cmsAnswer{page(storyblokPageSize), page(1)}
	_, body, err := callCMS(t, (&pipesAPI{providerHTTP: provider}).discoverStoryblokConnection, "/", `{"accessToken":"pat"}`)
	require.NoError(t, err)
	require.Len(t, body["storyblokDiscovery"].(map[string]any)["folders"], storyblokPageSize+1)
	require.Equal(t, "2", provider.requests[3].URL.Query().Get("page"))
}

func TestDiscoverStoryblokErrors(t *testing.T) {
	const host = "mapi.storyblok.com"
	for name, test := range map[string]struct {
		path    string
		answer  []cmsAnswer
		message string
	}{
		"rejected token":    {"/v1/spaces", cmsStatus(401, `{}`), storyblokInvalidTokenMessage},
		"unreachable":       {"/v1/spaces", []cmsAnswer{{err: io.ErrUnexpectedEOF}}, storyblokUnreachableMessage},
		"error field":       {"/v1/spaces/42", cmsStatus(404, `{"error":"No such space"}`), "No such space"},
		"text body":         {"/v1/spaces/42", cmsStatus(404, `"Gone"`), "Gone"},
		"status text":       {"/v1/spaces/42", cmsStatus(500, `oops`), "Internal Server Error"},
		"missing space":     {"/v1/spaces/42", cmsOK(`{}`), "Space not found."},
		"not JSON":          {"/v1/spaces", cmsOK(`<html>`), "Invalid JSON response from Storyblok"},
		"unexpected export": {storyblokTestExport, cmsOK(`[]`), "Storyblok returned an export in an unexpected format."},
		"failed export":     {storyblokTestExport, cmsStatus(500, `{"message":"Down"}`), "Down"},
	} {
		t.Run(name, func(t *testing.T) {
			provider := storyblokTestProvider(host)
			provider.answers[host+test.path] = test.answer
			_, _, err := callCMS(t, (&pipesAPI{providerHTTP: provider}).discoverStoryblokConnection, "/", `{"accessToken":"pat"}`)
			requirePipesFailure(t, err, http.StatusBadRequest, "storyblok_discovery_failed")
			requireCMSMessage(t, err, test.message)
		})
	}
}

func TestDiscoverStoryblokWithSavedToken(t *testing.T) {
	body := `{"connectionId":"` + cmsTestConnectionID + `"}`
	accounts := cmsAccountsWith("saved")
	provider := storyblokTestProvider("api-us.storyblok.com")
	api := &pipesAPI{pool: &cmsRowPool{row: storyblokTestRow(true)}, accounts: accounts, providerHTTP: provider}
	_, _, err := callCMS(t, api.discoverStoryblokConnection, "/", body)
	require.NoError(t, err)
	require.Equal(t, "saved", provider.requests[0].Header.Get("Authorization"))
	require.Equal(t, []string{"user_owner"}, accounts.vendedFor)

	for _, api := range []*pipesAPI{
		{pool: &cmsRowPool{err: pgx.ErrNoRows}, accounts: accounts},
		{pool: &cmsRowPool{row: storyblokTestRow(true)}, accounts: &stubPipesAccounts{}},
	} {
		_, _, err := callCMS(t, api.discoverStoryblokConnection, "/", body)
		requirePipesFailure(t, err, http.StatusBadRequest, "storyblok_not_connected")
	}
}

func TestStoryblokRetriesRateLimits(t *testing.T) {
	const path = "mapi.storyblok.com/v1/spaces"
	limited := cmsAnswer{status: http.StatusTooManyRequests, body: `{}`, header: map[string]string{"Retry-After": "0"}}
	provider := storyblokTestProvider("mapi.storyblok.com")
	provider.answers[path] = []cmsAnswer{limited, limited, provider.answers[path][0]}
	_, _, err := callCMS(t, (&pipesAPI{providerHTTP: provider}).discoverStoryblokConnection, "/", `{"accessToken":"pat"}`)
	require.NoError(t, err)
	require.Equal(t, 3, provider.count(path))

	provider = &cmsProvider{answers: map[string][]cmsAnswer{path: {limited}}}
	_, _, err = callCMS(t, (&pipesAPI{providerHTTP: provider}).discoverStoryblokConnection, "/", `{"accessToken":"pat"}`)
	requirePipesFailure(t, err, http.StatusBadRequest, "storyblok_discovery_failed")
	require.Equal(t, storyblokMaxRetries+1, provider.count(path))

	require.Equal(t, 4*time.Second, storyblokRetryDelay(2, http.Header{}))
	require.Equal(t, 1500*time.Millisecond, storyblokRetryDelay(0, http.Header{"Retry-After": {"1.5"}}))
}

func TestStoryblokPayloadValidation(t *testing.T) {
	api := &pipesAPI{}
	for _, body := range []string{``, `{}`, `{"accessToken":"p","region":"mars"}`, `{"accessToken":"p","spaceId":"a1"}`, `{"accessToken":"p","region":null}`} {
		_, _, err := callCMS(t, api.discoverStoryblokConnection, "/", body)
		requirePipesFailure(t, err, http.StatusBadRequest, "invalid_storyblok_discover_payload")
	}
	for _, body := range []string{
		`{}`,
		`{"displayName":"a","spaceId":"1","accessToken":"t"}`,
		`{"displayName":"a","region":"eu","accessToken":"t"}`,
		`{"displayName":"a","spaceId":"1","region":"eu"}`,
		`{"displayName":"a","spaceId":"` + strings.Repeat("1", 21) + `","region":"eu","accessToken":"t"}`,
		`{"displayName":"a","spaceId":"1","region":"eu","accessToken":"t","folderSlugs":[""]}`,
	} {
		_, _, err := callCMS(t, api.createStoryblokConnection, "/", body)
		requirePipesFailure(t, err, http.StatusBadRequest, "invalid_storyblok_connection_payload")
	}
	_, _, err := callCMS(t, api.updateStoryblokConnection, "/", `{"region":"mars"}`, "connectionId", cmsTestConnectionID)
	requirePipesFailure(t, err, http.StatusBadRequest, "invalid_storyblok_connection_payload")
	for _, fn := range []cmsHandlerFunc{
		api.getStoryblokConnection, api.updateStoryblokConnection, api.deleteStoryblokConnection, api.validateStoryblokConnection,
	} {
		_, _, err := callCMS(t, fn, "/", `{}`, "connectionId", "nope")
		requirePipesFailure(t, err, http.StatusBadRequest, "invalid_storyblok_connection_id")
	}
}

func TestStoryblokConnectionNotFound(t *testing.T) {
	api := &pipesAPI{pool: &cmsRowPool{err: pgx.ErrNoRows}}
	for _, fn := range []cmsHandlerFunc{api.getStoryblokConnection, api.updateStoryblokConnection, api.validateStoryblokConnection} {
		_, _, err := callCMS(t, fn, "/", `{}`, "connectionId", cmsTestConnectionID)
		requirePipesFailure(t, err, http.StatusNotFound, "storyblok_connection_not_found")
	}
	_, _, err := callCMS(t, (&pipesAPI{pool: &cmsRowPool{affected: "DELETE 0"}}).deleteStoryblokConnection, "/", "", "connectionId", cmsTestConnectionID)
	requirePipesFailure(t, err, http.StatusNotFound, "storyblok_connection_not_found")
}

func TestCreateStoryblokConnectionChecksBeforeSaving(t *testing.T) {
	provider := storyblokTestProvider("api-us.storyblok.com")
	provider.answers["api-us.storyblok.com"+storyblokTestExport] = cmsStatus(http.StatusForbidden, `{}`)
	accounts := cmsAccountsWith("key")
	api := &pipesAPI{accounts: accounts, providerHTTP: provider}
	body := strings.Replace(storyblokTestPayload, "{", `{"enabled":false,`, 1)
	_, _, err := callCMS(t, api.createStoryblokConnection, "/", body)
	requirePipesFailure(t, err, http.StatusBadRequest, "storyblok_validation_failed")
	requireCMSMessage(t, err, storyblokExportUnavailableMessage)
	require.Empty(t, accounts.updated)

	api = &pipesAPI{accounts: cmsReauthorizeAccounts(), providerHTTP: storyblokTestProvider("api-us.storyblok.com")}
	_, _, err = callCMS(t, api.createStoryblokConnection, "/", body)
	requirePipesFailure(t, err, http.StatusBadRequest, "storyblok_pipes_needs_reauthorization")
}

func TestUpdateStoryblokConnection(t *testing.T) {
	update := func(t *testing.T, api *pipesAPI, body string) []any {
		pool := &cmsRowPool{row: storyblokTestRow(true)}
		api.pool = pool
		_, _, err := callCMS(t, api.updateStoryblokConnection, "/", body, "connectionId", cmsTestConnectionID)
		require.NoError(t, err)
		return pool.lastArgs()
	}
	t.Run("a name change keeps the check", func(t *testing.T) {
		args := update(t, &pipesAPI{}, `{"displayName":"New","region":"us","spaceId":"42"}`)
		require.Equal(t, cmsValid, args[8])
		require.Equal(t, "user_owner", args[12])
	})
	t.Run("another region is checked with the saved token", func(t *testing.T) {
		provider := storyblokTestProvider("mapi.storyblok.com")
		args := update(t, &pipesAPI{accounts: cmsAccountsWith("saved"), providerHTTP: provider}, `{"region":"eu","folderSlugs":["/a/"]}`)
		require.Equal(t, cmsValid, args[8])
		require.Equal(t, `["a"]`, *args[6].(*string))
		require.Equal(t, "user_owner", args[12])
		require.Equal(t, "saved", provider.requests[0].Header.Get("Authorization"))
	})
	t.Run("a space that the saved token does not reach changes nothing", func(t *testing.T) {
		for _, test := range []struct {
			accounts *stubPipesAccounts
			code     string
		}{
			{cmsAccountsWith("saved"), "storyblok_validation_failed"},
			{&stubPipesAccounts{}, "storyblok_not_connected"},
		} {
			pool := &cmsRowPool{row: storyblokTestRow(true)}
			api := &pipesAPI{pool: pool, accounts: test.accounts, providerHTTP: storyblokTestProvider("api-us.storyblok.com")}
			_, _, err := callCMS(t, api.updateStoryblokConnection, "/", `{"spaceId":"43"}`, "connectionId", cmsTestConnectionID)
			requirePipesFailure(t, err, http.StatusBadRequest, test.code)
			require.Len(t, pool.args, 1)
		}
	})
	t.Run("a new token is checked and moves the connection", func(t *testing.T) {
		activity := &recordingActivityLogPublisher{}
		args := update(t, &pipesAPI{
			accounts: cmsAccountsWith("key"), providerHTTP: storyblokTestProvider("api-us.storyblok.com"), activityLog: activity,
		}, `{"accessToken":"new"}`)
		require.Equal(t, cmsValid, args[8])
		require.Equal(t, "…4242", *args[11].(*string))
		require.Equal(t, cmsTestActor.workosUserID, args[12])
		require.Equal(t, integrationCredentialRotatedEvent, activity.recorded()[0].EventType)
	})
	t.Run("a rejected token changes nothing", func(t *testing.T) {
		pool := &cmsRowPool{row: storyblokTestRow(true)}
		api := &pipesAPI{pool: pool, providerHTTP: &cmsProvider{}}
		_, _, err := callCMS(t, api.updateStoryblokConnection, "/", `{"accessToken":"new"}`, "connectionId", cmsTestConnectionID)
		requirePipesFailure(t, err, http.StatusBadRequest, "storyblok_validation_failed")
		require.Len(t, pool.args, 1)
	})
}

func TestValidateStoryblokConnection(t *testing.T) {
	for name, test := range map[string]struct {
		accounts *stubPipesAccounts
		provider *cmsProvider
		status   string
		message  string
	}{
		"valid":      {cmsAccountsWith("key"), storyblokTestProvider("api-us.storyblok.com"), cmsValid, ""},
		"invalid":    {cmsAccountsWith("key"), &cmsProvider{answers: map[string][]cmsAnswer{"api-us.storyblok.com/v1/spaces": cmsStatus(401, ``)}}, cmsInvalid, storyblokInvalidTokenMessage},
		"lost token": {&stubPipesAccounts{}, nil, cmsNeedsReauthorization, storyblokReconnectMessage},
	} {
		t.Run(name, func(t *testing.T) {
			pool := &cmsRowPool{row: storyblokTestRow(true)}
			api := &pipesAPI{pool: pool, accounts: test.accounts, providerHTTP: test.provider}
			_, _, err := callCMS(t, api.validateStoryblokConnection, "/", "", "connectionId", cmsTestConnectionID)
			require.NoError(t, err)
			require.Equal(t, test.status, pool.lastArgs()[2])
			require.Equal(t, test.message, cmsDeref(pool.lastArgs()[3].(*string)))
		})
	}
}

func TestStoryblokConnectionLifecycle(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	h, activity := cmsHandler(scope, cmsAccountsWith("key"), storyblokTestProvider("api-us.storyblok.com"))
	base := scope.OrgPath("/storyblok-connections")

	rec := pipesRequest(t, h, scope, http.MethodPost, base, storyblokTestPayload)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	created := decodeCMSConnection(t, rec.Body.Bytes(), "storyblokConnection")
	id := created["id"].(string)
	require.Equal(t, []any{"news", "blog/en"}, created["folderSlugs"])
	require.Equal(t, "us", created["region"])
	require.Equal(t, cmsValid, created["validationStatus"])

	rec = pipesRequest(t, h, scope, http.MethodGet, base, "")
	require.Contains(t, rec.Body.String(), id)
	rec = pipesRequest(t, h, scope, http.MethodGet, base+"/"+id, "")
	require.Equal(t, created, decodeCMSConnection(t, rec.Body.Bytes(), "storyblokConnection"))

	rec = pipesRequest(t, h, scope, http.MethodPatch, base+"/"+id, `{"region":"eu","enabled":false}`)
	requirePipesError(t, rec, http.StatusBadRequest, "storyblok_validation_failed")
	rec = pipesRequest(t, h, scope, http.MethodPatch, base+"/"+id, `{"displayName":"News","enabled":false}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	updated := decodeCMSConnection(t, rec.Body.Bytes(), "storyblokConnection")
	require.Equal(t, cmsValid, updated["validationStatus"])
	require.Equal(t, "News", updated["displayName"])
	rec = pipesRequest(t, h, scope, http.MethodPatch, base+"/"+id, `{"enabled":true}`)
	require.Equal(t, true, decodeCMSConnection(t, rec.Body.Bytes(), "storyblokConnection")["enabled"])
	rec = pipesRequest(t, h, scope, http.MethodPost, base+"/"+id+"/validate", "")
	require.Equal(t, cmsValid, decodeCMSConnection(t, rec.Body.Bytes(), "storyblokConnection")["validationStatus"])

	rec = pipesRequest(t, h, scope, http.MethodDelete, base+"/"+id, "")
	require.Equal(t, http.StatusNoContent, rec.Code)
	rec = pipesRequest(t, h, scope, http.MethodGet, base+"/"+id, "")
	requirePipesError(t, rec, http.StatusNotFound, "storyblok_connection_not_found")
	requireCMSEvents(t, activity, storyblokPipesSlug, id, integrationConnectedEvent, integrationDisconnectedEvent)
}
