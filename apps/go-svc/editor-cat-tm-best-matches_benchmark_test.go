package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

const (
	// 12,000 sources in 6 languages is about the size of the largest production memory.
	benchmarkTmSources = 12_000
	benchmarkTmPages   = 4
)

// BenchmarkEditorCatTmBestMatches measures one page of the editor grid (50 strings) against a
// memory of 72,000 entries, by how many of the strings the memory holds exactly. The data is the
// same on every run. It needs PostgreSQL with the migrations applied, and Valkey:
//
//	DATABASE_URL=... VALKEY_URL=... go test ./apps/go-svc -run '^$' \
//	    -bench BenchmarkEditorCatTmBestMatches -benchtime 4x -count 6
func BenchmarkEditorCatTmBestMatches(b *testing.B) {
	scope := testenv.Seed(b, testenv.Options{Role: "translator", WithProject: true})
	api := &editorCatAPI{editorCatCore: editorCatCore{Pool: scope.Pool}}
	memoryID := scope.MustMemory(b, "", "Benchmark TM")
	mustAttachMemory(b, scope, scope.ProjectID, memoryID)
	// Sources of 3 to 12 words from a 3,000-word vocabulary where, as in real text, a few words
	// are in most strings.
	_, err := scope.Pool.Exec(b.Context(), `
        with sources as (
            select n, (
                select string_agg('w' || floor(3000 * power((hashtext(n || ':' || i) & 1048575) / 1048576.0, 4))::int, ' ' order by i)
                from generate_series(1, 3 + (n * 7919) % 10) as i
            ) as source
            from generate_series(1, $3::int) as n
        )
        insert into memory_entries (
            memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text,
            provenance, created_by_user_id, metadata
        )
        select $1, 'en', locale, source, source, 'x' || n || locale, 'manual', $2, jsonb_build_object('segmentKey', 'key.' || n)
        from sources, unnest(array['fr', 'de', 'es', 'it', 'ja', 'vi']) as locale`,
		memoryID, scope.UserID, benchmarkTmSources)
	require.NoError(b, err)
	_, err = scope.Pool.Exec(b.Context(), `
        insert into project_translation_keys (organization_id, project_id, key, source_text, normalized_source_text)
        select $1, $2, metadata->>'segmentKey', source_text, lower(source_text)
        from memory_entries where memory_id = $3 and target_locale = 'fr'`,
		scope.OrganizationID, scope.ProjectID, memoryID)
	require.NoError(b, err)
	for _, table := range []string{"memory_entries", "project_translation_keys", "memories", "project_memories"} {
		_, err = scope.Pool.Exec(b.Context(), "vacuum analyze "+table)
		require.NoError(b, err)
	}

	rows, err := scope.Pool.Query(b.Context(), `
        select id::text, source_text from project_translation_keys
        where project_id = $1 order by hashtext(key), key limit $2`,
		scope.ProjectID, benchmarkTmPages*editorCatTmBestMatchMaxSegments)
	require.NoError(b, err)
	defer rows.Close()
	var keys []editorCatTmBestMatchSegment
	for rows.Next() {
		var key editorCatTmBestMatchSegment
		require.NoError(b, rows.Scan(&key.ExternalStringID, &key.SourceText))
		keys = append(keys, key)
	}
	require.NoError(b, rows.Err())
	require.Len(b, keys, benchmarkTmPages*editorCatTmBestMatchMaxSegments)

	actor := editorCatActor{}
	actor.OrganizationID = scope.OrganizationID
	project := editorCatProject{ID: scope.ProjectID, Source: "native"}
	for _, exactPercent := range []int{100, 80, 0} {
		pages := make([]string, benchmarkTmPages)
		for page := range pages {
			start := page * editorCatTmBestMatchMaxSegments
			segments := append([]editorCatTmBestMatchSegment(nil), keys[start:start+editorCatTmBestMatchMaxSegments]...)
			for i := range segments {
				if i*100 >= exactPercent*len(segments) {
					segments[i].SourceText += " changed"
				}
			}
			body, err := json.Marshal(editorCatTmBestMatchesBody{SourceLocale: "en", TargetLocale: "fr", Segments: segments})
			require.NoError(b, err)
			pages[page] = string(body)
		}
		b.Run(fmt.Sprintf("exact=%d%%", exactPercent), func(b *testing.B) {
			page := 0
			for b.Loop() {
				request := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(pages[page%len(pages)]))
				page++
				if _, _, err := api.loadTmBestMatches(request, actor, project); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}
