package syncchanges

import (
	"context"
	_ "embed"
	"os"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

//go:embed sync-changes.sql
var spikeSQL string

// fixture is a workspace with a native project and translated keys, in a migrated database with
// the spike triggers installed.
type fixture struct {
	pool      *pgxpool.Pool
	orgID     string
	userID    string
	projectID string
	keyIDs    []string
	// looseKeyIDs belong to no file, so the public API may edit their source text.
	looseKeyIDs []string
}

var locales = []string{"fr", "de"}

const looseKeys = 5

func newFixture(t *testing.T, keys int) fixture {
	t.Helper()
	url := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if url == "" {
		t.Skip("set DATABASE_URL to run the sync_changes spike")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, url)
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	// One installer at a time: tests in this package may run in parallel processes.
	tx, err := pool.Begin(ctx)
	require.NoError(t, err)
	_, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(1088)`)
	require.NoError(t, err)
	_, err = tx.Exec(ctx, spikeSQL)
	require.NoError(t, err)
	require.NoError(t, tx.Commit(ctx))

	suffix := uuid.NewString()
	f := fixture{pool: pool, orgID: uuid.NewString(), userID: uuid.NewString(), projectID: "project_" + strings.ReplaceAll(suffix[:8], "-", "")}
	f.exec(t, `INSERT INTO users (id, workos_user_id, email) VALUES ($1, $2, $3)`, f.userID, "user_"+suffix, suffix+"@example.com")
	f.exec(t, `INSERT INTO organizations (id, workos_organization_id, name, slug, lifecycle_status) VALUES ($1, $2, $3, $4, 'active')`,
		f.orgID, "org_"+suffix, "Acme "+suffix, "org-"+strings.ReplaceAll(suffix[:12], "-", ""))
	f.exec(t, `INSERT INTO organization_memberships (organization_id, user_id, workos_membership_id, role) VALUES ($1, $2, $3, 'admin')`,
		f.orgID, f.userID, "om_"+suffix)
	f.exec(t, `INSERT INTO projects (id, organization_id, created_by_user_id, name, identifier, source, source_locale, target_locales)
		VALUES ($1, $2, $3, 'Project', $4, 'native', 'en', '["fr","de"]'::jsonb)`,
		f.projectID, f.orgID, f.userID, "P"+strings.ToUpper(strings.ReplaceAll(suffix, "-", "")[:8]))
	var fileID string
	require.NoError(t, pool.QueryRow(ctx, `INSERT INTO repository_source_files (organization_id, project_id, source_path)
		VALUES ($1, $2, 'en.json') RETURNING id`, f.orgID, f.projectID).Scan(&fileID))
	rows, err := pool.Query(ctx, `INSERT INTO project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
		SELECT $1, $2, $3, 'key_' || n, 'Source ' || n, 'source ' || n FROM generate_series(1, $4::int) n
		RETURNING id::text`, f.orgID, f.projectID, fileID, keys)
	require.NoError(t, err)
	f.keyIDs, err = pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	rows, err = pool.Query(ctx, `INSERT INTO project_translation_keys (organization_id, project_id, key, source_text, normalized_source_text)
		SELECT $1, $2, 'loose_' || n, 'Loose ' || n, 'loose ' || n FROM generate_series(1, $3::int) n
		RETURNING id::text`, f.orgID, f.projectID, looseKeys)
	require.NoError(t, err)
	f.looseKeyIDs, err = pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	f.exec(t, `INSERT INTO project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, origin)
		SELECT k.organization_id, k.project_id, k.id, l, 'seed', 'approved', 'manual', 'human'
		FROM project_translation_keys k, unnest($2::text[]) l WHERE k.project_id = $1`, f.projectID, locales)
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `DELETE FROM organizations WHERE id = $1`, f.orgID)
		_, _ = pool.Exec(ctx, `DELETE FROM users WHERE id = $1`, f.userID)
		_, _ = pool.Exec(ctx, `DELETE FROM sync_changes WHERE project_id = $1`, f.projectID)
	})
	return f
}

func (f fixture) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	_, err := f.pool.Exec(context.Background(), sql, args...)
	require.NoError(t, err)
}

// touch rewrites one translation's text in tx, as a plain UPDATE.
func (f fixture) touch(t *testing.T, tx pgx.Tx, keyID, locale, text string) {
	t.Helper()
	tag, err := tx.Exec(context.Background(), `UPDATE project_translations SET text = $3, updated_at = now()
		WHERE translation_key_id = $1 AND target_locale = $2`, keyID, locale, text)
	require.NoError(t, err)
	require.EqualValues(t, 1, tag.RowsAffected())
}

func (f fixture) begin(t *testing.T) pgx.Tx {
	t.Helper()
	tx, err := f.pool.Begin(context.Background())
	require.NoError(t, err)
	t.Cleanup(func() { _ = tx.Rollback(context.Background()) })
	return tx
}

// readers returns one reader of each kind, all starting after the fixture's seed rows.
func (f fixture) readers(t *testing.T) (*NaiveReader, *XminReader, *SnapshotReader) {
	t.Helper()
	ctx := context.Background()
	naive, xmin, snapshot := &NaiveReader{ProjectID: f.projectID}, &XminReader{ProjectID: f.projectID}, &SnapshotReader{ProjectID: f.projectID}
	tx, err := f.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(ctx) }()
	require.NoError(t, snapshot.Start(ctx, tx))
	require.NoError(t, tx.QueryRow(ctx, `SELECT coalesce(max(seq), 0), coalesce(max(txid::text::bigint), 0) FROM sync_changes`).Scan(&naive.cursor, &xmin.txid))
	xmin.seq = naive.cursor
	return naive, xmin, snapshot
}

func poll(t *testing.T, r interface {
	Poll(context.Context, querier) ([]Change, error)
}, db querier,
) []Change {
	t.Helper()
	changes, err := r.Poll(context.Background(), db)
	require.NoError(t, err)
	return changes
}
