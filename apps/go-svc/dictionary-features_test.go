package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func decodeDictionaryBody(t *testing.T, body string, target any) {
	t.Helper()
	require.NoError(t, json.Unmarshal([]byte(body), target), body)
}

func TestDictionaryListIncludesLocalesAndProjects(t *testing.T) {
	api, scope := dictionaryTestAPI(t, "member")
	scope.MustTeam(t, "default", "Default", "member")
	id := scope.MustDictionary(t, "", "Brand names")
	empty := scope.MustDictionary(t, "", "Empty")
	scope.MustDictionaryWord(t, id, "fr-FR", "Courriel")
	scope.MustDictionaryWord(t, id, "en-US", "AuthKit")
	scope.MustDictionaryWord(t, id, "en-US", "Iris")
	projectID := scope.MustProject(t, scope.ProjectID, "Web app")
	scope.MustAttachDictionary(t, projectID, id, 0)

	rec := dictionaryRequest(api, scope, "GET", scope.OrgPath("/dictionaries"), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	var body struct {
		Dictionaries []struct {
			ID        string                  `json:"id"`
			WordCount int                     `json:"wordCount"`
			Locales   []string                `json:"locales"`
			Projects  []dictionaryListProject `json:"projects"`
		} `json:"dictionaries"`
	}
	decodeDictionaryBody(t, rec.Body.String(), &body)
	byID := map[string]int{}
	for i, d := range body.Dictionaries {
		byID[d.ID] = i
	}
	got := body.Dictionaries[byID[id]]
	require.Equal(t, 3, got.WordCount)
	require.Equal(t, []string{"en-US", "fr-FR"}, got.Locales)
	require.Equal(t, []dictionaryListProject{{ProjectID: projectID, ProjectName: "Web app"}}, got.Projects)
	none := body.Dictionaries[byID[empty]]
	require.NotNil(t, none.Locales)
	require.Empty(t, none.Locales)
	require.NotNil(t, none.Projects)
	require.Empty(t, none.Projects)
}

func TestDictionaryListHidesProjectsOutsideTheActorsTeams(t *testing.T) {
	api, scope := dictionaryTestAPI(t, "member")
	id := scope.MustDictionary(t, "", "Brand names")
	projectID := scope.MustProject(t, scope.ProjectID, "Private")
	scope.MustAttachDictionary(t, projectID, id, 0)

	rec := dictionaryRequest(api, scope, "GET", scope.OrgPath("/dictionaries"), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.NotContains(t, rec.Body.String(), "Private")
	require.Contains(t, rec.Body.String(), `"projects":[]`)
}

func TestDictionaryGetIncludesLocaleCounts(t *testing.T) {
	api, scope := dictionaryTestAPI(t, "member")
	id := scope.MustDictionary(t, "", "Brand names")
	scope.MustDictionaryWord(t, id, "de-DE", "Eins")
	scope.MustDictionaryWord(t, id, "fr-FR", "Courriel")
	scope.MustDictionaryWord(t, id, "en-US", "AuthKit")
	scope.MustDictionaryWord(t, id, "en-US", "Iris")

	rec := dictionaryRequest(api, scope, "GET", scope.OrgPath("/dictionaries/"+id), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	var body struct {
		Dictionary struct {
			WordCount    int                     `json:"wordCount"`
			LocaleCounts []dictionaryLocaleCount `json:"localeCounts"`
		} `json:"dictionary"`
	}
	decodeDictionaryBody(t, rec.Body.String(), &body)
	require.Equal(t, 4, body.Dictionary.WordCount)
	require.Equal(t, []dictionaryLocaleCount{{"en-US", 2}, {"de-DE", 1}, {"fr-FR", 1}}, body.Dictionary.LocaleCounts)

	emptyID := scope.MustDictionary(t, "", "Empty")
	empty := dictionaryRequest(api, scope, "GET", scope.OrgPath("/dictionaries/"+emptyID), "")
	require.Contains(t, empty.Body.String(), `"localeCounts":[]`)
}

type dictionaryWordsBody struct {
	Words []dictionaryWordRecord `json:"words"`
	Total int                    `json:"total"`
}

func dictionaryWordNames(words []dictionaryWordRecord) []string {
	names := make([]string, len(words))
	for i, word := range words {
		names[i] = word.Word
	}
	return names
}

func TestDictionaryWordSearchSortAndAuthor(t *testing.T) {
	api, scope := dictionaryTestAPI(t, "member")
	_, err := scope.Pool.Exec(t.Context(), `update users set first_name='Ada', last_name='Lovelace' where id=$1`, scope.UserID)
	require.NoError(t, err)
	id := scope.MustDictionary(t, "", "Brand names")
	for i, word := range []string{"Harmonia", "Hyperlocalise", "Iris", "AuthKit"} {
		wordID := scope.MustDictionaryWord(t, id, "en-US", word)
		_, err := scope.Pool.Exec(t.Context(), `update spellcheck_word_library_words set created_at=now() - make_interval(mins => $2) where id=$1`, wordID, 10-i)
		require.NoError(t, err)
	}
	_, err = scope.Pool.Exec(t.Context(), `update spellcheck_word_library_words set source='import', created_by_user_id=null where library_id=$1 and word='Iris'`, id)
	require.NoError(t, err)

	list := func(query string) dictionaryWordsBody {
		t.Helper()
		rec := dictionaryRequest(api, scope, "GET", scope.OrgPath("/dictionaries/"+id+"/words?locale=en-US"+query), "")
		require.Equal(t, 200, rec.Code, rec.Body.String())
		var body dictionaryWordsBody
		decodeDictionaryBody(t, rec.Body.String(), &body)
		return body
	}

	require.Equal(t, []string{"AuthKit", "Harmonia", "Hyperlocalise", "Iris"}, dictionaryWordNames(list("").Words))
	require.Equal(t, []string{"Iris", "Hyperlocalise", "Harmonia", "AuthKit"}, dictionaryWordNames(list("&sort=za").Words))
	require.Equal(t, []string{"AuthKit", "Iris", "Hyperlocalise", "Harmonia"}, dictionaryWordNames(list("&sort=newest").Words))
	require.Equal(t, []string{"Harmonia", "Hyperlocalise", "Iris", "AuthKit"}, dictionaryWordNames(list("&sort=oldest").Words))
	require.Equal(t, []string{"AuthKit", "Harmonia", "Hyperlocalise", "Iris"}, dictionaryWordNames(list("&sort=bogus").Words))

	searched := list("&q=%20H%20")
	require.Equal(t, []string{"AuthKit", "Harmonia", "Hyperlocalise"}, dictionaryWordNames(searched.Words))
	require.Equal(t, 3, searched.Total)
	require.Equal(t, 0, list("&q=zzz").Total)
	require.Equal(t, 0, list("&q="+strings.Repeat("x", 200)).Total)

	all := list("")
	require.Equal(t, "manual", all.Words[0].Source)
	require.Equal(t, &dictionaryWordAuthor{UserID: scope.UserID, Name: "Ada Lovelace"}, all.Words[0].CreatedBy)
	require.Equal(t, "import", all.Words[3].Source)
	require.Nil(t, all.Words[3].CreatedBy)
	rec := dictionaryRequest(api, scope, "GET", scope.OrgPath("/dictionaries/"+id+"/words?locale=en-US&q=iris"), "")
	require.Contains(t, rec.Body.String(), `"createdBy":null`)
}

func TestDictionaryWordCreateReturnsAuthorAndSource(t *testing.T) {
	api, scope := dictionaryTestAPI(t, "admin")
	id := scope.MustDictionary(t, "", "Brand names")
	rec := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words"), `{"locale":"en-US","word":"AuthKit"}`)
	require.Equal(t, 201, rec.Code, rec.Body.String())
	var body struct {
		Word dictionaryWordRecord `json:"word"`
	}
	decodeDictionaryBody(t, rec.Body.String(), &body)
	require.Equal(t, "AuthKit", body.Word.Word)
	require.Equal(t, "manual", body.Word.Source)
	require.NotNil(t, body.Word.CreatedBy)
	require.Equal(t, scope.UserID, body.Word.CreatedBy.UserID)
	// The test user has no name, only an email address.
	require.Contains(t, body.Word.CreatedBy.Name, "@example.com")
}

func TestDictionaryImportDryRunOriginAndEvents(t *testing.T) {
	t.Run("dry run writes nothing", func(t *testing.T) {
		api, scope := dictionaryTestAPI(t, "admin")
		publisher := &recordingActivityLogPublisher{}
		api.activityLog = publisher
		id := scope.MustDictionary(t, "", "Brand names")
		scope.MustDictionaryWord(t, id, "en-US", "AuthKit")
		long := strings.Repeat("a", 90)
		rec := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words/import"), `{"locale":"en-US","content":"Iris\nAuthKit\n\n`+long+`\nbrand_name#2","dryRun":true}`)
		require.Equal(t, 200, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"import":{"imported":1,"skipped":1,"duplicates":1,"invalid":2,"skippedLines":[{"line":2,"word":"AuthKit","reason":"already_in_dictionary"},{"line":4,"word":"`+strings.Repeat("a", 80)+`","reason":"too_long"},{"line":5,"word":"brand_name#2","reason":"invalid_characters"}]}}`, rec.Body.String())
		count, err := dictionaryCount(t.Context(), scope.Pool, id)
		require.NoError(t, err)
		require.Equal(t, 1, count)
		require.Empty(t, publisher.recorded())
	})
	t.Run("file import marks words imported", func(t *testing.T) {
		api, scope := dictionaryTestAPI(t, "admin")
		publisher := &recordingActivityLogPublisher{}
		api.activityLog = publisher
		id := scope.MustDictionary(t, "", "Brand names")
		rec := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words/import"), `{"locale":"en-US","content":"Iris\niris\nbad!word","fileName":"brand-terms.csv"}`)
		require.Equal(t, 200, rec.Code, rec.Body.String())
		var source string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select source from spellcheck_word_library_words where library_id=$1`, id).Scan(&source))
		require.Equal(t, "import", source)
		events := publisher.recorded()
		require.Len(t, events, 1)
		require.Equal(t, "dictionary_imported", events[0].EventType)
		require.Equal(t, 1, events[0].Payload["itemCount"])
		require.Equal(t, 2, events[0].Payload["skippedCount"])
		require.Equal(t, "file", events[0].Payload["origin"])
		require.Equal(t, "brand-terms.csv", events[0].Payload["fileName"])
	})
	t.Run("pasted words are manual and publish words added", func(t *testing.T) {
		api, scope := dictionaryTestAPI(t, "admin")
		publisher := &recordingActivityLogPublisher{}
		api.activityLog = publisher
		id := scope.MustDictionary(t, "", "Brand names")
		rec := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words/import"), `{"locale":"en-US","content":"Iris\nHarmonia","origin":"paste"}`)
		require.Equal(t, 200, rec.Code, rec.Body.String())
		var manual int
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from spellcheck_word_library_words where library_id=$1 and source='manual'`, id).Scan(&manual))
		require.Equal(t, 2, manual)
		events := publisher.recorded()
		require.Len(t, events, 1)
		require.Equal(t, "dictionary_words_added", events[0].EventType)
		require.Equal(t, 2, events[0].Payload["itemCount"])
		require.Equal(t, []string{"Iris", "Harmonia"}, events[0].Payload["words"])
	})
	t.Run("rejects an unknown origin or a long file name", func(t *testing.T) {
		api, scope := dictionaryTestAPI(t, "admin")
		id := scope.MustDictionary(t, "", "Brand names")
		for _, body := range []string{
			`{"locale":"en-US","content":"Iris","origin":"email"}`,
			`{"locale":"en-US","content":"Iris","fileName":"` + strings.Repeat("f", 256) + `"}`,
			`{"locale":"en-US","content":"Iris","dryRun":"yes"}`,
		} {
			rec := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words/import"), body)
			require.Equal(t, 400, rec.Code, body)
		}
	})
}

func TestDictionaryWordDeletePublishesWordsRemoved(t *testing.T) {
	api, scope := dictionaryTestAPI(t, "admin")
	publisher := &recordingActivityLogPublisher{}
	api.activityLog = publisher
	id := scope.MustDictionary(t, "", "Brand names")
	wordID := scope.MustDictionaryWord(t, id, "en-US", "AuthKit")
	rec := dictionaryRequest(api, scope, "DELETE", scope.OrgPath("/dictionaries/"+id+"/words/"+wordID), "")
	require.Equal(t, 204, rec.Code)
	events := publisher.recorded()
	require.Len(t, events, 1)
	require.Equal(t, "dictionary_words_removed", events[0].EventType)
	require.Equal(t, []string{"AuthKit"}, events[0].Payload["words"])
	require.Equal(t, "en-US", events[0].Payload["locale"])
}

func TestDictionaryBulkWords(t *testing.T) {
	t.Run("delete", func(t *testing.T) {
		api, scope := dictionaryTestAPI(t, "admin")
		publisher := &recordingActivityLogPublisher{}
		api.activityLog = publisher
		id := scope.MustDictionary(t, "", "Brand names")
		a := scope.MustDictionaryWord(t, id, "en-US", "AuthKit")
		b := scope.MustDictionaryWord(t, id, "fr-FR", "Courriel")
		keep := scope.MustDictionaryWord(t, id, "en-US", "Iris")
		other := scope.MustDictionary(t, "", "Other")
		foreign := scope.MustDictionaryWord(t, other, "en-US", "Foreign")
		rec := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words/bulk"), `{"action":"delete","wordIds":["`+a+`","`+b+`","`+a+`","`+foreign+`"]}`)
		require.Equal(t, 200, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"deleted":2}`, rec.Body.String())
		var remaining []string
		rows, err := scope.Pool.Query(t.Context(), `select id::text from spellcheck_word_library_words where library_id=any($1::uuid[]) order by word`, []string{id, other})
		require.NoError(t, err)
		for rows.Next() {
			var wordID string
			require.NoError(t, rows.Scan(&wordID))
			remaining = append(remaining, wordID)
		}
		rows.Close()
		require.Equal(t, []string{foreign, keep}, remaining)
		events := publisher.recorded()
		require.Len(t, events, 2)
		require.Equal(t, "dictionary_words_removed", events[0].EventType)
		require.Equal(t, "en-US", events[0].Payload["locale"])
		require.Equal(t, "fr-FR", events[1].Payload["locale"])
	})
	t.Run("move skips words the locale already has", func(t *testing.T) {
		api, scope := dictionaryTestAPI(t, "admin")
		publisher := &recordingActivityLogPublisher{}
		api.activityLog = publisher
		id := scope.MustDictionary(t, "", "Brand names")
		scope.MustDictionaryWord(t, id, "en-GB", "Iris")
		a := scope.MustDictionaryWord(t, id, "en-US", "AuthKit")
		b := scope.MustDictionaryWord(t, id, "en-US", "Iris")
		c := scope.MustDictionaryWord(t, id, "fr-FR", "authkit")
		d := scope.MustDictionaryWord(t, id, "en-GB", "Harmonia")
		rec := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words/bulk"), `{"action":"move","locale":"en_gb","wordIds":["`+a+`","`+b+`","`+c+`","`+d+`"]}`)
		require.Equal(t, 200, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"moved":1,"skipped":3}`, rec.Body.String())
		var locale string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select locale from spellcheck_word_library_words where id=$1`, a).Scan(&locale))
		require.Equal(t, "en-GB", locale)
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select locale from spellcheck_word_library_words where id=$1`, b).Scan(&locale))
		require.Equal(t, "en-US", locale)
		events := publisher.recorded()
		require.Len(t, events, 1)
		require.Equal(t, "dictionary_words_moved", events[0].EventType)
		require.Equal(t, []string{"en-US"}, events[0].Payload["fromLocales"])
		require.Equal(t, "en-GB", events[0].Payload["locale"])
		require.Equal(t, 1, events[0].Payload["itemCount"])
	})
	t.Run("validation", func(t *testing.T) {
		api, scope := dictionaryTestAPI(t, "admin")
		id := scope.MustDictionary(t, "", "Brand names")
		word := scope.MustDictionaryWord(t, id, "en-US", "AuthKit")
		many := make([]string, dictionaryMaxBulkWords+1)
		for i := range many {
			many[i] = `"` + word + `"`
		}
		for _, body := range []string{
			`{"action":"delete","wordIds":[]}`,
			`{"action":"delete","wordIds":["not-a-uuid"]}`,
			`{"action":"archive","wordIds":["` + word + `"]}`,
			`{"action":"move","wordIds":["` + word + `"]}`,
			`{"action":"delete","wordIds":[` + strings.Join(many, ",") + `]}`,
		} {
			rec := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words/bulk"), body)
			require.Equal(t, 400, rec.Code, body)
		}
	})
	t.Run("members cannot bulk edit", func(t *testing.T) {
		api, scope := dictionaryTestAPI(t, "member")
		id := scope.MustDictionary(t, "", "Brand names")
		word := scope.MustDictionaryWord(t, id, "en-US", "AuthKit")
		rec := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words/bulk"), `{"action":"delete","wordIds":["`+word+`"]}`)
		require.Equal(t, 403, rec.Code)
	})
}

func TestDictionaryExportAllLocalesAsCSV(t *testing.T) {
	api, scope := dictionaryTestAPI(t, "member")
	id := scope.MustDictionary(t, "", "Brand Names: v2!")
	scope.MustDictionaryWord(t, id, "fr-FR", "Courriel")
	scope.MustDictionaryWord(t, id, "en-US", "Iris")
	scope.MustDictionaryWord(t, id, "en-US", "AuthKit")
	rec := dictionaryRequest(api, scope, "GET", scope.OrgPath("/dictionaries/"+id+"/words/export"), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Equal(t, "locale,word\nen-US,AuthKit\nen-US,Iris\nfr-FR,Courriel\n", rec.Body.String())
	require.Equal(t, "text/csv; charset=utf-8", rec.Header().Get("Content-Type"))
	require.Equal(t, `attachment; filename="brand-names-v2.csv"`, rec.Header().Get("Content-Disposition"))

	blank := dictionaryRequest(api, scope, "GET", scope.OrgPath("/dictionaries/"+id+"/words/export?locale="), "")
	require.Equal(t, 400, blank.Code)
	require.Equal(t, id, dictionaryFileName(dictionaryRecord{ID: id, Name: "日本語"}))
}

func TestDictionaryDuplicate(t *testing.T) {
	api, scope := dictionaryTestAPI(t, "admin")
	publisher := &recordingActivityLogPublisher{}
	api.activityLog = publisher
	id := scope.MustDictionary(t, "", "Brand names")
	_, err := scope.Pool.Exec(t.Context(), `update spellcheck_word_libraries set description='Product terms' where id=$1`, id)
	require.NoError(t, err)
	scope.MustDictionaryWord(t, id, "en-US", "AuthKit")
	scope.MustDictionaryWord(t, id, "fr-FR", "Courriel")
	projectID := scope.MustProject(t, scope.ProjectID, "Web app")
	scope.MustAttachDictionary(t, projectID, id, 0)

	rec := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/duplicate"), `{}`)
	require.Equal(t, 201, rec.Code, rec.Body.String())
	var body struct {
		Dictionary dictionaryRecord `json:"dictionary"`
	}
	decodeDictionaryBody(t, rec.Body.String(), &body)
	copied := body.Dictionary
	require.NotEqual(t, id, copied.ID)
	require.Equal(t, "Brand names (copy)", copied.Name)
	require.Equal(t, "Product terms", copied.Description)
	require.Equal(t, "draft", copied.Status)
	require.Equal(t, 2, copied.WordCount)
	var attached int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_spellcheck_word_libraries where library_id=$1`, copied.ID).Scan(&attached))
	require.Zero(t, attached)
	events := publisher.recorded()
	require.Len(t, events, 1)
	require.Equal(t, "dictionary_created", events[0].EventType)
	require.Equal(t, id, events[0].Payload["duplicatedFrom"])

	named := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/duplicate"), `{"name":"  Brand names 2  "}`)
	require.Equal(t, 201, named.Code, named.Body.String())
	require.Contains(t, named.Body.String(), `"name":"Brand names 2"`)
	for _, invalid := range []string{`{"name":""}`, `{"name":"` + strings.Repeat("n", 201) + `"}`, `{"name":null}`} {
		bad := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/duplicate"), invalid)
		require.Equal(t, 400, bad.Code, invalid)
	}
	require.Equal(t, strings.Repeat("n", 193)+" (copy)", duplicateDictionaryName(strings.Repeat("n", 200)))

	member, memberScope := dictionaryTestAPI(t, "member")
	memberDictionary := memberScope.MustDictionary(t, "", "Brand names")
	forbidden := dictionaryRequest(member, memberScope, "POST", memberScope.OrgPath("/dictionaries/"+memberDictionary+"/duplicate"), `{}`)
	require.Equal(t, 403, forbidden.Code)
}

func TestDictionaryPatchPublishesChanges(t *testing.T) {
	api, scope := dictionaryTestAPI(t, "admin")
	publisher := &recordingActivityLogPublisher{}
	api.activityLog = publisher
	id := scope.MustDictionary(t, "", "Brand names")

	same := dictionaryRequest(api, scope, "PATCH", scope.OrgPath("/dictionaries/"+id), `{"name":"Brand names","status":"active"}`)
	require.Equal(t, 200, same.Code, same.Body.String())
	require.Empty(t, publisher.recorded())

	rec := dictionaryRequest(api, scope, "PATCH", scope.OrgPath("/dictionaries/"+id), `{"name":"Product names","description":"Terms","status":"draft"}`)
	require.Equal(t, 200, rec.Code, rec.Body.String())
	events := publisher.recorded()
	require.Len(t, events, 2)
	require.Equal(t, "dictionary_updated", events[0].EventType)
	require.Equal(t, []string{"name", "description"}, events[0].Payload["fields"])
	require.Equal(t, "Product names", events[0].Payload["name"])
	require.Equal(t, "dictionary_status_changed", events[1].EventType)
	require.Equal(t, "active", events[1].Payload["from"])
	require.Equal(t, "draft", events[1].Payload["to"])
}

func TestActivityLogTargetFilter(t *testing.T) {
	api, scope := activityLogTestAPI(t, "admin")
	dictionaryID := "11111111-1111-4111-8111-111111111111"
	otherID := "22222222-2222-4222-8222-222222222222"
	mustActivityEvent(t, scope, "user", "dictionary_words_added", "dictionary", dictionaryID, []byte(`{"resourceId":"`+dictionaryID+`","locale":"en-US","words":["Iris"],"itemCount":1}`), testActivityTime, &scope.UserID)
	mustActivityEvent(t, scope, "user", "dictionary_project_attached", "project", scope.ProjectID, []byte(`{"projectId":"`+scope.ProjectID+`","resourceId":"`+dictionaryID+`"}`), testActivityTime.Add(1*time.Minute), &scope.UserID)
	mustActivityEvent(t, scope, "user", "dictionary_words_added", "dictionary", otherID, []byte(`{"resourceId":"`+otherID+`"}`), testActivityTime.Add(2*time.Minute), &scope.UserID)
	mustActivityEvent(t, scope, "user", "glossary_project_attached", "project", scope.ProjectID, []byte(`{"projectId":"`+scope.ProjectID+`","resourceId":"`+dictionaryID+`"}`), testActivityTime.Add(3*time.Minute), &scope.UserID)
	mustActivityEvent(t, scope, "user", "project_created", "project", scope.ProjectID, []byte(`{"name":"Acme"}`), testActivityTime.Add(4*time.Minute), &scope.UserID)

	path := scope.OrgPath("/activity-logs") + "?targetKind=dictionary&targetId=" + dictionaryID
	rec := activityLogRequest(api, scope, http.MethodGet, path+"&limit=1")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	var first activityLogListResult
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &first))
	require.Len(t, first.ActivityLogs, 1)
	require.Equal(t, "dictionary_project_attached", first.ActivityLogs[0].EventType)
	require.NotNil(t, first.NextCursor)

	next := activityLogRequest(api, scope, http.MethodGet, path+"&limit=1&cursor="+*first.NextCursor)
	require.Equal(t, 200, next.Code, next.Body.String())
	var second activityLogListResult
	require.NoError(t, json.Unmarshal(next.Body.Bytes(), &second))
	require.Len(t, second.ActivityLogs, 1)
	require.Equal(t, "dictionary_words_added", second.ActivityLogs[0].EventType)
	require.Equal(t, dictionaryID, second.ActivityLogs[0].Target.ID)

	unfiltered := activityLogRequest(api, scope, http.MethodGet, scope.OrgPath("/activity-logs")+"?limit=1&cursor="+*first.NextCursor)
	require.Equal(t, 400, unfiltered.Code, unfiltered.Body.String())

	for _, raw := range []string{"?targetKind=dictionary", "?targetId=" + dictionaryID, "?targetKind=bogus&targetId=x", "?targetKind=dictionary&targetId=" + strings.Repeat("x", 129)} {
		bad := activityLogRequest(api, scope, http.MethodGet, scope.OrgPath("/activity-logs")+raw)
		require.Equal(t, 400, bad.Code, raw)
	}
}

func TestActivityLogFingerprintIgnoresAbsentTarget(t *testing.T) {
	// Cursors issued before the target filter existed must keep working.
	without, err := activityLogFilterFingerprint(activityLogQuery{rangeKey: "all"})
	require.NoError(t, err)
	with, err := activityLogFilterFingerprint(activityLogQuery{rangeKey: "all", target: &activityLogTargetFilter{kind: "dictionary", id: "x"}})
	require.NoError(t, err)
	require.NotEqual(t, without, with)
	legacy := sha256.Sum256([]byte(`{"actor":null,"eventTypes":null,"projectId":null,"range":"all","sourcePath":null}`))
	require.Equal(t, hex.EncodeToString(legacy[:]), without)
}
