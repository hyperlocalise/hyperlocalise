package main

import (
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestDictionaryWordMutations(t *testing.T) {
	t.Run("creates and bumps version", func(t *testing.T) {
		api, scope := dictionaryTestAPI(t, "admin")
		id := scope.MustDictionary(t, "", "Brand names")
		rec := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words"), `{"locale":"en_us","word":"AuthKit"}`)
		require.Equal(t, 201, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "AuthKit")
	})
	t.Run("creates and imports phrases", func(t *testing.T) {
		api, scope := dictionaryTestAPI(t, "admin")
		id := scope.MustDictionary(t, "", "Brand names")
		rec := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words"), `{"locale":"en-US","word":" Hyper  Localise "}`)
		require.Equal(t, 201, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"word":"Hyper Localise"`)
		rec = dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words/import"), `{"locale":"en-US","content":"hyper localise\nNode.js\nAT&T"}`)
		require.Equal(t, 200, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"import":{"imported":2,"skipped":1,"duplicates":1,"invalid":0,"skippedLines":[{"line":1,"word":"hyper localise","reason":"already_in_dictionary"}]}}`, rec.Body.String())
		rec = dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words"), `{"locale":"en-US","word":"`+strings.Repeat("a ", 32)+`ab"}`)
		require.Equal(t, 400, rec.Code, rec.Body.String())
	})
	t.Run("duplicate", func(t *testing.T) {
		api, scope := dictionaryTestAPI(t, "admin")
		id := scope.MustDictionary(t, "", "Brand names")
		scope.MustDictionaryWord(t, id, "en-US", "AuthKit")
		rec := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words"), `{"locale":"en_us","word":"AuthKit"}`)
		require.Equal(t, 409, rec.Code, rec.Body.String())
	})
}

func TestDictionaryImportOnlyNovelWordsWithinCapacity(t *testing.T) {
	t.Run("novel", func(t *testing.T) {
		api, scope := dictionaryTestAPI(t, "admin")
		id := scope.MustDictionary(t, "", "Brand names")
		scope.MustDictionaryWord(t, id, "en-US", "AuthKit")
		rec := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words/import"), `{"locale":"en-US","content":"# comment\nAuthKit\nauthkit\nHyperlocalise\ninvalid!word"}`)
		require.Equal(t, 200, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"import":{"imported":1,"skipped":1,"duplicates":2,"invalid":1,"skippedLines":[{"line":2,"word":"AuthKit","reason":"already_in_dictionary"},{"line":3,"word":"authkit","reason":"duplicate_in_file"},{"line":5,"word":"invalid!word","reason":"invalid_characters"}]}}`, rec.Body.String())
	})
	t.Run("duplicate only", func(t *testing.T) {
		api, scope := dictionaryTestAPI(t, "admin")
		id := scope.MustDictionary(t, "", "Brand names")
		scope.MustDictionaryWord(t, id, "en-US", "AuthKit")
		scope.MustDictionaryWord(t, id, "en-US", "Hyperlocalise")
		rec := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words/import"), `{"locale":"en-US","content":"# comment\nAuthKit\nauthkit\nHyperlocalise\ninvalid!word"}`)
		require.Equal(t, 200, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"import":{"imported":0,"skipped":2,"duplicates":3,"invalid":1,"skippedLines":[{"line":2,"word":"AuthKit","reason":"already_in_dictionary"},{"line":3,"word":"authkit","reason":"duplicate_in_file"},{"line":4,"word":"Hyperlocalise","reason":"already_in_dictionary"},{"line":5,"word":"invalid!word","reason":"invalid_characters"}]}}`, rec.Body.String())
	})
}

func TestDictionaryWordDelete(t *testing.T) {
	t.Run("exists", func(t *testing.T) {
		api, scope := dictionaryTestAPI(t, "admin")
		id := scope.MustDictionary(t, "", "Brand names")
		wordID := scope.MustDictionaryWord(t, id, "en-US", "AuthKit")
		rec := dictionaryRequest(api, scope, "DELETE", scope.OrgPath("/dictionaries/"+id+"/words/"+wordID), "")
		require.Equal(t, 204, rec.Code)
		require.Empty(t, rec.Body.String())
	})
	t.Run("absent", func(t *testing.T) {
		api, scope := dictionaryTestAPI(t, "admin")
		id := scope.MustDictionary(t, "", "Brand names")
		rec := dictionaryRequest(api, scope, "DELETE", scope.OrgPath("/dictionaries/"+id+"/words/"+uuid.NewString()), "")
		require.Equal(t, 404, rec.Code)
	})
}

func TestDictionaryWordListAndExport(t *testing.T) {
	t.Run("filtered words", func(t *testing.T) {
		api, scope := dictionaryTestAPI(t, "member")
		id := scope.MustDictionary(t, "", "Brand names")
		for i := 0; i < 21; i++ {
			scope.MustDictionaryWord(t, id, "en-US", "Word"+uuid.NewString()[:8])
		}
		rec := dictionaryRequest(api, scope, "GET", scope.OrgPath("/dictionaries/"+id+"/words?locale=en_us&limit=10&offset=20"), "")
		require.Equal(t, 200, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"total":21`)
	})
	t.Run("empty export", func(t *testing.T) {
		api, scope := dictionaryTestAPI(t, "member")
		id := scope.MustDictionary(t, "", "Brand names")
		rec := dictionaryRequest(api, scope, "GET", scope.OrgPath("/dictionaries/"+id+"/words/export?locale=en-US"), "")
		require.Equal(t, 200, rec.Code)
		require.Equal(t, "\n", rec.Body.String())
		require.Equal(t, `attachment; filename="en-US.txt"`, rec.Header().Get("Content-Disposition"))
	})
	t.Run("word export", func(t *testing.T) {
		api, scope := dictionaryTestAPI(t, "member")
		id := scope.MustDictionary(t, "", "Brand names")
		scope.MustDictionaryWord(t, id, "en-US", "AuthKit")
		scope.MustDictionaryWord(t, id, "en-US", "Hyperlocalise")
		rec := dictionaryRequest(api, scope, "GET", scope.OrgPath("/dictionaries/"+id+"/words/export?locale=en-US"), "")
		require.Equal(t, 200, rec.Code)
		require.Equal(t, "AuthKit\nHyperlocalise\n", rec.Body.String())
		require.Equal(t, `attachment; filename="en-US.txt"`, rec.Header().Get("Content-Disposition"))
	})
}

func TestDictionaryWordValidation(t *testing.T) {
	for _, body := range []string{`{"locale":"en","word":"two/words"}`, `{"locale":"../../x","word":"safe"}`, `{"locale":"en","word":null}`, `{"locale":"en"}`} {
		t.Run(body, func(t *testing.T) {
			api, scope := dictionaryTestAPI(t, "admin")
			id := scope.MustDictionary(t, "", "Brand names")
			rec := dictionaryRequest(api, scope, "POST", scope.OrgPath("/dictionaries/"+id+"/words"), body)
			require.Equal(t, 400, rec.Code)
		})
	}
}

func TestArchivedDictionaryWordsAreReadOnly(t *testing.T) {
	api, scope := dictionaryTestAPI(t, "admin")
	publisher := &recordingActivityLogPublisher{}
	api.activityLog = publisher
	id := scope.MustDictionary(t, "", "Brand names")
	wordID := scope.MustDictionaryWord(t, id, "en-US", "AuthKit")
	path := scope.OrgPath("/dictionaries/" + id)
	archived := dictionaryRequest(api, scope, "PATCH", path, `{"status":"archived"}`)
	require.Equal(t, 200, archived.Code, archived.Body.String())
	before := len(publisher.recorded())

	for _, tc := range []struct{ method, path, body string }{
		{"POST", "/words", `{"locale":"en-US","word":"Iris"}`},
		{"PATCH", "/words/" + wordID, `{"matchCase":true}`},
		{"DELETE", "/words/" + wordID, ""},
		{"POST", "/words/import", `{"locale":"en-US","content":"Iris"}`},
		{"POST", "/words/bulk", `{"action":"delete","wordIds":["` + wordID + `"]}`},
		{"POST", "/words/bulk", `{"action":"move","locale":"fr-FR","wordIds":["` + wordID + `"]}`},
	} {
		rec := dictionaryRequest(api, scope, tc.method, path+tc.path, tc.body)
		require.Equal(t, 409, rec.Code, "%s %s: %s", tc.method, tc.path, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"error":"dictionary_archived"`)
	}
	require.Len(t, publisher.recorded(), before)

	restored := dictionaryRequest(api, scope, "PATCH", path, `{"status":"active"}`)
	require.Equal(t, 200, restored.Code, restored.Body.String())
	require.Equal(t, 201, dictionaryRequest(api, scope, "POST", path+"/words", `{"locale":"en-US","word":"Iris"}`).Code)
}

func TestDictionaryWordRefusalsSayWhy(t *testing.T) {
	api, scope := dictionaryTestAPI(t, "admin")
	id := scope.MustDictionary(t, "", "Brand names")
	path := scope.OrgPath("/dictionaries/" + id + "/words")

	long := dictionaryRequest(api, scope, "POST", path, `{"locale":"en-US","word":"`+strings.Repeat("a", 65)+`"}`)
	require.Equal(t, 400, long.Code)
	require.Contains(t, long.Body.String(), "up to 64 characters")
	symbol := dictionaryRequest(api, scope, "POST", path, `{"locale":"en-US","word":"C++"}`)
	require.Equal(t, 400, symbol.Code)
	require.Contains(t, symbol.Body.String(), "can only have letters")

	_, err := scope.Pool.Exec(t.Context(), `insert into spellcheck_word_library_words (library_id,locale,word,word_normalized) select $1,'en-US','word'||n,'word'||n from generate_series(1,$2::int) n`, id, dictionaryMaxWords)
	require.NoError(t, err)
	full := dictionaryRequest(api, scope, "POST", path, `{"locale":"en-US","word":"Iris"}`)
	require.Equal(t, 400, full.Code)
	require.Contains(t, full.Body.String(), `"error":"dictionary_full"`)
}
