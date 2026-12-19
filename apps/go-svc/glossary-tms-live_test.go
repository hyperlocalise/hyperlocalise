package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/tmsauth"
	"github.com/stretchr/testify/require"
)

func TestParseLiveGlossaryID(t *testing.T) {
	t.Parallel()
	got, ok := parseLiveGlossaryID("crowdin:glossary:42")
	require.True(t, ok)
	require.Equal(t, "42", got)
	for _, raw := range []string{"", "42", "crowdin:glossary:", "crowdin:glossary:0", "crowdin:glossary:-1", "crowdin:glossary:042", "crowdin:glossary:4x", "smartling:glossary:42", "6f0c3a52-2b44-4a4b-9d46-1d4d5c8b2a11"} {
		_, ok := parseLiveGlossaryID(raw)
		require.False(t, ok, raw)
	}
}

// liveCrowdinGlossaryServer serves glossary 9 with two concepts; any other
// glossary is a Crowdin 404. listCalls counts reads of the whole concept or
// term list.
func liveCrowdinGlossaryServer(t *testing.T, listCalls *atomic.Int32) *httptest.Server {
	t.Helper()
	mux := http.NewServeMux()
	write := func(w http.ResponseWriter, body string) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(body))
	}
	concepts := map[string]string{
		"1": `{"id":1,"subject":"","definition":"","translatable":true,"note":"","url":"https://acme.test","figure":"","createdAt":"2026-01-02T03:04:05+00:00","updatedAt":"2026-01-03T03:04:05+00:00"}`,
		"2": `{"id":2,"definition":"Second"}`,
	}
	terms := []struct {
		conceptID string
		body      string
	}{
		{"1", `{"id":12,"conceptId":1,"languageId":"fr","text":"Acmé","status":"not recommended","gender":"Feminine","type":"made up"}`},
		{"1", `{"id":10,"conceptId":1,"languageId":"en","text":"Acme","description":"Company","partOfSpeech":"proper noun","status":"admitted"}`},
		{"1", `{"id":11,"conceptId":1,"languageId":"en","text":"ACME","status":"preferred","type":"acronym"}`},
		{"2", `{"id":20,"conceptId":2,"languageId":"de","text":"Zwei"}`},
	}
	mux.HandleFunc("GET /glossaries/9", func(w http.ResponseWriter, _ *http.Request) {
		write(w, `{"data":{"id":9,"name":"Brand","description":"Brand terms","languageId":"en","languageIds":["en","fr","de"],"terms":3,"projectIds":[4],"defaultProjectIds":[],"createdAt":"2026-01-02T03:04:05+00:00"}}`)
	})
	mux.HandleFunc("GET /glossaries/9/concepts", func(w http.ResponseWriter, _ *http.Request) {
		listCalls.Add(1)
		write(w, `{"data":[{"data":`+concepts["1"]+`},{"data":`+concepts["2"]+`}]}`)
	})
	mux.HandleFunc("GET /glossaries/9/concepts/{conceptId}", func(w http.ResponseWriter, r *http.Request) {
		concept, ok := concepts[r.PathValue("conceptId")]
		if !ok {
			http.NotFound(w, r)
			return
		}
		write(w, `{"data":`+concept+`}`)
	})
	mux.HandleFunc("GET /glossaries/9/terms", func(w http.ResponseWriter, r *http.Request) {
		conceptID := r.URL.Query().Get("conceptId")
		if conceptID == "" {
			listCalls.Add(1)
		}
		items := []string{}
		for _, term := range terms {
			if conceptID == "" || conceptID == term.conceptID {
				items = append(items, `{"data":`+term.body+`}`)
			}
		}
		write(w, `{"data":[`+strings.Join(items, ",")+`]}`)
	})
	mux.HandleFunc("/", http.NotFound)
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	return server
}

func liveCrowdinGlossaryTestAPI(t *testing.T, role string) (*glossaryAPI, *testenv.Scope, *atomic.Int32) {
	t.Helper()
	listCalls := &atomic.Int32{}
	server := liveCrowdinGlossaryServer(t, listCalls)
	api, scope := glossaryTestAPI(t, role)
	api.tms = &tmsImports{
		tokens: stubTMSMinter{token: &tmsauth.AccessToken{BaseURL: server.URL, HeaderName: "Authorization", HeaderValue: "Bearer token"}},
		http:   server.Client(),
	}
	mustOrgTMSCredential(t, scope)
	return api, scope, listCalls
}

func TestLiveCrowdinGlossaryReads(t *testing.T) {
	api, scope, listCalls := liveCrowdinGlossaryTestAPI(t, "translator")
	base := scope.OrgPath("/glossaries/crowdin:glossary:9")

	rec := glossaryRequest(api, scope, http.MethodGet, base, "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var got struct {
		Glossary      glossaryRecord `json:"glossary"`
		CanContribute bool           `json:"canContribute"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &got))
	require.False(t, got.CanContribute)
	g := got.Glossary
	require.Equal(t, "crowdin:glossary:9", g.ID)
	require.Equal(t, "Brand", g.Name)
	require.Equal(t, "external_tms", g.Source)
	require.Equal(t, "crowdin", *g.ExternalProviderKind)
	require.Equal(t, "9", *g.ExternalGlossaryID)
	require.Equal(t, "4", *g.ExternalProjectID)
	require.Equal(t, "en-US", g.SourceLocale)
	require.Equal(t, []string{"en-US", "fr-FR", "de-DE"}, g.LocaleCoverage)
	require.Equal(t, "fr-FR", *g.TargetLocale)
	require.Equal(t, 3, *g.TermCount)
	require.Equal(t, 1, g.ProjectCount)
	require.Len(t, g.Languages, 3)
	require.True(t, g.Languages[0].IsSource)

	rec = glossaryRequest(api, scope, http.MethodGet, base+"/concepts", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var list struct {
		Concepts []glossaryConceptRecord `json:"concepts"`
		Total    int                     `json:"total"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &list))
	require.Equal(t, 2, list.Total)
	first := list.Concepts[0]
	require.Equal(t, "1", first.ID)
	require.Equal(t, "ACME", first.PrimaryTerm, "the preferred source term wins")
	require.Equal(t, "https://acme.test", *first.URL)
	require.Nil(t, first.Figure)
	require.Len(t, first.Terms, 3)
	fr := first.Terms[0]
	require.Equal(t, "fr-FR", fr.Locale)
	require.Equal(t, "not_recommended", fr.Status)
	require.Equal(t, "feminine", *fr.Gender)
	require.Nil(t, fr.TermType, "unknown term types are dropped")
	require.False(t, fr.IsPrimary)
	require.True(t, first.Terms[1].IsPrimary)
	require.Equal(t, "Second", list.Concepts[1].Definition)
	require.Equal(t, "Zwei", list.Concepts[1].PrimaryTerm, "falls back to any term when no source term exists")
	listCalls.Store(0)

	rec = glossaryRequest(api, scope, http.MethodGet, base+"/concepts/1?includeTerms=false", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var one struct {
		Concept glossaryConceptRecord `json:"concept"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &one))
	require.Equal(t, "ACME", one.Concept.PrimaryTerm)
	require.Empty(t, one.Concept.Terms)

	rec = glossaryRequest(api, scope, http.MethodGet, base+"/concepts/1/terms/page?limit=2&sort=locale&sortDir=asc", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var page struct {
		Terms      []glossaryConceptTermRecord `json:"terms"`
		NextCursor *string                     `json:"nextCursor"`
		Total      int                         `json:"total"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &page))
	require.Equal(t, 3, page.Total)
	require.Equal(t, []string{"en-US", "en-US"}, []string{page.Terms[0].Locale, page.Terms[1].Locale})
	require.NotNil(t, page.NextCursor)

	rec = glossaryRequest(api, scope, http.MethodGet, base+"/concepts/1/terms/page?limit=2&sort=locale&sortDir=asc&cursor="+*page.NextCursor, "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	page.NextCursor = nil
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &page))
	require.Len(t, page.Terms, 1)
	require.Equal(t, "fr-FR", page.Terms[0].Locale)
	require.Nil(t, page.NextCursor)

	rec = glossaryRequest(api, scope, http.MethodGet, base+"/concepts/1/terms/page?locale=fr-FR", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &page))
	require.Equal(t, 1, page.Total)
	require.Zero(t, listCalls.Load(), "a concept and its terms are read without listing the glossary")
}

func TestLiveCrowdinGlossaryRefusals(t *testing.T) {
	api, scope, _ := liveCrowdinGlossaryTestAPI(t, "admin")
	base := scope.OrgPath("/glossaries/crowdin:glossary:9")

	for _, tc := range []struct {
		method, path, body string
		status             int
		code               string
	}{
		{http.MethodPatch, base, `{"name":"Renamed"}`, http.StatusForbidden, "external_tms_glossary_immutable"},
		{http.MethodDelete, base, "", http.StatusForbidden, "external_tms_glossary_immutable"},
		{http.MethodPost, base + "/concepts", `{}`, http.StatusForbidden, "external_tms_glossary_immutable"},
		{http.MethodPatch, base + "/concepts/1", `{}`, http.StatusForbidden, "external_tms_glossary_immutable"},
		{http.MethodDelete, base + "/concepts/1/terms/10", "", http.StatusForbidden, "external_tms_glossary_immutable"},
		{http.MethodGet, base + "/projects", "", http.StatusNotFound, "glossary_not_found"},
		{http.MethodGet, base + "/concepts/404", "", http.StatusNotFound, "glossary_not_found"},
		{http.MethodGet, base + "/concepts/1/terms/page?cursor=-1", "", http.StatusBadRequest, "invalid_glossary_payload"},
		{http.MethodGet, scope.OrgPath("/glossaries/crowdin:glossary:77"), "", http.StatusNotFound, "glossary_not_found"},
	} {
		rec := glossaryRequest(api, scope, tc.method, tc.path, tc.body)
		require.Equal(t, tc.status, rec.Code, "%s %s: %s", tc.method, tc.path, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"error":"`+tc.code+`"`, "%s %s", tc.method, tc.path)
	}
}

func TestLiveCrowdinGlossaryNeedsCrowdinConnected(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	path := scope.OrgPath("/glossaries/crowdin:glossary:9")
	rec := glossaryRequest(api, scope, http.MethodGet, path, "")
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())

	mustOrgTMSCredentialFor(t, scope, "smartling", "Smartling")
	rec = glossaryRequest(api, scope, http.MethodGet, path, "")
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
}
