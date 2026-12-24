package main

import (
	"io"
	"net/http"
	"strings"
	"sync"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

const sanityTestQuery = "p1.api.sanity.io/v2025-02-19/data/query/production"

var sanityTestDataset = []string{"projectId", "p1", "dataset", "production"}

func sanityTestAPI(answers map[string][]cmsAnswer) (*pipesAPI, *cmsProvider) {
	provider := &cmsProvider{answers: answers}
	return &pipesAPI{accounts: cmsAccountsWith("sk"), providerHTTP: provider}, provider
}

// sanityGroq answers a query by a piece of its text and its $type.
type sanityGroq struct {
	mu      sync.Mutex
	answers map[string]string
	queries []string
}

func (s *sanityGroq) Do(req *http.Request) (*http.Response, error) {
	query := req.URL.Query()
	text := query.Get("query") + " " + query.Get("$type")
	s.mu.Lock()
	s.queries = append(s.queries, text)
	s.mu.Unlock()
	result := `[]`
	for piece, answer := range s.answers {
		if strings.Contains(text, piece) {
			result = answer
		}
	}
	return &http.Response{StatusCode: http.StatusOK, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(`{"result":` + result + `}`))}, nil
}

func TestPutSanityToken(t *testing.T) {
	const projects = "api.sanity.io/v2025-02-19/projects"
	put := func(accounts *stubPipesAccounts, projectsAnswer []cmsAnswer, body string) (map[string]any, error) {
		api := &pipesAPI{providerHTTP: &cmsProvider{answers: map[string][]cmsAnswer{projects: projectsAnswer}}}
		if accounts != nil {
			api.accounts = accounts
		}
		_, answer, err := callCMS(t, api.putSanityToken, "/", body)
		return answer, err
	}
	accounts := &stubPipesAccounts{}
	body, err := put(accounts, cmsOK(`[]`), `{"apiToken":" sk "}`)
	require.NoError(t, err)
	require.Equal(t, map[string]any{"sanity": map[string]any{"connected": true, "needsReauthorization": false}}, body)
	require.Equal(t, []string{sanityPipesSlug}, accounts.updated)

	for _, invalid := range []string{``, `{}`, `{"apiToken":" "}`, `{"apiToken":"` + strings.Repeat("x", cmsMaxSecret+1) + `"}`} {
		_, err = put(accounts, cmsOK(`[]`), invalid)
		requirePipesFailure(t, err, http.StatusBadRequest, "sanity_api_token_required")
	}
	// Neither a token that Sanity refuses nor one that could not be tried takes the saved one's place.
	for _, status := range []int{http.StatusUnauthorized, http.StatusForbidden} {
		_, err = put(accounts, cmsStatus(status, `{}`), `{"apiToken":"sk"}`)
		requirePipesFailure(t, err, http.StatusBadRequest, "sanity_unauthorized")
	}
	_, err = put(accounts, cmsStatus(http.StatusBadGateway, `{}`), `{"apiToken":"sk"}`)
	requirePipesFailure(t, err, http.StatusServiceUnavailable, "sanity_unavailable")
	require.Len(t, accounts.updated, 1)

	_, err = put(nil, cmsOK(`[]`), `{"apiToken":"sk"}`)
	requirePipesFailure(t, err, http.StatusServiceUnavailable, "sanity_pipes_unavailable")
	_, err = put(cmsReauthorizeAccounts(), cmsOK(`[]`), `{"apiToken":"sk"}`)
	requirePipesFailure(t, err, http.StatusServiceUnavailable, "sanity_pipes_needs_reauthorization")
}

func TestListSanityProjectsAndDatasets(t *testing.T) {
	api, provider := sanityTestAPI(map[string][]cmsAnswer{
		"api.sanity.io/v2025-02-19/projects":             cmsOK(`[{"id":"p1","displayName":" Blog "},{"projectId":"p2"},{"displayName":"x"},null]`),
		"api.sanity.io/v2025-02-19/projects/p1/datasets": cmsOK(`[{"name":" production "},{"name":""},{}]`),
	})
	_, body, err := callCMS(t, api.listSanityProjects, "/", "")
	require.NoError(t, err)
	require.Equal(t, []any{
		map[string]any{"id": "p1", "displayName": "Blog"}, map[string]any{"id": "p2", "displayName": "p2"},
	}, body["projects"])
	require.Equal(t, "Bearer sk", provider.requests[0].Header.Get("Authorization"))

	_, body, err = callCMS(t, api.listSanityDatasets, "/", "", "projectId", "p1")
	require.NoError(t, err)
	require.Equal(t, []any{map[string]any{"name": "production"}}, body["datasets"])

	_, _, err = callCMS(t, api.listSanityDatasets, "/", "", "projectId", "../users")
	requirePipesFailure(t, err, http.StatusBadRequest, "invalid_sanity_project_id")
}

func TestSanityRoutesMapFailures(t *testing.T) {
	calls := func(api *pipesAPI) map[string]cmsHandlerFunc {
		return map[string]cmsHandlerFunc{
			"projects": api.listSanityProjects, "datasets": api.listSanityDatasets, "types": api.listSanityTypes,
			"locales": api.listSanityLocales, "document types": api.listSanityDocumentTypes,
		}
	}
	rejected := cmsStatus(http.StatusForbidden, `{}`)
	broken := cmsStatus(http.StatusInternalServerError, `{}`)
	for _, name := range []string{"projects", "datasets", "types", "locales", "document types"} {
		t.Run(name, func(t *testing.T) {
			_, _, err := callCMS(t, calls(&pipesAPI{accounts: &stubPipesAccounts{}})[name], "/", "", sanityTestDataset...)
			requirePipesFailure(t, err, http.StatusServiceUnavailable, "sanity_not_connected")

			for answer, check := range map[*[]cmsAnswer]func(error){
				&rejected: func(err error) { requirePipesFailure(t, err, http.StatusUnauthorized, "sanity_unauthorized") },
				&broken: func(err error) {
					var failure *pipesError
					require.Error(t, err)
					require.NotErrorAs(t, err, &failure)
				},
			} {
				api, _ := sanityTestAPI(map[string][]cmsAnswer{
					"api.sanity.io/v2025-02-19/projects":             *answer,
					"api.sanity.io/v2025-02-19/projects/p1/datasets": *answer,
					sanityTestQuery: *answer,
				})
				_, _, err := callCMS(t, calls(api)[name], "/", "", sanityTestDataset...)
				check(err)
			}
		})
	}
}

// The project id is part of the host name, so nothing but an id may reach it.
func TestSanityDatasetValidation(t *testing.T) {
	for _, params := range [][]string{
		{"projectId", "evil.com/", "dataset", "production"},
		{"projectId", "a.b", "dataset", "production"},
		{"projectId", "p1", "dataset", "../x"},
		{"projectId", "p1", "dataset", " "},
		{"projectId", strings.Repeat("p", cmsMaxResourceID+1), "dataset", "production"},
	} {
		api, provider := sanityTestAPI(nil)
		for _, fn := range []cmsHandlerFunc{api.listSanityTypes, api.listSanityLocales, api.listSanityDocumentTypes} {
			_, _, err := callCMS(t, fn, "/", "", params...)
			requirePipesFailure(t, err, http.StatusBadRequest, "invalid_sanity_dataset")
		}
		require.Empty(t, provider.requests)
	}
	api, _ := sanityTestAPI(nil)
	for _, query := range []string{"?localeType=", "?tagField=a-b", "?titleField=" + strings.Repeat("t", 65), "?tagField=x)%20%7C"} {
		_, _, err := callCMS(t, api.listSanityLocales, "/"+query, "", sanityTestDataset...)
		requirePipesFailure(t, err, http.StatusBadRequest, "invalid_sanity_locale_catalog")
		_, _, err = callCMS(t, api.listSanityDocumentTypes, "/"+query, "", sanityTestDataset...)
		requirePipesFailure(t, err, http.StatusBadRequest, "invalid_sanity_document_types")
	}
	_, _, err := callCMS(t, api.listSanityDocumentTypes, "/?sourceLocale=", "", sanityTestDataset...)
	requirePipesFailure(t, err, http.StatusBadRequest, "invalid_sanity_document_types")
}

func TestListSanityTypesRetries(t *testing.T) {
	api, provider := sanityTestAPI(map[string][]cmsAnswer{sanityTestQuery: {
		{status: http.StatusServiceUnavailable, body: `{}`},
		{err: io.ErrUnexpectedEOF},
		{body: `{"result":["post","locale","sanity.imageAsset",null,"","page"]}`},
	}})
	_, body, err := callCMS(t, api.listSanityTypes, "/", "", sanityTestDataset...)
	require.NoError(t, err)
	require.Equal(t, []any{"post", "page"}, body["typeNames"])
	require.Equal(t, 3, provider.count(sanityTestQuery))
	require.Equal(t, "published", provider.requests[0].URL.Query().Get("perspective"))
}

func TestListSanityLocales(t *testing.T) {
	api, provider := sanityTestAPI(map[string][]cmsAnswer{
		sanityTestQuery: cmsOK(`{"result":[{"tag":" fr ","title":"French"},{"tag":"en","title":""},{"tag":"fr","title":"Again"},{"tag":null}]}`),
	})
	_, body, err := callCMS(t, api.listSanityLocales, "/?localeType=language&tagField=code&titleField=label", "", sanityTestDataset...)
	require.NoError(t, err)
	require.Equal(t, map[string]any{
		"locales":   []any{map[string]any{"tag": "en", "title": "en"}, map[string]any{"tag": "fr", "title": "French"}},
		"languages": []any{"en", "fr"},
		"source":    "catalog",
	}, body)
	query := provider.requests[0].URL.Query()
	require.Equal(t, `"language"`, query.Get("$documentType"))
	require.Contains(t, query.Get("query"), `coalesce(label, code)`)

	api, _ = sanityTestAPI(map[string][]cmsAnswer{sanityTestQuery: cmsOK(`{"result":[]}`)})
	_, body, err = callCMS(t, api.listSanityLocales, "/", "", sanityTestDataset...)
	require.NoError(t, err)
	require.Equal(t, map[string]any{"locales": []any{}, "languages": []any{}, "source": "none"}, body)
}

func TestListSanityDocumentTypes(t *testing.T) {
	const target = "/?typeNames=post,%20landingPage,locale,author,post,event&sourceLocale=en-US"
	groq := &sanityGroq{answers: map[string]string{
		`"translation.metadata"`:             `[{"translations":[{"type":"post","language":"fr"},{"type":"post","_key":"de"},{"type":""}]}]`,
		`defined(language)].language "post"`: `["en","en"]`,
		`[0...100].language "event"`:         `[{"language":"ja"}]`,
		`[0...100] "landingPage"`: `[{"title":[{"_type":"internationalizedArrayStringValue","_key":"es","value":"Hola"},
            {"_type":"internationalizedArrayStringValue","language":"pt-BR","_key":"x","value":"Oi"}],"n":1}]`,
		`[0...100] "author"`: `[{"name":"Ana","tags":["a"]}]`,
	}}
	api := &pipesAPI{accounts: cmsAccountsWith("sk"), providerHTTP: groq}
	_, body, err := callCMS(t, api.listSanityDocumentTypes, target, "", sanityTestDataset...)
	require.NoError(t, err)
	require.Equal(t, map[string]any{
		"types": []any{
			map[string]any{"name": "post", "title": "Post", "i18nMode": "document", "languages": []any{"de", "en", "fr"}},
			map[string]any{"name": "landingPage", "title": "Landing Page", "i18nMode": "field", "languages": []any{"es", "pt-BR"}},
			map[string]any{"name": "author", "title": "Author", "i18nMode": "none", "languages": []any{}},
			map[string]any{"name": "event", "title": "Event", "i18nMode": "document", "languages": []any{"ja"}},
		},
		"languages":              []any{"de", "en", "es", "fr", "ja", "pt-BR"},
		"localeSource":           "inferred",
		"unsupportedSourceTypes": []any{"landingPage", "event"},
	}, body)

	// The Studio's own locale list replaces what the documents use.
	groq.answers["$documentType"] = `[{"tag":"en"},{"tag":"fr"}]`
	_, body, err = callCMS(t, api.listSanityDocumentTypes, target, "", sanityTestDataset...)
	require.NoError(t, err)
	require.Equal(t, "catalog", body["localeSource"])
	require.Equal(t, []any{"en", "fr"}, body["languages"])
	require.Equal(t, []any{"en", "fr"}, body["types"].([]any)[1].(map[string]any)["languages"])
	require.Equal(t, []any{}, body["types"].([]any)[2].(map[string]any)["languages"])
	require.NotContains(t, body, "unsupportedSourceTypes")

	_, body, err = callCMS(t, api.listSanityDocumentTypes, "/", "", sanityTestDataset...)
	require.NoError(t, err)
	require.Equal(t, []any{}, body["types"])
}

func TestSanityTypeTitle(t *testing.T) {
	for name, want := range map[string]string{"post": "Post", "landingPage": "Landing Page", "blog_post.v2": "Blog Post V2", "__": "__"} {
		require.Equal(t, want, sanityTypeTitle(name))
	}
}

func TestSanityRoutes(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	h, activity := cmsHandler(scope, cmsAccountsWith("sk"), &cmsProvider{answers: map[string][]cmsAnswer{
		"api.sanity.io/v2025-02-19/projects":             cmsOK(`[]`),
		"api.sanity.io/v2025-02-19/projects/p1/datasets": cmsOK(`[]`),
		sanityTestQuery: cmsOK(`{"result":[]}`),
	}})
	rec := pipesRequest(t, h, scope, http.MethodPut, scope.OrgPath("/sanity"), `{"apiToken":"sk"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Empty(t, activity.recorded())
	for _, path := range []string{
		"/projects", "/projects/p1/datasets", "/projects/p1/datasets/production/types",
		"/projects/p1/datasets/production/locales", "/projects/p1/datasets/production/document-types?typeNames=post",
	} {
		rec = pipesRequest(t, h, scope, http.MethodGet, scope.OrgPath("/sanity"+path), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	}
}
