package main

import (
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

type resolvedWordsBody struct {
	Words              []string `json:"words"`
	CaseSensitiveWords []string `json:"caseSensitiveWords"`
	WordsVersion       string   `json:"wordsVersion"`
}

func resolvedWordsFor(t *testing.T, api *dictionaryAPI, scope *testenv.Scope, projectID, locale string) resolvedWordsBody {
	t.Helper()
	rec := dictionaryRequest(api, scope, "GET", scope.OrgPath("/projects/"+projectID+"/dictionaries/resolved?locale="+locale), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	var body resolvedWordsBody
	decodeDictionaryBody(t, rec.Body.String(), &body)
	return body
}

func patchDictionaryOK(t *testing.T, api *dictionaryAPI, scope *testenv.Scope, path, body string) string {
	t.Helper()
	rec := dictionaryRequest(api, scope, "PATCH", scope.OrgPath(path), body)
	require.Equal(t, 200, rec.Code, rec.Body.String())
	return rec.Body.String()
}

func TestDictionaryLocaleGroup(t *testing.T) {
	for _, tc := range []struct {
		a, b string
		same bool
	}{
		{"en-US", "en-GB", true},
		{"en", "en-AU", true},
		{"zh-CN", "zh-SG", true},
		{"zh-TW", "zh-HK", true},
		{"zh-CN", "zh-TW", false},
		{"sr-Latn", "sr-Cyrl", false},
		{"en-US", "fr-FR", false},
	} {
		a, okA := dictionaryLocaleGroup(tc.a)
		b, okB := dictionaryLocaleGroup(tc.b)
		require.True(t, okA && okB)
		require.Equal(t, tc.same, a == b, "%s and %s", tc.a, tc.b)
	}
	_, ok := dictionaryLocaleGroup("not a locale")
	require.False(t, ok)
}

func TestNormalizeSharedLocales(t *testing.T) {
	locales, ok := normalizeSharedLocales([]string{"fr_fr", "en-us", "en-US"})
	require.True(t, ok)
	require.Equal(t, []string{"en-US", "fr-FR"}, locales)
	empty, ok := normalizeSharedLocales([]string{})
	require.True(t, ok)
	require.NotNil(t, empty)
	for _, raw := range [][]string{{"en-US", "en-GB"}, {"??"}, make([]string, dictionaryMaxSharedLocales+1)} {
		_, ok := normalizeSharedLocales(raw)
		require.False(t, ok)
	}
}

func TestSharedLocaleWordsApplyToVariants(t *testing.T) {
	api, scope := dictionaryTestAPI(t, "admin")
	publisher := &recordingActivityLogPublisher{}
	api.activityLog = publisher
	id := scope.MustDictionary(t, "", "Brand names")
	projectID := scope.MustProject(t, scope.ProjectID, "Project")
	scope.MustAttachDictionary(t, projectID, id, 0)
	scope.MustDictionaryWord(t, id, "en-US", "AuthKit")
	scope.MustDictionaryWord(t, id, "en-GB", "Lorry")
	scope.MustDictionaryWord(t, id, "fr-FR", "Courriel")

	require.Equal(t, []string{"Lorry"}, resolvedWordsFor(t, api, scope, projectID, "en-GB").Words)

	body := patchDictionaryOK(t, api, scope, "/dictionaries/"+id, `{"sharedLocales":["en_us","fr-FR"]}`)
	require.Contains(t, body, `"sharedLocales":["en-US","fr-FR"]`)
	require.Contains(t, body, `"wordsVersion":2`)

	// The cached words from before the change are not reused.
	require.Equal(t, []string{"AuthKit", "Lorry"}, resolvedWordsFor(t, api, scope, projectID, "en-GB").Words)
	// Words of a variant stay there.
	require.Equal(t, []string{"AuthKit"}, resolvedWordsFor(t, api, scope, projectID, "en-US").Words)
	require.Equal(t, []string{"Courriel"}, resolvedWordsFor(t, api, scope, projectID, "fr-CA").Words)
	require.Empty(t, resolvedWordsFor(t, api, scope, projectID, "de-DE").Words)

	// The editor's batch check reads the same words.
	editor, err := loadProjectSpellcheckAcceptedWords(t.Context(), scope.Pool, scope.OrganizationID, projectID, "en-GB")
	require.NoError(t, err)
	require.Equal(t, []string{"AuthKit", "Lorry"}, editor.words)

	// Sending the same list again changes nothing.
	require.Contains(t, patchDictionaryOK(t, api, scope, "/dictionaries/"+id, `{"sharedLocales":["fr-FR","en-US"]}`), `"wordsVersion":2`)
	events := publisher.recorded()
	require.Len(t, events, 1)
	require.Equal(t, "dictionary_updated", events[0].EventType)
	require.Equal(t, []string{"sharedLocales"}, events[0].Payload["fields"])

	require.Contains(t, patchDictionaryOK(t, api, scope, "/dictionaries/"+id, `{"sharedLocales":[]}`), `"sharedLocales":[]`)
	require.Equal(t, []string{"Lorry"}, resolvedWordsFor(t, api, scope, projectID, "en-GB").Words)
}

func TestSharedLocalesAreValidated(t *testing.T) {
	api, scope := dictionaryTestAPI(t, "admin")
	id := scope.MustDictionary(t, "", "Brand names")
	for _, body := range []string{`{"sharedLocales":["en-US","en-GB"]}`, `{"sharedLocales":["??"]}`, `{"sharedLocales":null}`, `{"sharedLocales":"en-US"}`} {
		rec := dictionaryRequest(api, scope, "PATCH", scope.OrgPath("/dictionaries/"+id), body)
		require.Equal(t, 400, rec.Code, body)
	}
}

func TestMatchCaseToggle(t *testing.T) {
	api, scope := dictionaryTestAPI(t, "admin")
	publisher := &recordingActivityLogPublisher{}
	api.activityLog = publisher
	id := scope.MustDictionary(t, "", "Brand names")
	projectID := scope.MustProject(t, scope.ProjectID, "Project")
	scope.MustAttachDictionary(t, projectID, id, 0)
	wordID := scope.MustDictionaryWord(t, id, "en-US", "iPhone")
	scope.MustDictionaryWord(t, id, "en-US", "AuthKit")
	path := "/dictionaries/" + id + "/words/" + wordID

	require.Empty(t, resolvedWordsFor(t, api, scope, projectID, "en-US").CaseSensitiveWords)
	body := patchDictionaryOK(t, api, scope, path, `{"matchCase":true}`)
	require.Contains(t, body, `"matchCase":true`)
	require.Contains(t, body, `"word":"iPhone"`)

	for range 2 { // From the database, then from the cache.
		resolved := resolvedWordsFor(t, api, scope, projectID, "en-US")
		require.Equal(t, []string{"AuthKit", "iPhone"}, resolved.Words)
		require.Equal(t, []string{"iPhone"}, resolved.CaseSensitiveWords)
		require.Equal(t, id+":2,en-US", resolved.WordsVersion)
	}

	patchDictionaryOK(t, api, scope, path, `{"matchCase":true}`)
	events := publisher.recorded()
	require.Len(t, events, 1)
	require.Equal(t, "dictionary_word_match_case_changed", events[0].EventType)
	require.Equal(t, "iPhone", events[0].Payload["word"])
	require.Equal(t, true, events[0].Payload["matchCase"])

	other := scope.MustDictionary(t, "", "Other")
	for path, want := range map[string]int{
		"/dictionaries/" + other + "/words/" + wordID: 404,
		"/dictionaries/" + id + "/words/nope":         404,
	} {
		rec := dictionaryRequest(api, scope, "PATCH", scope.OrgPath(path), `{"matchCase":false}`)
		require.Equal(t, want, rec.Code, path)
	}
	for _, body := range []string{`{}`, `{"matchCase":null}`, `{"matchCase":"yes"}`} {
		rec := dictionaryRequest(api, scope, "PATCH", scope.OrgPath(path), body)
		require.Equal(t, 400, rec.Code, body)
	}
}

func TestMatchCaseNeedsWriteAccess(t *testing.T) {
	api, scope := dictionaryTestAPI(t, "translator")
	id := scope.MustDictionary(t, "", "Brand names")
	wordID := scope.MustDictionaryWord(t, id, "en-US", "iPhone")
	rec := dictionaryRequest(api, scope, http.MethodPatch, scope.OrgPath("/dictionaries/"+id+"/words/"+wordID), `{"matchCase":true}`)
	require.Equal(t, 403, rec.Code)
}

func TestMatchCaseAndSharedLocalesSurviveAddImportAndDuplicate(t *testing.T) {
	api, scope := dictionaryTestAPI(t, "admin")
	id := scope.MustDictionary(t, "", "Brand names")
	patchDictionaryOK(t, api, scope, "/dictionaries/"+id, `{"sharedLocales":["en-US"]}`)
	rec := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words"), `{"locale":"en-US","word":"iPhone","matchCase":true}`)
	require.Equal(t, 201, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"matchCase":true`)
	rec = dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words/import"), `{"locale":"en-US","content":"iPad","origin":"paste","matchCase":true}`)
	require.Equal(t, 200, rec.Code, rec.Body.String())

	rec = dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/duplicate"), `{}`)
	require.Equal(t, 201, rec.Code, rec.Body.String())
	var body struct {
		Dictionary struct {
			ID            string   `json:"id"`
			SharedLocales []string `json:"sharedLocales"`
		} `json:"dictionary"`
	}
	decodeDictionaryBody(t, rec.Body.String(), &body)
	require.Equal(t, []string{"en-US"}, body.Dictionary.SharedLocales)
	var count int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from spellcheck_word_library_words where library_id=$1 and match_case`, body.Dictionary.ID).Scan(&count))
	require.Equal(t, 2, count)
}

func TestDictionaryRowsForLocalePrefersTheVariantsOwnEntry(t *testing.T) {
	rows := []dictionaryResolvedWord{
		{dictionaryID: "a", locale: "en-US", word: "iPhone", folded: "iphone"},
		{dictionaryID: "a", locale: "en-GB", word: "IPhone", folded: "iphone", matchCase: true},
		{dictionaryID: "a", locale: "zh-TW", word: "AuthKit", folded: "authkit"},
	}
	require.Equal(t, rows[1:2], dictionaryRowsForLocale(rows, "en-GB"))
	// Another dictionary's shared word is still added.
	rows[0].dictionaryID = "b"
	require.Equal(t, rows[:2], dictionaryRowsForLocale(rows, "en-GB"))
}

func TestMergeDictionaryWordsMatchCase(t *testing.T) {
	t.Run("any casing in one dictionary wins over match case in another", func(t *testing.T) {
		words := mergeDictionaryWords([]dictionaryResolvedWord{
			{dictionaryID: "a", word: "iPhone", folded: "iphone", matchCase: true},
			{dictionaryID: "b", word: "iphone", folded: "iphone", priority: 1},
		})
		require.Equal(t, []string{"iphone"}, words.words)
		require.Empty(t, words.caseSensitive)
	})
	t.Run("different casings are separate words", func(t *testing.T) {
		words := mergeDictionaryWords([]dictionaryResolvedWord{
			{dictionaryID: "a", word: "iPhone", folded: "iphone", matchCase: true},
			{dictionaryID: "b", word: "IPHONE", folded: "iphone", matchCase: true, priority: 1},
			{dictionaryID: "c", word: "iPhone", folded: "iphone", matchCase: true, priority: 2},
		})
		require.ElementsMatch(t, []string{"iPhone", "IPHONE"}, words.words)
		require.ElementsMatch(t, []string{"iPhone", "IPHONE"}, words.caseSensitive)
	})
}
