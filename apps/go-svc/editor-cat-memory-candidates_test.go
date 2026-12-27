package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/memorymatch"
	"github.com/stretchr/testify/require"
)

// The search leaves out the words that are in many entries, as long as enough other words remain,
// and still finds the closest entry.
func TestEditorCatMemorySearchLeavesOutCommonWords(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	// Words that no other test's entries hold, so that they are only as common as here.
	common := "the" + strings.ReplaceAll(uuid.NewString(), "-", "")
	rare := "rare" + strings.ReplaceAll(uuid.NewString(), "-", "")
	mustMemoryEntry(t, scope, memoryID, "en", "fr", "Save "+common+" "+rare+" folder", "Enregistrer")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into memory_entries (
            memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text,
            match_score, provenance, created_by_user_id
        )
        select $1, 'en', 'fr', text, text, 'Ouvrir ' || n, 100, 'manual', $2
        from generate_series(1, 5000) as n
        cross join lateral (select 'Open ' || $3::text || ' item' || n as text) as texts`,
		memoryID, scope.UserID, common)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `analyze memory_entries`)
	require.NoError(t, err)

	queries, err := memorymatch.LoadWordQueries(t.Context(), scope.Pool, []string{memoryID}, []string{
		"Save " + common + " " + rare,
		// One in three words at most is left out, so none of two.
		common + " " + rare,
		"...",
	})
	require.NoError(t, err)
	require.Len(t, queries.Search, 3)
	require.NotContains(t, queries.Search[0], common)
	require.Contains(t, queries.Search[0], "'save'")
	require.Contains(t, queries.Search[0], rare)
	require.Contains(t, queries.Rank[0], common, "every word counts for the order")
	require.Contains(t, queries.Search[1], common)
	require.Contains(t, queries.Search[1], rare)
	require.Empty(t, queries.Search[2])
	require.Empty(t, queries.Rank[2])

	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/concordance"),
		`{"sourceLocale":"en","targetLocale":"fr","sourceText":"Save `+common+` `+rare+`"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Concordance struct {
			TranslationMemoryMatches []editorCatMemoryMatch `json:"translationMemoryMatches"`
		} `json:"concordance"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.NotEmpty(t, body.Concordance.TranslationMemoryMatches)
	require.Equal(t, "Enregistrer", body.Concordance.TranslationMemoryMatches[0].TargetText)
}

// The search asks for entries that share two words with a string first. It must find the closest one
// among many of those, and an entry that shares one word when there are few.
func TestEditorCatMemorySearchFindsCloseAndDistantEntries(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	mustMemoryEntry(t, scope, memoryID, "en", "fr", "Open your billing settings page now", "Ouvrir")
	mustMemoryEntry(t, scope, memoryID, "en", "fr", "Internationalization was off", "Internationalisation")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into memory_entries (
            memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text,
            match_score, provenance, created_by_user_id
        )
        select $1, 'en', 'fr', text, text, 'Autre ' || n, 100, 'manual', $2
        from generate_series(1, 200) as n
        cross join lateral (select 'item' || n || ' billing thing' || n || ' settings' as text) as texts`,
		memoryID, scope.UserID)
	require.NoError(t, err)
	for source, want := range map[string]string{
		"Open the billing settings page":          "Ouvrir",
		"Internationalization is a big on switch": "Internationalisation",
	} {
		body, err := json.Marshal(map[string]string{"sourceLocale": "en", "targetLocale": "fr", "sourceText": source})
		require.NoError(t, err)
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/concordance"), string(body))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"targetText":"`+want+`"`, source)
	}
}

// PostgreSQL's statistics say how many entries the searched memories have, so the same string asks
// for two words in a memory where many entries share its words, and not in a small one.
func TestEditorCatMemorySearchCountsEntriesOfSearchedMemories(t *testing.T) {
	_, scope := editorCatTestAPI(t, "translator")
	large, small := scope.MustMemory(t, "", "Large TM"), scope.MustMemory(t, "", "Small TM")
	// Words that no other test's entries hold.
	suffix := strings.ReplaceAll(uuid.NewString(), "-", "")
	source := "alpha" + suffix + " beta" + suffix + " gamma" + suffix + " delta" + suffix + " epsilon" + suffix
	mustMemoryEntry(t, scope, small, "en", "fr", source, "Petit")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into memory_entries (
            memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text,
            match_score, provenance, created_by_user_id
        )
        select $1, 'en', 'fr', text, text, 'Grand ' || n, 100, 'manual', $2
        from generate_series(1, 6000) as n
        cross join lateral (select $3::text || ' item' || n as text) as texts`,
		large, scope.UserID, source)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `analyze memory_entries`)
	require.NoError(t, err)
	for memoryID, want := range map[string]bool{large: true, small: false} {
		queries, err := memorymatch.LoadWordQueries(t.Context(), scope.Pool, []string{memoryID}, []string{source})
		require.NoError(t, err)
		require.Equal(t, want, queries.Close[0] != "")
		require.NotEmpty(t, queries.Search[0])
	}
}

// A memory imported since the last ANALYZE can be missing from the statistics, or be listed with the
// few entries it had then. It must not count as small.
func TestEditorCatMemorySearchCountsEntriesTheStatisticsMiss(t *testing.T) {
	_, scope := editorCatTestAPI(t, "translator")
	// Every entry has the string's words, so the answer stays the same if PostgreSQL runs ANALYZE meanwhile.
	source := "open your billing settings page now"
	insert := func(memoryID string, from, to int) {
		t.Helper()
		_, err := scope.Pool.Exec(t.Context(), `
            insert into memory_entries (
                memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text,
                match_score, provenance, created_by_user_id
            )
            select $1, 'en', 'fr', text, text, 'Page ' || n, 100, 'manual', $2
            from generate_series($3::int, $4::int) as n
            cross join lateral (select $5::text || ' item' || n as text) as texts`,
			memoryID, scope.UserID, from, to, source)
		require.NoError(t, err)
	}
	grown, imported, small := scope.MustMemory(t, "", "Grown TM"), scope.MustMemory(t, "", "Imported TM"), scope.MustMemory(t, "", "Small TM")
	insert(grown, 1, 1000)
	_, err := scope.Pool.Exec(t.Context(), `analyze memory_entries`)
	require.NoError(t, err)
	insert(grown, 1001, 6000)
	insert(imported, 1, 6000)
	insert(small, 1, 10)
	for _, tc := range []struct {
		name      string
		memoryIDs []string
		want      bool
	}{
		{"grown since", []string{grown}, true},
		{"imported since", []string{imported}, true},
		{"one of two is large", []string{small, imported}, true},
		{"small", []string{small}, false},
		{"none", nil, false},
	} {
		queries, err := memorymatch.LoadWordQueries(t.Context(), scope.Pool, tc.memoryIDs, []string{source})
		require.NoError(t, err)
		require.Equal(t, tc.want, queries.Close[0] != "", tc.name)
		require.NotEmpty(t, queries.Search[0])
	}
}
