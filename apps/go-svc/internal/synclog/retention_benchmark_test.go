package synclog

import (
	"context"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// BenchmarkDatabasePruneSyncChanges times the hourly retention call when nothing has expired, the
// usual case, over a log of a million rows. The time is spent in PostgreSQL. The rows are rolled
// back at the end.
func BenchmarkDatabasePruneSyncChanges(b *testing.B) {
	const rows = 1_000_000
	scope := testenv.Seed(b, testenv.Options{Role: "admin", WithProject: true})
	ctx := b.Context()
	tx, err := scope.Pool.Begin(ctx)
	require.NoError(b, err)
	b.Cleanup(func() { _ = tx.Rollback(context.Background()) })
	_, err = tx.Exec(ctx, `INSERT INTO sync_changes (organization_id, project_id, branch_name, entity_kind,
			entity_id, translation_key_id, target_locale, version, created_at)
		SELECT $1, $2, 'main', 'translation', gen_random_uuid(), gen_random_uuid(), 'fr', 1,
			now() - interval '29 days' * (1 - n::float8 / $3::int)
		FROM generate_series(1, $3::int) n ORDER BY n`, scope.OrganizationID, scope.ProjectID, rows)
	require.NoError(b, err)
	_, err = tx.Exec(ctx, `ANALYZE sync_changes`)
	require.NoError(b, err)

	for b.Loop() {
		var deleted int
		if err := tx.QueryRow(ctx, `SELECT prune_sync_changes(interval '30 days', 10000)`).Scan(&deleted); err != nil {
			b.Fatal(err)
		}
		if deleted != 0 {
			b.Fatalf("deleted %d rows, want none", deleted)
		}
	}
}
