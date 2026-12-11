// Package syncchanges is the HL-1088 spike: three ways to read the sync_changes log that
// triggers fill, to find one that cannot skip a slow transaction. Throwaway code.
package syncchanges

import (
	"context"
	"strconv"

	"github.com/jackc/pgx/v5"
)

// Change is one row of sync_changes.
type Change struct {
	Seq      int64
	Txid     uint64
	EntityID string
	KeyID    string
	Locale   string
	Version  int64
	Deleted  bool
}

// querier is a pool, a connection or a transaction.
type querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

const changeColumns = `c.seq, c.txid::text::bigint, c.entity_id::text, c.translation_key_id::text, c.target_locale, c.version, c.deleted`

func scanChanges(rows pgx.Rows, extra ...any) ([]Change, error) {
	defer rows.Close()
	var changes []Change
	for rows.Next() {
		var seq, version *int64
		var txid *uint64
		var entityID, keyID, locale *string
		var deleted *bool
		if err := rows.Scan(append(extra, &seq, &txid, &entityID, &keyID, &locale, &version, &deleted)...); err != nil {
			return nil, err
		}
		if seq == nil {
			continue
		}
		changes = append(changes, Change{Seq: *seq, Txid: *txid, EntityID: *entityID, KeyID: *keyID, Locale: *locale, Version: *version, Deleted: *deleted})
	}
	return changes, rows.Err()
}

// NaiveReader keeps the last sequence number it saw. It is here to show the bug: a sequence
// number is taken before commit, so a transaction that commits late lands behind the cursor.
type NaiveReader struct {
	ProjectID string
	cursor    int64
}

func (r *NaiveReader) Poll(ctx context.Context, db querier) ([]Change, error) {
	rows, err := db.Query(ctx, `SELECT `+changeColumns+` FROM sync_changes c
		WHERE c.project_id = $1 AND c.seq > $2 ORDER BY c.seq`, r.ProjectID, r.cursor)
	if err != nil {
		return nil, err
	}
	changes, err := scanChanges(rows)
	if err == nil && len(changes) > 0 {
		r.cursor = changes[len(changes)-1].Seq
	}
	return changes, err
}

// XminReader delivers only changes from transactions older than the oldest one still running,
// in (txid, seq) order. Its cursor is one (txid, seq) pair. It never skips a change, but it
// waits behind any open write transaction in the database, and it orders by when a transaction
// took its id, not by when it committed.
type XminReader struct {
	ProjectID string
	txid      uint64
	seq       int64
}

func (r *XminReader) Poll(ctx context.Context, db querier) ([]Change, error) {
	rows, err := db.Query(ctx, `SELECT `+changeColumns+` FROM sync_changes c
		WHERE c.project_id = $1
			AND (c.txid, c.seq) > ($2::text::xid8, $3::bigint)
			AND c.txid < pg_snapshot_xmin(pg_current_snapshot())
		ORDER BY c.txid, c.seq`, r.ProjectID, strconv.FormatUint(r.txid, 10), r.seq)
	if err != nil {
		return nil, err
	}
	changes, err := scanChanges(rows)
	if err == nil && len(changes) > 0 {
		last := changes[len(changes)-1]
		r.txid, r.seq = last.Txid, last.Seq
	}
	return changes, err
}

// SnapshotReader delivers the changes of every transaction that committed since its last poll:
// those the current snapshot sees and the previous snapshot did not. Its cursor is a
// pg_snapshot. Each batch moves a replica from one consistent database state to the next, and
// inside a batch seq order is the order the rows were locked in.
type SnapshotReader struct {
	ProjectID string
	cursor    string
}

// Start takes the cursor a new subscriber gets with its initial state. Run it in the same
// REPEATABLE READ transaction that reads that state.
func (r *SnapshotReader) Start(ctx context.Context, db pgx.Tx) error {
	return db.QueryRow(ctx, `SELECT pg_current_snapshot()::text`).Scan(&r.cursor)
}

// Poll must run as one statement, or in a REPEATABLE READ transaction, so the snapshot it
// stores is the one the rows were read with.
func (r *SnapshotReader) Poll(ctx context.Context, db querier) ([]Change, error) {
	rows, err := db.Query(ctx, `WITH cur AS (SELECT pg_current_snapshot() AS s)
		SELECT cur.s::text, `+changeColumns+`
		FROM cur LEFT JOIN sync_changes c ON c.project_id = $1
			AND c.txid >= pg_snapshot_xmin($2::pg_snapshot)
			AND pg_visible_in_snapshot(c.txid, cur.s)
			AND NOT pg_visible_in_snapshot(c.txid, $2::pg_snapshot)
		ORDER BY c.seq`, r.ProjectID, r.cursor)
	if err != nil {
		return nil, err
	}
	var next string
	changes, err := scanChanges(rows, &next)
	if err == nil && next != "" {
		r.cursor = next
	}
	return changes, err
}
