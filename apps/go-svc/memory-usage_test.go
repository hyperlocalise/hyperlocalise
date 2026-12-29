package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/memoryusage"
	"github.com/stretchr/testify/require"
)

// Tests that wait for background work should not wait a minute for a count.
func init() { memorySuggestions = memoryusage.NewCounter(backgroundWork, 10*time.Millisecond) }

func TestMemorySuggestionsAreWrittenTogether(t *testing.T) {
	memory := newMemoryReplaceTest(t, "admin")
	shown := mustMemoryEntry(t, memory.scope, memory.id, "en-US", "fr-FR", "Open", "Ouvrir")
	other := mustMemoryEntry(t, memory.scope, memory.id, "en-US", "fr-FR", "Close", "Fermer")
	deleted := "00000000-0000-4000-8000-000000000000"

	counter := memoryusage.NewCounter(backgroundWork, time.Hour)
	counter.Add(t.Context(), memory.scope.Pool, "ana, menu.open", []string{shown, other, deleted})
	counter.Add(t.Context(), memory.scope.Pool, "ana, menu.open", []string{shown})
	counter.Add(t.Context(), memory.scope.Pool, "ben, menu.open", []string{shown})
	usage := func() string {
		var counts string
		require.NoError(t, memory.scope.Pool.QueryRow(t.Context(), `select coalesce(string_agg(e.source_text || '=' || u.suggested_count, ',' order by e.source_text), '')
			from memory_entry_usage u join memory_entries e on e.id=u.memory_entry_id where e.memory_id=$1`, memory.id).Scan(&counts))
		return counts
	}
	require.Empty(t, usage(), "a lookup writes nothing itself")
	counter.Stop()
	require.Eventually(t, func() bool { return usage() == "Close=1,Open=2" }, 5*time.Second, 10*time.Millisecond)

	// A usage row someone holds makes the write give up. The counts go with the next one.
	tx, err := memory.scope.Pool.Begin(t.Context())
	require.NoError(t, err)
	_, err = tx.Exec(t.Context(), `update memory_entry_usage set suggested_count=suggested_count where memory_entry_id=$1`, shown)
	require.NoError(t, err)
	counter.Add(t.Context(), memory.scope.Pool, "cy, menu.open", []string{shown})
	require.True(t, backgroundWork.Wait(t.Context()))
	require.NoError(t, tx.Rollback(t.Context()))
	require.Equal(t, "Close=1,Open=2", usage())
	counter.Add(t.Context(), memory.scope.Pool, "cy, menu.close", []string{other})
	require.Eventually(t, func() bool { return usage() == "Close=2,Open=3" }, 5*time.Second, 10*time.Millisecond)
}

func postMemorySuggestions(api *editorCatAPI, body, token string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	api.registerInternalMemoryUsage(mux)
	req := httptest.NewRequest(http.MethodPost, "/internal/memory/suggestions", strings.NewReader(body))
	if token != "" {
		req.Header.Set(serverCallTokenHeader, token)
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func TestInternalMemorySuggestionsRefusesBadRequests(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie-password-at-least-32-characters")
	const viewer = `"userId":"u","projectId":"p","targetLocale":"fr-FR","sourceText":"Open"`
	for name, tt := range map[string]struct {
		body, token string
		status      int
	}{
		"no token":     {`{` + viewer + `,"entryIds":[]}`, "", http.StatusUnauthorized},
		"not JSON":     {`{`, serverCallToken(), http.StatusBadRequest},
		"no viewer":    {`{"entryIds":[]}`, serverCallToken(), http.StatusBadRequest},
		"not an entry": {`{` + viewer + `,"entryIds":["crowdin:1"]}`, serverCallToken(), http.StatusBadRequest},
		"too many entries": {
			`{` + viewer + `,"entryIds":["x"` + strings.Repeat(`,"x"`, maxMemorySuggestionEntries) + `]}`,
			serverCallToken(), http.StatusBadRequest,
		},
		"no database": {`{` + viewer + `,"entryIds":["00000000-0000-4000-8000-000000000000"]}`, serverCallToken(), http.StatusServiceUnavailable},
	} {
		t.Run(name, func(t *testing.T) {
			rec := postMemorySuggestions(&editorCatAPI{}, tt.body, tt.token)
			require.Equal(t, tt.status, rec.Code, rec.Body.String())
		})
	}
}

func TestMemorySuggestionViewerIsOnePersonAtOneString(t *testing.T) {
	viewer := memorySuggestionViewer{UserID: "ana", ProjectID: "p", TargetLocale: "fr-FR", Key: "menu.open", SourceText: "Open"}
	require.Equal(t, viewer.id(), viewer.id())
	for name, change := range map[string]func(*memorySuggestionViewer){
		"person":   func(v *memorySuggestionViewer) { v.UserID = "ben" },
		"project":  func(v *memorySuggestionViewer) { v.ProjectID = "q" },
		"language": func(v *memorySuggestionViewer) { v.TargetLocale = "de-DE" },
		"key":      func(v *memorySuggestionViewer) { v.Key = "menu.close" },
		"text":     func(v *memorySuggestionViewer) { v.SourceText = "Close" },
	} {
		other := viewer
		change(&other)
		require.NotEqual(t, viewer.id(), other.id(), name)
	}
}

func TestInternalMemorySuggestionsAreCounted(t *testing.T) {
	memory := newMemoryReplaceTest(t, "admin")
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie-password-at-least-32-characters")
	shown := mustMemoryEntry(t, memory.scope, memory.id, "en-US", "fr-FR", "Open", "Ouvrir")
	api := &editorCatAPI{}
	api.Pool = memory.scope.Pool
	rec := postMemorySuggestions(api, `{"userId":"ana","projectId":"p","targetLocale":"fr-FR","key":"menu.open","sourceText":"Open","entryIds":["`+shown+`"]}`, serverCallToken())
	require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())
	require.Eventually(t, func() bool {
		var count int
		err := memory.scope.Pool.QueryRow(t.Context(), `select suggested_count from memory_entry_usage where memory_entry_id=$1`, shown).Scan(&count)
		return err == nil && count == 1
	}, 5*time.Second, 10*time.Millisecond)
}

func TestMemoryEntryUsageAndNeverSuggestedFilter(t *testing.T) {
	memory := newMemoryReplaceTest(t, "admin")
	add := func(source, age string) string {
		id := mustMemoryEntry(t, memory.scope, memory.id, "en-US", "fr-FR", source, source+" fr")
		memory.exec(`update memory_entries set created_at=now()-$2::interval where id=$1`, id, age)
		return id
	}
	used, stale := add("Used", "1 year"), add("Stale", "1 year")
	add("Unused", "1 year")
	add("New", "1 month")
	now := time.Now().UTC()
	// The first suggestion of all sets when counting began.
	require.NoError(t, memoryusage.Record(t.Context(), memory.scope.Pool, map[string]int{stale: 4}, now.AddDate(0, -7, 0)))
	require.NoError(t, memoryusage.Record(t.Context(), memory.scope.Pool, map[string]int{used: 2}, now.AddDate(0, -7, 0)))
	require.NoError(t, memoryusage.Record(t.Context(), memory.scope.Pool, map[string]int{used: 1}, now))

	list := func(query string) (counts map[string]int, usage memoryEntryUsageInfo) {
		rec := memoryRequest(memory.api, memory.scope, http.MethodGet, memory.scope.OrgPath("/translation-memories/"+memory.id+"/entries"+query), "")
		require.Equal(t, 200, rec.Code, rec.Body.String())
		var page struct {
			MemoryEntries []memoryEntryRecord  `json:"memoryEntries"`
			Usage         memoryEntryUsageInfo `json:"usage"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &page))
		counts = map[string]int{}
		for _, entry := range page.MemoryEntries {
			counts[entry.SourceText] = int(*entry.SuggestedCount)
			require.Equal(t, *entry.SuggestedCount == 0, entry.LastSuggestedAt == nil)
		}
		return counts, page.Usage
	}
	counts, usage := list("")
	require.Equal(t, map[string]int{"Used": 3, "Stale": 4, "Unused": 0, "New": 0}, counts)
	require.NotNil(t, usage.CountedSince)
	counts, _ = list("?neverSuggested=true")
	require.Equal(t, map[string]int{"Stale": 4, "Unused": 0}, counts)
	rec := memoryRequest(memory.api, memory.scope, http.MethodGet, memory.scope.OrgPath("/translation-memories/"+memory.id+"/entries?neverSuggested=no"), "")
	require.Equal(t, 400, rec.Code)
}

func TestMemoryEntryListSortsByEveryColumn(t *testing.T) {
	memory := newMemoryReplaceTest(t, "admin")
	add := func(source, target, status string, suggested int) {
		id := mustMemoryEntry(t, memory.scope, memory.id, "en-US", "fr-FR", source, target)
		memory.exec(`update memory_entries set review_status=$2 where id=$1`, id, status)
		if suggested > 0 {
			require.NoError(t, memoryusage.Record(t.Context(), memory.scope.Pool, map[string]int{id: suggested}, time.Now()))
		}
	}
	long := strings.Repeat("z", 3000)
	add("apple", "Pomme", "approved", 0)
	add("Banana", "Élan", "rejected", 12)
	add("cherry", "eau", "pending", 3)
	add(long, "Zèbre", "approved", 12)

	// One entry at a time, so every step goes through a cursor.
	list := func(sort, dir string) []string {
		var sources []string
		cursor := ""
		for range 5 {
			rec := memoryRequest(memory.api, memory.scope, http.MethodGet, memory.scope.OrgPath("/translation-memories/"+memory.id+"/entries?limit=1&sort="+sort+"&sortDir="+dir+"&cursor="+cursor), "")
			require.Equal(t, 200, rec.Code, rec.Body.String())
			var page struct {
				MemoryEntries []memoryEntryRecord `json:"memoryEntries"`
				NextCursor    *string             `json:"nextCursor"`
			}
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &page))
			for _, entry := range page.MemoryEntries {
				sources = append(sources, entry.SourceText[:5])
			}
			if page.NextCursor == nil {
				break
			}
			require.Less(t, len(*page.NextCursor), 1000)
			cursor = *page.NextCursor
		}
		return sources
	}
	for sort, want := range map[string][]string{
		"source_text": {"apple", "Banan", "cherr", "zzzzz"},
		"target_text": {"cherr", "Banan", "apple", "zzzzz"},
		"created_at":  {"apple", "Banan", "cherr", "zzzzz"},
	} {
		require.Equal(t, want, list(sort, "asc"), sort)
		slices.Reverse(want)
		require.Equal(t, want, list(sort, "desc"), sort)
	}
	// Two entries are equal here, and the id orders them.
	review := list("review_status", "asc")
	require.Equal(t, []string{"cherr", "Banan"}, review[:2])
	require.ElementsMatch(t, []string{"apple", "zzzzz"}, review[2:])
	suggested := list("suggested_count", "desc")
	require.ElementsMatch(t, []string{"Banan", "zzzzz"}, suggested[:2])
	require.Equal(t, []string{"cherr", "apple"}, suggested[2:])
}
