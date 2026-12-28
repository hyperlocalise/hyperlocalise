package main

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/require"
)

func TestEditorCatQueueSearchesByPattern(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	for key, text := range map[string]string{
		"colour":     "Pick a colour",
		"color":      "COLOR of the text",
		"order":      "Order 1234 shipped",
		"tagged":     "Read \x1eHLHTPH_AB12_3\x1fthis\x1eHLHTPH_AB12_4\x1f now",
		"percent":    "Save 25% today",
		"accent":     "Un cafe\u0301 noir",
		"nav.home.1": "Home",
	} {
		mustEditorCatKey(t, scope, fileID, key, text)
	}
	translated := mustEditorCatKey(t, scope, fileID, "translated", "Animal")
	mustEditorCatTranslation(t, scope, translated, "fr", "Un chat noir", "draft")
	mustEditorCatTranslation(t, scope, translated, "de", "Order 99", "draft")
	other := mustEditorCatSourceFile(t, scope, "b.json")
	mustEditorCatKey(t, scope, other, "elsewhere", "Pick a colour")

	for _, tc := range []struct {
		name, search string
		wholeWord    bool
		want         []string
	}{
		{name: "an optional letter, whatever the case", search: `colou?r`, want: []string{"colour", "color"}},
		{name: "case can matter", search: `(?-i)COLOR`, want: []string{"color"}},
		{name: "either of two", search: `shipped|today`, want: []string{"order", "percent"}},
		{name: "digits of the text, not of a tag", search: `\d`, want: []string{"order", "percent", "nav.home.1"}},
		{name: "text around a tag", search: `^Read .this. now$`, want: []string{"tagged"}},
		{name: "the start of a translation", search: `^Un\s`, want: []string{"accent", "translated"}},
		{name: "the end of a key", search: `^nav\..*\d$`, want: []string{"nav.home.1"}},
		{name: "never across key and text", search: `order.*order`, want: []string{}},
		{name: "a letter with an accent", search: `caf\p{L}\s`, want: []string{"accent"}},
		{name: "a word boundary", search: `\bcolo`, want: []string{"colour", "color"}},
		{name: "whole words", search: `colo.?`, wholeWord: true, want: []string{"color"}},
		{name: "whole words that match", search: `col.*?r`, wholeWord: true, want: []string{"colour", "color"}},
		{name: "matches of nothing", search: `z*`, want: []string{}},
		{name: "a match after an empty one", search: `[%\d]*`, want: []string{"order", "percent", "nav.home.1"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			query := editorCatFilterQuery("a.json", "", map[string]any{"regex": true, "wholeWord": tc.wholeWord})
			query.Set("search", tc.search)
			got, total := editorCatSearchQueue(t, api, scope, query.Encode())
			require.ElementsMatch(t, tc.want, got)
			require.Equal(t, len(tc.want), total)
		})
	}

	t.Run("in all files, beside a filter", func(t *testing.T) {
		query := editorCatFilterQuery("*", "untranslated", map[string]any{"regex": true})
		query.Set("search", `colou?r$|chat`)
		got, _ := editorCatSearchQueue(t, api, scope, query.Encode())
		require.ElementsMatch(t, []string{"colour", "color", "elsewhere"}, got)
	})
	t.Run("off, the same text is no pattern", func(t *testing.T) {
		got, _ := editorCatSearchQueue(t, api, scope, "sourcePath=a.json&targetLocale=fr&search=colou%3Fr")
		require.Empty(t, got)
	})
	t.Run("without a search it leaves nothing out", func(t *testing.T) {
		_, total := editorCatSearchQueue(t, api, scope, editorCatFilterQuery("a.json", "", map[string]any{"regex": true}).Encode())
		require.Equal(t, 8, total)
	})
}

func TestEditorCatRefusesAnInvalidSearchPattern(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	mustEditorCatSourceFile(t, scope, "a.json")
	// The last one is valid, but matching it could take minutes.
	for _, search := range []string{`(open`, `[a-`, `a**`, `(?=ahead)`, strings.Repeat("(a{1000}){1000}", 2), strings.Repeat(".{0,999}", 32)} {
		query := editorCatFilterQuery("a.json", "", map[string]any{"regex": true})
		query.Set("search", search)
		for _, path := range []string{"queue", "queue/next-untranslated"} {
			rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/"+path+"?"+query.Encode()), "")
			require.Equal(t, http.StatusBadRequest, rec.Code, search)
			require.Contains(t, rec.Body.String(), "invalid_find_pattern")
		}
	}
}

func TestEditorCatPatternSizeLimit(t *testing.T) {
	for _, find := range []string{`^.{0,1000}$`, `^.{1000,}$`, `(\p{L}+\s?){5,20}`} {
		_, err := compileEditorCatFindPattern(find, false)
		require.NoError(t, err, find)
	}
}

func TestEditorCatPatternSearchStopsWhenItTakesTooLong(t *testing.T) {
	_, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	pattern, err := compileEditorCatFindPattern("hello", false)
	require.NoError(t, err)
	query := editorCatQueueQuery{targetLocale: "fr", pattern: pattern}
	search := func(ctx context.Context, timeout time.Duration) ([]pgtype.UUID, error) {
		tx, err := scope.Pool.Begin(t.Context())
		require.NoError(t, err)
		defer func() { _ = tx.Rollback(t.Context()) }()
		return searchEditorCatKeysByPattern(ctx, tx, scope.OrganizationID, scope.ProjectID, query, &fileID, timeout)
	}

	matches, err := search(t.Context(), time.Minute)
	require.NoError(t, err)
	require.Len(t, matches, 1)

	_, err = search(t.Context(), time.Nanosecond)
	failure, ok := errors.AsType[*editorCatError](err)
	require.True(t, ok, "%v", err)
	require.Equal(t, "search_pattern_too_slow", failure.Code)

	// The person typed on, which is not a slow search.
	ended, cancel := context.WithCancel(t.Context())
	cancel()
	_, err = search(ended, time.Minute)
	require.ErrorIs(t, err, context.Canceled)
}
