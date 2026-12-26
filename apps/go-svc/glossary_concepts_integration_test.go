package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestGlossaryConceptCRUD(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Product terms", "en-US")
	base := scope.OrgPath("/glossaries/" + glossaryID + "/concepts")

	rec := glossaryRequest(api, scope, http.MethodPost, base, `{"primaryTerm":"Checkout","definition":"Payment step","terms":[{"locale":"fr-FR","term":"Paiement","status":"preferred"}]}`)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var created map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &created))
	concept := created["concept"].(map[string]any)
	conceptID := concept["id"].(string)
	terms := concept["terms"].([]any)
	require.NotEmpty(t, terms)
	termID := terms[0].(map[string]any)["id"].(string)

	rec = glossaryRequest(api, scope, http.MethodGet, base, "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"total"`)

	rec = glossaryRequest(api, scope, http.MethodGet, base+"/"+conceptID, "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	rec = glossaryRequest(api, scope, http.MethodPatch, base+"/"+conceptID, `{"subject":"Commerce","url":"  "}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	rec = glossaryRequest(api, scope, http.MethodGet, base+"/"+conceptID+"/terms", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	rec = glossaryRequest(api, scope, http.MethodPost, base+"/"+conceptID+"/terms", `{"locale":"de-DE","term":"Kasse","status":"preferred"}`)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var termCreated map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &termCreated))
	deTermID := termCreated["term"].(map[string]any)["id"].(string)

	rec = glossaryRequest(api, scope, http.MethodPatch, base+"/"+conceptID+"/terms/"+termID, `{"term":"Checkout updated","description":"Primary label"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	rec = glossaryRequest(api, scope, http.MethodDelete, base+"/"+conceptID+"/terms/"+deTermID, "")
	require.Equal(t, http.StatusNoContent, rec.Code)

	rec = glossaryRequest(api, scope, http.MethodDelete, base+"/"+conceptID, "")
	require.Equal(t, http.StatusNoContent, rec.Code)

	rec = glossaryRequest(api, scope, http.MethodGet, base+"/"+conceptID, "")
	require.Equal(t, http.StatusNotFound, rec.Code)
}

func TestGlossaryConceptValidationAndExternal(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "External", "en-US")
	_, err := scope.Pool.Exec(t.Context(), `update glossaries set source='external_tms' where id=$1`, glossaryID)
	require.NoError(t, err)
	base := scope.OrgPath("/glossaries/" + glossaryID + "/concepts")

	rec := glossaryRequest(api, scope, http.MethodGet, base, "")
	require.Equal(t, http.StatusOK, rec.Code)
	require.Contains(t, rec.Body.String(), `"total":0`)

	rec = glossaryRequest(api, scope, http.MethodPost, base, `{"primaryTerm":"Term"}`)
	require.Equal(t, http.StatusForbidden, rec.Code)
	require.Contains(t, rec.Body.String(), "external_tms_glossary_immutable")

	rec = glossaryRequest(api, scope, http.MethodGet, base+"/not-a-valid-id", "")
	require.Equal(t, http.StatusNotFound, rec.Code)

	nativeID := scope.MustGlossary(t, "", "Native", "en-US")
	nativeBase := scope.OrgPath("/glossaries/" + nativeID + "/concepts")
	rec = glossaryRequest(api, scope, http.MethodPatch, nativeBase+"/"+uuid.NewString(), `{"subject":"x"}`)
	require.Equal(t, http.StatusNotFound, rec.Code)

	existing := mustGlossaryConcept(t, scope, nativeID, "A", "", "")
	rec = glossaryRequest(api, scope, http.MethodPatch, scope.OrgPath("/glossaries/"+nativeID+"/concepts/"+existing), `{}`)
	require.Equal(t, http.StatusBadRequest, rec.Code)
}

func TestGlossaryTermEnumValidation(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Enum terms", "en-US")
	base := scope.OrgPath("/glossaries/" + glossaryID + "/concepts")

	requireInvalid := func(method, path, body string) {
		t.Helper()
		rec := glossaryRequest(api, scope, method, path, body)
		require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "invalid_glossary_payload")
	}

	requireInvalid(http.MethodPost, base, `{"primaryTerm":"Checkout","terms":[{"locale":"fr-FR","term":"Paiement","status":"deprecated"}]}`)

	rec := glossaryRequest(api, scope, http.MethodPost, base, `{"primaryTerm":"Checkout"}`)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var created struct {
		Concept glossaryConceptRecord `json:"concept"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &created))
	conceptPath := base + "/" + created.Concept.ID
	termPath := conceptPath + "/terms/" + created.Concept.Terms[0].ID

	requireInvalid(http.MethodPost, conceptPath+"/terms", `{"locale":"fr-FR","term":"Paiement","partOfSpeech":"Noun"}`)
	requireInvalid(http.MethodPatch, termPath, `{"status":"Preferred"}`)
	requireInvalid(http.MethodPatch, termPath, `{"gender":"male"}`)
	requireInvalid(http.MethodPatch, conceptPath, `{"terms":[{"locale":"de-DE","term":"Kasse","termType":"fullForm"}]}`)
	requireInvalid(http.MethodPatch, conceptPath, `{"terms":[{"id":"`+created.Concept.Terms[0].ID+`","status":"deprecated"}]}`)

	rec = glossaryRequest(api, scope, http.MethodPatch, termPath, `{"status":"admitted","partOfSpeech":"noun","gender":"neuter","termType":"full form"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"status":"admitted"`)

	rec = glossaryRequest(api, scope, http.MethodPatch, termPath, `{"partOfSpeech":"","gender":null,"termType":""}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	// A value stored before validation, such as by an import, can be sent back unchanged.
	_, err := scope.Pool.Exec(t.Context(), `update glossary_terms set part_of_speech='Noun' where id=$1`, created.Concept.Terms[0].ID)
	require.NoError(t, err)
	rec = glossaryRequest(api, scope, http.MethodPatch, conceptPath, `{"terms":[{"id":"`+created.Concept.Terms[0].ID+`","partOfSpeech":"Noun","note":"kept"}]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}

func TestGlossaryTermPronunciationPatch(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Spoken terms", "en-US")
	base := scope.OrgPath("/glossaries/" + glossaryID + "/concepts")

	rec := glossaryRequest(api, scope, http.MethodPost, base, `{"primaryTerm":"Iris"}`)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var created map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &created))
	concept := created["concept"].(map[string]any)
	conceptID := concept["id"].(string)
	termID := concept["terms"].([]any)[0].(map[string]any)["id"].(string)

	termPath := base + "/" + conceptID + "/terms/" + termID
	rec = glossaryRequest(api, scope, http.MethodPatch, termPath, `{"pronunciation":"eye-ris"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"pronunciation":"eye-ris"`)

	rec = glossaryRequest(api, scope, http.MethodPatch, termPath, `{"note":"brand voice"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"pronunciation":"eye-ris"`)

	rec = glossaryRequest(api, scope, http.MethodPatch, termPath, `{"pronunciation":""}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NotContains(t, rec.Body.String(), `"pronunciation"`)

	rec = glossaryRequest(api, scope, http.MethodPatch, termPath, `{"pronunciation":"`+strings.Repeat("a", glossaryMaxPronunciation+1)+`"}`)
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "invalid_glossary_payload")
}

func TestGlossaryConceptIncludeTermsDuplicateAndReconcile(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Product terms", "en-US")
	base := scope.OrgPath("/glossaries/" + glossaryID + "/concepts")

	rec := glossaryRequest(api, scope, http.MethodPost, base, `{"primaryTerm":"Checkout","definition":"Payment step","terms":[{"locale":"en-US","term":"Checkout","status":"preferred"},{"locale":"fr-FR","term":"Paiement","status":"preferred","gender":"masculine"},{"locale":"de-DE","term":"Kasse","status":"admitted"}]}`)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var created struct {
		Concept glossaryConceptRecord `json:"concept"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &created))
	conceptID := created.Concept.ID
	require.Len(t, created.Concept.Terms, 3)

	// Duplicate term on create returns 409.
	rec = glossaryRequest(api, scope, http.MethodPost, base, `{"primaryTerm":"checkout"}`)
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "duplicate_glossary_concept_term")

	// includeTerms=false skips loading terms.
	rec = glossaryRequest(api, scope, http.MethodGet, base+"/"+conceptID+"?includeTerms=false", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var withoutTerms struct {
		Concept glossaryConceptRecord `json:"concept"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &withoutTerms))
	require.Empty(t, withoutTerms.Concept.Terms)

	var enID, frID, deID string
	for _, term := range created.Concept.Terms {
		switch term.Locale {
		case "en-US":
			enID = term.ID
		case "fr-FR":
			frID = term.ID
		case "de-DE":
			deID = term.ID
		}
	}
	require.NotEmpty(t, enID)
	require.NotEmpty(t, frID)
	require.NotEmpty(t, deID)

	// PATCH with preserveOmittedTerms=true updates fr-FR (clearing gender), deletes de-DE, adds vi-VN, keeps omitted en-US.
	patchBody := `{"definition":"Final step","preserveOmittedTerms":true,"deletedTermIds":["` + deID + `"],"terms":[{"id":"` + frID + `","locale":"fr-FR","term":"Caisse","gender":null,"status":"preferred"},{"locale":"vi-VN","term":"Thanh toán","status":"admitted"}]}`
	rec = glossaryRequest(api, scope, http.MethodPatch, base+"/"+conceptID, patchBody)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var patched struct {
		Concept glossaryConceptRecord `json:"concept"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &patched))
	require.Equal(t, "Final step", patched.Concept.Definition)
	require.Len(t, patched.Concept.Terms, 3)
	byLocale := map[string]glossaryConceptTermRecord{}
	for _, term := range patched.Concept.Terms {
		byLocale[term.Locale] = term
	}
	require.Contains(t, byLocale, "en-US")
	require.Equal(t, "Caisse", byLocale["fr-FR"].Term)
	require.Nil(t, byLocale["fr-FR"].Gender)
	require.Equal(t, "Thanh toán", byLocale["vi-VN"].Term)
	require.NotContains(t, byLocale, "de-DE")

	// Term page sorting and cursor pagination.
	rec = glossaryRequest(api, scope, http.MethodGet, base+"/"+conceptID+"/terms/page?limit=2&sort=locale&sortDir=asc&includeArchived=false", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var firstPage struct {
		Terms      []glossaryConceptTermRecord `json:"terms"`
		NextCursor *string                     `json:"nextCursor"`
		Total      int                         `json:"total"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &firstPage))
	require.Equal(t, 3, firstPage.Total)
	require.Len(t, firstPage.Terms, 2)
	require.Equal(t, "en-US", firstPage.Terms[0].Locale)
	require.Equal(t, "fr-FR", firstPage.Terms[1].Locale)
	require.NotNil(t, firstPage.NextCursor)

	rec = glossaryRequest(api, scope, http.MethodGet, base+"/"+conceptID+"/terms/page?limit=2&sort=locale&sortDir=asc&includeArchived=false&cursor="+*firstPage.NextCursor, "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var secondPage struct {
		Terms      []glossaryConceptTermRecord `json:"terms"`
		NextCursor *string                     `json:"nextCursor"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &secondPage))
	require.Len(t, secondPage.Terms, 1)
	require.Equal(t, "vi-VN", secondPage.Terms[0].Locale)
	require.Nil(t, secondPage.NextCursor)

	// Mismatched sort rejects cursor.
	rec = glossaryRequest(api, scope, http.MethodGet, base+"/"+conceptID+"/terms/page?limit=2&sort=term&sortDir=desc&cursor="+*firstPage.NextCursor, "")
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "invalid_glossary_term_cursor")

	// History records created/updated/deleted events and supports search + retained history after deletion.
	rec = glossaryRequest(api, scope, http.MethodGet, base+"/history?search=Caisse", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var historyPage struct {
		Events []map[string]any `json:"events"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &historyPage))
	require.NotEmpty(t, historyPage.Events)

	rec = glossaryRequest(api, scope, http.MethodDelete, scope.OrgPath("/glossaries/"+glossaryID), "")
	require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())

	// Admin can still view retained history after glossary deletion.
	rec = glossaryRequest(api, scope, http.MethodGet, base+"/history", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &historyPage))
	require.NotEmpty(t, historyPage.Events)
}

// Two people can give a concept the same term. The second hears so, instead of a server error.
func TestGlossaryConceptPatchRefusesTermTheConceptHas(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Product terms", "en")
	conceptID := mustGlossaryConcept(t, scope, glossaryID, "Checkout", "", "")
	mustGlossaryTerm(t, scope, glossaryID, conceptID, "en", "Checkout")
	mustGlossaryTerm(t, scope, glossaryID, conceptID, "fr", "Paiement")
	otherID := mustGlossaryTerm(t, scope, glossaryID, conceptID, "fr", "Caisse")
	path := scope.OrgPath("/glossaries/" + glossaryID + "/concepts/" + conceptID)

	rec := glossaryRequest(api, scope, http.MethodPatch, path, `{"preserveOmittedTerms":true,"terms":[{"id":"`+otherID+`","term":"Paiement"}]}`)
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "duplicate_glossary_concept_term")

	// The editor sends one term. The others stay, and a term deleted meanwhile isn't made again.
	rec = glossaryRequest(api, scope, http.MethodPatch, path, `{"preserveOmittedTerms":true,"terms":[{"id":"`+otherID+`","note":"Shops only"}]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "Paiement")
	rec = glossaryRequest(api, scope, http.MethodPatch, path, `{"preserveOmittedTerms":true,"deletedTermIds":["`+otherID+`"]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NotContains(t, rec.Body.String(), "Caisse")
	rec = glossaryRequest(api, scope, http.MethodPatch, path, `{"preserveOmittedTerms":true,"terms":[{"id":"`+otherID+`","note":"Shops only"}]}`)
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
}
