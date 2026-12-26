package tmscatalog

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"
)

// The answers here have the fields each TMS documents for these endpoints.
func matchServer(t *testing.T, answers map[string]string) (Credentials, map[string]string, *http.Client) {
	t.Helper()
	bodies := map[string]string{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		call := r.Method + " " + r.URL.Path
		if len(body) > 0 {
			bodies[call] = string(body)
		} else {
			bodies[call] = r.URL.RawQuery
		}
		answer, ok := answers[call]
		if !ok {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		_, _ = w.Write([]byte(answer))
	}))
	t.Cleanup(server.Close)
	return Credentials{BaseURL: server.URL, HeaderName: "Authorization", HeaderValue: "x"}, bodies, server.Client()
}

func asJSON(t *testing.T, value any) string {
	t.Helper()
	raw, err := json.Marshal(value)
	require.NoError(t, err)
	return string(raw)
}

func TestCrowdinSearchGlossary(t *testing.T) {
	t.Parallel()
	const answer = `{"data":[
		{"data":{"glossary":{"id":7,"name":"Product"},"concept":{"id":1,"subject":"UI","definition":"A place","translatable":true,"note":"Never the building"},
			"sourceTerms":[{"id":11,"languageId":"en","text":"workspace","status":"preferred","conceptId":1}],"targetTerms":[{"id":12,"languageId":"fr","text":"espace","partOfSpeech":"noun","note":"Lower case"}]}},
		{"data":{"glossary":{"id":7,"name":"Product"},"concept":null,"sourceTerms":[{"id":13,"languageId":"en","text":"Acme","conceptId":2}],"targetTerms":[]}},
		{"data":{"glossary":{"id":8,"name":"Other"},"sourceTerms":[{"id":14,"languageId":"en","text":"sign in","conceptId":3}],"targetTerms":[]}}]}`
	credentials, bodies, client := matchServer(t, map[string]string{
		"POST /projects/42/glossaries/concordance": answer,
		"POST /glossaries/concordance":             `{"data":[]}`,
		"GET /glossaries/7/concepts/2":             `{"data":{"id":2,"translatable":false}}`,
	})
	searcher, err := NewMatchSearcher("crowdin", credentials, client)
	require.NoError(t, err)
	query := MatchQuery{ProjectID: "42", Expressions: []string{"Sign in to your Acme workspace"}, SourceLanguage: "en", TargetLanguage: "fr"}

	matches, err := searcher.SearchGlossary(t.Context(), query)
	require.NoError(t, err)
	require.JSONEq(t, `{"sourceLanguageId":"en","targetLanguageId":"fr","expressions":["Sign in to your Acme workspace"]}`, bodies["POST /projects/42/glossaries/concordance"])
	require.Len(t, matches, 3)
	require.JSONEq(t, `{"externalGlossaryId":"7","glossaryName":"Product","externalConceptId":"1","subject":"UI","definition":"A place","note":"Never the building",
		"translatable":true,"forbidden":false,"caseSensitive":false,
		"sourceTerms":[{"id":"11","language":"en","text":"workspace","description":null,"status":"preferred","type":null,"partOfSpeech":null,"gender":null,"note":null}],
		"targetTerms":[{"id":"12","language":"fr","text":"espace","description":null,"status":null,"type":null,"partOfSpeech":"noun","gender":null,"note":"Lower case"}]}`, asJSON(t, matches[0]))
	require.True(t, matches[1].Translatable, "nothing was looked up")
	require.NotContains(t, bodies, "GET /glossaries/7/concepts/2")

	query.CheckTranslatable = true
	matches, err = searcher.SearchGlossary(t.Context(), query)
	require.NoError(t, err)
	require.False(t, matches[1].Translatable)
	require.True(t, matches[2].Translatable, "a concept that can't be read counts as translated")
	require.NotContains(t, bodies, "GET /glossaries/7/concepts/1")

	query.ProjectID = ""
	matches, err = searcher.SearchGlossary(t.Context(), query)
	require.NoError(t, err)
	require.Empty(t, matches)
	query.ProjectID = "../1"
	_, err = searcher.SearchGlossary(t.Context(), query)
	var invalid *StringInputError
	require.ErrorAs(t, err, &invalid)
}

func TestSearchMemory(t *testing.T) {
	t.Parallel()
	const smartlingToken = `{"response":{"code":"SUCCESS","data":`
	for name, test := range map[string]struct {
		kind, authMode, call, answer string
		query                        MatchQuery
		sent, want                   string
	}{
		"crowdin": {
			kind: "crowdin", call: "POST /projects/1/tms/concordance",
			answer: `{"data":[{"data":{"tm":{"id":3,"name":"Site"},"recordId":99,"source":"Sign in","target":"Connexion","relevant":92.4,"substituted":null}},
				{"data":{"tm":{"id":4,"name":"App"},"recordId":100,"source":"Sign","target":"Signe","relevant":60}}]}`,
			query: MatchQuery{MemoryID: "3"},
			sent:  `{"sourceLanguageId":"en","targetLanguageId":"fr","expressions":["Sign in"],"minRelevant":50,"autoSubstitution":false}`,
			want:  `[{"externalMemoryId":"3","memoryName":"Site","externalSegmentId":"99","sourceText":"Sign in","targetText":"Connexion","matchScore":92}]`,
		},
		"phrase": {
			kind: "phrase", authMode: "oauth", call: "POST /api2/v1/projects/1/jobs/job/transMemories/searchSegment",
			answer: `{"searchResults":[
				{"score":0.855,"segmentId":"s1","source":{"text":"Sign in","lang":"en"},"translations":[{"text":"Connexion","lang":"fr"}],"transMemory":{"uid":"tm","name":"Site"}},
				{"score":1.01,"segmentId":"s2","source":{"text":"Sign in","lang":"en"},"translations":[{"text":"Anmelden","lang":"de"}],"transMemory":{"uid":"tm","name":"Site"}},
				{"score":1,"segmentId":"s3","source":{"text":"Sign in","lang":"en"},"translations":[{"text":"Entrer","lang":"fr"}],"transMemory":{"uid":"other","name":"Other"}}]}`,
			query: MatchQuery{MemoryID: "tm", JobID: "job"},
			sent:  `{"segment":"Sign in","maxSegments":5,"scoreThreshold":0.5}`,
			want:  `[{"externalMemoryId":"tm","memoryName":"Site","externalSegmentId":"s1","sourceText":"Sign in","targetText":"Connexion","matchScore":86}]`,
		},
		"phrase without a job": {kind: "phrase", authMode: "oauth", want: `[]`},
		"lokalise": {
			kind: "lokalise", call: "GET /projects/1/keys",
			answer: `{"keys":[
				{"key_id":1,"translations":[{"language_iso":"en","translation":"Please sign in now"},{"language_iso":"fr","translation":"Connectez-vous"}]},
				{"key_id":2,"translations":[{"language_iso":"en","translation":"SIGN IN"},{"language_iso":"FR","translation":" Connexion "}]},
				{"key_id":3,"translations":[{"language_iso":"en","translation":"Sign in"},{"language_iso":"fr","translation":""}]},
				{"key_id":4,"translations":[{"language_iso":"en","translation":{"one":"file","other":"files"}},{"language_iso":"fr","translation":{"one":"fichier"}}]}]}`,
			query: MatchQuery{MemoryID: "1:translation-memory"},
			want: `[{"externalMemoryId":"1:translation-memory","memoryName":"Lokalise translation memory (1)","externalSegmentId":"2","sourceText":"SIGN IN","targetText":"Connexion","matchScore":98},
				{"externalMemoryId":"1:translation-memory","memoryName":"Lokalise translation memory (1)","externalSegmentId":"1","sourceText":"Please sign in now","targetText":"Connectez-vous","matchScore":80}]`,
		},
		"lokalise, another project's memory": {kind: "lokalise", query: MatchQuery{MemoryID: "2:translation-memory"}, want: `[]`},
		"smartling": {
			kind: "smartling", call: "GET /translation-memory-api/v2/accounts/acct/translation-memories/tm/entries",
			answer: smartlingToken + `{"items":[
				{"entryUid":"e1","sourceText":"Sign in","sourceLocaleId":"en","translations":[{"targetLocaleId":"fr","translationText":"Connexion"}]},
				{"entryUid":"e2","sourceText":"Sign in","sourceLocaleId":"en","translations":[{"targetLocaleId":"de","translationText":"Anmelden"}]},
				{"entryUid":"e3","sourceText":"Log out","sourceLocaleId":"en","translations":[{"targetLocaleId":"fr","translationText":"Quitter"}]}]}}}`,
			query: MatchQuery{MemoryID: "tm"},
			want:  `[{"externalMemoryId":"tm","memoryName":"","externalSegmentId":"e1","sourceText":"Sign in","targetText":"Connexion","matchScore":100}]`,
		},
		"smartling without a memory": {kind: "smartling", want: `[]`},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			credentials, bodies, client := matchServer(t, map[string]string{test.call: test.answer})
			credentials.AuthMode, credentials.AccountID = test.authMode, "acct"
			searcher, err := NewMatchSearcher(test.kind, credentials, client)
			require.NoError(t, err)
			query := test.query
			query.ProjectID, query.Expressions, query.SourceLanguage, query.TargetLanguage, query.Limit = "1", []string{"Sign in"}, "en", "fr", 10
			matches, err := searcher.SearchMemory(t.Context(), query)
			require.NoError(t, err)
			require.JSONEq(t, test.want, asJSON(t, matches))
			if test.sent != "" {
				require.JSONEq(t, test.sent, bodies[test.call])
			}
			if test.call == "" {
				require.Empty(t, bodies, "nothing to ask")
				return
			}
			query.Limit = 1
			matches, err = searcher.SearchMemory(t.Context(), query)
			require.NoError(t, err)
			require.Len(t, matches, 1)
		})
	}
}

func TestLokaliseSearchGlossary(t *testing.T) {
	t.Parallel()
	credentials, _, client := matchServer(t, map[string]string{
		"GET /projects/1/glossary-terms": `{"data":[
			{"id":10,"term":"Checkout","description":" Pay ","caseSensitive":false,"translatable":true,"forbidden":true,"translations":[{"langId":640,"translation":"Paiement"}]},
			{"id":11,"term":"PAGE","caseSensitive":true,"translations":[{"langIso":"fr","translation":"Page"}]},
			{"id":12,"term":"page","case_sensitive":true,"translatable":false,"translations":[{"lang_iso":"FR","translation":"page"}]},
			{"id":13,"term":"checkout page","translations":[{"langIso":"de","translation":"Kasse"}]},
			{"id":14,"term":"Invoice","translations":[{"lang_iso":"fr","translation":"Facture"}]}],"meta":{"count":5,"limit":500,"hasMore":false}}`,
		"GET /projects/1/languages": `{"languages":[{"lang_id":640,"lang_iso":"fr"}]}`,
	})
	searcher, err := NewMatchSearcher("lokalise", credentials, client)
	require.NoError(t, err)
	matches, err := searcher.SearchGlossary(t.Context(), MatchQuery{ProjectID: "1", Expressions: []string{"The checkout page"}, SourceLanguage: "en", TargetLanguage: "fr"})
	require.NoError(t, err)
	require.Len(t, matches, 2)
	require.JSONEq(t, `{"externalGlossaryId":"1:glossary","glossaryName":"Lokalise glossary (1)","externalConceptId":null,"subject":null,"definition":null,"note":null,
		"translatable":true,"forbidden":true,"caseSensitive":false,
		"sourceTerms":[{"id":"10","language":"en","text":"Checkout","description":"Pay","status":null,"type":null,"partOfSpeech":null,"gender":null,"note":null}],
		"targetTerms":[{"id":"10","language":"fr","text":"Paiement","description":null,"status":null,"type":null,"partOfSpeech":null,"gender":null,"note":null}]}`, asJSON(t, matches[0]))
	require.Equal(t, "page", matches[1].SourceTerms[0].Text)
	require.True(t, matches[1].CaseSensitive)
	require.False(t, matches[1].Translatable)
}

func TestMatchSearchUnsupported(t *testing.T) {
	t.Parallel()
	_, err := NewMatchSearcher("phrase", Credentials{}, http.DefaultClient)
	require.ErrorIs(t, err, ErrUnsupported, "Phrase Strings has no memories")
	_, err = NewMatchSearcher("other", Credentials{}, http.DefaultClient)
	require.ErrorIs(t, err, ErrUnsupported)
	searcher, err := NewMatchSearcher("smartling", Credentials{}, http.DefaultClient)
	require.NoError(t, err)
	_, err = searcher.SearchGlossary(t.Context(), MatchQuery{})
	require.ErrorIs(t, err, ErrUnsupported)
}
