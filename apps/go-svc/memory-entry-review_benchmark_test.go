package main

import (
	"context"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// About what one production call read before the counts had their own index.
const benchmarkReviewSummaryEntries = 120_000

// BenchmarkDatabaseMemoryEntryReviewSummary counts the review totals of one memory, with the
// same-as-source index and without it. The data is the same on every run: 2% of the entries equal
// their source, 0.5% are pending and 0.2% are rejected. It needs PostgreSQL with the migrations
// applied, and Valkey. Use a local database, because one case locks memory_entries while it runs:
//
//	DATABASE_URL=... VALKEY_URL=... go test ./apps/go-svc -run '^$' \
//	    -bench BenchmarkDatabaseMemoryEntryReviewSummary -count 5
func BenchmarkDatabaseMemoryEntryReviewSummary(b *testing.B) {
	scope := testenv.Seed(b, testenv.Options{Role: "admin"})
	m := memoryUnitNative()
	m.ID = scope.MustMemory(b, "", "Benchmark TM")
	_, err := scope.Pool.Exec(b.Context(), `
        insert into memory_entries (
            memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, provenance, review_status
        )
        select $1, 'en', 'fr', source, lower(source),
            case when n % 50 = 0 then source else 'Traduction ' || md5('fr' || n) || ' ' || md5('target' || n) end,
            'manual',
            case when n % 200 = 1 then 'pending' when n % 500 = 3 then 'rejected' else 'approved' end
        from (
            select n, 'Save item ' || n || ' ' || md5(n::text) || ' in your workspace' as source
            from generate_series(1, $2::int) as n
        ) as entries`, m.ID, benchmarkReviewSummaryEntries)
	require.NoError(b, err)
	_, err = scope.Pool.Exec(b.Context(), "vacuum analyze memory_entries")
	require.NoError(b, err)

	want := memoryEntryReviewSummary{Pending: 600, Rejected: 240, SameAsSource: 2400}
	run := func(b *testing.B, pool dictionaryPool) {
		api := &memoryAPI{pool: pool}
		request := memoryUnitRequest(http.MethodGet, "")
		for b.Loop() {
			value, _, err := api.memoryEntryReviewSummaryHandler(request, memoryUnitActor("viewer"), m)
			if err != nil {
				b.Fatal(err)
			}
			if got := value.(map[string]any)["reviewSummary"]; got != want {
				b.Fatalf("got %+v, want %+v", got, want)
			}
		}
	}
	b.Run("index", func(b *testing.B) { run(b, scope.Pool) })
	b.Run("no_index", func(b *testing.B) {
		tx, err := scope.Pool.Begin(b.Context())
		require.NoError(b, err)
		// Rolled back, so the index is still there afterwards.
		defer func() { _ = tx.Rollback(context.Background()) }()
		_, err = tx.Exec(b.Context(), "drop index idx_memory_entries_memory_same_as_source")
		require.NoError(b, err)
		b.ResetTimer()
		run(b, tx)
	})
}
