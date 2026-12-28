// Package memoryusage counts how often translation memory entries are suggested. An entry is
// suggested when it is listed as a match for a string, in the content editor (web and Iris) or to an
// agent over MCP, or when pre-translation fills a string from it.
package memoryusage

import (
	"context"
	"maps"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

// lockTimeout is how long a write waits for an entry that is being changed. Counting gives way to
// the people who edit the memory.
const lockTimeout = "2s"

// DB begins transactions.
type DB interface {
	Begin(ctx context.Context) (pgx.Tx, error)
}

// Record adds suggestions, by entry ID, in one statement. Entries that no longer exist are left out.
func Record(ctx context.Context, db DB, counts map[string]int, at time.Time) error {
	if len(counts) == 0 {
		return nil
	}
	// One order for every writer, so that two of them wait for each other instead of deadlocking.
	ids := slices.Sorted(maps.Keys(counts))
	added := make([]int64, len(ids))
	for i, id := range ids {
		added[i] = int64(counts[id])
	}
	tx, err := db.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `select set_config('lock_timeout', $1, true)`, lockTimeout); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		insert into memory_entry_usage as u (memory_entry_id, suggested_count, first_suggested_at, last_suggested_at)
		select e.id, s.added, $3, $3
		from unnest($1::uuid[], $2::bigint[]) as s(id, added)
		join memory_entries e on e.id = s.id
		order by e.id
		on conflict (memory_entry_id) do update set
			suggested_count = u.suggested_count + excluded.suggested_count,
			last_suggested_at = greatest(u.last_suggested_at, excluded.last_suggested_at)`,
		ids, added, at); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
