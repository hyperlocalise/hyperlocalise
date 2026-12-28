package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/tmsauth"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// liveResourceTMS answers GET requests by path; anything else is a 404.
func liveResourceTMS(t *testing.T, routes map[string]func(r *http.Request) string) *tmsImports {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		route, ok := routes[r.URL.Path]
		// Smartling's searches are POSTs.
		reads := r.Method == http.MethodGet || strings.HasSuffix(r.URL.Path, "/search") || strings.HasSuffix(r.URL.Path, "/graphql")
		if !ok || !reads {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(route(r)))
	}))
	t.Cleanup(server.Close)
	return &tmsImports{
		tokens: stubTMSMinter{token: &tmsauth.AccessToken{BaseURL: server.URL, HeaderName: "Authorization", HeaderValue: "Bearer token"}},
		http:   server.Client(),
	}
}

func fixed(body string) func(*http.Request) string {
	return func(*http.Request) string { return body }
}

type liveGlossariesBody struct {
	Glossaries []liveGlossaryListRecord `json:"glossaries"`
	Pagination struct {
		Offset, Limit int
		HasMore       bool
	} `json:"pagination"`
}

func getLiveGlossaries(t *testing.T, api *glossaryAPI, scope *testenv.Scope, query string) liveGlossariesBody {
	t.Helper()
	rec := glossaryRequest(api, scope, http.MethodGet, scope.OrgPath("/tms/live-glossaries"+query), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body liveGlossariesBody
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body
}

func getLiveMemories(t *testing.T, api *memoryAPI, scope *testenv.Scope, projectID string) []liveMemoryListRecord {
	t.Helper()
	rec := memoryRequest(api, scope, http.MethodGet, scope.OrgPath("/tms/live-translation-memories?externalProjectId="+projectID), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		TranslationMemories []liveMemoryListRecord `json:"translationMemories"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.TranslationMemories
}

func crowdinLiveResourceRoutes(t *testing.T) map[string]func(*http.Request) string {
	project := func(id, name string) string {
		return `{"data":{"id":` + id + `,"name":"` + name + `","sourceLanguageId":"en","targetLanguageIds":["fr"]}}`
	}
	brand := `{"data":{"id":9,"name":"Brand","description":" ","languageId":"en","languageIds":["en","fr"],"terms":3,"projectIds":[99,4],"defaultProjectIds":[4],"createdAt":"2026-01-02T03:04:05+00:00"}}`
	legal := `{"data":{"id":10,"name":"Legal","languageId":"en","languageIds":["de"],"terms":0,"projectIds":[5],"defaultProjectIds":[]}}`
	memory := `{"data":{"id":7,"name":"Main TM","description":"Shared","languageId":"en","languageIds":["en","fr"],"segmentsCount":12,"webUrl":"https://crowdin.com/tm/7","projectIds":[4],"defaultProjectIds":[]}}`
	other := `{"data":{"id":8,"name":"Other TM","languageId":"en","languageIds":["de"],"segmentsCount":1,"webUrl":null,"projectIds":[5],"defaultProjectIds":[]}}`
	return map[string]func(*http.Request) string{
		"/projects":   fixed(`{"data":[` + project("4", "Website") + `,` + project("5", "Terms") + `]}`),
		"/projects/4": fixed(project("4", "Website")),
		"/glossaries": func(r *http.Request) string {
			query := r.URL.Query()
			require.Equal(t, "name asc", query.Get("orderBy"))
			require.Equal(t, "bra", query.Get("filter"))
			require.Empty(t, query.Get("userId"))
			if query.Get("limit") == "1" {
				require.Equal(t, "1", query.Get("offset"))
				return `{"data":[` + brand + `]}`
			}
			return `{"data":[` + legal + `,` + brand + `]}`
		},
		"/tms":   fixed(`{"data":[` + memory + `,` + other + `]}`),
		"/tms/7": fixed(memory),
	}
}

func TestLiveCrowdinGlossaryPage(t *testing.T) {
	api, scope := glossaryTestAPI(t, "translator")
	mustOrgTMSCredential(t, scope)
	api.tms = liveResourceTMS(t, crowdinLiveResourceRoutes(t))

	page := getLiveGlossaries(t, api, scope, "?limit=1&offset=1&orderBy=name+asc&filter=bra")
	require.True(t, page.Pagination.HasMore)
	require.Equal(t, 1, page.Pagination.Offset)
	require.Len(t, page.Glossaries, 1)
	brand := page.Glossaries[0]
	require.Equal(t, "crowdin:glossary:9", brand.ID)
	require.Equal(t, "4", brand.ExternalProjectID, "a project the user can see wins")
	require.Equal(t, "Website", *brand.ProjectName)
	require.Equal(t, "en-US", brand.SourceLocale)
	require.Equal(t, "fr-FR", brand.TargetLocale)
	require.Equal(t, []string{"en-US", "fr-FR"}, brand.LocaleCoverage)
	require.Equal(t, 3, *brand.TermCount)
	require.Nil(t, brand.Description)
	require.NotNil(t, brand.CreatedAt)

	scoped := getLiveGlossaries(t, api, scope, "?limit=25&orderBy=name+asc&filter=bra&externalProjectId=4")
	require.False(t, scoped.Pagination.HasMore)
	require.Len(t, scoped.Glossaries, 1)
	require.Equal(t, "crowdin:glossary:9", scoped.Glossaries[0].ID)

	require.Empty(t, getLiveGlossaries(t, api, scope, "?externalProjectId=404").Glossaries)
	for _, query := range []string{"?limit=0", "?limit=101", "?offset=-1", "?limit=x"} {
		rec := glossaryRequest(api, scope, http.MethodGet, scope.OrgPath("/tms/live-glossaries"+query), "")
		require.Equal(t, http.StatusBadRequest, rec.Code, query)
	}
}

func TestLiveCrowdinMemories(t *testing.T) {
	api, scope := memoryTestAPI(t, "translator")
	mustOrgTMSCredential(t, scope)
	api.tms = liveResourceTMS(t, crowdinLiveResourceRoutes(t))

	memories := getLiveMemories(t, api, scope, "4")
	require.Len(t, memories, 1)
	require.Equal(t, "crowdin:tm:7", memories[0].ID)
	require.Equal(t, "Website", *memories[0].ProjectName)
	require.Equal(t, []string{"en", "fr"}, memories[0].LocaleCoverage)
	require.Equal(t, 12, *memories[0].SegmentCount)
	require.True(t, memories[0].Capabilities["search"].Allowed)
	require.False(t, memories[0].Capabilities["edit"].Allowed)

	rec := memoryRequest(api, scope, http.MethodGet, scope.OrgPath("/translation-memories/crowdin:tm:7"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var detail struct {
		Memory memoryRecord `json:"memory"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &detail))
	require.Equal(t, "live_provider", detail.Memory.ResourceKind)
	require.Equal(t, "live_search", *detail.Memory.CapabilityMode)
	require.Equal(t, "4", *detail.Memory.ExternalProjectID)
	require.Equal(t, "https://crowdin.com/tm/7", *detail.Memory.ExternalURL)

	for _, id := range []string{"crowdin:tm:70", "crowdin:tm:x", "smartling:tm:7", "unknown:tm:7"} {
		rec := memoryRequest(api, scope, http.MethodGet, scope.OrgPath("/translation-memories/"+id), "")
		require.Equal(t, http.StatusNotFound, rec.Code, id)
	}
	rec = memoryRequest(api, scope, http.MethodDelete, scope.OrgPath("/translation-memories/crowdin:tm:7"), "")
	require.Equal(t, http.StatusNotFound, rec.Code)
	rec = memoryRequest(api, scope, http.MethodGet, scope.OrgPath("/tms/live-translation-memories"), "")
	require.Equal(t, http.StatusBadRequest, rec.Code)
}

func TestLiveMemoriesNeedATMS(t *testing.T) {
	api, scope := memoryTestAPI(t, "translator")
	rec := memoryRequest(api, scope, http.MethodGet, scope.OrgPath("/tms/live-translation-memories?externalProjectId=4"), "")
	require.Equal(t, http.StatusConflict, rec.Code)
	require.Contains(t, rec.Body.String(), "tms_not_connected")
}

func TestLiveLokaliseResources(t *testing.T) {
	routes := map[string]func(*http.Request) string{
		"/projects/p.1":           fixed(`{"project_id":"p.1","name":"Marketing","base_language_id":640,"base_language_iso":"en"}`),
		"/projects/p.1/languages": fixed(`{"languages":[{"lang_id":640,"lang_iso":"en"},{"lang_id":1,"lang_iso":"fi"},{"lang_id":2,"lang_iso":"fr"}]}`),
		"/projects/p.1/glossary-terms": func(r *http.Request) string {
			require.Equal(t, "500", r.URL.Query().Get("limit"))
			if r.URL.Query().Get("cursor") == "2" {
				return `{"data":[{"id":3,"term":"c"}],"meta":{"nextCursor":null}}`
			}
			return `{"data":[{"id":1,"term":"a"},{"id":2,"term":"b"}],"meta":{"nextCursor":2}}`
		},
		"/projects/p.1/keys": fixed(`{"keys":[
			{"key_id":1,"translations":[{"language_iso":"en","translation":"Hi"},{"language_iso":"fi","translation":"Hei"},{"language_iso":"fr","translation":""}]},
			{"key_id":2,"translations":[{"language_iso":"en","translation":""},{"language_iso":"fi","translation":"Hei"}]}]}`),
	}
	glossaries, glossaryScope := glossaryTestAPI(t, "translator")
	mustOrgTMSCredentialFor(t, glossaryScope, "lokalise", "Lokalise")
	glossaries.tms = liveResourceTMS(t, routes)
	page := getLiveGlossaries(t, glossaries, glossaryScope, "?externalProjectId=p.1")
	require.Len(t, page.Glossaries, 1)
	require.Equal(t, "lokalise:glossary:p.1:glossary", page.Glossaries[0].ID)
	require.Equal(t, 3, *page.Glossaries[0].TermCount)
	require.Equal(t, "fi", page.Glossaries[0].TargetLocale)
	require.Equal(t, []string{"en", "fi", "fr"}, page.Glossaries[0].LocaleCoverage)
	require.Equal(t, "https://app.lokalise.com/project/p.1/", *page.Glossaries[0].ExternalURL)
	rec := glossaryRequest(glossaries, glossaryScope, http.MethodGet, glossaryScope.OrgPath("/tms/live-glossaries"), "")
	require.Equal(t, http.StatusBadRequest, rec.Code, "only Crowdin lists without a project")

	memories, memoryScope := memoryTestAPI(t, "translator")
	mustOrgTMSCredentialFor(t, memoryScope, "lokalise", "Lokalise")
	memories.tms = liveResourceTMS(t, routes)
	list := getLiveMemories(t, memories, memoryScope, "p.1")
	require.Len(t, list, 1)
	require.Equal(t, "lokalise:tm:p.1:translation-memory", list[0].ID)
	require.Equal(t, 1, *list[0].SegmentCount)
	rec = memoryRequest(memories, memoryScope, http.MethodGet, memoryScope.OrgPath("/translation-memories/"+list[0].ID), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}

func TestLivePhraseGlossaries(t *testing.T) {
	api, scope := glossaryTestAPI(t, "translator")
	mustOrgTMSCredentialFor(t, scope, "phrase", "Phrase")
	api.tms = liveResourceTMS(t, map[string]func(*http.Request) string{
		"/projects/p1":         fixed(`{"id":"p1","name":"App","account":{"id":"acc"},"space":{"id":"s1"}}`),
		"/projects/p1/locales": fixed(`[{"id":"l1","name":"en","code":"en","default":true},{"id":"l2","name":"de","code":"de"}]`),
		"/accounts/acc/glossaries": fixed(`[
			{"id":"g1","name":"Direct","terms_count":4,"projects":[{"id":"p1"}],"created_at":"2026-01-02T03:04:05Z"},
			{"id":"g2","name":"By space","projects":[],"spaces":[{"id":"s1"}]},
			{"id":"g3","name":"Elsewhere","projects":[{"id":"p2"}],"spaces":[{"id":"s2"}]}]`),
	})
	page := getLiveGlossaries(t, api, scope, "?externalProjectId=p1")
	require.Len(t, page.Glossaries, 2)
	require.Equal(t, "phrase:glossary:acc:g1", page.Glossaries[0].ID)
	require.Equal(t, 4, *page.Glossaries[0].TermCount)
	require.Equal(t, "de", page.Glossaries[0].TargetLocale)
	require.Equal(t, "By space", page.Glossaries[1].Name)
	require.Nil(t, page.Glossaries[1].TermCount)
}

func TestLiveSmartlingResources(t *testing.T) {
	data := func(body string) func(*http.Request) string {
		return fixed(`{"response":{"code":"SUCCESS","data":` + body + `}}`)
	}
	routes := map[string]func(*http.Request) string{
		"/projects-api/v2/projects/p1":                    data(`{"projectId":"p1","projectName":"App","accountUid":"acc","sourceLocaleId":"en-US","targetLocales":[{"localeId":"de-DE","enabled":true}]}`),
		"/glossary-api/v3/accounts/acc/glossaries/search": data(`{"totalCount":1,"items":[{"glossaryUid":"g1","glossaryName":"Brand","description":"Names","localeIds":["fr-FR","en-US"]}]}`),
		"/tm-graphql-api/v2/accounts/acc/graphql": func(r *http.Request) string {
			body, err := io.ReadAll(r.Body)
			require.NoError(t, err)
			if !strings.Contains(string(body), `"offset":0`) {
				return `{"data":{"searchTms":[]}}`
			}
			return `{"data":{"searchTms":[
				{"tmUid":"t1","name":"Main","sourceLocaleId":"en-US","localeSummary":[{"translationLocaleId":"de-DE","stringCount":150},{"translationLocaleId":"fr-FR","stringCount":100}]},
				{"tmUid":"t2","name":"No counts","sourceLocaleId":"en-US","localeSummary":null}]}}`
		},
	}
	glossaries, glossaryScope := glossaryTestAPI(t, "translator")
	mustOrgTMSCredentialFor(t, glossaryScope, "smartling", "Smartling")
	glossaries.tms = liveResourceTMS(t, routes)
	page := getLiveGlossaries(t, glossaries, glossaryScope, "?externalProjectId=p1")
	require.Len(t, page.Glossaries, 1)
	require.Equal(t, "Brand", page.Glossaries[0].Name)
	require.Equal(t, "de-DE", page.Glossaries[0].TargetLocale)
	require.Equal(t, []string{"en-US", "de-DE", "fr-FR"}, page.Glossaries[0].LocaleCoverage)
	require.Nil(t, page.Glossaries[0].TermCount)

	memories, memoryScope := memoryTestAPI(t, "translator")
	mustOrgTMSCredentialFor(t, memoryScope, "smartling", "Smartling")
	memories.tms = liveResourceTMS(t, routes)
	list := getLiveMemories(t, memories, memoryScope, "p1")
	require.Len(t, list, 2)
	require.Equal(t, 250, *list[0].SegmentCount)
	require.Nil(t, list[1].SegmentCount, "a memory without counts still lists")
}

func TestSafeExternalURL(t *testing.T) {
	t.Parallel()
	for raw, want := range map[string]bool{
		"https://crowdin.com/tm/7": true, "javascript:alert(1)": false, "https://user:pass@crowdin.com": false, "/tm/7": false, "": false,
	} {
		require.Equal(t, want, safeExternalURL(&raw) != nil, raw)
	}
	require.Nil(t, safeExternalURL(nil))
	require.Nil(t, trimmedStringPtr(strings.Repeat(" ", 2)))
}
