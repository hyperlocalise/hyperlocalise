package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"

	"github.com/stretchr/testify/require"
)

type glossaryConceptPageResponse struct {
	Concepts          []glossaryConceptPageRow `json:"concepts"`
	NextCursor        *string                  `json:"nextCursor"`
	Total             int                      `json:"total"`
	UsageStatusCounts map[string]int           `json:"usageStatusCounts"`
	Pagination        struct {
		Limit    int  `json:"limit"`
		Returned int  `json:"returned"`
		HasMore  bool `json:"hasMore"`
	} `json:"pagination"`
}

func decodeGlossaryConceptPage(t *testing.T, rec *httptest.ResponseRecorder) glossaryConceptPageResponse {
	t.Helper()
	var payload glossaryConceptPageResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &payload))
	return payload
}

func TestGlossaryConceptPageFiltersAndSort(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Product terms", "en-US")
	checkout := mustGlossaryConcept(t, scope, glossaryID, "Checkout", "Commerce", "Payment step")
	mustGlossaryTerm(t, scope, glossaryID, checkout, "en-US", "Checkout")
	frID := mustGlossaryTerm(t, scope, glossaryID, checkout, "fr-FR", "Paiement")
	_, err := scope.Pool.Exec(t.Context(), `update glossary_terms set part_of_speech='noun', gender='feminine', term_type='full form', created_by_user_id=$2 where id=$1`, frID, scope.UserID)
	require.NoError(t, err)

	cart := mustGlossaryConcept(t, scope, glossaryID, "Cart", "", "")
	mustGlossaryTerm(t, scope, glossaryID, cart, "en-US", "Cart")

	archived := mustGlossaryConcept(t, scope, glossaryID, "Archived", "", "")
	mustGlossaryTerm(t, scope, glossaryID, archived, "en-US", "Archived")
	_, err = scope.Pool.Exec(t.Context(), `update glossary_concepts set archived_at=now() where id=$1`, archived)
	require.NoError(t, err)

	base := scope.OrgPath("/glossaries/" + glossaryID + "/concepts/page")

	t.Run("search matches term text", func(t *testing.T) {
		rec := glossaryRequest(api, scope, http.MethodGet, base+"?search="+url.QueryEscape("Paiement"), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		page := decodeGlossaryConceptPage(t, rec)
		require.Equal(t, 1, page.Total)
		require.Equal(t, checkout, page.Concepts[0].ID)
	})

	t.Run("locale filter", func(t *testing.T) {
		rec := glossaryRequest(api, scope, http.MethodGet, base+"?locale=fr-FR", "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		page := decodeGlossaryConceptPage(t, rec)
		require.Equal(t, 1, page.Total)
		require.Equal(t, checkout, page.Concepts[0].ID)
	})

	t.Run("part of speech and author", func(t *testing.T) {
		rec := glossaryRequest(api, scope, http.MethodGet, base+"?partOfSpeech=noun&createdByUserId="+scope.UserID, "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		page := decodeGlossaryConceptPage(t, rec)
		require.Equal(t, 1, page.Total)
		require.Equal(t, checkout, page.Concepts[0].ID)
	})

	t.Run("hides archived unless requested", func(t *testing.T) {
		rec := glossaryRequest(api, scope, http.MethodGet, base, "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		page := decodeGlossaryConceptPage(t, rec)
		require.Equal(t, 2, page.Total)

		rec = glossaryRequest(api, scope, http.MethodGet, base+"?includeArchived=true", "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		page = decodeGlossaryConceptPage(t, rec)
		require.Equal(t, 3, page.Total)
	})

	t.Run("sorts by primary term and pages", func(t *testing.T) {
		rec := glossaryRequest(api, scope, http.MethodGet, base+"?sort=primary_term&sortDir=asc&limit=1", "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		first := decodeGlossaryConceptPage(t, rec)
		require.True(t, first.Pagination.HasMore)
		require.Equal(t, "Cart", first.Concepts[0].PrimaryTerm)
		require.NotNil(t, first.NextCursor)

		rec = glossaryRequest(api, scope, http.MethodGet, base+"?sort=primary_term&sortDir=asc&limit=1&cursor="+url.QueryEscape(*first.NextCursor), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		second := decodeGlossaryConceptPage(t, rec)
		require.Equal(t, "Checkout", second.Concepts[0].PrimaryTerm)

		rec = glossaryRequest(api, scope, http.MethodGet, base+"?sort=primary_term&sortDir=desc&limit=1&cursor="+url.QueryEscape(*first.NextCursor), "")
		require.Equal(t, http.StatusBadRequest, rec.Code)
		require.Contains(t, rec.Body.String(), "invalid_glossary_concept_cursor")
	})

	t.Run("rejects unknown filters", func(t *testing.T) {
		rec := glossaryRequest(api, scope, http.MethodGet, base+"?partOfSpeech=nouns", "")
		require.Equal(t, http.StatusBadRequest, rec.Code)
		require.Contains(t, rec.Body.String(), "invalid_glossary_payload")
	})
}

func TestGlossaryConceptPageSortsByEveryColumn(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Product terms", "en-US")
	concept := func(name, french, review string) {
		id := mustGlossaryConcept(t, scope, glossaryID, name, "", "")
		mustGlossaryTerm(t, scope, glossaryID, id, "en-US", name)
		if french != "" {
			mustGlossaryTerm(t, scope, glossaryID, id, "fr-FR", french)
		}
		_, err := scope.Pool.Exec(t.Context(), `update glossary_concepts set review_status=$2 where id=$1`, id, review)
		require.NoError(t, err)
	}
	concept("apple", "pomme", "approved")
	concept("Banana", "", "rejected")
	concept("cherry", "Écorce", "proposed")
	concept("Date", "", "superseded")
	concept("elder", "sureau", "approved")
	// The table shows a usable term before a forbidden one, so that is what sorts.
	var cherry string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select id from glossary_concepts where glossary_id=$1 and primary_term='cherry'`, glossaryID).Scan(&cherry))
	forbidden := mustGlossaryTerm(t, scope, glossaryID, cherry, "fr-FR", "zut")
	_, err := scope.Pool.Exec(t.Context(), `update glossary_terms set forbidden=true, created_at=now() - interval '1 day' where id=$1`, forbidden)
	require.NoError(t, err)

	base := scope.OrgPath("/glossaries/" + glossaryID + "/concepts/page")
	// One at a time, so every cursor is used.
	names := func(t *testing.T, query string) []string {
		t.Helper()
		got := []string{}
		cursor := ""
		for range 6 {
			rec := glossaryRequest(api, scope, http.MethodGet, base+"?limit=1&"+query+cursor, "")
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			page := decodeGlossaryConceptPage(t, rec)
			require.Equal(t, 5, page.Total)
			got = append(got, page.Concepts[0].PrimaryTerm)
			if page.NextCursor == nil {
				break
			}
			cursor = "&cursor=" + url.QueryEscape(*page.NextCursor)
		}
		return got
	}

	require.Equal(t, []string{"apple", "Banana", "cherry", "Date", "elder"}, names(t, "sort=primary_term&sortDir=asc"))
	require.Equal(t, []string{"elder", "Date", "cherry", "Banana", "apple"}, names(t, "sort=primary_term&sortDir=desc"))

	french := names(t, "sort=term&sortLocale=fr-FR&sortDir=asc")
	require.Equal(t, []string{"cherry", "apple", "elder"}, french[:3])
	require.ElementsMatch(t, []string{"Banana", "Date"}, french[3:])
	french = names(t, "sort=term&sortLocale=fr-FR&sortDir=desc")
	require.Equal(t, []string{"elder", "apple", "cherry"}, french[:3], "concepts without a term stay last")
	require.ElementsMatch(t, []string{"Banana", "Date"}, french[3:])

	review := names(t, "sort=review_status&sortDir=asc")
	require.Equal(t, []string{"cherry", "Banana"}, review[:2])
	require.ElementsMatch(t, []string{"apple", "elder"}, review[2:4])
	require.Equal(t, "Date", review[4])

	for _, query := range []string{"sort=term", "sort=primary_term&sortLocale=fr-FR"} {
		rec := glossaryRequest(api, scope, http.MethodGet, base+"?"+query, "")
		require.Equal(t, http.StatusBadRequest, rec.Code, query)
	}
}

// A sort must not tell the order of terms in a language that the reader may not see.
func TestGlossaryConceptOrderKeepsHiddenLanguages(t *testing.T) {
	api, _ := glossaryTestAPI(t, "admin")
	order, err := api.glossaryConceptOrder(t.Context(), glossaryRecord{readLocales: []string{"en-US"}}, glossaryConceptPageFilters{Sort: "term", SortLocale: "fr-FR"})
	require.NoError(t, err)
	require.Contains(t, order.join, "t.locale=any(?::text[])")
	require.Equal(t, []any{"fr-FR", []string{"en-US"}, []string{"en-US"}}, order.joinArgs)
}

func TestGlossaryConceptPageUsageStatus(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Product terms", "en-US")
	signIn := mustGlossaryConcept(t, scope, glossaryID, "Sign in", "", "")
	mustGlossaryTerm(t, scope, glossaryID, signIn, "en-US", "Sign in")
	login := mustGlossaryTerm(t, scope, glossaryID, signIn, "en-US", "Login")
	mustGlossaryTerm(t, scope, glossaryID, signIn, "fr-FR", "Se connecter")
	cart := mustGlossaryConcept(t, scope, glossaryID, "Shopping cart", "", "")
	mustGlossaryTerm(t, scope, glossaryID, cart, "en-US", "Shopping cart")
	einkauf := mustGlossaryTerm(t, scope, glossaryID, cart, "de-DE", "Einkaufswagen")
	_, err := scope.Pool.Exec(t.Context(), `update glossary_terms set status='not_recommended', forbidden=true where id=$1`, login)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update glossary_terms set status='obsolete' where id=$1`, einkauf)
	require.NoError(t, err)

	base := scope.OrgPath("/glossaries/" + glossaryID + "/concepts/page?sort=primary_term&sortDir=asc")
	page := func(t *testing.T, query string) glossaryConceptPageResponse {
		t.Helper()
		rec := glossaryRequest(api, scope, http.MethodGet, base+query, "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		return decodeGlossaryConceptPage(t, rec)
	}
	primaryTerms := func(page glossaryConceptPageResponse) []string {
		names := []string{}
		for _, concept := range page.Concepts {
			names = append(names, concept.PrimaryTerm)
		}
		return names
	}

	all := page(t, "")
	require.Equal(t, []string{"Shopping cart", "Sign in"}, primaryTerms(all))
	terms := []string{}
	for _, term := range all.Concepts[1].Terms {
		terms = append(terms, term.Term)
	}
	require.ElementsMatch(t, []string{"Sign in", "Login", "Se connecter"}, terms)
	require.Equal(t, map[string]int{"preferred": 2, "admitted": 0, "deprecated": 1, "forbidden": 1}, all.UsageStatusCounts)

	forbidden := page(t, "&usageStatus=forbidden")
	require.Equal(t, []string{"Sign in"}, primaryTerms(forbidden))
	// The counts ignore the page's filters.
	require.Equal(t, all.UsageStatusCounts, forbidden.UsageStatusCounts)
	// A forbidden term counts as forbidden only, not as deprecated too.
	require.Equal(t, []string{"Shopping cart"}, primaryTerms(page(t, "&usageStatus=deprecated")))

	rec := glossaryRequest(api, scope, http.MethodGet, base+"&usageStatus=obsolete", "")
	require.Equal(t, http.StatusBadRequest, rec.Code)
}

func TestGlossaryConceptPageSyncedGlossary(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Synced terms", "en-US")
	concept := mustGlossaryConcept(t, scope, glossaryID, "Checkout", "", "")
	mustGlossaryTerm(t, scope, glossaryID, concept, "en-US", "Checkout")
	_, err := scope.Pool.Exec(t.Context(), `update glossaries set source='external_tms' where id=$1`, glossaryID)
	require.NoError(t, err)

	rec := glossaryRequest(api, scope, http.MethodGet, scope.OrgPath("/glossaries/"+glossaryID+"/concepts/page"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	page := decodeGlossaryConceptPage(t, rec)
	require.Equal(t, 1, page.Total)
	require.Equal(t, "Checkout", page.Concepts[0].PrimaryTerm)
	require.Len(t, page.Concepts[0].Terms, 1)
}
