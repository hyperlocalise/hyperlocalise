package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
)

func editorCatQueuePage(t *testing.T, api *editorCatAPI, scope *testenv.Scope, query string) editorCatQueueFile {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?targetLocale=fr&"+query), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.NotNil(t, body.ContentEditorQueue.Pagination)
	return body.ContentEditorQueue
}

func TestEditorCatPageAfterAStringMatchesTheWholeList(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	for i, path := range []string{"b.json", "a.json", "c.json", "hidden.json"} {
		fileID := mustEditorCatSourceFile(t, scope, path)
		for n := range 9 {
			// Keys and positions run in different orders, and some strings have no position.
			id := mustEditorCatKey(t, scope, fileID, fmt.Sprintf("key.%d", (n*5+i)%9), fmt.Sprintf("Text %d", n%4))
			if n%3 != 0 {
				_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set position = $2 where id = $1`, id, n/2)
				require.NoError(t, err)
			}
			switch {
			case n%4 == 1:
				mustEditorCatTranslation(t, scope, id, "fr", "Texte", "approved")
			case n == 4:
				mustEditorCatComment(t, scope, id, "fr", "comment", "unresolved", "Same as the prix page")
			case n == 8:
				_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden = true where id = $1`, id)
				require.NoError(t, err)
			case n == 6:
				_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set hidden_by_sync_at = now() where id = $1`, id)
				require.NoError(t, err)
			}
		}
		if path == "hidden.json" {
			_, err := scope.Pool.Exec(t.Context(), `update repository_source_files set is_hidden = true where id = $1`, fileID)
			require.NoError(t, err)
		}
	}
	matchAny := editorCatFilterQuery("*", "untranslated", map[string]any{"match": "any", "comments": "with"})
	matchAny.Del("sourcePath")
	matchAny.Del("targetLocale")
	repeated := url.Values{"queueAdvanced": {`{"repetitions":"repeated"}`}}

	for _, files := range []string{"sourcePath=a.json", "sourcePath=*", "sourcePath=*&sourcePaths=" + url.QueryEscape("b.json"), "sourcePath=hidden.json"} {
		for _, filter := range []string{"", "&search=Text", "&search=key.1", "&queueFilter=untranslated", "&queueFilter=hidden", "&queueFilter=with_comments", "&" + matchAny.Encode(), "&" + repeated.Encode()} {
			query := files + filter
			all := editorCatQueuePage(t, api, scope, query+"&limit=100").Segments
			for offset := 1; offset <= len(all); offset++ {
				page := editorCatQueuePage(t, api, scope, fmt.Sprintf("%s&limit=3&offset=%d&afterId=%s", query, offset, all[offset-1].ExternalStringID))
				want := all[offset:min(offset+3, len(all))]
				require.Equal(t, want, page.Segments, "%s offset %d", query, offset)
				hasMore := offset+3 < len(all)
				total := offset + len(want)
				if hasMore {
					total++
				}
				require.Equal(t, editorCatPagination{
					Offset: offset, Limit: 3, ReturnedCount: len(want), TotalCount: total, HasMore: hasMore, IsTotalPartial: true,
				}, *page.Pagination, "%s offset %d", query, offset)
			}
		}
	}
}

// A string that no longer matches still marks the place, so no string after it is skipped.
func TestEditorCatPageAfterAStringThatLeftTheList(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	ids := make([]string, 6)
	for i := range ids {
		ids[i] = mustEditorCatKey(t, scope, fileID, fmt.Sprintf("key.%d", i), "Text")
	}
	mustEditorCatTranslation(t, scope, ids[1], "fr", "Texte", "approved")

	page := editorCatQueuePage(t, api, scope, "sourcePath=*&queueFilter=untranslated&limit=2&offset=2&afterId="+ids[1])
	require.True(t, page.Pagination.IsTotalPartial)
	require.Len(t, page.Segments, 2)
	require.Equal(t, ids[2], page.Segments[0].ExternalStringID)
}

func TestEditorCatPageIsReadByOffsetWithoutItsPlace(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	otherFileID := mustEditorCatSourceFile(t, scope, "b.json")
	ids := make([]string, 6)
	for i := range ids {
		ids[i] = mustEditorCatKey(t, scope, fileID, fmt.Sprintf("key.%d", i), "Text")
	}
	elsewhere := mustEditorCatKey(t, scope, otherFileID, "key", "Text")

	for name, query := range map[string]string{
		"string is gone":       "&afterId=11111111-1111-4111-8111-111111111111",
		"string of other file": "&afterId=" + elsewhere,
		"not a string's ID":    "&afterId=file:a.json",
		"another order":        "&queueSort=key_asc&afterId=" + ids[0],
	} {
		t.Run(name, func(t *testing.T) {
			page := editorCatQueuePage(t, api, scope, "sourcePath=a.json&limit=2&offset=2"+query)
			require.False(t, page.Pagination.IsTotalPartial)
			require.Equal(t, len(ids), page.Pagination.TotalCount)
			require.Equal(t, ids[2], page.Segments[0].ExternalStringID)
		})
	}
	grouped := editorCatQueuePage(t, api, scope, "sourcePath=a.json&grouped=true&limit=2&offset=1&afterId="+ids[0])
	require.Equal(t, 1, grouped.Pagination.TotalCount)
}

func TestEditorCatPageAfterAStringFindsMatchesFarAway(t *testing.T) {
	const stringCount = 12_000
	api, scope := editorCatTestAPI(t, "translator")
	seedLargeProjectFiles(t, scope, stringCount, stringCount)
	_, err := scope.Pool.Exec(t.Context(), `
		update project_translation_keys set tags = '{rare}', source_text = 'Zebra crossing'
		where project_id = $1 and position in (0, 1, 3000, 3001, 3002, 11500, 11501)`, scope.ProjectID)
	require.NoError(t, err)

	for _, filter := range []string{"queueAdvanced=" + url.QueryEscape(`{"includeLabelIds":["rare"]}`), "search=zebra"} {
		query := "sourcePath=*&limit=100&" + filter
		all := editorCatQueuePage(t, api, scope, query).Segments
		require.Len(t, all, 7)
		for _, tc := range []struct {
			name          string
			offset, limit int
			byOffset      bool
		}{
			{"in the longer read ahead", 2, 2, false},
			{"up to the end", 4, 5, false},
			{"past both", 2, 4, true},
		} {
			t.Run(filter+" "+tc.name, func(t *testing.T) {
				page := editorCatQueuePage(t, api, scope, fmt.Sprintf("sourcePath=*&%s&limit=%d&offset=%d&afterId=%s", filter, tc.limit, tc.offset, all[tc.offset-1].ExternalStringID))
				require.Equal(t, all[tc.offset:min(tc.offset+tc.limit, len(all))], page.Segments)
				require.Equal(t, tc.byOffset, !page.Pagination.IsTotalPartial)
				require.Equal(t, tc.offset+tc.limit < len(all), page.Pagination.HasMore)
			})
		}
	}
}

// A common word matches more strings than the search looks up first, and is then only looked for in
// the strings that follow the page.
func TestEditorCatPageAfterAStringOfACommonSearch(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	seedLargeProject(t, scope, 2*editorCatSearchProbeLimit)
	for _, search := range []string{"search=settings", "search=settings&queueAdvanced=" + url.QueryEscape(`{"wholeWord":true}`), "search=settings&queueAdvanced=" + url.QueryEscape(`{"regex":true}`)} {
		query := "sourcePath=*&limit=20&" + search
		want := editorCatQueuePage(t, api, scope, query+"&offset=20")
		first := editorCatQueuePage(t, api, scope, query)
		page := editorCatQueuePage(t, api, scope, query+"&offset=20&afterId="+first.Segments[19].ExternalStringID)
		require.True(t, page.Pagination.IsTotalPartial)
		require.Equal(t, want.Segments, page.Segments)
	}
}
