package main

import (
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// BenchmarkDatabaseMemoryEntryStats times the entry counts and languages of the Translation memories
// list, for three memories of 500,000 entries in ten language pairs each.
func BenchmarkDatabaseMemoryEntryStats(b *testing.B) {
	const (
		memories         = 3
		entriesPerMemory = 500_000
	)
	scope := testenv.Seed(b, testenv.Options{})
	exec := func(sql string, args ...any) {
		b.Helper()
		_, err := scope.Pool.Exec(b.Context(), sql, args...)
		require.NoError(b, err)
	}

	records := make([]memoryRecord, memories)
	for i := range records {
		records[i] = memoryRecord{ID: scope.MustMemory(b, "", ""), Source: "native"}
		exec(`insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text)
			select $1, 'en-US', (array['de-DE','es-ES','fr-FR','it-IT','ja-JP','ko-KR','nl-NL','pl-PL','pt-BR','vi-VN'])[1 + n % 10],
				'Source text ' || md5(n::text), 'Source text ' || md5(n::text), 'Target text ' || md5(n::text)
			from generate_series(1, $2::int) n`, records[i].ID, entriesPerMemory)
	}
	// As autovacuum leaves a table that has settled.
	exec(`vacuum (analyze) memory_entries`)

	api := &memoryAPI{pool: scope.Pool}
	b.ReportAllocs()
	for b.Loop() {
		if err := api.attachNativeMemoryEntryStats(b.Context(), records); err != nil {
			b.Fatal(err)
		}
	}
	b.StopTimer()
	for _, record := range records {
		require.NotNil(b, record.SegmentCount)
		require.Equal(b, entriesPerMemory, *record.SegmentCount)
		require.Len(b, record.LocaleCoverage, 11)
	}
}
