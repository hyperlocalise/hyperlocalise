package main

import (
	"context"
	"os"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// BenchmarkMemoryEntryStats times the entry counts and languages of the Translation memories list,
// for three memories of 500,000 entries in ten language pairs each. The time is spent in PostgreSQL,
// so it needs a migrated database named by DATABASE_URL and is skipped without one.
func BenchmarkMemoryEntryStats(b *testing.B) {
	const (
		memories         = 3
		entriesPerMemory = 500_000
	)
	url := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if url == "" {
		b.Skip("set DATABASE_URL to run go-svc database benchmarks")
	}
	ctx := b.Context()
	pool, err := pgxpool.New(ctx, url)
	require.NoError(b, err)
	b.Cleanup(pool.Close)

	suffix, userID, organizationID := uuid.NewString(), uuid.NewString(), uuid.NewString()
	b.Cleanup(func() {
		cleanup := context.Background()
		_, _ = pool.Exec(cleanup, `delete from organizations where id = $1`, organizationID)
		_, _ = pool.Exec(cleanup, `delete from users where id = $1`, userID)
	})
	exec := func(sql string, args ...any) {
		b.Helper()
		_, err := pool.Exec(ctx, sql, args...)
		require.NoError(b, err)
	}
	exec(`insert into users (id, workos_user_id, email) values ($1, $2, $3)`,
		userID, "user_"+suffix, suffix+"@example.com")
	exec(`insert into organizations (id, workos_organization_id, name, slug, lifecycle_status)
		values ($1, $2, $3, $4, 'active')`,
		organizationID, "org_"+suffix, "Acme "+suffix, "org-"+suffix[:8])

	records := make([]memoryRecord, memories)
	for i := range records {
		records[i] = memoryRecord{ID: uuid.NewString(), Source: "native"}
		exec(`insert into memories (id, organization_id, created_by_user_id, name, description, status, source)
			values ($1, $2, $3, 'Product TM', '', 'active', 'native')`, records[i].ID, organizationID, userID)
		exec(`insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text)
			select $1, 'en-US', (array['de-DE','es-ES','fr-FR','it-IT','ja-JP','ko-KR','nl-NL','pl-PL','pt-BR','vi-VN'])[1 + n % 10],
				'Source text ' || md5(n::text), 'Source text ' || md5(n::text), 'Target text ' || md5(n::text)
			from generate_series(1, $2::int) n`, records[i].ID, entriesPerMemory)
	}
	// As autovacuum leaves a table that has settled.
	exec(`vacuum (analyze) memory_entries`)

	api := &memoryAPI{pool: pool}
	b.ReportAllocs()
	for b.Loop() {
		if err := api.attachNativeMemoryEntryStats(ctx, records); err != nil {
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
