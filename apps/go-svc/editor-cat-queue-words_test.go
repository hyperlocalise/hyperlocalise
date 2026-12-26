package main

import (
	"encoding/json"
	"maps"
	"net/http"
	"net/url"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func editorCatQueuePagination(t *testing.T, api *editorCatAPI, scope *testenv.Scope, params url.Values) editorCatPagination {
	t.Helper()
	query := url.Values{"targetLocale": {"fr-FR"}}
	maps.Copy(query, params)
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?"+query.Encode()), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.NotNil(t, body.ContentEditorQueue.Pagination)
	return *body.ContentEditorQueue.Pagination
}

// The stored counts are not the real ones, so a test can tell them from words counted on request.
func storeEditorCatWordCount(t *testing.T, scope *testenv.Scope, keyID string, words int) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set source_word_count=$2 where id=$1`, keyID, words)
	require.NoError(t, err)
}

func TestEditorCatQueueCountsTheWordsOfAFilteredList(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	cart := mustEditorCatSourceFile(t, scope, "cart.json")
	home := mustEditorCatSourceFile(t, scope, "home.json")
	pay := mustEditorCatKey(t, scope, cart, "cart.pay", "Pay for your order now")
	storeEditorCatWordCount(t, scope, pay, 50)
	mustEditorCatKey(t, scope, cart, "cart.empty", "Your order is empty")
	done := mustEditorCatKey(t, scope, cart, "cart.done", "Thank you")
	mustEditorCatTranslation(t, scope, done, "fr-FR", "Merci", "approved")
	mustEditorCatKey(t, scope, home, "home.title", "Track your order")

	for _, tc := range []struct {
		name   string
		params url.Values
		rows   int
		words  int
	}{
		{"a search adds stored and new counts", url.Values{"sourcePath": {"cart.json"}, "search": {"order"}}, 2, 54},
		{"a filter", url.Values{"sourcePath": {"cart.json"}, "queueFilter": {"reviewed"}}, 1, 2},
		{"an advanced filter", url.Values{"sourcePath": {"cart.json"}, "queueAdvanced": {`{"translationStatus":"translated"}`}}, 1, 2},
		{"every file", url.Values{"sourcePath": {"*"}, "search": {"order"}}, 3, 57},
		{"strings on other pages", url.Values{"sourcePath": {"*"}, "search": {"order"}, "limit": {"1"}}, 3, 57},
		{"a page past the end", url.Values{"sourcePath": {"*"}, "search": {"order"}, "offset": {"9"}}, 3, 57},
		{"another sort", url.Values{"sourcePath": {"*"}, "search": {"order"}, "queueSort": {"updated_desc"}}, 3, 57},
		{"no match", url.Values{"sourcePath": {"cart.json"}, "search": {"refund"}}, 0, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			pagination := editorCatQueuePagination(t, api, scope, tc.params)
			require.Equal(t, tc.rows, pagination.TotalCount)
			require.NotNil(t, pagination.WordCount)
			require.Equal(t, tc.words, *pagination.WordCount)
		})
	}

	for _, sort := range []string{"file_order", "key_asc"} {
		require.Nil(t, editorCatQueuePagination(t, api, scope, url.Values{"sourcePath": {"cart.json"}, "queueSort": {sort}}).WordCount,
			"a list that nothing narrows has no count of its own")
	}
}

// A grouped list has one row for identical strings, so their words count once, as its rows do.
func TestEditorCatQueueCountsTheWordsOfIdenticalStringsOnce(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "cart.json")
	mustEditorCatKey(t, scope, file, "cart.save", "Save your order")
	stored := mustEditorCatKey(t, scope, file, "cart.save_again", "Save your order")
	mustEditorCatKey(t, scope, file, "cart.track", "Track order")
	mustEditorCatKey(t, scope, file, "cart.track_again", "Track order")

	search := url.Values{"sourcePath": {"cart.json"}, "search": {"order"}}
	pagination := editorCatQueuePagination(t, api, scope, search)
	require.Equal(t, 4, pagination.TotalCount)
	require.Equal(t, 10, *pagination.WordCount)

	search.Set("grouped", "true")
	pagination = editorCatQueuePagination(t, api, scope, search)
	require.Equal(t, 2, pagination.TotalCount)
	require.Equal(t, 5, *pagination.WordCount)

	// One copy with a stored count is enough for its group.
	storeEditorCatWordCount(t, scope, stored, 30)
	require.Equal(t, 32, *editorCatQueuePagination(t, api, scope, search).WordCount)
}
