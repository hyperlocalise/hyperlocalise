package synclog

import (
	"context"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// inTx runs fn in one transaction with a lowered reset threshold.
func inTx(t *testing.T, f fixture, threshold string, fn func(ctx context.Context, tx pgx.Tx) error) {
	t.Helper()
	ctx := t.Context()
	require.NoError(t, pgx.BeginFunc(ctx, f.Pool, func(tx pgx.Tx) error {
		if threshold != "" {
			if _, err := tx.Exec(ctx, `SELECT set_config('sync.reset_threshold', $1, true)`, threshold); err != nil {
				return err
			}
		}
		return fn(ctx, tx)
	}))
}

// An import that writes in chunks crosses the threshold across statements. It leaves one reset
// marker for the branch, and the rows it logged before crossing are dropped.
func TestChunkedImportWritesOneResetMarker(t *testing.T) {
	f := newFixture(t, 0)
	r := f.reader(t)
	inTx(t, f, "", func(ctx context.Context, tx pgx.Tx) error {
		for chunk := range 6 {
			if _, err := tx.Exec(ctx, `INSERT INTO project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
				SELECT $1, $2, $3, 'bulk_' || $4::int || '_' || n, 'Bulk', 'bulk' FROM generate_series(1, 1000) n`,
				f.OrganizationID, f.ProjectID, f.fileID, chunk); err != nil {
				return err
			}
		}
		return nil
	})
	require.Equal(t, []string{"reset - v- branch=main deleted=false"}, summary(r.mustPoll(t, f.Pool)))

	// The next, small transaction logs row by row again.
	f.exec(t, `UPDATE project_translation_keys SET context = 'x' WHERE project_id = $1 AND key = 'bulk_0_1'`, f.ProjectID)
	require.Equal(t, map[string]int{"translation_key": 1}, kinds(r.mustPoll(t, f.Pool)))
}

func TestOneBulkStatementWritesOneResetMarker(t *testing.T) {
	f := newFixture(t, 30)
	r := f.reader(t)
	// 60 translations in one statement, over a threshold of 50.
	inTx(t, f, "50", func(ctx context.Context, tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE project_translations SET status = 'needs_review' WHERE project_id = $1`, f.ProjectID)
		return err
	})
	require.Equal(t, []string{"reset - v- branch=main deleted=false"}, summary(r.mustPoll(t, f.Pool)))
}

// Rows on two branches reset the whole project; rows on one branch reset that branch only.
func TestResetMarkerScope(t *testing.T) {
	f := newFixture(t, 5)
	r := f.reader(t)
	inTx(t, f, "8", func(ctx context.Context, tx pgx.Tx) error {
		// 5 key rows on main, under the threshold...
		if _, err := tx.Exec(ctx, `UPDATE project_translation_keys SET context = 'c' WHERE project_id = $1`, f.ProjectID); err != nil {
			return err
		}
		// ...then 5 on another branch take the project over it.
		_, err := tx.Exec(ctx, `INSERT INTO project_translation_keys (organization_id, project_id, key, branch_name, source_text, normalized_source_text)
			SELECT $1, $2, 'feature_' || n, 'feature', 'F', 'f' FROM generate_series(1, 5) n`, f.OrganizationID, f.ProjectID)
		return err
	})
	require.Equal(t, []string{"reset - v- branch=- deleted=false"}, summary(r.mustPoll(t, f.Pool)))

	inTx(t, f, "8", func(ctx context.Context, tx pgx.Tx) error {
		// Over the threshold on main: a branch marker. Later rows on main are covered by it;
		// a later row on another branch is still logged.
		if _, err := tx.Exec(ctx, `UPDATE project_translations SET text = 'x' WHERE project_id = $1`, f.ProjectID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE project_translation_keys SET context = 'd' WHERE project_id = $1 AND branch_name = 'main'`, f.ProjectID); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE project_translation_keys SET context = 'd' WHERE project_id = $1 AND key = 'feature_1'`, f.ProjectID)
		return err
	})
	require.Equal(t, []string{
		"reset - v- branch=main deleted=false",
		"translation_key - v- branch=feature deleted=false",
	}, normalizeEntities(r.mustPoll(t, f.Pool)))
}

// Other transactions on the project are unaffected by one that reset it.
func TestResetIsPerTransaction(t *testing.T) {
	f := newFixture(t, 10)
	ctx := t.Context()
	r := f.reader(t)
	bulk, err := f.Pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = bulk.Rollback(ctx) }()
	_, err = bulk.Exec(ctx, `SELECT set_config('sync.reset_threshold', '5', true)`)
	require.NoError(t, err)
	_, err = bulk.Exec(ctx, `UPDATE project_translations SET text = 'bulk' WHERE project_id = $1 AND target_locale = 'fr'`, f.ProjectID)
	require.NoError(t, err)

	f.exec(t, `UPDATE project_translations SET text = 'single' WHERE translation_key_id = $1 AND target_locale = 'de'`, f.keyIDs[0])
	require.NoError(t, bulk.Commit(ctx))

	require.Equal(t, map[string]int{"translation": 1, "reset": 1}, kinds(r.mustPoll(t, f.Pool)))
}

func normalizeEntities(changes []change) []string {
	for i := range changes {
		changes[i].EntityID = nil
		changes[i].Version = nil
	}
	return summary(changes)
}

func TestRetentionPrunesOldRowsAndRecordsTheHorizon(t *testing.T) {
	// Pruning moves the global retention horizon, which would expire cursors that other
	// packages' tests hold: wait until none does.
	testenv.LockSyncRetention(t)
	f := newFixture(t, 3)
	ctx := t.Context()
	f.exec(t, `UPDATE project_translations SET text = 'old' WHERE project_id = $1`, f.ProjectID)
	var oldHorizon uint64
	require.NoError(t, f.Pool.QueryRow(ctx, `UPDATE sync_changes SET created_at = now() - interval '31 days'
		WHERE project_id = $1 RETURNING txid::text::bigint`, f.ProjectID).Scan(&oldHorizon))
	f.exec(t, `UPDATE project_translations SET text = 'new' WHERE project_id = $1 AND target_locale = 'fr'`, f.ProjectID)

	// Other integration packages use the same database. A later snapshot can make
	// more transactions eligible even after the last prune has finished.
	var scopeCutoff string
	require.NoError(t, f.Pool.QueryRow(ctx, `SELECT pg_snapshot_xmin(pg_current_snapshot())::text`).Scan(&scopeCutoff))

	var pruned int
	total := 0
	for {
		require.NoError(t, f.Pool.QueryRow(ctx, `SELECT prune_sync_changes(interval '30 days', 1000)`).Scan(&pruned))
		total += pruned
		if pruned == 0 {
			break
		}
	}
	require.GreaterOrEqual(t, total, 3+6, "the fixture's inserts and the old update")

	var remaining int
	require.NoError(t, f.Pool.QueryRow(ctx, `SELECT count(*) FROM sync_changes WHERE project_id = $1`, f.ProjectID).Scan(&remaining))
	require.Equal(t, 3, remaining, "only the recent update is kept")

	var horizon uint64
	require.NoError(t, f.Pool.QueryRow(ctx, `SELECT pruned_through_txid::text::bigint FROM sync_changes_retention`).Scan(&horizon))
	require.GreaterOrEqual(t, horizon, oldHorizon)

	var leftover int
	require.NoError(t, f.Pool.QueryRow(ctx, `SELECT count(*) FROM sync_changes_tx_scopes
		WHERE project_id = $1 AND txid < $2::text::xid8`, f.ProjectID, scopeCutoff).Scan(&leftover))
	require.Zero(t, leftover, "bookkeeping eligible before pruning is cleared")
}
