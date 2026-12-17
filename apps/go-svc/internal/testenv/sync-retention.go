package testenv

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
)

// syncRetentionLockID is the Postgres advisory lock that keeps tests that prune the sync change
// log apart from tests that hold change-log cursors. Go runs test packages in parallel against
// one database, and `prune_sync_changes` moves the single, global retention horizon in
// `sync_changes_retention` past any cursor taken before it. Another package's feed would then
// report that cursor expired, as production must.
const syncRetentionLockID int64 = 0x68_6c_73_79_6e_63 // "hlsync"

// HoldSyncCursors keeps change-log pruning out until the test ends. Call it in a test that keeps
// a sync change-log cursor, before it takes one. Tests that hold cursors still run together.
func HoldSyncCursors(t *testing.T) {
	t.Helper()
	holdSyncRetentionLock(t, "pg_advisory_lock_shared", "pg_advisory_unlock_shared")
}

// LockSyncRetention waits until no other test holds a change-log cursor, and keeps new ones out
// until the test ends. Call it in a test that prunes the sync change log, before it writes.
func LockSyncRetention(t *testing.T) {
	t.Helper()
	holdSyncRetentionLock(t, "pg_advisory_lock", "pg_advisory_unlock")
}

// holdSyncRetentionLock takes the lock on a connection of its own, since an advisory lock
// belongs to the session that took it, and gives it back when the test ends.
func holdSyncRetentionLock(t *testing.T, lock, unlock string) {
	t.Helper()
	db, _ := Open(t)
	conn, err := db.Acquire(t.Context())
	require.NoError(t, err)
	if _, err := conn.Exec(t.Context(), "SELECT "+lock+"($1)", syncRetentionLockID); err != nil {
		conn.Release()
		require.NoError(t, err)
	}
	t.Cleanup(func() {
		// The test's context is already done here.
		ctx := context.Background()
		if _, err := conn.Exec(ctx, "SELECT "+unlock+"($1)", syncRetentionLockID); err != nil {
			// Closing the session is what releases the lock now; the pool replaces the connection.
			_ = conn.Conn().Close(ctx)
		}
		conn.Release()
	})
}
