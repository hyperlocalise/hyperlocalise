package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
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
	api := &editorCatAPI{Pool: scope.Pool}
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

// BenchmarkDatabaseEditorCatTmFuzzyMatches measures the word search for a page of the editor grid
// (50 strings, none of them held exactly), with the index of approved entries and without it. "save"
// is what the index costs: inserting 1,000 approved entries.
//
// "large" is the shape of the largest production memory: 406,000 entries in 14 languages, 18% of
// them approved. "small" has 1,680 entries, all approved. "several" has both attached. The data is
// the same on every run. It needs PostgreSQL with the migrations applied, and Valkey. Use a local
// database, because the no_index cases lock memory_entries while they run:
//
//	DATABASE_URL=... VALKEY_URL=... go test ./apps/go-svc -run '^$' \
//	    -bench BenchmarkDatabaseEditorCatTmFuzzyMatches -benchtime 5x -count 5
func BenchmarkDatabaseEditorCatTmFuzzyMatches(b *testing.B) {
	scope := testenv.Seed(b, testenv.Options{Role: "translator"})
	const insertEntries = `
        with sources as (
            select n, (
                select string_agg('w' || floor(3000 * power((hashtext($2 || ':' || n || ':' || i) & 1048575) / 1048576.0, 4))::int, ' ' order by i)
                from generate_series(1, 3 + (n * 7919) % 10) as i
            ) as source
            from generate_series(1, $3::int) as n
        )
        insert into memory_entries (
            memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text,
            provenance, review_status, metadata
        )
        select $1::uuid, 'en', 'l' || locale, source, source, 'x' || n || 'l' || locale, 'manual',
            case when hashtext(n || '-' || locale) & 1023 < 1024 * $4::float8 then 'approved' else 'pending' end,
            jsonb_build_object('segmentKey', $2 || n)
        from sources, generate_series(1, 14) as locale`
	large, small := scope.MustMemory(b, "", "Large TM"), scope.MustMemory(b, "", "Small TM")
	_, err := scope.Pool.Exec(b.Context(), insertEntries, large, "large", 29_000, 0.18)
	require.NoError(b, err)
	_, err = scope.Pool.Exec(b.Context(), insertEntries, small, "small", 120, 1.0)
	require.NoError(b, err)
	_, err = scope.Pool.Exec(b.Context(), "vacuum analyze memory_entries")
	require.NoError(b, err)

	// Runs the case with the index, and in a transaction that drops it and is rolled back.
	compare := func(name string, run func(b *testing.B, tx pgx.Tx)) {
		for _, index := range []string{"index", "no_index"} {
			b.Run(name+"/"+index, func(b *testing.B) {
				tx, err := scope.Pool.Begin(b.Context())
				require.NoError(b, err)
				defer func() { _ = tx.Rollback(context.Background()) }()
				if index == "no_index" {
					_, err = tx.Exec(b.Context(), "drop index idx_memory_entries_approved_search_vector")
					require.NoError(b, err)
				}
				run(b, tx)
			})
		}
	}
	for _, bench := range []struct {
		name     string
		memories []string
	}{
		{"large", []string{large}},
		{"small", []string{small}},
		{"several", []string{large, small}},
	} {
		projectID := scope.MustProject(b, "project_"+uuid.NewString(), bench.name)
		for _, memoryID := range bench.memories {
			mustAttachMemory(b, scope, projectID, memoryID)
		}
		rows, err := scope.Pool.Query(b.Context(), `
            select source_text || ' changed' from memory_entries
            where memory_id = $1 and target_locale = 'l3' order by hashtext(source_text), id limit $2`,
			bench.memories[0], editorCatTmBestMatchMaxSegments)
		require.NoError(b, err)
		sources, err := pgx.CollectRows(rows, pgx.RowTo[string])
		require.NoError(b, err)
		require.Len(b, sources, editorCatTmBestMatchMaxSegments)
		search := captureTmWordSearch(b, scope, projectID, "l3", sources)
		compare(bench.name, func(b *testing.B, tx pgx.Tx) {
			for b.Loop() {
				tag, err := tx.Exec(b.Context(), search.sql, search.args...)
				if err != nil {
					b.Fatal(err)
				}
				if tag.RowsAffected() == 0 {
					b.Fatal("no candidates")
				}
			}
		})
	}
	compare("save", func(b *testing.B, tx pgx.Tx) {
		run := 0
		for b.Loop() {
			run++
			if _, err := tx.Exec(b.Context(), insertEntries+" limit 1000", small, fmt.Sprintf("save %d ", run), 72, 1.0); err != nil {
				b.Fatal(err)
			}
		}
	})
}
