package synclog

import (
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

func TestTranslationWritesLogOneChangeEach(t *testing.T) {
	f := newFixture(t, 1)
	ctx := t.Context()
	key := f.keyIDs[0]
	fr := f.translationID(t, key, "fr")
	r := f.reader(t)

	f.exec(t, `UPDATE project_translations SET text = 'Bonjour' WHERE id = $1`, fr)
	require.Equal(t, []string{"translation " + fr + " v2 branch=main deleted=false"}, summary(r.mustPoll(t, f.Pool)))

	// Writes that change nothing a client sees are not logged and keep the version.
	f.exec(t, `UPDATE project_translations SET text = 'Bonjour', updated_at = now() WHERE id = $1`, fr)
	require.Empty(t, r.mustPoll(t, f.Pool))

	// An upsert that becomes an update logs once, with the bumped version.
	f.exec(t, `INSERT INTO project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, origin, version)
		VALUES ($1, $2, $3, 'fr', 'Salut', 'draft', 'manual', 'human', 99)
		ON CONFLICT (translation_key_id, target_locale) DO UPDATE SET text = excluded.text`, f.OrganizationID, f.ProjectID, key)
	changes := r.mustPoll(t, f.Pool)
	require.Equal(t, []string{"translation " + fr + " v3 branch=main deleted=false"}, summary(changes))
	require.Equal(t, key, *changes[0].KeyID)
	require.Equal(t, "fr", *changes[0].Locale)

	// A writer cannot set the version of a new row either.
	f.exec(t, `INSERT INTO project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, origin, version)
		VALUES ($1, $2, $3, 'es', 'Hola', 'draft', 'manual', 'human', 42)`, f.OrganizationID, f.ProjectID, key)
	es := f.translationID(t, key, "es")
	require.Equal(t, []string{"translation " + es + " v1 branch=main deleted=false"}, summary(r.mustPoll(t, f.Pool)))

	// A direct delete still finds its key's branch.
	f.exec(t, `DELETE FROM project_translations WHERE id = $1`, es)
	require.Equal(t, []string{"translation " + es + " v2 branch=main deleted=true"}, summary(r.mustPoll(t, f.Pool)))

	// Rolled-back writes, including a rolled-back savepoint, leave nothing.
	tx, err := f.Pool.Begin(ctx)
	require.NoError(t, err)
	_, err = tx.Exec(ctx, `UPDATE project_translations SET text = 'kept' WHERE id = $1`, fr)
	require.NoError(t, err)
	_, err = tx.Exec(ctx, `SAVEPOINT s`)
	require.NoError(t, err)
	_, err = tx.Exec(ctx, `UPDATE project_translations SET text = 'dropped' WHERE id = $1`, fr)
	require.NoError(t, err)
	_, err = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT s`)
	require.NoError(t, err)
	require.NoError(t, tx.Commit(ctx))
	require.Equal(t, []string{"translation " + fr + " v4 branch=main deleted=false"}, summary(r.mustPoll(t, f.Pool)))
}

func TestOperationIDIsRecorded(t *testing.T) {
	f := newFixture(t, 1)
	ctx := t.Context()
	r := f.reader(t)
	require.NoError(t, pgx.BeginFunc(ctx, f.Pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('sync.operation_id', 'client-1:42', true)`); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE project_translations SET text = 'op' WHERE translation_key_id = $1 AND target_locale = 'fr'`, f.keyIDs[0])
		return err
	}))
	f.exec(t, `UPDATE project_translations SET text = 'no op' WHERE translation_key_id = $1 AND target_locale = 'fr'`, f.keyIDs[0])
	changes := r.mustPoll(t, f.Pool)
	require.Len(t, changes, 2)
	require.Equal(t, ptr("client-1:42"), changes[0].Operation)
	require.Nil(t, changes[1].Operation, "SET LOCAL ends with its transaction")
}

// Deleting a key logs its tombstone with the branch, and one tombstone per cascaded translation
// and comment. Those cannot look up the deleted key, so they carry its id and no branch.
func TestKeyDeleteCascadesTombstones(t *testing.T) {
	f := newFixture(t, 2)
	key := f.keyIDs[0]
	f.exec(t, `INSERT INTO project_translation_comments (organization_id, project_id, translation_key_id, target_locale, text)
		VALUES ($1, $2, $3, 'fr', 'Typo?')`, f.OrganizationID, f.ProjectID, key)
	r := f.reader(t)

	f.exec(t, `DELETE FROM project_translation_keys WHERE id = $1`, key)
	changes := r.mustPoll(t, f.Pool)
	require.Equal(t, map[string]int{
		"translation_key deleted":     1,
		"translation deleted":         2,
		"translation_comment deleted": 1,
	}, kinds(changes))
	for _, c := range changes {
		require.Equal(t, key, *c.KeyID, c.String())
		if c.Kind == "translation_key" {
			require.Equal(t, ptr("main"), c.Branch)
			require.Equal(t, int64(2), *c.Version)
		} else {
			require.Nil(t, c.Branch, c.String())
		}
	}
}

func TestKeysAndCommentsCarryTheirBranch(t *testing.T) {
	f := newFixture(t, 0)
	r := f.reader(t)
	var keyID string
	require.NoError(t, f.Pool.QueryRow(t.Context(), `INSERT INTO project_translation_keys (organization_id, project_id, key, branch_name, source_text, normalized_source_text)
		VALUES ($1, $2, 'loose', 'release', 'Loose', 'loose') RETURNING id::text`, f.OrganizationID, f.ProjectID).Scan(&keyID))
	f.exec(t, `INSERT INTO project_translation_comments (organization_id, project_id, translation_key_id, target_locale, text)
		VALUES ($1, $2, $3, 'de', 'Hm')`, f.OrganizationID, f.ProjectID, keyID)
	f.exec(t, `UPDATE project_translation_comments SET resolved_at = now() WHERE translation_key_id = $1`, keyID)
	changes := r.mustPoll(t, f.Pool)
	require.Len(t, changes, 3)
	for _, c := range changes {
		require.Equal(t, ptr("release"), c.Branch, c.String())
	}
	require.Equal(t, []int64{1, 1, 2}, []int64{*changes[0].Version, *changes[1].Version, *changes[2].Version})
}

func TestSegmentLocksAreLogged(t *testing.T) {
	f := newFixture(t, 1)
	r := f.reader(t)
	f.exec(t, `INSERT INTO project_cat_segment_locks (organization_id, project_id, target_locale, external_string_id, locked_by_user_id)
		VALUES ($1, $2, 'fr', $3, $4)`, f.OrganizationID, f.ProjectID, f.keyIDs[0], f.UserID)
	// Re-locking a locked segment touches updated_at only.
	f.exec(t, `UPDATE project_cat_segment_locks SET updated_at = now() WHERE project_id = $1`, f.ProjectID)
	f.exec(t, `DELETE FROM project_cat_segment_locks WHERE project_id = $1`, f.ProjectID)
	require.Equal(t, map[string]int{"segment_lock": 1, "segment_lock deleted": 1}, kinds(r.mustPoll(t, f.Pool)))
}

// A project delete writes one reset marker that says the scope is gone, not a tombstone per row.
func TestProjectDeleteWritesOneResetMarker(t *testing.T) {
	f := newFixture(t, 20)
	f.exec(t, `INSERT INTO project_cat_segment_locks (organization_id, project_id, target_locale, external_string_id)
		VALUES ($1, $2, 'fr', $3)`, f.OrganizationID, f.ProjectID, f.keyIDs[0])
	r := f.reader(t)
	f.exec(t, `DELETE FROM projects WHERE id = $1`, f.ProjectID)
	changes := r.mustPoll(t, f.Pool)
	require.Equal(t, []string{"reset - v- branch=- deleted=true"}, summary(changes))
	require.Equal(t, ptr(f.ProjectID), changes[0].ProjectID)
}

func TestOrganizationDeleteWritesOneResetMarker(t *testing.T) {
	f := newFixture(t, 20)
	f.exec(t, `INSERT INTO project_cat_segment_locks (organization_id, project_id, target_locale, external_string_id)
		VALUES ($1, 'ext:crowdin:42', 'fr', 'abc')`, f.OrganizationID)
	r := f.reader(t)
	var before int
	require.NoError(t, f.Pool.QueryRow(t.Context(), `SELECT count(*) FROM sync_changes WHERE organization_id = $1`, f.OrganizationID).Scan(&before))
	f.exec(t, `DELETE FROM organizations WHERE id = $1`, f.OrganizationID)
	changes := r.mustPoll(t, f.Pool)
	require.Equal(t, []string{"reset - v- branch=- deleted=true"}, summary(changes))
	require.Nil(t, changes[0].ProjectID, "an organization marker covers every project")
	var after int
	require.NoError(t, f.Pool.QueryRow(t.Context(), `SELECT count(*) FROM sync_changes WHERE organization_id = $1`, f.OrganizationID).Scan(&after))
	require.Equal(t, before+1, after, "nothing else is logged for the organization's rows")
}

func TestTruncateIsRefused(t *testing.T) {
	f := newFixture(t, 0)
	for _, table := range []string{"project_translations", "project_translation_keys", "project_translation_comments", "project_cat_segment_locks"} {
		require.ErrorContains(t, truncateError(t, f, table), "bypasses sync_changes", table)
	}
}

// truncateError runs TRUNCATE ... CASCADE in a transaction it rolls back and returns the error.
// TRUNCATE takes ACCESS EXCLUSIVE locks on the table and every table that references it before
// its triggers run, so it can deadlock with writes from other test packages sharing the database,
// and Postgres may abort their write instead of this one. Postgres looks for a deadlock only after
// a session has waited deadlock_timeout (1s by default). Each attempt therefore gives up, and
// releases its locks, well before that; an attempt that gave up never reached the trigger, so it
// is retried.
func truncateError(t *testing.T, f fixture, table string) error {
	t.Helper()
	const (
		attempts = 100
		pause    = 50 * time.Millisecond
	)
	var err error
	for range attempts {
		tx, beginErr := f.Pool.Begin(t.Context())
		require.NoError(t, beginErr)
		// lock_timeout limits each lock wait, statement_timeout all of them together.
		_, setErr := tx.Exec(t.Context(), `SET LOCAL lock_timeout = '50ms'; SET LOCAL statement_timeout = '500ms'`)
		require.NoError(t, setErr)
		_, err = tx.Exec(t.Context(), `TRUNCATE `+table+` CASCADE`)
		require.NoError(t, tx.Rollback(t.Context()))
		var pgErr *pgconn.PgError
		if !errors.As(err, &pgErr) || !slices.Contains([]string{
			"55P03", // lock_not_available: lock_timeout
			"57014", // query_canceled: statement_timeout
			"40P01", // deadlock_detected
		}, pgErr.Code) {
			return err
		}
		time.Sleep(pause)
	}
	return err
}

// Sessions with session_replication_role = replica skip ordinary triggers. The sync triggers
// are ENABLE ALWAYS, so those writes are still versioned and logged.
func TestReplicaSessionsAreStillLogged(t *testing.T) {
	f := newFixture(t, 1)
	ctx := t.Context()
	r := f.reader(t)
	fr := f.translationID(t, f.keyIDs[0], "fr")
	require.NoError(t, pgx.BeginFunc(ctx, f.Pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SET LOCAL session_replication_role = replica`); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE project_translations SET text = 'replica' WHERE id = $1`, fr)
		return err
	}))
	require.Equal(t, []string{"translation " + fr + " v2 branch=main deleted=false"}, summary(r.mustPoll(t, f.Pool)))
}
