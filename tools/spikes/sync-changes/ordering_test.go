package syncchanges

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
)

func versions(changes []Change) []int64 {
	out := make([]int64, len(changes))
	for i, c := range changes {
		out[i] = c.Version
	}
	return out
}

// A transaction takes its sequence number, then commits after a later one. The sequence cursor
// loses it; the two watermark readers do not.
func TestSlowTransactionIsNotSkipped(t *testing.T) {
	f := newFixture(t, 2)
	ctx := context.Background()
	naive, xmin, snapshot := f.readers(t)

	slow := f.begin(t)
	f.touch(t, slow, f.keyIDs[0], "fr", "slow")
	fast := f.begin(t)
	f.touch(t, fast, f.keyIDs[1], "fr", "fast")
	require.NoError(t, fast.Commit(ctx))

	// While the slow transaction is open: the sequence cursor moves past it, the xmin reader
	// holds the fast change back, the snapshot reader delivers it.
	require.Len(t, poll(t, naive, f.pool), 1)
	require.Empty(t, poll(t, xmin, f.pool))
	require.Len(t, poll(t, snapshot, f.pool), 1)

	require.NoError(t, slow.Commit(ctx))

	require.Empty(t, poll(t, naive, f.pool), "the sequence cursor skipped the slow transaction")
	require.Len(t, poll(t, xmin, f.pool), 2)
	late := poll(t, snapshot, f.pool)
	require.Len(t, late, 1)
	require.Equal(t, f.keyIDs[0], late[0].KeyID)
	require.Empty(t, poll(t, snapshot, f.pool))
}

// Transaction ids are handed out at a transaction's first write, not at commit. A transaction
// that started early and wrote a row late carries a lower id than the write it followed, so
// ordering by transaction id can deliver a row's version 3 before its version 2.
func TestXminOrderIsNotCommitOrder(t *testing.T) {
	f := newFixture(t, 3)
	ctx := context.Background()
	_, xmin, snapshot := f.readers(t)
	x, y, z := f.keyIDs[0], f.keyIDs[1], f.keyIDs[2]

	early := f.begin(t)
	f.touch(t, early, x, "fr", "early takes its id")
	bystander := f.begin(t)
	f.touch(t, bystander, z, "fr", "bystander stays open")
	first := f.begin(t)
	f.touch(t, first, y, "fr", "y version 2")
	require.NoError(t, first.Commit(ctx))
	f.touch(t, early, y, "fr", "y version 3")
	require.NoError(t, early.Commit(ctx))

	yVersions := func(changes []Change) []int64 {
		var out []int64
		for _, c := range changes {
			if c.KeyID == y {
				out = append(out, c.Version)
			}
		}
		return out
	}
	// The xmin reader may deliver `early` (it is older than the open bystander) but not `first`.
	require.Equal(t, []int64{3}, yVersions(poll(t, xmin, f.pool)), "version 3 arrives first")
	require.Equal(t, []int64{2, 3}, yVersions(poll(t, snapshot, f.pool)), "the snapshot reader keeps row order")

	require.NoError(t, bystander.Commit(ctx))
	require.Equal(t, []int64{2}, yVersions(poll(t, xmin, f.pool)), "version 2 arrives after version 3")
	require.Empty(t, yVersions(poll(t, snapshot, f.pool)))
}

// What each statement shape leaves in the log.
func TestStatementShapes(t *testing.T) {
	f := newFixture(t, 3)
	ctx := context.Background()
	_, _, snapshot := f.readers(t)
	upsert := `INSERT INTO project_translations (organization_id, project_id, translation_key_id, target_locale, text)
		VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (translation_key_id, target_locale) DO UPDATE SET text = excluded.text, updated_at = now()`

	// An upsert that updates logs one change, although its BEFORE INSERT trigger also fired.
	f.exec(t, upsert, f.orgID, f.projectID, f.keyIDs[0], "fr", "updated")
	require.Equal(t, []int64{2}, versions(poll(t, snapshot, f.pool)))

	// An upsert that inserts starts at version 1.
	f.exec(t, upsert, f.orgID, f.projectID, f.keyIDs[0], "ja", "inserted")
	require.Equal(t, []int64{1}, versions(poll(t, snapshot, f.pool)))

	// A rolled-back transaction and a rolled-back savepoint leave nothing.
	tx := f.begin(t)
	f.touch(t, tx, f.keyIDs[0], "fr", "rolled back")
	require.NoError(t, tx.Rollback(ctx))
	tx = f.begin(t)
	f.touch(t, tx, f.keyIDs[0], "fr", "kept")
	nested, err := tx.Begin(ctx)
	require.NoError(t, err)
	f.touch(t, nested, f.keyIDs[0], "de", "savepoint rolled back")
	require.NoError(t, nested.Rollback(ctx))
	require.NoError(t, tx.Commit(ctx))
	kept := poll(t, snapshot, f.pool)
	require.Equal(t, []int64{3}, versions(kept))
	require.Equal(t, "fr", kept[0].Locale)

	// One statement over many rows arrives as one batch.
	f.exec(t, `UPDATE project_translations SET status = 'needs_review' WHERE project_id = $1`, f.projectID)
	require.Len(t, poll(t, snapshot, f.pool), 7+2*looseKeys)

	// Deleting a key cascades to its translations; each leaves a tombstone that still names
	// the key and locale.
	f.exec(t, `DELETE FROM project_translation_keys WHERE id = $1`, f.keyIDs[0])
	tombstones := poll(t, snapshot, f.pool)
	require.Len(t, tombstones, 3)
	for _, c := range tombstones {
		require.True(t, c.Deleted)
		require.Equal(t, f.keyIDs[0], c.KeyID)
	}

	// Deleting the project cascades too.
	f.exec(t, `DELETE FROM projects WHERE id = $1`, f.projectID)
	rest := poll(t, snapshot, f.pool)
	require.Len(t, rest, 4+2*looseKeys)
	for _, c := range rest {
		require.True(t, c.Deleted)
	}
}
