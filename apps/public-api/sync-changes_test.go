package main

import (
	"testing"

	"github.com/stretchr/testify/require"
)

// syncChange is one sync_changes row, as the Harmonia feed sees it (HL-1098).
type syncChange struct {
	Txid    uint64
	Kind    string
	Entity  string
	Branch  *string
	Version int64
	Deleted bool
}

// syncChangesAfter returns the project's log rows with seq greater than after, in seq order.
func (f dbFixture) syncChangesAfter(t *testing.T, after int64) []syncChange {
	t.Helper()
	rows, err := f.pool.Query(t.Context(), `SELECT txid::text::bigint, entity_kind, coalesce(entity_id::text, ''), branch_name,
		coalesce(version, 0), deleted FROM sync_changes WHERE project_id = $1 AND seq > $2 ORDER BY seq`, f.project, after)
	require.NoError(t, err)
	defer rows.Close()
	var out []syncChange
	for rows.Next() {
		var c syncChange
		require.NoError(t, rows.Scan(&c.Txid, &c.Kind, &c.Entity, &c.Branch, &c.Version, &c.Deleted))
		out = append(out, c)
	}
	require.NoError(t, rows.Err())
	return out
}

func (f dbFixture) lastSyncSeq(t *testing.T) int64 {
	t.Helper()
	var seq int64
	require.NoError(t, f.pool.QueryRow(t.Context(), `SELECT coalesce(max(seq), 0) FROM sync_changes`).Scan(&seq))
	return seq
}

// Public API writes reach the change log through the triggers: translation writes, a source
// text change that resets approved translations in one transaction, and a hard delete.
func TestPublicAPIWritesFeedTheSyncLog(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.exec(t, `UPDATE projects SET approved_translations_on_source_change = 'needs_review' WHERE id = $1`, f.project)
	item := f.createString(t, "", "greeting", "Hello", nil)

	mark := f.lastSyncSeq(t)
	for _, locale := range []string{"fr", "de"} {
		_, err := f.store.putTranslation(ctx, f.actor, f.project, item.ID, locale, translationWrite{Text: "Bonjour", Status: "approved"})
		require.NoError(t, err)
	}
	written := f.syncChangesAfter(t, mark)
	require.Len(t, written, 2)
	for _, c := range written {
		require.Equal(t, "translation", c.Kind)
		require.Equal(t, int64(1), c.Version)
		require.Equal(t, "main", *c.Branch)
	}

	// Rewriting the same text logs nothing.
	mark = f.lastSyncSeq(t)
	_, err := f.store.putTranslation(ctx, f.actor, f.project, item.ID, "fr", translationWrite{Text: "Bonjour", Status: "approved"})
	require.NoError(t, err)
	require.Empty(t, f.syncChangesAfter(t, mark))

	mark = f.lastSyncSeq(t)
	source := "Hello there"
	_, err = f.store.updateString(ctx, f.actor, f.project, item.ID, stringPatch{SourceText: &source})
	require.NoError(t, err)
	reset := f.syncChangesAfter(t, mark)
	counts := map[string]int{}
	for _, c := range reset {
		counts[c.Kind]++
		require.Equal(t, reset[0].Txid, c.Txid, "the source change and its resets are one transaction")
	}
	require.Equal(t, map[string]int{"translation_key": 1, "translation": 2}, counts)

	mark = f.lastSyncSeq(t)
	require.NoError(t, f.store.deleteString(ctx, f.actor, f.project, item.ID))
	deleted := f.syncChangesAfter(t, mark)
	require.Len(t, deleted, 3)
	for _, c := range deleted {
		require.True(t, c.Deleted, c.Kind)
		if c.Kind == "translation_key" {
			require.Equal(t, item.ID, c.Entity)
			require.Equal(t, "main", *c.Branch)
		}
	}
}

// Public API writes name the token's person in the change log (HL-1105).
func TestPublicAPIWritesNameTheirActorInTheSyncLog(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	item := f.createString(t, "", "greeting", "Hello", nil)
	_, err := f.store.putTranslation(ctx, f.actor, f.project, item.ID, "fr", translationWrite{Text: "Bonjour", Status: "approved"})
	require.NoError(t, err)

	mark := f.lastSyncSeq(t)
	source := "Hello there"
	_, err = f.store.updateString(ctx, f.actor, f.project, item.ID, stringPatch{SourceText: &source})
	require.NoError(t, err)
	rows, err := f.pool.Query(ctx, `SELECT entity_kind, coalesce(actor_kind, ''), coalesce(actor_user_id::text, '')
		FROM sync_changes WHERE project_id = $1 AND seq > $2 ORDER BY seq`, f.project, mark)
	require.NoError(t, err)
	defer rows.Close()
	kinds := map[string]bool{}
	for rows.Next() {
		var kind, actorKind, actorUserID string
		require.NoError(t, rows.Scan(&kind, &actorKind, &actorUserID))
		require.Equal(t, "user", actorKind, kind)
		require.Equal(t, f.actor.UserID, actorUserID, kind)
		kinds[kind] = true
	}
	require.NoError(t, rows.Err())
	require.Equal(t, map[string]bool{"translation_key": true, "translation": true}, kinds)
}
