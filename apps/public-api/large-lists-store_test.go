package main

import (
	"fmt"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

// A large list is read in another way than a small one, and its last pages from the end. Every page
// must be the same as the slice of the whole list, sorted at once.
func TestLargeListsPageAsSmallOnes(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	small, large := *f.store, *f.store
	large.largeListRows = 1
	large.reads = newSharedReads()

	// Two branches hold the same path, some strings are outside files, some share a key, one file is
	// empty, and some strings are hidden.
	f.exec(t, `INSERT INTO repository_source_files (organization_id, project_id, branch_name, source_path)
		SELECT $1, $2, branch, 'files/' || n || '.json' FROM generate_series(1, 5) n, unnest(ARRAY['main', 'feature']) branch
		WHERE branch = 'main' OR n < 3`, f.actor.OrganizationID, f.project)
	f.exec(t, `INSERT INTO project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text, is_hidden)
		SELECT $1, $2, f.id, 'screen.' || n, 'Open settings ' || n, 'open settings ' || n, n = 3
		FROM repository_source_files f, generate_series(1, 4) n
		WHERE f.project_id = $2 AND f.source_path <> 'files/4.json'`, f.actor.OrganizationID, f.project)
	f.exec(t, `INSERT INTO project_translation_keys (organization_id, project_id, key, source_text, normalized_source_text, is_hidden)
		SELECT $1, $2, 'screen.' || (n % 4), 'Close settings ' || n, 'close settings ' || n, n = 5 FROM generate_series(1, 7) n`, f.actor.OrganizationID, f.project)
	f.exec(t, `INSERT INTO project_translations (organization_id, project_id, translation_key_id, target_locale, text, status)
		SELECT $1, $2, k.id, locale, 'Texte', CASE WHEN k.key = 'screen.1' THEN 'approved' ELSE 'draft' END::project_translation_status
		FROM project_translation_keys k, unnest(ARRAY['fr', 'de']) locale
		WHERE k.project_id = $2`, f.actor.OrganizationID, f.project)

	for name, filters := range map[string]stringFilters{
		"all":            {IncludeHidden: true},
		"visible":        {},
		"search":         {Search: "open settings"},
		"outside files":  {Search: "close settings"},
		"key prefix":     {KeyPrefix: "screen.1"},
		"keys":           {Keys: []string{"screen.1", "screen.2"}},
		"file":           {FilePath: "files/2.json"},
		"nothing":        {Search: "no such text"},
		"no such prefix": {KeyPrefix: "menu."},
	} {
		t.Run("strings/"+name, func(t *testing.T) {
			filters.Limit = 1000
			whole, total, err := small.listStrings(ctx, f.actor, f.project, filters)
			require.NoError(t, err)
			require.Len(t, whole, total)
			for _, limit := range []int{3, 1000} {
				for offset := 0; offset <= total+1; offset++ {
					filters.Limit, filters.Offset = limit, offset
					for list, store := range map[string]*postgresStore{"small": &small, "large": &large} {
						page, pageTotal, err := store.listStrings(ctx, f.actor, f.project, filters)
						require.NoError(t, err)
						require.Equal(t, total, pageTotal)
						require.Equal(t, listSlice(whole, limit, offset), page, "%s list, limit %d offset %d", list, limit, offset)
					}
				}
			}
			for _, limit := range []int{1, 3, 1000} {
				for _, store := range []*postgresStore{&small, &large} {
					filters := filters
					filters.Limit, filters.Offset = 0, 0
					followed := followCursors(t, stringCursors(f.project, filters), limit, func(page pagination, cursor *listCursor) ([]translationString, int, error) {
						filters := filters
						filters.Limit, filters.Offset, filters.Cursor = cursor.limit(page), page.Offset, cursor
						return store.listStrings(ctx, f.actor, f.project, filters)
					})
					require.Equal(t, whole, followed, "limit %d", limit)
				}
			}
		})
	}

	past := time.Now().Add(-time.Hour)
	for name, filters := range map[string]translationFilters{
		"all":      {IncludeHidden: true},
		"visible":  {},
		"locale":   {Locale: "fr"},
		"approved": {Locale: "fr", Status: "approved"},
		"keys":     {Keys: []string{"screen.1", "screen.2"}},
		"changed":  {UpdatedSince: &past},
		"nothing":  {Status: "rejected"},
	} {
		t.Run("translations/"+name, func(t *testing.T) {
			filters.Limit = 1000
			whole, total, err := small.listTranslations(ctx, f.actor, f.project, filters)
			require.NoError(t, err)
			require.Len(t, whole, total)
			for _, limit := range []int{7} {
				for offset := 0; offset <= total+1; offset++ {
					filters.Limit, filters.Offset = limit, offset
					for list, store := range map[string]*postgresStore{"small": &small, "large": &large} {
						page, pageTotal, err := store.listTranslations(ctx, f.actor, f.project, filters)
						require.NoError(t, err)
						require.Equal(t, total, pageTotal)
						require.Equal(t, listSlice(whole, limit, offset), page, "%s list, limit %d offset %d", list, limit, offset)
					}
				}
			}
			for _, limit := range []int{1, 3, 1000} {
				for _, store := range []*postgresStore{&small, &large} {
					filters := filters
					filters.Limit, filters.Offset = 0, 0
					followed := followCursors(t, translationCursors(f.project, filters), limit, func(page pagination, cursor *listCursor) ([]translationRecord, int, error) {
						filters := filters
						filters.Limit, filters.Offset, filters.Cursor = cursor.limit(page), page.Offset, cursor
						return store.listTranslations(ctx, f.actor, f.project, filters)
					})
					require.Equal(t, whole, followed, "limit %d", limit)
				}
			}
		})
	}

	// 7 files' and 7 other strings, less the hidden ones.
	visible, total, err := large.listStrings(ctx, f.actor, f.project, stringFilters{Limit: 1000})
	require.NoError(t, err)
	require.Equal(t, 6*3+6, total)
	require.Nil(t, visible[0].FilePath)
	require.Equal(t, "files/5.json", *visible[total-1].FilePath)
	_, total, err = large.listTranslations(ctx, f.actor, f.project, translationFilters{Limit: 10, Locale: "fr"})
	require.NoError(t, err)
	require.Equal(t, 6*3+6, total)
}

func TestMemoryEntryPages(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	memoryID := uuid.NewString()
	f.exec(t, `INSERT INTO memories (id, organization_id, name, source, status) VALUES ($1, $2, 'Product UI', 'native', 'active')`,
		memoryID, f.actor.OrganizationID)
	f.exec(t, `INSERT INTO memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, updated_at)
		SELECT $1, 'en', 'fr', 'Save ' || n, 'save ' || n, 'Enregistrer ' || n, now() - (n % 3) * interval '1 day' FROM generate_series(1, 11) n`, memoryID)
	whole, total, err := f.store.listMemoryEntries(ctx, f.actor, memoryID, memoryEntryFilters{Limit: 100})
	require.NoError(t, err)
	require.Equal(t, 11, total)
	for i := 1; i < len(whole); i++ {
		require.False(t, whole[i].UpdatedAt.After(whole[i-1].UpdatedAt), "newest first")
	}
	for offset := 0; offset <= total+1; offset++ {
		page, pageTotal, err := f.store.listMemoryEntries(ctx, f.actor, memoryID, memoryEntryFilters{Limit: 3, Offset: offset})
		require.NoError(t, err)
		require.Equal(t, total, pageTotal)
		require.Equal(t, listSlice(whole, 3, offset), page, fmt.Sprintf("offset %d", offset))
	}
	for _, limit := range []int{1, 3, 100} {
		followed := followCursors(t, memoryEntryCursors(memoryID, memoryEntryFilters{}), limit, func(page pagination, cursor *listCursor) ([]memoryEntry, int, error) {
			return f.store.listMemoryEntries(ctx, f.actor, memoryID, memoryEntryFilters{Limit: cursor.limit(page), Offset: page.Offset, Cursor: cursor})
		})
		require.Equal(t, whole, followed)
	}
}

func listSlice[T any](whole []T, limit, offset int) []T {
	start := min(offset, len(whole))
	return append([]T{}, whole[start:min(start+limit, len(whole))]...)
}

// followCursors reads a list to its end, sending each page's cursor back as a client does.
func followCursors[T any](t *testing.T, list cursorList[T], limit int, read func(pagination, *listCursor) ([]T, int, error)) []T {
	t.Helper()
	all := []T{}
	next, size := "", -1
	for {
		page := pagination{Limit: limit}
		w := httptest.NewRecorder()
		cursor, ok := list.parse(w, next, &page)
		require.True(t, ok, w.Body.String())
		require.Equal(t, len(all), page.Offset)
		items, total, err := read(page, cursor)
		require.NoError(t, err)
		if size < 0 {
			size = total
		}
		items, page = list.finish(items, total, page, cursor)
		require.LessOrEqual(t, len(items), limit)
		require.Equal(t, size, page.Total)
		all = append(all, items...)
		if next = page.NextCursor; next == "" {
			require.Len(t, all, size)
			return all
		}
	}
}
