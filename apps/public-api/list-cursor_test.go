package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestListCursorRequests(t *testing.T) {
	store := &fakeResourceStore{}
	first, second := uuid.NewString(), uuid.NewString()
	path := "app/en.json"
	store.strings = []translationString{{ID: first, Key: "home.title"}, {ID: second, Key: "home.cta", FilePath: &path}}
	store.tmsTotal = 5
	send := func(target string) (int, string, pagination) {
		t.Helper()
		w := sendResource(t, resourcePrincipal(readScopes...), store, http.MethodGet, target, "")
		var body struct {
			Error      string     `json:"error"`
			Pagination pagination `json:"pagination"`
		}
		require.NoError(t, json.Unmarshal(w.Body.Bytes(), &body))
		return w.Code, body.Error, body.Pagination
	}

	status, _, page := send("/v1/projects/p1/strings?limit=2&search=home")
	require.Equal(t, http.StatusOK, status)
	require.NotEmpty(t, page.NextCursor)
	next := "&cursor=" + url.QueryEscape(page.NextCursor)

	// The store reads one more than the page, and finds none.
	status, _, page = send("/v1/projects/p1/strings?limit=2&search=home" + next)
	require.Equal(t, http.StatusOK, status)
	require.Equal(t, pagination{Offset: 2, Limit: 2, Total: 5}, page)
	require.Equal(t, 3, store.stringFilters.Limit)
	require.Equal(t, []string{"home.cta", second, path}, store.stringFilters.Cursor.After)

	for name, target := range map[string]string{
		"other filters": "/v1/projects/p1/strings?limit=2&search=menu" + next,
		"other project": "/v1/projects/p2/strings?limit=2&search=home" + next,
		"other list":    "/v1/projects/p1/translations?limit=2" + next,
		"with offset":   "/v1/projects/p1/strings?limit=2&search=home&offset=2" + next,
		"not a cursor":  "/v1/projects/p1/strings?cursor=2",
	} {
		status, code, _ := send(target)
		require.Equal(t, http.StatusBadRequest, status, name)
		require.Equal(t, "invalid_cursor", code, name)
	}
}

// A client can write its own cursor, which must not reach the database as a value it refuses.
func TestListCursorPositions(t *testing.T) {
	id := uuid.NewString()
	strings, translations := stringCursors("p1", stringFilters{}), translationCursors("p1", translationFilters{})
	entries := memoryEntryCursors("m1", memoryEntryFilters{})
	require.True(t, strings.valid([]string{"key", id}))
	require.True(t, entries.valid([]string{"2026-12-26T10:00:00.123456Z", id}))
	for _, after := range [][]string{nil, {"key"}, {"key", "id"}, {"key\x00", id}, {"key", id, "a", "b"}} {
		require.False(t, strings.valid(after))
		require.False(t, translations.valid(after))
		require.False(t, entries.valid(after))
	}
}

// A row that is added or deleted between two requests must not move the others.
func TestListCursorWhileTheListChanges(t *testing.T) {
	f := newDBFixture(t)
	add := func(key string) {
		f.exec(t, `INSERT INTO project_translation_keys (organization_id, project_id, key, source_text, normalized_source_text) VALUES ($1, $2, $3, 'Text', 'text')`,
			f.actor.OrganizationID, f.project, key)
	}
	for _, key := range []string{"b", "c", "d", "e"} {
		add(key)
	}
	list := stringCursors(f.project, stringFilters{})
	page := pagination{Limit: 2}
	items, total, err := f.store.listStrings(t.Context(), f.actor, f.project, stringFilters{Limit: 2})
	require.NoError(t, err)
	_, page = list.finish(items, total, page, nil)

	add("a")
	f.exec(t, `DELETE FROM project_translation_keys WHERE project_id = $1 AND key = 'c'`, f.project)
	next := pagination{Limit: 2}
	cursor, ok := list.parse(nil, page.NextCursor, &next)
	require.True(t, ok)
	items, _, err = f.store.listStrings(t.Context(), f.actor, f.project, stringFilters{Limit: 3, Cursor: cursor})
	require.NoError(t, err)
	require.Len(t, items, 2)
	require.Equal(t, "d", items[0].Key)
	require.Equal(t, "e", items[1].Key)
}
