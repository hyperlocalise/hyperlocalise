package tmscatalog

import (
	"context"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

func jobContentTestStore(t *testing.T, kind string, routes stringsRoutes) (JobContentStore, *[]recordedRequest) {
	t.Helper()
	editor, writes := stringsTestEditor(t, kind, routes)
	return editor.(JobContentStore), writes
}

func translated(locale, text, id string, approved bool) []JobContentTranslation {
	return []JobContentTranslation{{Locale: locale, Text: text, ExternalID: &id, Approved: approved}}
}

func TestCrowdinJobContent(t *testing.T) {
	t.Parallel()
	const (
		task   = `{"data":{"id":9,"targetLanguageId":"fr","sourceLanguageId":"en","fileIds":[7,8],"stringIds":[5,404]}}`
		title  = `{"data":{"id":5,"fileId":7,"identifier":"title","text":"Hello","context":"Header"}}`
		plural = `{"data":{"id":6,"fileId":8,"identifier":"count","text":{"one":"%d item","other":"%d items"}}}`
		none   = `{"data":[]}`
	)
	both := []JobContentUnit{
		{ID: "5", Key: "title", SourceText: "Hello", Context: stringPtr("Header"), FileID: stringPtr("7"), Translations: translated("fr", "Bonjour", "50", true)},
		{ID: "6", Key: "count", SourceText: "%d item", FileID: stringPtr("8"), Translations: []JobContentTranslation{}},
	}
	for name, test := range map[string]struct {
		routes   stringsRoutes
		strategy string
		units    []JobContentUnit
	}{
		"by task": {stringsRoutes{"GET /projects/1/strings": `{"data":[` + title + `,` + plural + `]}`}, "taskId", both},
		"by string": {stringsRoutes{
			"GET /projects/1/strings":     none,
			"GET /projects/1/strings/5":   title,
			"GET /projects/1/strings/404": http.StatusNotFound,
		}, "stringIds", both[:1]},
		"by file": {stringsRoutes{
			"GET /projects/1/strings":                             none,
			"GET /projects/1/strings/5":                           http.StatusNotFound,
			"GET /projects/1/strings/404":                         http.StatusNotFound,
			"GET /projects/1/strings?fileId=7&limit=500&offset=0": `{"data":[` + title + `]}`,
			"GET /projects/1/strings?fileId=8&limit=500&offset=0": `{"data":[` + plural + `]}`,
		}, "fileIds", both},
		"nothing": {stringsRoutes{
			"GET /projects/1/strings":     none,
			"GET /projects/1/strings/5":   http.StatusNotFound,
			"GET /projects/1/strings/404": http.StatusNotFound,
		}, "none", []JobContentUnit{}},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			test.routes["GET /projects/1/tasks/9"] = task
			test.routes["GET /projects/1/approvals"] = none
			test.routes["GET /projects/1/approvals?languageId=fr&fileId=7&limit=500&offset=0"] = `{"data":[{"data":{"id":1,"translationId":50}}]}`
			test.routes["GET /projects/1/languages/fr/translations"] = `{"data":[
				{"data":{"stringId":5,"translationId":50,"text":"Bonjour"}},
				{"data":{"stringId":6,"plurals":[{"translationId":60,"text":"%d article"}]}}
			]}`
			store, _ := jobContentTestStore(t, "crowdin", test.routes)
			content, err := store.JobContent(t.Context(), "1", "9")
			require.NoError(t, err)
			require.Equal(t, test.units, content.Units)
			require.Equal(t, test.strategy, content.Details["stringPullStrategy"])
			require.Equal(t, []string{"fr"}, content.TargetLocales)
			require.Equal(t, "en", *content.SourceLocale)
		})
	}
}

func TestJobContentOfAMissingJob(t *testing.T) {
	t.Parallel()
	for kind, jobID := range map[string]string{"crowdin": "9", "phrase": "j1", "lokalise": "9", "smartling": "j1"} {
		store, _ := jobContentTestStore(t, kind, stringsRoutes{
			"GET /projects/1/tasks/9":                         http.StatusNotFound,
			"GET /projects/1/jobs/j1":                         http.StatusNotFound,
			"GET " + smartlingJobsAPI + "/projects/1/jobs/j1": http.StatusNotFound,
		})
		content, err := store.JobContent(t.Context(), "1", jobID)
		require.NoError(t, err, kind)
		require.Nil(t, content, kind)
	}
}

func TestCrowdinSaveJobTranslations(t *testing.T) {
	t.Parallel()
	save := func(t *testing.T, routes stringsRoutes, translations ...JobTranslation) ([]JobTranslationFailure, []recordedRequest, error) {
		store, writes := jobContentTestStore(t, "crowdin", routes)
		failures, err := SaveJobTranslations(t.Context(), store, "1", "9", translations)
		return failures, *writes, err
	}
	hello := JobTranslation{StringID: "5", Locale: "fr", Text: "Bonjour"}
	const added, approvals = "POST /projects/1/translations", "POST /projects/1/approvals"

	t.Run("adds and approves", func(t *testing.T) {
		t.Parallel()
		failures, writes, err := save(t, stringsRoutes{added: `{"data":{"id":50,"text":"Bonjour"}}`, approvals: `{"data":{"id":1}}`},
			JobTranslation{StringID: "5", Locale: "fr", Text: "Salut"}, hello, JobTranslation{StringID: "6", Locale: "fr", Text: " "})
		require.NoError(t, err)
		require.Equal(t, []JobTranslationFailure{{StringID: "6", Locale: "fr", Message: "The translation is empty"}}, failures)
		requireWrites(t, writes,
			recordedRequest{added, `{"stringId":5,"languageId":"fr","text":"Bonjour"}`},
			recordedRequest{approvals, `{"translationId":50}`})
	})
	t.Run("approves a text it already has", func(t *testing.T) {
		t.Parallel()
		failures, writes, err := save(t, stringsRoutes{
			added:                          http.StatusBadRequest,
			"GET /projects/1/translations": `{"data":[{"data":{"id":49,"text":"Salut"}},{"data":{"id":50,"text":"Bonjour"}}]}`,
			approvals:                      http.StatusBadRequest,
			"GET /projects/1/approvals":    `{"data":[{"data":{"id":1,"translationId":50}}]}`,
		}, hello)
		require.NoError(t, err)
		require.Empty(t, failures)
		require.JSONEq(t, `{"translationId":50}`, writes[1].body)
	})
	t.Run("may not approve", func(t *testing.T) {
		t.Parallel()
		failures, _, err := save(t, stringsRoutes{added: `{"data":{"id":50,"text":"Bonjour"}}`, approvals: http.StatusForbidden}, hello)
		require.NoError(t, err)
		require.Empty(t, failures)
	})
	t.Run("refused", func(t *testing.T) {
		t.Parallel()
		failures, _, err := save(t, stringsRoutes{added: http.StatusBadRequest, "GET /projects/1/translations": crowdinEmptyList}, hello)
		require.NoError(t, err)
		require.Len(t, failures, 1)
		require.Contains(t, failures[0].Message, "Crowdin rejected")
	})
	t.Run("bad credentials", func(t *testing.T) {
		t.Parallel()
		_, _, err := save(t, stringsRoutes{added: http.StatusUnauthorized}, hello)
		require.True(t, providerStatus(err, http.StatusUnauthorized))
	})
}

func TestPhraseJobContent(t *testing.T) {
	t.Parallel()
	const (
		job     = `{"id":"j1","name":"Job","branch":{"name":"next"},"source_locale":{"id":"en1","name":"English","code":"en"},"keys":[{"id":"k1"},{"id":"k2"}]}`
		locales = `[{"locale":{"id":"fr1","name":"French","code":"fr"}},{"locale":{"id":"de1","name":"German","code":"de"}}]`
		query   = "branch=next&locale_id="
		keys    = "&q=key.id%3Ak1%2Ck2&page=1&per_page=100"
	)
	routes := stringsRoutes{
		"GET /projects/1/jobs/j1":                                              job,
		"GET /projects/1/jobs/j1/locales":                                      locales,
		"GET /projects/1/keys?branch=next&q=ids%3Ak1%2Ck2&page=1&per_page=100": `[{"id":"k1","name":"title","description":"Header"},{"id":"k2","name":"body"}]`,
		"GET /projects/1/translations?" + query + "en1" + keys:                 `[{"id":"t1","content":"Hello","key":{"id":"k1"}}]`,
		"GET /projects/1/translations?" + query + "fr1" + keys:                 `[{"id":"t2","content":"Bonjour","state":"translated","key":{"id":"k1"}},{"id":"t3","content":"Corps","state":"translated","unverified":true,"key":{"id":"k2"}}]`,
		"GET /projects/1/translations?" + query + "de1" + keys:                 `[{"id":"t4","content":" ","key":{"id":"k1"}}]`,
	}
	store, _ := jobContentTestStore(t, "phrase", routes)
	content, err := store.JobContent(t.Context(), "1", "j1")
	require.NoError(t, err)
	require.Equal(t, []string{"fr", "de"}, content.TargetLocales)
	require.Equal(t, "en", *content.SourceLocale)
	require.Equal(t, []JobContentUnit{
		{ID: "k1", Key: "title", SourceText: "Hello", Context: stringPtr("Header"), Translations: translated("fr", "Bonjour", "t2", true)},
		{ID: "k2", Key: "body", SourceText: "body", Translations: translated("fr", "Corps", "t3", false)},
	}, content.Units)
}

func TestPhraseSaveJobTranslations(t *testing.T) {
	t.Parallel()
	store, writes := jobContentTestStore(t, "phrase", stringsRoutes{
		"GET /projects/1/jobs/j1":              `{"id":"j1","branch":{"name":"next"}}`,
		"GET /projects/1/locales":              `[{"id":"fr1","name":"French","code":"fr"}]`,
		"GET /projects/1/keys/k1/translations": `[{"id":"t2","content":"Salut","unverified":true,"locale":{"id":"fr1"}}]`,
		"PATCH /projects/1/translations/t2":    `{"id":"t2","content":"Bonjour"}`,
		"GET /projects/1/jobs/gone":            http.StatusNotFound,
	})
	write := JobTranslation{StringID: "k1", Locale: "fr", Text: "Bonjour"}
	failures, err := SaveJobTranslations(t.Context(), store, "1", "j1", []JobTranslation{write, {StringID: "k1", Locale: "xx", Text: "?"}})
	require.NoError(t, err)
	require.Len(t, failures, 1)
	require.Equal(t, "xx", failures[0].Locale)
	requireWrites(t, *writes, recordedRequest{"PATCH /projects/1/translations/t2", `{"content":"Bonjour","unverified":false,"branch":"next"}`})

	_, err = SaveJobTranslations(t.Context(), store, "1", "gone", []JobTranslation{write})
	require.ErrorIs(t, err, ErrJobNotFound)
}

func TestLokaliseJobContent(t *testing.T) {
	t.Parallel()
	store, _ := jobContentTestStore(t, "lokalise", stringsRoutes{
		"GET /projects/1/tasks/9": `{"task":{"task_id":9,"source_language_iso":"en","languages":[{"language_iso":"fr","keys":[2,1]},{"language_iso":"de","keys":[1]}]}}`,
		"GET /projects/1/keys?filter_key_ids=1%2C2&include_translations=1&limit=500&page=1": `{"keys":[
			{"key_id":1,"key_name":{"web":"title"},"filenames":{"web":"app.json"},"context":"","description":"Header","translations":[
				{"translation_id":10,"language_iso":"en","translation":"Hello"},
				{"translation_id":11,"language_iso":"fr","translation":"Bonjour","is_reviewed":true},
				{"translation_id":12,"language_iso":"de","translation":""}]},
			{"key_id":2,"key_name":{"web":"body"},"filenames":{},"is_hidden":true,"translations":[
				{"translation_id":20,"language_iso":"fr","translation":"Corps","is_reviewed":true}]}]}`,
	})
	content, err := store.JobContent(t.Context(), "1", "9")
	require.NoError(t, err)
	require.Equal(t, []string{"fr", "de"}, content.TargetLocales)
	require.Equal(t, []JobContentUnit{
		{ID: "1", Key: "title", SourceText: "Hello", Context: stringPtr("Header"), FileID: stringPtr("app.json"), Translations: translated("fr", "Bonjour", "11", true)},
		{ID: "2", Key: "body", SourceText: "body", Translations: translated("fr", "Corps", "20", false)},
	}, content.Units)
}

func TestLokaliseSaveJobTranslations(t *testing.T) {
	t.Parallel()
	const route = "PUT /projects/1/keys"
	writes := []JobTranslation{{StringID: "1", Locale: "fr", Text: "Bonjour"}, {StringID: "1", Locale: "de", Text: "Hallo"}, {StringID: "2", Locale: "fr", Text: "Corps"}, {StringID: "x", Locale: "fr", Text: "?"}}
	for name, answer := range map[string]string{
		"list":   `{"keys":[{"key_id":1}],"errors":[{"message":"Locked","code":400,"key":{"key_id":2}}]}`,
		"object": `{"keys":[{"key_id":1}],"errors":{"1":{"message":"Locked","key_id":2}}}`,
	} {
		store, sent := jobContentTestStore(t, "lokalise", stringsRoutes{route: answer})
		failures, err := SaveJobTranslations(t.Context(), store, "1", "9", writes)
		require.NoError(t, err, name)
		require.Equal(t, []JobTranslationFailure{
			{StringID: "x", Locale: "fr", Message: "Lokalise key identifier is invalid."},
			{StringID: "2", Locale: "fr", Message: "Locked"},
		}, failures, name)
		requireWrites(t, *sent, recordedRequest{route, `{"keys":[
			{"key_id":1,"translations":[
				{"language_iso":"fr","translation":"Bonjour","is_unverified":false,"is_reviewed":true},
				{"language_iso":"de","translation":"Hallo","is_unverified":false,"is_reviewed":true}]},
			{"key_id":2,"translations":[{"language_iso":"fr","translation":"Corps","is_unverified":false,"is_reviewed":true}]}]}`})
	}
	store, _ := jobContentTestStore(t, "lokalise", stringsRoutes{route: http.StatusForbidden})
	_, err := SaveJobTranslations(t.Context(), store, "1", "9", writes)
	require.True(t, providerStatus(err, http.StatusForbidden))
}

func TestLokaliseSaveJobPluralForms(t *testing.T) {
	t.Parallel()
	store, sent := jobContentTestStore(t, "lokalise", stringsRoutes{
		"GET /projects/1/keys": `{"keys":[{"key_id":1,"is_plural":true},{"key_id":2,"is_plural":false}]}`,
		"PUT /projects/1/keys": `{"keys":[{"key_id":1},{"key_id":2}],"errors":[]}`,
	})
	failures, err := SaveJobTranslations(t.Context(), store, "1", "9", []JobTranslation{
		{StringID: "1", Locale: "fr", Text: `{"one":"jour","other":"jours"}`},
		{StringID: "2", Locale: "fr", Text: `{"other":"jours"}`},
	})
	require.NoError(t, err)
	require.Empty(t, failures)
	requireWrites(t, *sent, recordedRequest{"PUT /projects/1/keys", `{"keys":[
		{"key_id":1,"translations":[{"language_iso":"fr","translation":{"one":"jour","other":"jours"},"is_unverified":false,"is_reviewed":true}]},
		{"key_id":2,"translations":[{"language_iso":"fr","translation":"{\"other\":\"jours\"}","is_unverified":false,"is_reviewed":true}]}]}`})
}

func TestSmartlingJobContent(t *testing.T) {
	t.Parallel()
	const (
		projectPath  = "GET " + smartlingStringsAPI + "/projects/p1"
		translations = projectPath + "/translations?fileUri=app.json&limit=500&offset=0&retrievalType="
	)
	store, _ := jobContentTestStore(t, "smartling", stringsRoutes{
		"GET " + smartlingJobsAPI + "/projects/p1/jobs/j1":       `{"response":{"code":"SUCCESS","data":{"translationJobUid":"j1","jobName":"Job","targetLocaleIds":["fr-FR"]}}}`,
		"GET " + "/projects-api/v2/projects/p1":                  `{"response":{"code":"SUCCESS","data":{"projectId":"p1","sourceLocaleId":"en-US"}}}`,
		"GET " + smartlingJobsAPI + "/projects/p1/jobs/j1/files": `{"response":{"code":"SUCCESS","data":{"items":[{"uri":"app.json","fileUri":"app.json"}],"totalCount":1}}}`,
		projectPath + "/source-strings":                          `{"response":{"code":"SUCCESS","data":{"items":[{"hashcode":"h1","stringText":"Hello","keys":[{"key":"title","fileUri":"app.json"}],"metadata":{"instruction":"Header"}},{"hashcode":"h2","stringText":"Body"}],"totalCount":2}}}`,
		translations + "pending&targetLocaleId=fr-FR":            `{"response":{"code":"SUCCESS","data":{"items":[{"hashcode":"h1","translations":[{"translation":"Bonjour"}]},{"hashcode":"h2","translations":[{"translation":"Corps"}]}],"totalCount":2}}}`,
		translations + "published&targetLocaleId=fr-FR":          `{"response":{"code":"SUCCESS","data":{"items":[{"hashcode":"h1","translations":[{"translation":"Bonjour"}]}],"totalCount":1}}}`,
	})
	content, err := store.JobContent(t.Context(), "p1", "j1")
	require.NoError(t, err)
	require.Equal(t, "en-US", *content.SourceLocale)
	require.Equal(t, []JobContentUnit{
		{ID: "h1", Key: "title", SourceText: "Hello", Context: stringPtr("Header"), FileID: stringPtr("app.json"), Translations: translated("fr-FR", "Bonjour", "h1", true)},
		{ID: "h2", Key: "h2", SourceText: "Body", FileID: stringPtr("app.json"), Translations: translated("fr-FR", "Corps", "h2", false)},
	}, content.Units)
}

func TestSmartlingSaveJobTranslationsKeepsWhatWasSaved(t *testing.T) {
	t.Parallel()
	store, _ := jobContentTestStore(t, "smartling", stringsRoutes{
		"GET " + smartlingFilesAPI + "/projects/p1/file/status": http.StatusNotFound,
	})
	failures, err := SaveJobTranslations(t.Context(), store, "p1", "j1", []JobTranslation{
		{StringID: "h1", Locale: "fr-FR", Text: "Bonjour"},
		{StringID: "h2", FileID: "app.json", Locale: "fr-FR", Text: "Corps"},
	})
	require.NoError(t, err)
	require.Len(t, failures, 2)
	require.Equal(t, "The translation names no Smartling file", failures[0].Message)

	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	_, err = SaveJobTranslations(ctx, store, "p1", "j1", []JobTranslation{{StringID: "h2", FileID: "app.json", Locale: "fr-FR", Text: "Corps"}})
	require.Error(t, err)
}
